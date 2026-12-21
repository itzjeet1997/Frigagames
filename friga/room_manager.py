"""Room lifecycle, player sessions, TV spectators, practice bots, and host locking for Friga Games."""

import asyncio
import random
import secrets
import time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

from friga.games import GAME_REGISTRY, GamePlugin
from friga.words import CUSTOM_1000_WORDS, WORD_PACKS, get_pack_catalog, get_thats_odd_categories
from friga.ws import WebSocketConnection

ROOM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
AVATAR_CHOICES = [
    "fox", "panda", "frog", "octo",
    "lion", "dino", "bunny", "owl",
    "cat", "penguin", "dragon", "ghostie",
]
BOT_PROFILES = [
    ("PixelBot", "octo"),
    ("MochiBot", "panda"),
    ("EchoBot", "owl"),
    ("FizzBot", "frog"),
    ("NovaBot", "dragon"),
    ("BloopBot", "ghostie"),
]
COLOR_CHOICES = [
    "#f43f5e", "#ec4899", "#a855f7", "#6366f1",
    "#3b82f6", "#06b6d4", "#10b981", "#f59e0b",
]
DRAWER_GRACE_SECONDS = 6.0
PLAYER_RETAIN_SECONDS = 120.0


@dataclass
class Player:
    id: str
    token: str
    name: str
    avatar: str
    color: str
    ws: Optional[WebSocketConnection] = None
    is_host: bool = False
    is_bot: bool = False
    is_audience: bool = False
    connected: bool = True
    score: int = 0
    guessed: bool = False
    round_points: int = 0
    streak: int = 0
    night_wins: int = 0
    night_score: int = 0
    disconnected_at: Optional[float] = None

    def to_public(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "avatar": self.avatar,
            "color": self.color,
            "isHost": self.is_host,
            "isBot": self.is_bot,
            "isAudience": self.is_audience,
            "connected": self.connected,
            "score": self.score,
            "guessed": self.guessed,
            "roundPoints": self.round_points,
            "streak": self.streak,
            "nightWins": self.night_wins,
            "nightScore": self.night_score,
        }


