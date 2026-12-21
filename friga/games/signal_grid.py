"""Signal Grid: Friga's 5x5 team word-association & signal-clue game."""

import asyncio
import math
import random
import time
from typing import TYPE_CHECKING, Any, Dict, List, Optional

from friga.games.base import GamePlugin
from friga.words import SIGNAL_GRID_WORDS, filter_family_text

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
        self._tick_task: Optional[asyncio.Task] = None
        self._bot_task: Optional[asyncio.Task] = None

    def _turn_time(self) -> int:
        return max(0, min(120, int(self.room.settings.get("grid_turn_time", 0))))

    def _time_left(self) -> int:
        if self._turn_time() <= 0:
            return 0
        return super()._time_left()

    async def _cancel_bot_task(self) -> None:
        if self._bot_task and not self._bot_task.done():
            self._bot_task.cancel()
            try:
                await self._bot_task
            except asyncio.CancelledError:
                pass
        self._bot_task = None

    async def cleanup(self) -> None:
        await self._cancel_bot_task()
        if self._tick_task and not self._tick_task.done():
            self._tick_task.cancel()
            try:
                await self._tick_task
            except asyncio.CancelledError:
                pass
        self._tick_task = None

    def _sync_lobby_teams(self) -> None:
        connected = self.room.connected_players()
        valid_ids = {p.id for p in self.room.players.values()}
        for pid in list(self.teams.keys()):
            if pid not in valid_ids:
                self.teams.pop(pid, None)
                self.roles.pop(pid, None)

        if len(connected) < 4:
            for idx, p in enumerate(connected):
                self.teams[p.id] = "red"
                self.roles[p.id] = "lead" if idx == 0 else "operative"
            return

        for p in connected:
            if p.id not in self.teams:
                red_cnt = sum(1 for pid, t in self.teams.items() if t == "red")
                blue_cnt = sum(1 for pid, t in self.teams.items() if t == "blue")
                self.teams[p.id] = "red" if red_cnt <= blue_cnt else "blue"
            if p.id not in self.roles:
                self.roles[p.id] = "operative"

        for team in ("red", "blue"):
            members = [p for p in connected if self.teams.get(p.id) == team]
            if members and not any(self.roles.get(p.id) == "lead" for p in members):
                self.roles[members[0].id] = "lead"

    def _reset_turn_clock(self) -> None:
        t = self._turn_time()
        self.phase_end_ts = (time.monotonic() + t) if t > 0 else 0.0
        self._paused_remaining = 0.0

    async def start(self) -> None:
        await self.cleanup()
        connected = self.room.connected_players()
        if len(connected) < 2:
            await self.room.broadcast({
                "type": "system_notice",
                "message": "Need at least 2 players (or add a Practice Bot) to start Blind Matrix!",
                "tone": "warn",
            })
            return

        self.coop_mode = len(connected) < 4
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
            self._sync_lobby_teams()
            for team in ("red", "blue"):
                members = [p for p in connected if self.teams.get(p.id) == team]
                if not members:
                    half = len(connected) // 2
                    for idx, p in enumerate(connected):
                        self.teams[p.id] = "red" if idx < half else "blue"
                        self.roles[p.id] = "lead" if idx in (0, half) else "operative"
                    break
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

        self.phase = "playing"
        self.subphase = "clue"
        self.current_clue = None
        self.guesses_left = 0
        self.clue_history = []
        self.winner_team = None
        self.win_reason = ""
        self.tile_hits.clear()
        for p in self.room.players.values():
            p.score = 0
            p.round_points = 0

        self._reset_turn_clock()
        await self.room.broadcast({"type": "game_started", "gameId": self.game_id})
        await self.room.broadcast_state()
        if self._turn_time() > 0:
            self._tick_task = asyncio.create_task(self._ticker_loop())
        self._schedule_bot_turn()

    async def reset_to_lobby(self) -> None:
        await self.cleanup()
        self.phase = "lobby"
        self.board = []
        self.current_clue = None
        self.clue_history = []
        self.winner_team = None
        self._sync_lobby_teams()
        await self.room.broadcast_state()

    def _remaining_count(self, team: str) -> int:
        return sum(1 for tile in self.board if tile["color"] == team and not tile["revealed"])

    def _schedule_bot_turn(self) -> None:
        if self.phase != "playing":
            return
        if self._bot_task and not self._bot_task.done():
            self._bot_task.cancel()
        self._bot_task = asyncio.create_task(self._bot_act())

    async def _bot_act(self) -> None:
        try:
            await asyncio.sleep(1.5)
            if self.phase != "playing":
                return
            connected = self.room.connected_players()
            if self.subphase == "clue":
                lead = next(
                    (p for p in connected if self.teams.get(p.id) == self.active_team and self.roles.get(p.id) == "lead"),
                    None,
                )
                if lead and lead.is_bot:
                    await self.handle_message(lead, "grid_give_clue", {"word": "SIGNAL", "count": 1})
            elif self.subphase == "guess":
                ops = [p for p in connected if self.teams.get(p.id) == self.active_team and self.roles.get(p.id) == "operative"]
                if ops and all(p.is_bot for p in ops):
                    unrevealed_own = [i for i, t in enumerate(self.board) if not t["revealed"] and t["color"] == self.active_team]
                    unrevealed_any = [i for i, t in enumerate(self.board) if not t["revealed"] and t["color"] != "hazard"]
                    pick = random.choice(unrevealed_own or unrevealed_any)
                    await self.handle_message(ops[0], "grid_tap_tile", {"index": pick})
                    await asyncio.sleep(1.0)
                    if self.phase == "playing" and self.subphase == "guess":
                        await self.handle_message(ops[0], "grid_end_turn", {})
        except asyncio.CancelledError:
            return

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
        await self.cleanup()
        self.phase = "podium"
        self.winner_team = winner
        self.win_reason = reason

        for p in self.room.players.values():
            if winner and self.teams.get(p.id) == winner:
                p.score += 500
            elif not winner:
                p.score += 50

        rankings = [
            {
                "id": p.id,
                "name": p.name,
                "avatar": p.avatar,
                "color": p.color,
                "score": p.score,
                "team": self.teams.get(p.id, "red"),
            }
            for p in sorted(self.room.players.values(), key=lambda x: x.score, reverse=True)
        ]
        self.room.record_match_results(rankings)
        await self.room.broadcast({
            "type": "match_finished",
            "gameId": self.game_id,
            "rankings": rankings,
            "gallery": [],
            "awards": self._compute_awards(),
        })
        await self.room.broadcast_state()

    def _switch_turn(self) -> None:
        self.subphase = "clue"
        self.current_clue = None
        self.guesses_left = 0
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
                await self.room.broadcast({"type": "timer_tick", "timeLeft": left})
                if left <= 0:
                    await self.room.broadcast({
                        "type": "system_notice",
                        "message": f"⌛ Time expired for {self.active_team.title()} Squad!",
                        "tone": "warn",
                    })
                    self._switch_turn()
                    if self.coop_mode and self.coop_turns_left <= 0:
                        await self._finish_with_winner(None, "⌛ Out of turns in Co-op Squad mode!")
                        return
                    await self.room.broadcast_state()
                    self._schedule_bot_turn()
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
            self._sync_lobby_teams()
            await self.room.broadcast({
                "type": "system_notice",
                "message": "🔀 Squads & Signal Leads rotated!",
                "tone": "good",
            })
            await self.room.broadcast_state()
            return

        if msg_type == "grid_join_team" and self.phase == "lobby":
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
            self._sync_lobby_teams()
            await self.room.broadcast_state()
            return

        if msg_type == "grid_give_clue" and self.phase == "playing" and self.subphase == "clue":
            if self.teams.get(player.id) != self.active_team or self.roles.get(player.id) != "lead":
                return
            raw_word = filter_family_text(
                "".join(str(payload.get("word", "")).strip().split()[:1]).upper()[:20],
                bool(self.room.settings.get("safe_mode", False)),
            ).upper()
            if not raw_word or not any(ch.isalpha() for ch in raw_word):
                return
            unrevealed = {t["word"] for t in self.board if not t["revealed"]}
            if raw_word in unrevealed:
                await self.room.send_to(player.id, {
                    "type": "system_notice",
                    "message": "Your clue cannot match an unrevealed word on the board!",
                    "tone": "warn",
                })
                return

            count = max(0, min(9, int(payload.get("count", 1))))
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
            self._schedule_bot_turn()
            return

        if msg_type == "grid_tap_tile" and self.phase == "playing" and self.subphase == "guess":
            if self.teams.get(player.id) != self.active_team or self.roles.get(player.id) != "operative":
                return
            idx = int(payload.get("index", -1))
            if not (0 <= idx < 25):
                return
            tile = self.board[idx]
            if tile["revealed"]:
                return

            tile["revealed"] = True
            color = tile["color"]

            if color == "hazard":
                winner = None if self.coop_mode else ("blue" if self.active_team == "red" else "red")
                reason = f"💥 {player.name} hit the Hazard tile ({tile['word']})!"
                await self._finish_with_winner(winner, reason)
                return

            if color == self.active_team:
                player.score += 50
                self.tile_hits[player.id] = self.tile_hits.get(player.id, 0) + 1
                if self._remaining_count(self.active_team) == 0:
                    await self._finish_with_winner(
                        self.active_team,
                        f"🎯 {self.active_team.title()} Squad cleared every signal tile!",
                    )
                    return
                self.guesses_left -= 1
                if self.guesses_left <= 0:
                    self._switch_turn()
                    if self.coop_mode and self.coop_turns_left <= 0:
                        await self._finish_with_winner(None, "⌛ Out of turns in Co-op Squad mode!")
                        return
                await self.room.broadcast_state()
                self._schedule_bot_turn()
                return

            if not self.coop_mode and color in ("red", "blue"):
                if self._remaining_count(color) == 0:
                    await self._finish_with_winner(
                        color,
                        f"⚡ {color.title()} Squad won when {player.name} uncovered their final tile!",
                    )
                    return

            self._switch_turn()
            if self.coop_mode and self.coop_turns_left <= 0:
                await self._finish_with_winner(None, "⌛ Out of turns in Co-op Squad mode!")
                return
            await self.room.broadcast_state()
            self._schedule_bot_turn()
            return

        if msg_type == "grid_end_turn" and self.phase == "playing" and self.subphase == "guess":
            if self.teams.get(player.id) != self.active_team:
                return
            self._switch_turn()
            if self.coop_mode and self.coop_turns_left <= 0:
                await self._finish_with_winner(None, "⌛ Out of turns in Co-op Squad mode!")
                return
            await self.room.broadcast_state()
            self._schedule_bot_turn()
            return

        if msg_type == "guess_chat":
            safe = bool(self.room.settings.get("safe_mode", False))
            text = filter_family_text(str(payload.get("text", "")).strip()[:120], safe)
            if text:
                await self.room.broadcast({
                    "type": "chat_message",
                    "playerId": player.id,
                    "playerName": player.name,
                    "avatar": player.avatar,
                    "text": text,
                    "kind": "normal",
                })
            return

        if msg_type == "play_again" and player.is_host and self.phase == "podium":
            await self.reset_to_lobby()

    async def on_player_join(self, player: "Player", is_reconnect: bool) -> None:
        if self.phase == "lobby":
            self._sync_lobby_teams()
        elif self.phase == "podium":
            rankings = [
                {
                    "id": p.id,
                    "name": p.name,
                    "avatar": p.avatar,
                    "color": p.color,
                    "score": p.score,
                }
                for p in sorted(self.room.players.values(), key=lambda x: x.score, reverse=True)
            ]
            await self.room.send_to(player.id, {
                "type": "match_finished",
                "gameId": self.game_id,
                "rankings": rankings,
                "gallery": [],
                "awards": self._compute_awards(),
            })

    async def on_player_leave(self, player: "Player") -> None:
        if self.phase == "lobby":
            self._sync_lobby_teams()
        elif self.phase == "playing" and len(self.room.connected_players()) < 2:
            await self.reset_to_lobby()

    def get_public_state(self, viewer: "Player") -> Dict[str, Any]:
        is_lead = self.roles.get(viewer.id) == "lead" and viewer.id != "__tv__"
        show_keymap = is_lead or self.phase == "podium"
        tiles = [
            {
                "index": idx,
                "word": t["word"],
                "revealed": t["revealed"],
                "color": t["color"] if (t["revealed"] or show_keymap) else "hidden",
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
            "yourTeam": self.teams.get(viewer.id, "red"),
            "yourRole": "spectator" if viewer.id == "__tv__" else self.roles.get(viewer.id, "operative"),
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
