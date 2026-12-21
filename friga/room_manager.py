"""Room lifecycle, player sessions, TV spectators, and host locking for Friga Games."""

import asyncio
import json
import math
import random
import secrets
import time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

from friga.games import GAME_REGISTRY, GamePlugin
from friga.games.base import clean_user_text
from friga.words import THATS_ODD_CATEGORIES, WORD_PACKS, filter_family_text, get_pack_catalog, get_thats_odd_categories
from friga.ws import WebSocketConnection, build_text_frame

AUDIENCE_ALLOWED_MSG_TYPES = {
    "guess_chat",
    "reaction",
    "knockoff_vote",
    "relay_vote",
    "odd_vote",
    "odd_done_voting",
    "leave_room",
}
PAUSED_ALLOWED_MSG_TYPES = {
    "guess_chat",
    "reaction",
    "leave_room",
    "transfer_host",
    "kick_player",
    "toggle_pause",
    "extend_timer",
    "host_next_phase",
    "play_again",
}


def _safe_int(val: Any, default: int, lo: int, hi: int) -> int:
    if isinstance(val, bool):
        return default
    try:
        num = float(val)
        if not math.isfinite(num):
            return default
        return max(lo, min(hi, int(num)))
    except (TypeError, ValueError, OverflowError):
        return default


def _strict_bool(val: Any, default: bool) -> bool:
    return val if isinstance(val, bool) else default

ROOM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
PERSONA_PAIRS = [
    ("PotatoKing", "potato_king"),
    ("NoobMaster", "noob_master"),
    ("ChickenNugget", "chicken_nugget"),
    ("SleepyPanda", "sleepy_panda"),
    ("WiFiThief", "wifi_thief"),
    ("LadooLegend", "ladoo_legend"),
    ("BrainLag", "brain_lag"),
    ("NoodleNinja", "noodle_ninja"),
    ("BiryaniBandit", "biryani_bandit"),
    ("ConfusedUncle", "confused_uncle"),
    ("DramaLlama", "drama_llama"),
    ("PaniPuriBoss", "pani_puri_boss"),
    ("KeyboardMonkey", "keyboard_monkey"),
    ("LazyBuffalo", "lazy_buffalo"),
    ("GobarGenius", "gobar_genius"),
    ("PookieMonster", "pookie_monster"),
    ("MangoCriminal", "mango_criminal"),
    ("SamosaSamurai", "samosa_samurai"),
    ("WalkingDisaster", "walking_disaster"),
    ("QuantumChai", "quantum_chai"),
    ("InvisibleDonkey", "invisible_donkey"),
    ("AngryCoconut", "angry_coconut"),
    ("CertifiedNoob", "certified_noob"),
    ("ProfessionalLoser", "professional_loser"),
    ("ExpiredMagician", "expired_magician"),
]
CREATIVE_NAMES = [name for name, _ in PERSONA_PAIRS]
AVATAR_CHOICES = [av for _, av in PERSONA_PAIRS]
LEGACY_AVATAR_CHOICES = [
    "fox", "panda", "frog", "octo",
    "lion", "dino", "bunny", "owl",
    "cat", "penguin", "dragon", "ghostie",
]
VALID_AVATARS = set(AVATAR_CHOICES) | set(LEGACY_AVATAR_CHOICES)
NAME_TO_AVATAR = {name.lower(): av for name, av in PERSONA_PAIRS}
AVATAR_TO_NAME = {av: name for name, av in PERSONA_PAIRS}
COLOR_CHOICES = [
    "#f43f5e", "#ec4899", "#a855f7", "#6366f1",
    "#3b82f6", "#06b6d4", "#10b981", "#f59e0b",
]
DRAWER_GRACE_SECONDS = 6.0
HOST_RECONNECT_SECONDS = 60.0
EMPTY_ROOM_SECONDS = 30.0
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
    is_audience: bool = False
    connected: bool = True
    score: float = 0
    guessed: bool = False
    round_points: float = 0
    streak: int = 0
    night_wins: int = 0
    night_score: float = 0
    disconnected_at: Optional[float] = None

    @staticmethod
    def _clean_num(val: float) -> Any:
        r = round(float(val), 1)
        return int(r) if r.is_integer() else r

    def to_public(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "avatar": self.avatar,
            "color": self.color,
            "isHost": self.is_host,
            "isAudience": self.is_audience,
            "connected": self.connected,
            "score": self._clean_num(self.score),
            "guessed": self.guessed,
            "roundPoints": self._clean_num(self.round_points),
            "streak": self.streak,
            "nightWins": self.night_wins,
            "nightScore": self._clean_num(self.night_score),
        }