class Room:
    """A single Friga room hosting one dedicated party game."""

    def __init__(self, code: str, game_id: str = "ink_rush") -> None:
        self.code = code
        self.players: Dict[str, Player] = {}
        self.spectators: Dict[str, WebSocketConnection] = {}
        self.paused: bool = False
        self.settings: Dict[str, Any] = {
            "safe_mode": False,
            # Ink Rush
            "rounds": 3,
            "draw_time": 80,
            "word_choices": 3,
            "max_hints": 2,
            "packs": list(WORD_PACKS.keys()),
            "custom_words": [],
            "custom_only": False,
            "ink_vanishing": False,
            "ink_panic": False,
            "ink_mode": "classic",
            # That's Odd
            "odd_rounds": 5,
            "odd_answer_time": 40,
            "odd_categories": ["everyday", "food_cravings", "travel_places", "pop_media", "wild_hypotheticals"],
            "odd_custom_prompts": [],
            "odd_custom_only": False,
            # House of Decoy
            "mole_mode": "pairs",
            "mole_rounds": 3,
            "mole_clue_time": 25,
            "mole_discussion_time": 20,
            "mole_two_moles": False,
            # Signal Grid
            "grid_turn_time": 0,
            # Blitz Quiz
            "blitz_rounds": 6,
            "blitz_time": 18,
        }
        valid_gid = game_id if game_id in GAME_REGISTRY else "ink_rush"
        self.game_id = valid_gid
        self.game: GamePlugin = GAME_REGISTRY[valid_gid](self)
        self.created_at = time.monotonic()
        self.empty_since: Optional[float] = None
        self._grace_tasks: Dict[str, asyncio.Task] = {}

    def connected_players(self) -> List[Player]:
        return [p for p in self.players.values() if p.connected and not p.is_audience]

    def audience_players(self) -> List[Player]:
        return [p for p in self.players.values() if p.connected and p.is_audience]

    def connected_humans(self) -> List[Player]:
        return [p for p in self.players.values() if p.connected and not p.is_bot]

    def record_match_results(self, rankings: List[Dict[str, Any]]) -> None:
        if not rankings:
            return
        top_score = rankings[0].get("score", 0)
        for entry in rankings:
            p = self.players.get(entry.get("id", ""))
            if p and not p.is_audience:
                p.night_score += p.score
                if top_score > 0 and p.score == top_score:
                    p.night_wins += 1

    def bot_players(self) -> List[Player]:
        return [p for p in self.players.values() if p.is_bot]

    def find_by_token(self, token: str) -> Optional[Player]:
        if not token:
            return None
        for p in self.players.values():
            if not p.is_bot and p.token == token:
                return p
        return None

    def _tv_viewer(self) -> Player:
        return Player(id="__tv__", token="", name="TV", avatar="owl", color="#6366f1")

    async def send_to(self, player_id: str, data: Dict[str, Any]) -> None:
        player = self.players.get(player_id)
        if player and not player.is_bot and player.connected and player.ws and not player.ws.closed:
            await player.ws.send_json(data)

    async def broadcast(self, data: Dict[str, Any]) -> None:
        targets = [
            p.ws for p in self.players.values()
            if not p.is_bot and p.connected and p.ws and not p.ws.closed
        ]
        targets.extend(ws for ws in self.spectators.values() if not ws.closed)
        if targets:
            await asyncio.gather(*(ws.send_json(data) for ws in targets), return_exceptions=True)

    async def broadcast_except(self, skip_player_id: str, data: Dict[str, Any]) -> None:
        targets = [
            p.ws for p in self.players.values()
            if p.id != skip_player_id and not p.is_bot and p.connected and p.ws and not p.ws.closed
        ]
        targets.extend(ws for ws in self.spectators.values() if not ws.closed)
        if targets:
            await asyncio.gather(*(ws.send_json(data) for ws in targets), return_exceptions=True)

    async def broadcast_state(self) -> None:
        players_payload = [p.to_public() for p in self.players.values()]
        tasks = []
        for p in self.players.values():
            if not p.is_bot and p.connected and p.ws and not p.ws.closed:
                payload = {
                    "type": "room_state",
                    "roomCode": self.code,
                    "youId": p.id,
                    "isSpectator": False,
                    "isAudience": p.is_audience,
                    "paused": self.paused,
                    "gameId": self.game_id,
                    "players": players_payload,
                    "spectatorCount": len(self.spectators),
                    "settings": self.settings,
                    "packCatalog": get_pack_catalog(),
                    "oddCategories": get_thats_odd_categories(),
                    "game": self.game.get_public_state(p),
                }
                tasks.append(p.ws.send_json(payload))
        if self.spectators:
            tv_viewer = self._tv_viewer()
            tv_game = self.game.get_public_state(tv_viewer)
            for ws in list(self.spectators.values()):
                if not ws.closed:
                    tasks.append(ws.send_json({
                        "type": "room_state",
                        "roomCode": self.code,
                        "youId": "__tv__",
                        "isSpectator": True,
                        "isAudience": False,
                        "paused": self.paused,
                        "gameId": self.game_id,
                        "players": players_payload,
                        "spectatorCount": len(self.spectators),
                        "settings": self.settings,
                        "packCatalog": get_pack_catalog(),
                        "oddCategories": get_thats_odd_categories(),
                        "game": tv_game,
                    }))
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    def _ensure_host(self) -> Optional[Player]:
        # Once a human host exists in the room (even if briefly reconnecting), nobody else can take host.
        existing_hosts = [p for p in self.players.values() if p.is_host and not p.is_bot and not p.is_audience]
        if existing_hosts:
            primary = existing_hosts[0]
            for p in existing_hosts[1:]:
                p.is_host = False
            return primary
        humans = [p for p in self.connected_humans() if not p.is_audience]
        if humans:
            humans[0].is_host = True
            return humans[0]
        return None

    async def join_spectator(self, ws: WebSocketConnection) -> str:
        self.empty_since = None
        spec_id = f"tv_{secrets.token_hex(4)}"
        self.spectators[spec_id] = ws
        await ws.send_json({
            "type": "session_joined",
            "roomCode": self.code,
            "gameId": self.game_id,
            "playerId": "__tv__",
            "playerToken": "",
            "isSpectator": True,
            "reconnected": False,
        })
        await self.broadcast_state()
        if hasattr(self.game, "on_spectator_join"):
            await self.game.on_spectator_join(ws)
        return spec_id

    async def disconnect_spectator(self, spec_id: str) -> None:
        self.spectators.pop(spec_id, None)
        if not self.connected_humans() and not self.spectators:
            self.empty_since = time.monotonic()
        await self.broadcast_state()

    async def join_player(
        self,
        ws: WebSocketConnection,
        name: str,
        avatar: str,
        token: str,
        audience: bool = False,
    ) -> Player:
        self.empty_since = None
        clean_name = " ".join(name.strip().split())[:18] or f"Guest{random.randint(10, 99)}"
        clean_avatar = avatar if avatar in AVATAR_CHOICES else random.choice(AVATAR_CHOICES)

        existing = self.find_by_token(token)
        if existing:
            task = self._grace_tasks.pop(existing.id, None)
            if task and not task.done():
                task.cancel()

            old_ws = existing.ws
            existing.ws = ws
            existing.connected = True
            existing.disconnected_at = None
            existing.name = clean_name
            existing.avatar = clean_avatar
            if old_ws and old_ws is not ws and not old_ws.closed:
                await old_ws.close(1000, "Replaced by new session")

            self._ensure_host()
            await ws.send_json({
                "type": "session_joined",
                "roomCode": self.code,
                "gameId": self.game_id,
                "playerId": existing.id,
                "playerToken": existing.token,
                "isSpectator": False,
                "isAudience": existing.is_audience,
                "reconnected": True,
            })
            await self.broadcast({
                "type": "system_notice",
                "message": f"🔄 {existing.name} joined back into the room!",
                "tone": "join",
            })
            await self.game.on_player_join(existing, is_reconnect=True)
            await self.broadcast_state()
            return existing

        player_id = f"p_{secrets.token_hex(4)}"
        player_token = secrets.token_urlsafe(16)
        is_first = (not audience) and (not any(p.is_host and not p.is_bot and not p.is_audience for p in self.players.values()))
        player = Player(
            id=player_id,
            token=player_token,
            name=clean_name,
            avatar=clean_avatar,
            color=COLOR_CHOICES[len(self.players) % len(COLOR_CHOICES)],
            ws=ws,
            is_host=is_first,
            is_bot=False,
            is_audience=audience,
            connected=True,
        )
        self.players[player.id] = player

        if not audience and hasattr(self.game, "turn_queue") and self.game.phase in ("choosing", "drawing", "turn_end"):
            if player.id not in self.game.turn_queue and player.id != getattr(self.game, "drawer_id", None):
                self.game.turn_queue.append(player.id)

        await ws.send_json({
            "type": "session_joined",
            "roomCode": self.code,
            "gameId": self.game_id,
            "playerId": player.id,
            "playerToken": player.token,
            "isSpectator": False,
            "isAudience": audience,
            "reconnected": False,
        })
        await self.broadcast({
            "type": "system_notice",
            "message": f"{player.name} joined {'the Audience 🍿' if audience else 'the gathering!'}",
            "tone": "join",
        })
        await self.game.on_player_join(player, is_reconnect=False)
        await self.broadcast_state()
        return player

    async def disconnect_player(self, player: Player, ws: WebSocketConnection) -> None:
        if player.ws is not ws:
            return
        player.connected = False
        player.disconnected_at = time.monotonic()

        if not self.connected_humans() and not self.spectators:
            self.empty_since = time.monotonic()

        await self.broadcast({
            "type": "system_notice",
            "message": f"📡 {player.name} disconnected (holding seat...)",
            "tone": "leave",
        })
        await self.broadcast_state()

        old_task = self._grace_tasks.pop(player.id, None)
        if old_task and not old_task.done():
            old_task.cancel()
        self._grace_tasks[player.id] = asyncio.create_task(self._handle_disconnect_grace(player.id))

    async def _handle_disconnect_grace(self, player_id: str) -> None:
        try:
            await asyncio.sleep(DRAWER_GRACE_SECONDS)
            player = self.players.get(player_id)
            if not player or player.connected:
                return
            await self.game.on_player_leave(player)

            await asyncio.sleep(PLAYER_RETAIN_SECONDS)
            player = self.players.get(player_id)
            if player and not player.connected:
                was_host = player.is_host
                self.players.pop(player_id, None)
                await self.broadcast({
                    "type": "system_notice",
                    "message": f"{player.name} left the room.",
                    "tone": "leave",
                })
                if was_host:
                    new_host = self._ensure_host()
                    if new_host:
                        await self.broadcast({
                            "type": "system_notice",
                            "message": f"👑 {new_host.name} is now the room host.",
                            "tone": "info",
                        })
                await self.broadcast_state()
        except asyncio.CancelledError:
            return

    async def remove_player_immediately(
        self,
        player: Player,
        reason: str = "Removed",
        notify_kicked: bool = True,
    ) -> None:
        task = self._grace_tasks.pop(player.id, None)
        if task and not task.done():
            task.cancel()
        was_host = player.is_host
        self.players.pop(player.id, None)
        if player.ws and not player.ws.closed:
            if notify_kicked:
                await player.ws.send_json({"type": "kicked", "reason": reason})
            await player.ws.close(1000, reason)
        if was_host:
            new_host = self._ensure_host()
            if new_host:
                await self.broadcast({
                    "type": "system_notice",
                    "message": f"👑 {new_host.name} is now the room host.",
                    "tone": "info",
                })
        if not self.connected_humans() and not self.spectators:
            self.empty_since = time.monotonic()
        await self.game.on_player_leave(player)
        await self.broadcast_state()

    async def handle_room_message(self, player: Player, msg_type: str, payload: Dict[str, Any]) -> None:
        if msg_type == "add_bot":
            if not player.is_host or self.game.phase != "lobby":
                return
            existing_bots = self.bot_players()
            if len(existing_bots) >= len(BOT_PROFILES):
                return
            used_names = {p.name for p in self.players.values()}
            for bot_name, bot_av in BOT_PROFILES:
                if bot_name not in used_names:
                    bot_id = f"bot_{secrets.token_hex(3)}"
                    bot = Player(
                        id=bot_id,
                        token="",
                        name=bot_name,
                        avatar=bot_av,
                        color=COLOR_CHOICES[len(self.players) % len(COLOR_CHOICES)],
                        ws=None,
                        is_host=False,
                        is_bot=True,
                        connected=True,
                    )
                    self.players[bot.id] = bot
                    if hasattr(self.game, "_sync_lobby_teams"):
                        self.game._sync_lobby_teams()
                    await self.broadcast({
                        "type": "system_notice",
                        "message": f"🤖 {bot.name} joined for practice!",
                        "tone": "join",
                    })
                    await self.broadcast_state()
                    break
            return

        if msg_type == "remove_bots":
            if not player.is_host or self.game.phase != "lobby":
                return
            for bot in list(self.bot_players()):
                self.players.pop(bot.id, None)
            if hasattr(self.game, "_sync_lobby_teams"):
                self.game._sync_lobby_teams()
            await self.broadcast_state()
            return

        if msg_type == "update_settings":
            if not player.is_host or self.game.phase != "lobby":
                return
            rounds = max(1, min(10, int(payload.get("rounds", self.settings["rounds"]))))
            draw_time = max(20, min(180, int(payload.get("draw_time", self.settings["draw_time"]))))
            word_choices = max(2, min(5, int(payload.get("word_choices", self.settings["word_choices"]))))
            max_hints = max(0, min(4, int(payload.get("max_hints", self.settings["max_hints"]))))
            packs = payload.get("packs", self.settings["packs"])
            if not isinstance(packs, list):
                packs = self.settings["packs"]

            raw_custom = payload.get("custom_words", self.settings["custom_words"])
            if isinstance(raw_custom, str):
                custom_words = [w.strip() for w in raw_custom.split(",") if w.strip()]
            elif isinstance(raw_custom, list):
                custom_words = [str(w).strip() for w in raw_custom if str(w).strip()]
            else:
                custom_words = self.settings["custom_words"]

            odd_rounds = max(1, min(10, int(payload.get("odd_rounds", self.settings["odd_rounds"]))))
            odd_answer_time = max(20, min(90, int(payload.get("odd_answer_time", self.settings["odd_answer_time"]))))
            odd_categories = payload.get("odd_categories", self.settings["odd_categories"])
            if not isinstance(odd_categories, list):
                odd_categories = self.settings["odd_categories"]

            raw_odd_prompts = payload.get("odd_custom_prompts", self.settings["odd_custom_prompts"])
            if isinstance(raw_odd_prompts, str):
                odd_prompts = [p.strip() for p in raw_odd_prompts.replace("|", "\n").splitlines() if p.strip()]
            elif isinstance(raw_odd_prompts, list):
                odd_prompts = [str(p).strip() for p in raw_odd_prompts if str(p).strip()]
            else:
                odd_prompts = self.settings["odd_custom_prompts"]

            mole_mode = str(payload.get("mole_mode", self.settings["mole_mode"]))
            if mole_mode not in ("pairs", "blank"):
                mole_mode = "pairs"
            mole_rounds = max(1, min(8, int(payload.get("mole_rounds", self.settings["mole_rounds"]))))
            mole_clue_time = max(15, min(60, int(payload.get("mole_clue_time", self.settings["mole_clue_time"]))))
            mole_disc_time = max(0, min(60, int(payload.get("mole_discussion_time", self.settings["mole_discussion_time"]))))
            grid_turn_time = max(0, min(120, int(payload.get("grid_turn_time", self.settings["grid_turn_time"]))))
            ink_mode = str(payload.get("ink_mode", self.settings["ink_mode"]))
            if ink_mode not in ("classic", "knockoff", "relay"):
                ink_mode = "classic"
            blitz_rounds = max(1, min(15, int(payload.get("blitz_rounds", self.settings["blitz_rounds"]))))
            blitz_time = max(10, min(40, int(payload.get("blitz_time", self.settings["blitz_time"]))))

            self.settings.update({
                "safe_mode": bool(payload.get("safe_mode", self.settings["safe_mode"])),
                "rounds": rounds,
                "draw_time": draw_time,
                "word_choices": word_choices,
                "max_hints": max_hints,
                "packs": [str(p) for p in packs],
                "custom_words": custom_words[:1500],
                "custom_only": bool(payload.get("custom_only", self.settings["custom_only"])),
                "ink_vanishing": bool(payload.get("ink_vanishing", self.settings["ink_vanishing"])),
                "ink_panic": bool(payload.get("ink_panic", self.settings["ink_panic"])),
                "ink_mode": ink_mode,
                "odd_rounds": odd_rounds,
                "odd_answer_time": odd_answer_time,
                "odd_categories": [str(c) for c in odd_categories],
                "odd_custom_prompts": odd_prompts[:60],
                "odd_custom_only": bool(payload.get("odd_custom_only", self.settings["odd_custom_only"])),
                "mole_mode": mole_mode,
                "mole_rounds": mole_rounds,
                "mole_clue_time": mole_clue_time,
                "mole_discussion_time": mole_disc_time,
                "mole_two_moles": bool(payload.get("mole_two_moles", self.settings["mole_two_moles"])),
                "grid_turn_time": grid_turn_time,
                "blitz_rounds": blitz_rounds,
                "blitz_time": blitz_time,
            })
            await self.broadcast_state()
            return

        if msg_type == "load_custom_1000":
            if not player.is_host or self.game.phase != "lobby":
                return
            merged = list(self.settings.get("custom_words", []))
            seen = {w.strip().lower() for w in merged}
            for w in CUSTOM_1000_WORDS:
                if w.lower() not in seen:
                    seen.add(w.lower())
                    merged.append(w)
            self.settings["custom_words"] = merged[:1500]
            await self.broadcast({
                "type": "system_notice",
                "message": f"📚 Loaded {len(self.settings['custom_words'])} custom Sketch Roulette words!",
                "tone": "info",
            })
            await self.broadcast_state()
            return

        if msg_type == "toggle_pause":
            if player.is_host and self.game.toggle_pause():
                await self.broadcast({
                    "type": "system_notice",
                    "message": f"⏸️ {player.name} paused the clock." if self.paused else f"▶️ {player.name} resumed the clock!",
                    "tone": "info",
                })
                await self.broadcast_state()
            return

        if msg_type == "extend_timer":
            if player.is_host and self.game.extend_timer(15):
                await self.broadcast({
                    "type": "system_notice",
                    "message": f"⏱️ {player.name} added +15s to the clock!",
                    "tone": "info",
                })
                await self.broadcast({"type": "timer_tick", "timeLeft": self.game._time_left()})
            return

        if msg_type == "start_game":
            if player.is_host and self.game.phase in ("lobby", "podium"):
                self.paused = False
                await self.game.start()
            return

        if msg_type == "transfer_host":
            if not player.is_host:
                return
            target_id = str(payload.get("targetId", ""))
            target = self.players.get(target_id)
            if target and target.id != player.id and target.connected and not target.is_bot:
                for p in self.players.values():
                    p.is_host = (p.id == target.id)
                await self.broadcast({
                    "type": "system_notice",
                    "message": f"👑 {player.name} transferred host controls to {target.name}!",
                    "tone": "info",
                })
                await self.broadcast_state()
            return

        if msg_type == "leave_room":
            await self.broadcast({
                "type": "system_notice",
                "message": f"👋 {player.name} left the room.",
                "tone": "leave",
            })
            await self.remove_player_immediately(player, "Left room", notify_kicked=False)
            return

        if msg_type == "kick_player":
            if not player.is_host:
                return
            target_id = str(payload.get("targetId", ""))
            target = self.players.get(target_id)
            if target and target.id != player.id:
                await self.broadcast({
                    "type": "system_notice",
                    "message": f"{target.name} was removed by the host.",
                    "tone": "warn",
                })
                await self.remove_player_immediately(target, "Removed by host")
            return

        await self.game.handle_message(player, msg_type, payload)

    async def cleanup(self) -> None:
        for task in self._grace_tasks.values():
            if not task.done():
                task.cancel()
        self._grace_tasks.clear()
        await self.game.cleanup()


class RoomManager:
    """Tracks all active rooms and sweeps stale empty rooms."""

    def __init__(self) -> None:
        self.rooms: Dict[str, Room] = {}

    def generate_code(self) -> str:
        for _ in range(50):
            code = "".join(random.choice(ROOM_ALPHABET) for _ in range(4))
            if code not in self.rooms:
                return code
        return "".join(random.choice(ROOM_ALPHABET) for _ in range(6))

    def create_room(self, game_id: str = "ink_rush") -> Room:
        code = self.generate_code()
        room = Room(code=code, game_id=game_id)
        self.rooms[code] = room
        return room

    def get_room(self, code: str) -> Optional[Room]:
        return self.rooms.get(code.strip().upper())

    async def sweep_loop(self) -> None:
        while True:
            await asyncio.sleep(60)
            now = time.monotonic()
            stale_codes = [
                code for code, room in self.rooms.items()
                if room.empty_since is not None and now - room.empty_since > 300
            ]
            for code in stale_codes:
                room = self.rooms.pop(code, None)
                if room:
                    await room.cleanup()
