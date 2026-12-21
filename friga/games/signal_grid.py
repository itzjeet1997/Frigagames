"""Signal Grid: Friga's 5x5 team word-association & signal-clue game."""

import asyncio
import math
import random
import time
from typing import TYPE_CHECKING, Any, Dict, List, Optional

from friga.games.base import GamePlugin, clean_user_text
from friga.words import SIGNAL_GRID_WORDS, filter_family_text


def _safe_int(val: Any, default: int) -> int:
    if isinstance(val, bool):
        return default
    try:
        num = float(val)
        return int(num) if math.isfinite(num) else default
    except (TypeError, ValueError, OverflowError):
        return default

if TYPE_CHECKING:
    from friga.room_manager import Player, Room


class SignalGridGame(GamePlugin):
    """5x5 word grid with Signal Lead clues & Operative tile tapping."""

    game_id = "signal_grid"
    display_name = "Blind Matrix"

    def __init__(self, room: "Room") -> None:
        super().__init__(room)
        self.phase = "lobby"
        self.coop_mode = False
        self.coop_turns_left = 7

        self.teams: Dict[str, str] = {}
        self.roles: Dict[str, str] = {}

        self.board: List[Dict[str, Any]] = []
        self.active_team: str = "red"
        self.subphase: str = "clue"
        self.current_clue: Optional[Dict[str, Any]] = None
        self.guesses_left: int = 0
        self.clue_history: List[Dict[str, Any]] = []
        self.winner_team: Optional[str] = None
        self.win_reason: str = ""

        self.phase_end_ts: float = 0.0
        self.tile_hits: Dict[str, int] = {}
        self.tile_pings: Dict[int, List[str]] = {}
        self._tick_task: Optional[asyncio.Task] = None

    def _turn_time(self) -> int:
        return max(0, min(120, int(self.room.settings.get("grid_turn_time", 0))))

    def _time_left(self) -> int:
        if self._turn_time() <= 0:
            return 0
        return super()._time_left()

    async def cleanup(self) -> None:
        cur = asyncio.current_task()
        if self._tick_task and not self._tick_task.done() and self._tick_task is not cur:
            self._tick_task.cancel()
            try:
                await self._tick_task
            except asyncio.CancelledError:
                pass
        self._tick_task = None

    def _sync_lobby_teams(self, auto_split: bool = True) -> None:
        connected = self.room.connected_players()
        valid_ids = {p.id for p in self.room.players.values() if not p.is_audience}
        for pid in list(self.teams.keys()):
            if pid not in valid_ids:
                self.teams.pop(pid, None)
                self.roles.pop(pid, None)

        if len(connected) < 4:
            for idx, p in enumerate(connected):
                self.teams[p.id] = "red"
                self.roles[p.id] = "lead" if idx == 0 else "operative"
            return

        connected_ids = {p.id for p in connected}
        red_existing = sum(1 for pid in connected_ids if self.teams.get(pid) == "red")
        blue_existing = sum(1 for pid in connected_ids if self.teams.get(pid) == "blue")
        if auto_split and (red_existing == 0 or blue_existing == 0):
            half = len(connected) // 2
            for idx, p in enumerate(connected):
                self.teams[p.id] = "red" if idx < half else "blue"
                self.roles[p.id] = "lead" if idx in (0, half) else "operative"
            return

        for p in connected:
            if p.id not in self.teams:
                red_cnt = sum(1 for pid in connected_ids if self.teams.get(pid) == "red")
                blue_cnt = sum(1 for pid in connected_ids if self.teams.get(pid) == "blue")
                self.teams[p.id] = "red" if red_cnt <= blue_cnt else "blue"
            if p.id not in self.roles:
                self.roles[p.id] = "operative"

        for team in ("red", "blue"):
            members = [p for p in connected if self.teams.get(p.id) == team]
            if members and not any(self.roles.get(p.id) == "lead" for p in members):
                self.roles[members[0].id] = "lead"

    def _reset_turn_clock(self) -> None:
        t = self._turn_time()
        self.clear_pause()
        self.phase_end_ts = (time.monotonic() + t) if t > 0 else 0.0

    async def start(self) -> None:
        if self._starting:
            return
        self._starting = True
        try:
            await self.cleanup()
            connected = self.room.connected_players()
            if len(connected) < 2:
                await self.room.broadcast({
                    "type": "system_notice",
                    "message": "Need at least 2 players to start Blind Matrix!",
                    "tone": "warn",
                })
                return

            self.coop_mode = len(connected) < 4
            if not self.coop_mode:
                self._sync_lobby_teams(auto_split=False)
                for team in ("red", "blue"):
                    members = [p for p in connected if self.teams.get(p.id) == team]
                    if len(members) < 2:
                        await self.room.broadcast({
                            "type": "system_notice",
                            "message": "Each squad needs at least 2 players (2v2+ or tap Swap Squads) to start!",
                            "tone": "warn",
                        })
                        return

            self.phase = "playing"
            self.clear_pause()
            if self.coop_mode:
                self.coop_turns_left = 7
                has_lead = any(self.roles.get(p.id) == "lead" for p in connected)
                for idx, p in enumerate(connected):
                    self.teams[p.id] = "red"
                    if not has_lead:
                        self.roles[p.id] = "lead" if idx == 0 else "operative"
                    elif p.id not in self.roles:
                        self.roles[p.id] = "operative"
                if sum(1 for p in connected if self.roles.get(p.id) == "lead") != 1:
                    for idx, p in enumerate(connected):
                        self.roles[p.id] = "lead" if idx == 0 else "operative"
            else:
                for team in ("red", "blue"):
                    members = [p for p in connected if self.teams.get(p.id) == team]
                    leads = [p for p in members if self.roles.get(p.id) == "lead"]
                    if len(leads) != 1:
                        for idx, p in enumerate(members):
                            self.roles[p.id] = "lead" if idx == 0 else "operative"

            words = random.sample(SIGNAL_GRID_WORDS, 25)
            if self.coop_mode:
                colors = ["red"] * 9 + ["neutral"] * 15 + ["hazard"] * 1
                self.active_team = "red"
            else:
                first = random.choice(["red", "blue"])
                second = "blue" if first == "red" else "red"
                colors = [first] * 9 + [second] * 8 + ["neutral"] * 7 + ["hazard"] * 1
                self.active_team = first

            random.shuffle(colors)
            self.board = [
                {"word": words[i], "color": colors[i], "revealed": False}
                for i in range(25)
            ]

            self.subphase = "clue"
            self.current_clue = None
            self.guesses_left = 0
            self.clue_history = []
            self.winner_team = None
            self.win_reason = ""
            self.tile_hits.clear()
            self.tile_pings.clear()
            for p in self.room.players.values():
                p.score = 0
                p.round_points = 0
                p.guessed = False
                p.streak = 0

            self._reset_turn_clock()
            await self.room.broadcast({"type": "game_started", "gameId": self.game_id})
            await self.room.broadcast_state()
            if self._turn_time() > 0:
                self._tick_task = asyncio.create_task(self._ticker_loop())
        finally:
            self._starting = False

    async def reset_to_lobby(self) -> None:
        await self.cleanup()
        self.phase = "lobby"
        self.clear_pause()
        self.board = []
        self.current_clue = None
        self.clue_history = []
        self.winner_team = None
        self.tile_pings.clear()
        for p in self.room.players.values():
            p.score = 0
            p.round_points = 0
            p.guessed = False
            p.streak = 0
        self._sync_lobby_teams()
        await self.room.broadcast_state()

    def _remaining_count(self, team: str) -> int:
        return sum(1 for tile in self.board if tile["color"] == team and not tile["revealed"])

    def _compute_awards(self) -> List[Dict[str, str]]:
        awards: List[Dict[str, str]] = []
        if self.tile_hits:
            pid = max(self.tile_hits, key=self.tile_hits.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "🎯 Sharp Operative",
                    "winner": p.name,
                    "detail": f"{self.tile_hits[pid]} squad tiles found",
                })
        if self.winner_team:
            lead = next(
                (p for p in self.room.players.values() if self.teams.get(p.id) == self.winner_team and self.roles.get(p.id) == "lead"),
                None,
            )
            if lead:
                awards.append({
                    "badge": "📡 Master Signal",
                    "winner": lead.name,
                    "detail": f"Led {self.winner_team.title()} Squad to victory",
                })
        return awards

    async def _finish_with_winner(self, winner: Optional[str], reason: str) -> None:
        self.winner_team = winner
        self.win_reason = reason

        winner_ids = set()
        for p in self.room.players.values():
            if winner and self.teams.get(p.id) == winner:
                p.score += 500
                if not p.is_audience:
                    winner_ids.add(p.id)
            elif not winner:
                p.score += 50

        await self.finish_with_podium(
            self._compute_awards(),
            winner_ids=winner_ids if winner else None,
            count_night_wins=bool(winner),
        )

    def _switch_turn(self) -> None:
        self.subphase = "clue"
        self.current_clue = None
        self.guesses_left = 0
        self.tile_pings.clear()
        self._reset_turn_clock()
        if self.coop_mode:
            self.coop_turns_left -= 1
            if self.coop_turns_left <= 0:
                return
        else:
            self.active_team = "blue" if self.active_team == "red" else "red"

    async def _ticker_loop(self) -> None:
        try:
            while True:
                await asyncio.sleep(1.0)
                if self.phase != "playing" or self._turn_time() <= 0:
                    return
                if self.room.paused:
                    continue
                left = self._time_left()
                snap_team = self.active_team
                snap_sub = self.subphase
                snap_turns = self.coop_turns_left
                await self.room.broadcast({"type": "timer_tick", "timeLeft": left})
                if (
                    self.phase != "playing"
                    or self.active_team != snap_team
                    or self.subphase != snap_sub
                    or self.coop_turns_left != snap_turns
                    or self.room.paused
                ):
                    continue
                if self._time_left() <= 0:
                    await self.room.broadcast({
                        "type": "system_notice",
                        "message": f"⌛ Time expired for {self.active_team.title()} Team!",
                        "tone": "warn",
                    })
                    self._switch_turn()
                    if self.coop_mode and self.coop_turns_left <= 0:
                        await self._finish_with_winner(None, "⌛ Out of turns in Co-op Squad mode!")
                        return
                    await self.room.broadcast_state()
        except asyncio.CancelledError:
            return

    async def handle_message(self, player: "Player", msg_type: str, payload: Dict[str, Any]) -> None:
        if msg_type == "swap_grid_teams" and player.is_host and self.phase == "lobby":
            connected = self.room.connected_players()
            if len(connected) < 2:
                return
            if len(connected) < 4:
                # Rotate single Co-op Lead
                cur_idx = next((i for i, p in enumerate(connected) if self.roles.get(p.id) == "lead"), 0)
                next_idx = (cur_idx + 1) % len(connected)
                for idx, p in enumerate(connected):
                    self.teams[p.id] = "red"
                    self.roles[p.id] = "lead" if idx == next_idx else "operative"
                notice = "🔀 Co-op Signal Lead rotated!"
            else:
                for team in ("red", "blue"):
                    members = [p for p in connected if self.teams.get(p.id) == team]
                    if len(members) > 1:
                        cur_idx = next((i for i, p in enumerate(members) if self.roles.get(p.id) == "lead"), 0)
                        next_idx = (cur_idx + 1) % len(members)
                        for idx, p in enumerate(members):
                            self.roles[p.id] = "lead" if idx == next_idx else "operative"
                for p in connected:
                    self.teams[p.id] = "blue" if self.teams.get(p.id) == "red" else "red"
                notice = "🔀 Red vs Blue Teams & Signal Leads rotated!"
            self._sync_lobby_teams()
            await self.room.broadcast({
                "type": "system_notice",
                "message": notice,
                "tone": "good",
            })
            await self.room.broadcast_state()
            return

        if msg_type == "grid_join_team" and self.phase == "lobby" and not player.is_audience:
            if len(self.room.connected_players()) < 4:
                return
            team = "blue" if payload.get("team") == "blue" else "red"
            self.teams[player.id] = team
            if payload.get("role") == "lead":
                for pid, t in self.teams.items():
                    if t == team and pid != player.id:
                        self.roles[pid] = "operative"
                self.roles[player.id] = "lead"
            else:
                self.roles[player.id] = "operative"
            self._sync_lobby_teams(auto_split=False)
            await self.room.broadcast_state()
            return

        if msg_type == "grid_give_clue" and self.phase == "playing" and self.subphase == "clue" and not player.is_audience:
            if self.teams.get(player.id) != self.active_team or self.roles.get(player.id) != "lead":
                return
            cleaned_in = clean_user_text(payload.get("word", ""), max_len=40)
            parts = cleaned_in.split()
            if len(parts) > 1:
                await self.room.send_to(player.id, {
                    "type": "system_notice",
                    "message": "One word only — remove spaces in your clue!",
                    "tone": "warn",
                })
                return
            first_tok = (parts[0] if parts else "").upper()[:20]
            raw_word = filter_family_text(
                first_tok,
                bool(self.room.settings.get("safe_mode", False)),
            ).upper()
            if not raw_word or not any(ch.isalpha() for ch in raw_word):
                return
            unrevealed = {t["word"] for t in self.board if not t["revealed"]}
            if raw_word in unrevealed or (
                len(raw_word) >= 4 and any(raw_word in w or w in raw_word for w in unrevealed)
            ):
                await self.room.send_to(player.id, {
                    "type": "system_notice",
                    "message": "Your clue cannot match or contain an unrevealed word on the board!",
                    "tone": "warn",
                })
                return

            count = max(0, min(9, _safe_int(payload.get("count", 1), 1)))
            self.current_clue = {
                "team": self.active_team,
                "word": raw_word,
                "count": count,
                "by": player.name,
            }
            self.clue_history.append(self.current_clue)
            self.subphase = "guess"
            self.guesses_left = 99 if count == 0 else count + 1
            self._reset_turn_clock()
            await self.room.broadcast_state()
            return

        if msg_type == "grid_ping_tile" and self.phase == "playing" and self.subphase == "guess" and not player.is_audience:
            solo_team = len([p for p in self.room.connected_players() if self.teams.get(p.id) == self.active_team]) <= 1
            if self.teams.get(player.id) != self.active_team or (self.roles.get(player.id) != "operative" and not solo_team):
                return
            idx = _safe_int(payload.get("index", -1), -1)
            if not (0 <= idx < 25) or self.board[idx]["revealed"]:
                return
            bucket = self.tile_pings.setdefault(idx, [])
            if player.name in bucket:
                bucket.remove(player.name)
            else:
                bucket.append(player.name)
            if not bucket:
                self.tile_pings.pop(idx, None)
            await self.room.broadcast_state()
            return

        if msg_type == "grid_tap_tile" and self.phase == "playing" and self.subphase == "guess" and not player.is_audience:
            solo_team = len([p for p in self.room.connected_players() if self.teams.get(p.id) == self.active_team]) <= 1
            if self.teams.get(player.id) != self.active_team or (self.roles.get(player.id) != "operative" and not solo_team):
                return
            idx = _safe_int(payload.get("index", -1), -1)
            if not (0 <= idx < 25):
                return
            tile = self.board[idx]
            if tile["revealed"]:
                return

            tile["revealed"] = True
            color = tile["color"]

            if color == "hazard":
                winner = None if self.coop_mode else ("blue" if self.active_team == "red" else "red")
                reason = f"💀 {player.name} hit the Black Kill Word ({tile['word']})!"
                await self._finish_with_winner(winner, reason)
                return

            if color == self.active_team:
                player.score += 50
                self.tile_hits[player.id] = self.tile_hits.get(player.id, 0) + 1
                for mate in self.room.connected_players():
                    if mate.id != player.id and self.teams.get(mate.id) == self.active_team and self.roles.get(mate.id) == "lead":
                        mate.score += 50
                if self._remaining_count(self.active_team) == 0:
                    await self._finish_with_winner(
                        self.active_team,
                        f"🎯 {self.active_team.title()} Team cleared all their words!",
                    )
                    return
                self.guesses_left -= 1
                if self.guesses_left <= 0:
                    self._switch_turn()
                    if self.coop_mode and self.coop_turns_left <= 0:
                        await self._finish_with_winner(None, "⌛ Out of turns in Co-op mode!")
                        return
                await self.room.broadcast_state()
                return

            if not self.coop_mode and color in ("red", "blue"):
                if self._remaining_count(color) == 0:
                    await self._finish_with_winner(
                        color,
                        f"⚡ {color.title()} Team won when {player.name} uncovered their final word!",
                    )
                    return

            self._switch_turn()
            if self.coop_mode and self.coop_turns_left <= 0:
                await self._finish_with_winner(None, "⌛ Out of turns in Co-op Squad mode!")
                return
            await self.room.broadcast_state()
            return

        if msg_type == "grid_end_turn" and self.phase == "playing" and self.subphase == "guess" and not player.is_audience:
            if self.teams.get(player.id) != self.active_team:
                return
            self._switch_turn()
            if self.coop_mode and self.coop_turns_left <= 0:
                await self._finish_with_winner(None, "⌛ Out of turns in Co-op Squad mode!")
                return
            await self.room.broadcast_state()
            return

        if msg_type == "host_next_phase" and player.is_host and self.phase == "playing":
            self._switch_turn()
            if self.coop_mode and self.coop_turns_left <= 0:
                await self._finish_with_winner(None, "⌛ Out of turns in Co-op Squad mode!")
                return
            await self.room.broadcast_state()
            return

        if msg_type == "guess_chat":
            await self.emit_chat(player, payload.get("text", ""))
            return

        if msg_type == "play_again" and player.is_host and self.phase == "podium":
            await self.reset_to_lobby()

    async def on_player_join(self, player: "Player", is_reconnect: bool) -> None:
        if self.phase == "podium":
            await self.send_podium_to_player(player, self._compute_awards())
            return
        if player.is_audience:
            return
        if self.phase == "lobby":
            self._sync_lobby_teams()
        elif self.phase == "playing":
            if player.id not in self.teams:
                if self.coop_mode:
                    self.teams[player.id] = "red"
                else:
                    red_cnt = sum(1 for p in self.room.connected_players() if self.teams.get(p.id) == "red")
                    blue_cnt = sum(1 for p in self.room.connected_players() if self.teams.get(p.id) == "blue")
                    self.teams[player.id] = "red" if red_cnt <= blue_cnt else "blue"
                self.roles[player.id] = "operative"
            await self.room.broadcast_state()

    async def on_player_leave(self, player: "Player") -> None:
        if player.is_audience:
            return
        if self.phase == "lobby":
            self._sync_lobby_teams()
        elif self.phase == "playing":
            connected = self.room.connected_players()
            if len(connected) < 2:
                await self.reset_to_lobby()
                return
            teams_to_check = ("red",) if self.coop_mode else ("red", "blue")
            changed = False
            for t in teams_to_check:
                members = [p for p in connected if self.teams.get(p.id) == t]
                if members and not any(self.roles.get(p.id) == "lead" for p in members):
                    self.roles[members[0].id] = "lead"
                    changed = True
                    await self.room.broadcast({
                        "type": "system_notice",
                        "message": f"📡 {members[0].name} stepped up as {t.title()} Signal Lead!",
                        "tone": "info",
                    })
            if changed:
                await self.room.broadcast_state()

    def get_public_state(self, viewer: "Player") -> Dict[str, Any]:
        is_special = viewer.id == "__tv__" or viewer.is_audience
        is_lead = self.roles.get(viewer.id) == "lead" and not is_special
        show_keymap = is_lead or self.phase == "podium"
        solo_active = (
            not is_special
            and self.teams.get(viewer.id) == self.active_team
            and len([p for p in self.room.connected_players() if self.teams.get(p.id) == self.active_team]) <= 1
        )
        tiles = [
            {
                "index": idx,
                "word": t["word"],
                "revealed": t["revealed"],
                "color": t["color"] if (t["revealed"] or show_keymap) else "hidden",
                "pings": self.tile_pings.get(idx, []) if (not t["revealed"] and ((not is_special and self.teams.get(viewer.id) == self.active_team) or viewer.id == "__tv__")) else [],
            }
            for idx, t in enumerate(self.board)
        ]
        return {
            "gameId": self.game_id,
            "displayName": self.display_name,
            "phase": self.phase,
            "coopMode": self.coop_mode,
            "coopTurnsLeft": self.coop_turns_left,
            "teams": self.teams,
            "roles": self.roles,
            "yourTeam": "spectator" if is_special else self.teams.get(viewer.id, "red"),
            "yourRole": "spectator" if is_special else self.roles.get(viewer.id, "operative"),
            "soloCanTap": solo_active,
            "activeTeam": self.active_team,
            "subphase": self.subphase,
            "currentClue": self.current_clue,
            "guessesLeft": self.guesses_left,
            "clueHistory": self.clue_history[-6:],
            "redRemaining": self._remaining_count("red") if self.board else 0,
            "blueRemaining": self._remaining_count("blue") if self.board else 0,
            "tiles": tiles,
            "timeLeft": self._time_left(),
            "blitzEnabled": self._turn_time() > 0,
            "winnerTeam": self.winner_team,
            "winReason": self.win_reason,
        }