class Room:
    """A single Friga room hosting one dedicated party game."""

    def __init__(self, code: str, game_id: str = "ink_rush", manager: Optional["RoomManager"] = None) -> None:
        self.code = code
        self.manager = manager
        self.players: Dict[str, Player] = {}
        self.spectators: Dict[str, WebSocketConnection] = {}
        self.paused: bool = False
        self.settings: Dict[str, Any] = {
            "safe_mode": False,
            # Sketch Roulette
            "rounds": 3,
            "draw_time": 90,
            "word_choices": 3,
            "max_hints": 2,
            "packs": list(WORD_PACKS.keys()),
            "ink_panic": False,
            "ink_mode": "classic",
            # That's Odd
            "odd_mode": "ai",
            "odd_rounds": 5,
            "odd_answer_time": 40,
            "odd_categories": ["everyday", "food_cravings", "travel_places", "pop_media", "wild_hypotheticals"],
            # House of Decoy (Classic Bank only; roles scale automatically from player count)
            "mole_rounds": 3,
            "mole_clue_time": 25,
            "mole_discussion_time": 25,
            # Blind Matrix
            "grid_turn_time": 0,
            # Blitz Gambit
            "blitz_rounds": 6,
            "blitz_time": 18,
        }
        valid_gid = game_id if game_id in GAME_REGISTRY else "ink_rush"
        self.game_id = valid_gid
        self.game: GamePlugin = GAME_REGISTRY[valid_gid](self)
        self.created_at = time.monotonic()
        self.empty_since: Optional[float] = None
        self.empty_grace_seconds: float = EMPTY_ROOM_SECONDS
        self._empty_deadline: Optional[float] = None
        self._empty_task: Optional[asyncio.Task] = None
        self.host_grace_seconds: float = HOST_RECONNECT_SECONDS
        self.host_disconnect_deadline: Optional[float] = None
        self._grace_tasks: Dict[str, asyncio.Task] = {}

    def get_host_grace_left(self) -> int:
        if self.host_disconnect_deadline is None:
            return int(self.host_grace_seconds)
        return max(0, int(math.ceil(self.host_disconnect_deadline - time.monotonic())))

    def get_empty_grace_left(self) -> Optional[int]:
        if self._empty_deadline is None:
            return None
        return max(0, int(math.ceil(self._empty_deadline - time.monotonic())))

    def _cancel_empty_close(self) -> None:
        self.empty_since = None
        self._empty_deadline = None
        cur = asyncio.current_task()
        if self._empty_task and not self._empty_task.done() and self._empty_task is not cur:
            self._empty_task.cancel()
        self._empty_task = None

    def _schedule_empty_close(self) -> None:
        if self.connected_humans() or self.spectators:
            return
        if self._empty_task and not self._empty_task.done():
            return
        now = time.monotonic()
        self.empty_since = now
        self._empty_deadline = now + self.empty_grace_seconds
        self._empty_task = asyncio.create_task(self._handle_empty_close())

    async def _handle_empty_close(self) -> None:
        try:
            await asyncio.sleep(self.empty_grace_seconds)
            if not self.connected_humans() and not self.spectators:
                await self.close_room(
                    f"Everyone left the room — closed after {int(self.empty_grace_seconds)}s."
                )
        except asyncio.CancelledError:
            return

    def connected_players(self) -> List[Player]:
        return [p for p in self.players.values() if p.connected and not p.is_audience]

    def audience_players(self) -> List[Player]:
        return [p for p in self.players.values() if p.connected and p.is_audience]

    def connected_humans(self) -> List[Player]:
        return [p for p in self.players.values() if p.connected]

    def record_match_results(
        self,
        rankings: List[Dict[str, Any]],
        winner_ids: Optional[set] = None,
        count_night_wins: bool = True,
    ) -> None:
        if not rankings:
            return
        top_score = rankings[0].get("score", 0)
        top_scorers = [r for r in rankings if r.get("score", 0) == top_score]
        all_way_tie = len(rankings) >= 2 and len(top_scorers) == len(rankings)
        for entry in rankings:
            pid = entry.get("id", "")
            p = self.players.get(pid)
            if p and not p.is_audience:
                p.night_score += p.score
                if not count_night_wins or top_score <= 0:
                    continue
                if winner_ids is not None:
                    if pid in winner_ids:
                        p.night_wins += 1
                elif not all_way_tie and p.score == top_score:
                    p.night_wins += 1

    def find_by_token(self, token: str) -> Optional[Player]:
        if not isinstance(token, str) or not token:
            return None
        tok_bytes = token.encode("utf-8", errors="ignore")
        for p in self.players.values():
            p_bytes = p.token.encode("utf-8", errors="ignore")
            if len(p_bytes) == len(tok_bytes) and secrets.compare_digest(p_bytes, tok_bytes):
                return p
        return None

    def _tv_viewer(self) -> Player:
        return Player(id="__tv__", token="", name="TV", avatar="owl", color="#6366f1")

    async def send_to(self, player_id: str, data: Dict[str, Any]) -> None:
        player = self.players.get(player_id)
        if player and player.connected and player.ws and not player.ws.closed:
            await player.ws.send_json(data)

    async def broadcast(self, data: Dict[str, Any]) -> None:
        targets = [
            p.ws for p in self.players.values()
            if p.connected and p.ws and not p.ws.closed
        ]
        targets.extend(ws for ws in self.spectators.values() if not ws.closed)
        if targets:
            raw_frame = build_text_frame(json.dumps(data, separators=(",", ":")))
            await asyncio.gather(*(ws.send_raw(raw_frame) for ws in targets), return_exceptions=True)

    async def broadcast_except(self, skip_player_id: str, data: Dict[str, Any]) -> None:
        targets = [
            p.ws for p in self.players.values()
            if p.id != skip_player_id and p.connected and p.ws and not p.ws.closed
        ]
        targets.extend(ws for ws in self.spectators.values() if not ws.closed)
        if targets:
            raw_frame = build_text_frame(json.dumps(data, separators=(",", ":")))
            await asyncio.gather(*(ws.send_raw(raw_frame) for ws in targets), return_exceptions=True)

    async def broadcast_state(self) -> None:
        players_payload = [p.to_public() for p in self.players.values()]
        host_grace_left = (
            max(0, int(math.ceil(self.host_disconnect_deadline - time.monotonic())))
            if self.host_disconnect_deadline is not None
            else 0
        )
        audience_count = sum(1 for p in self.players.values() if p.connected and p.is_audience)
        tasks = []
        for p in self.players.values():
            if p.connected and p.ws and not p.ws.closed:
                payload = {
                    "type": "room_state",
                    "roomCode": self.code,
                    "youId": p.id,
                    "isSpectator": False,
                    "isAudience": p.is_audience,
                    "paused": self.paused,
                    "hostGraceLeft": host_grace_left,
                    "audienceCount": audience_count,
                    "gameId": self.game_id,
                    "players": players_payload,
                    "spectatorCount": len(self.spectators),
                    "settings": self.settings,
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
                        "hostGraceLeft": host_grace_left,
                        "audienceCount": audience_count,
                        "gameId": self.game_id,
                        "players": players_payload,
                        "spectatorCount": len(self.spectators),
                        "settings": self.settings,
                        "game": tv_game,
                    }))
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    def _ensure_host(self) -> Optional[Player]:
        # Once a human host exists in the room (even if briefly reconnecting), nobody else can take host.
        existing_hosts = [p for p in self.players.values() if p.is_host and not p.is_audience]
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
        self._cancel_empty_close()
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
            "packCatalog": get_pack_catalog(),
            "oddCategories": get_thats_odd_categories(),
        })
        await self.broadcast_state()
        if hasattr(self.game, "on_spectator_join"):
            await self.game.on_spectator_join(ws)
        return spec_id

    async def disconnect_spectator(self, spec_id: str) -> None:
        self.spectators.pop(spec_id, None)
        if not self.connected_humans() and not self.spectators:
            self._schedule_empty_close()
        await self.broadcast_state()

    def _pick_unique_persona(
        self,
        raw_name: str = "",
        preferred_avatar: str = "",
        allow_avatar_override: bool = False,
        exclude_id: Optional[str] = None,
    ) -> tuple[str, str]:
        """Assign an unused random persona (name + aligned mascot) while honoring explicit picks."""
        used_names = {
            p.name.strip().lower()
            for pid, p in self.players.items()
            if pid != exclude_id and p.name
        }
        used_avatars = {
            p.avatar
            for pid, p in self.players.items()
            if pid != exclude_id and p.avatar
        }
        valid_pref = preferred_avatar if preferred_avatar in VALID_AVATARS else ""

        if raw_name:
            if allow_avatar_override or not valid_pref:
                matched_av = NAME_TO_AVATAR.get(raw_name.strip().lower())
                if matched_av:
                    return raw_name, matched_av
            if valid_pref:
                return raw_name, valid_pref
            unused_av = [av for av in AVATAR_CHOICES if av not in used_avatars]
            return raw_name, random.choice(unused_av or AVATAR_CHOICES)

        paired_name = AVATAR_TO_NAME.get(valid_pref)
        if paired_name and paired_name.lower() not in used_names:
            if not allow_avatar_override or valid_pref not in used_avatars:
                return paired_name, valid_pref

        if valid_pref and not allow_avatar_override:
            avail_names = [n for n in CREATIVE_NAMES if n.lower() not in used_names]
            picked_name = random.choice(avail_names) if avail_names else self._pick_unique_name(exclude_id=exclude_id)
            return picked_name, valid_pref

        unused_pairs = [
            (n, av) for n, av in PERSONA_PAIRS
            if n.lower() not in used_names and av not in used_avatars
        ]
        if unused_pairs:
            return random.choice(unused_pairs)
        avail_names = [n for n in CREATIVE_NAMES if n.lower() not in used_names]
        if avail_names:
            n = random.choice(avail_names)
            return n, NAME_TO_AVATAR.get(n.lower(), random.choice(AVATAR_CHOICES))
        idx = len(self.players) + 1
        while f"player{idx}" in used_names:
            idx += 1
        unused_av = [av for av in AVATAR_CHOICES if av not in used_avatars]
        return f"Player{idx}", random.choice(unused_av or AVATAR_CHOICES)

    def _pick_unique_name(self, exclude_id: Optional[str] = None) -> str:
        """Pick an unused random creative one-word name for blank player joins."""
        used = {
            p.name.strip().lower()
            for pid, p in self.players.items()
            if pid != exclude_id and p.name
        }
        available = [n for n in CREATIVE_NAMES if n.lower() not in used]
        if available:
            return random.choice(available)
        idx = len(self.players) + 1
        while f"player{idx}" in used:
            idx += 1
        return f"Player{idx}"

    async def join_player(
        self,
        ws: WebSocketConnection,
        name: str,
        avatar: str,
        token: str,
        audience: bool = False,
        auto_avatar: bool = False,
    ) -> Player:
        self._cancel_empty_close()
        raw_clean = clean_user_text(name, max_len=18)
        if raw_clean:
            raw_clean = filter_family_text(raw_clean, bool(self.settings.get("safe_mode", False)))
        is_auto = auto_avatar or (avatar == "auto")
        valid_avatar = avatar if avatar in VALID_AVATARS else ""
        game_label = getattr(self.game, "display_name", "") or "FrigaGames"

        existing = self.find_by_token(token)
        if existing:
            clean_name = raw_clean or existing.name or self._pick_unique_name(exclude_id=existing.id)
            if valid_avatar and not is_auto:
                clean_avatar = valid_avatar
            else:
                clean_avatar = existing.avatar if existing.avatar in VALID_AVATARS else random.choice(AVATAR_CHOICES)
            task = self._grace_tasks.pop(existing.id, None)
            if task and not task.done():
                task.cancel()
            if existing.is_host:
                self.host_disconnect_deadline = None

            old_ws = existing.ws
            existing.ws = ws
            existing.connected = True
            existing.disconnected_at = None
            existing.name = clean_name
            existing.avatar = clean_avatar
            if old_ws and old_ws is not ws and not old_ws.closed:
                try:
                    await asyncio.wait_for(old_ws.close(1000, "Replaced by new session"), timeout=1.0)
                except Exception:
                    pass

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
                "packCatalog": get_pack_catalog(),
                "oddCategories": get_thats_odd_categories(),
            })
            await self.broadcast({
                "type": "system_notice",
                "message": f"🔄 {existing.name} joined back into {game_label} via {self.code}!",
                "tone": "join",
            })
            await self.game.on_player_join(existing, is_reconnect=True)
            await self.broadcast_state()
            return existing

        clean_name, clean_avatar = self._pick_unique_persona(
            raw_name=raw_clean,
            preferred_avatar=valid_avatar,
            allow_avatar_override=is_auto,
        )
        player_id = f"p_{secrets.token_hex(4)}"
        player_token = secrets.token_urlsafe(16)
        is_first = (not audience) and (not any(p.is_host and not p.is_audience for p in self.players.values()))
        player = Player(
            id=player_id,
            token=player_token,
            name=clean_name,
            avatar=clean_avatar,
            color=COLOR_CHOICES[len(self.players) % len(COLOR_CHOICES)],
            ws=ws,
            is_host=is_first,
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
            "packCatalog": get_pack_catalog(),
            "oddCategories": get_thats_odd_categories(),
        })
        await self.broadcast({
            "type": "system_notice",
            "message": f"{player.name} joined {game_label}{' Crowd' if audience else ''} via {self.code}",
            "tone": "join",
        })
        await self.game.on_player_join(player, is_reconnect=False)
        await self.broadcast_state()
        return player

    async def _reconcile_audience_modes(self) -> None:
        if (
            self.game.phase == "lobby"
            and self.settings.get("ink_mode") == "knockoff"
            and not self.audience_players()
        ):
            self.settings["ink_mode"] = "classic"
            await self.broadcast({
                "type": "system_notice",
                "message": "No Crowd/Audience members left — Sketch Roulette reverted to Classic mode.",
                "tone": "info",
            })

    async def disconnect_player(self, player: Player, ws: WebSocketConnection) -> None:
        if player.ws is not ws:
            return
        player.connected = False
        player.disconnected_at = time.monotonic()

        if not self.connected_humans() and not self.spectators:
            self._schedule_empty_close()

        wait_sec = int(self.host_grace_seconds)
        if player.is_host:
            self.host_disconnect_deadline = time.monotonic() + self.host_grace_seconds
        msg = (
            f"👑 Host {player.name} disconnected — game ends in {wait_sec}s if they don't return!"
            if player.is_host
            else f"📡 {player.name} disconnected (holding seat...)"
        )
        await self.broadcast({
            "type": "system_notice",
            "message": msg,
            "tone": "leave",
        })
        await self._reconcile_audience_modes()
        await self.broadcast_state()

        old_task = self._grace_tasks.pop(player.id, None)
        if old_task and not old_task.done():
            old_task.cancel()
        self._grace_tasks[player.id] = asyncio.create_task(self._handle_disconnect_grace(player.id))

    async def close_room(self, reason: str) -> None:
        if self.manager:
            self.manager.rooms.pop(self.code, None)
        targets = [
            p.ws for p in self.players.values()
            if p.connected and p.ws and not p.ws.closed
        ]
        targets.extend(ws for ws in self.spectators.values() if not ws.closed)
        for ws in targets:
            try:
                await ws.send_json({"type": "kicked", "reason": reason})
                await ws.close(1000, reason[:100])
            except Exception:
                pass
        await self.cleanup()

    async def _handle_disconnect_grace(self, player_id: str) -> None:
        try:
            target_player = self.players.get(player_id)
            is_host = bool(target_player and target_player.is_host)
            if is_host:
                first_wait = min(DRAWER_GRACE_SECONDS, self.host_grace_seconds)
                await asyncio.sleep(first_wait)
                player = self.players.get(player_id)
                if not player or player.connected or not player.is_host:
                    return
                rem = self.host_grace_seconds - first_wait
                if rem > 0.05:
                    await self.game.on_player_leave(player)
                    await asyncio.sleep(rem)
                    player = self.players.get(player_id)
                if player and not player.connected and player.is_host:
                    await self.close_room(
                        f"Host ({player.name}) did not return within {int(self.host_grace_seconds)}s. Round ended and room closed."
                    )
                return

            await asyncio.sleep(DRAWER_GRACE_SECONDS)
            player = self.players.get(player_id)
            if not player or player.connected:
                return
            await self.game.on_player_leave(player)

            await asyncio.sleep(PLAYER_RETAIN_SECONDS)
            player = self.players.get(player_id)
            if player and not player.connected:
                self.players.pop(player_id, None)
                await self.broadcast({
                    "type": "system_notice",
                    "message": f"{player.name} left the room.",
                    "tone": "leave",
                })
                await self.broadcast_state()
        except asyncio.CancelledError:
            return
        finally:
            try:
                cur = asyncio.current_task()
            except RuntimeError:
                cur = None
            if cur and self._grace_tasks.get(player_id) is cur:
                self._grace_tasks.pop(player_id, None)

    async def remove_player_immediately(
        self,
        player: Player,
        reason: str = "Removed",
        notify_kicked: bool = True,
    ) -> None:
        task = self._grace_tasks.pop(player.id, None)
        if task and not task.done() and task is not asyncio.current_task():
            task.cancel()
        was_host = player.is_host
        ws = player.ws
        player.ws = None
        player.connected = False
        self.players.pop(player.id, None)
        if ws and not ws.closed:
            if notify_kicked:
                await ws.send_json({"type": "kicked", "reason": reason})
            await ws.close(1000, reason)
        if was_host:
            new_host = self._ensure_host()
            if new_host:
                await self.broadcast({
                    "type": "system_notice",
                    "message": f"👑 {new_host.name} is now the room host.",
                    "tone": "info",
                })
        if not self.connected_humans() and not self.spectators:
            self._schedule_empty_close()
        await self._reconcile_audience_modes()
        await self.game.on_player_leave(player)
        await self.broadcast_state()

    async def handle_room_message(self, player: Player, msg_type: str, payload: Dict[str, Any]) -> None:
        if msg_type == "update_settings":
            if not player.is_host or self.game.phase != "lobby":
                return
            rounds = _safe_int(payload.get("rounds"), self.settings["rounds"], 1, 10)
            draw_time = _safe_int(payload.get("draw_time"), self.settings["draw_time"], 30, 180)
            word_choices = _safe_int(payload.get("word_choices"), self.settings["word_choices"], 2, 5)
            max_hints = _safe_int(payload.get("max_hints"), self.settings["max_hints"], 0, 4)
            packs = payload.get("packs", self.settings["packs"])
            if not isinstance(packs, list):
                packs = self.settings["packs"]
            valid_packs = [str(p) for p in packs[:25] if isinstance(p, str) and p in WORD_PACKS]
            if not valid_packs:
                valid_packs = list(WORD_PACKS.keys())

            raw_odd_mode = payload.get("odd_mode", self.settings["odd_mode"])
            odd_mode = raw_odd_mode if isinstance(raw_odd_mode, str) and raw_odd_mode in ("ai", "vote") else "ai"
            odd_rounds = _safe_int(payload.get("odd_rounds"), self.settings["odd_rounds"], 1, 10)
            odd_answer_time = _safe_int(payload.get("odd_answer_time"), self.settings["odd_answer_time"], 20, 90)
            odd_categories = payload.get("odd_categories", self.settings["odd_categories"])
            if not isinstance(odd_categories, list):
                odd_categories = self.settings["odd_categories"]
            valid_cats = [str(c) for c in odd_categories[:10] if isinstance(c, str) and c in THATS_ODD_CATEGORIES]
            if not valid_cats:
                valid_cats = list(THATS_ODD_CATEGORIES.keys())

            mole_rounds = _safe_int(payload.get("mole_rounds"), self.settings["mole_rounds"], 1, 8)
            mole_clue_time = _safe_int(payload.get("mole_clue_time"), self.settings["mole_clue_time"], 15, 60)
            mole_disc_time = _safe_int(payload.get("mole_discussion_time"), self.settings["mole_discussion_time"], 0, 60)
            grid_turn_time = _safe_int(payload.get("grid_turn_time"), self.settings["grid_turn_time"], 0, 120)
            raw_mode = payload.get("ink_mode", self.settings["ink_mode"])
            ink_mode = raw_mode if isinstance(raw_mode, str) and raw_mode in ("classic", "knockoff", "relay") else "classic"
            if ink_mode == "knockoff" and not self.audience_players():
                ink_mode = "classic"
            blitz_rounds = _safe_int(payload.get("blitz_rounds"), self.settings["blitz_rounds"], 1, 15)
            blitz_time = _safe_int(payload.get("blitz_time"), self.settings["blitz_time"], 10, 40)

            self.settings.update({
                "safe_mode": _strict_bool(payload.get("safe_mode"), bool(self.settings["safe_mode"])),
                "rounds": rounds,
                "draw_time": draw_time,
                "word_choices": word_choices,
                "max_hints": max_hints,
                "packs": valid_packs,
                "ink_panic": _strict_bool(payload.get("ink_panic"), bool(self.settings["ink_panic"])),
                "ink_mode": ink_mode,
                "odd_mode": odd_mode,
                "odd_rounds": odd_rounds,
                "odd_answer_time": odd_answer_time,
                "odd_categories": valid_cats,
                "mole_rounds": mole_rounds,
                "mole_clue_time": mole_clue_time,
                "mole_discussion_time": mole_disc_time,
                "grid_turn_time": grid_turn_time,
                "blitz_rounds": blitz_rounds,
                "blitz_time": blitz_time,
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
            if target and target.id != player.id and target.connected and not target.is_audience:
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
            if player.is_host:
                ws = player.ws
                if ws is not None:
                    await self.disconnect_player(player, ws)
                if player.ws is ws:
                    player.ws = None
                if ws and not ws.closed:
                    try:
                        await ws.close(1000, "Host left room")
                    except Exception:
                        pass
                return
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

        if player.is_audience and msg_type not in AUDIENCE_ALLOWED_MSG_TYPES:
            return
        if self.paused and self.game.phase not in ("lobby", "podium") and msg_type not in PAUSED_ALLOWED_MSG_TYPES:
            if msg_type != "draw_stroke":
                await self.send_to(player.id, {
                    "type": "system_notice",
                    "message": "⏸️ Game is paused — wait for Host to resume!",
                    "tone": "info",
                })
            return

        await self.game.handle_message(player, msg_type, payload)

    async def cleanup(self) -> None:
        self._cancel_empty_close()
        cur = asyncio.current_task()
        for task in self._grace_tasks.values():
            if not task.done() and task is not cur:
                task.cancel()
        self._grace_tasks.clear()
        await self.game.cleanup()
        for attr in ("canvas_actions", "round_gallery", "used_words", "knockoff_submissions", "relay_chain"):
            val = getattr(self.game, attr, None)
            if isinstance(val, (list, dict, set)):
                val.clear()
        self.players.clear()
        self.spectators.clear()


class RoomManager:
    """Tracks all active rooms and sweeps stale empty rooms."""

    MAX_ROOMS = 80

    def __init__(self) -> None:
        self.rooms: Dict[str, Room] = {}

    def generate_code(self) -> str:
        for _ in range(50):
            code = "".join(random.choice(ROOM_ALPHABET) for _ in range(4))
            if code not in self.rooms:
                return code
        return "".join(random.choice(ROOM_ALPHABET) for _ in range(6))

    def create_room(self, game_id: str = "ink_rush") -> Optional[Room]:
        if len(self.rooms) >= self.MAX_ROOMS:
            return None
        code = self.generate_code()
        room = Room(code=code, game_id=game_id, manager=self)
        self.rooms[code] = room
        return room

    def get_room(self, code: str) -> Optional[Room]:
        return self.rooms.get(code.strip().upper())

    async def sweep_loop(self) -> None:
        while True:
            await asyncio.sleep(10)
            now = time.monotonic()
            stale_codes = [
                code for code, room in list(self.rooms.items())
                if room.empty_since is not None and now - room.empty_since > room.empty_grace_seconds
            ]
            for code in stale_codes:
                room = self.rooms.pop(code, None)
                if room:
                    try:
                        await room.cleanup()
                    except Exception:
                        pass
