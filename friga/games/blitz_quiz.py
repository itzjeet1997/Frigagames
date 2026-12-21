"""Blitz Quiz: Friga's 1-tap Emoji Riddles & True/False speed trivia game."""

import asyncio
import math
import random
import time
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Set

from friga.games.base import GamePlugin
from friga.words import BLITZ_QUIZ_DECK, filter_family_text

if TYPE_CHECKING:
    from friga.room_manager import Player, Room

REVEAL_SECONDS = 6


class BlitzQuizGame(GamePlugin):
    """Fast-paced Emoji Riddle & True/False trivia with streak multipliers."""

    game_id = "blitz_quiz"
    display_name = "Blitz Gambit"

    def __init__(self, room: "Room") -> None:
        super().__init__(room)
        self.phase = "lobby"
        self.current_round = 0
        self.total_rounds = 6
        self.used_indices: Set[int] = set()
        self.current_q: Dict[str, Any] = {}
        self.question_start_ts: float = 0.0
        self.question_duration: int = 18

        self.submissions: Dict[str, Dict[str, Any]] = {}  # pid -> {"choice": int, "elapsed": float}
        self.best_streaks: Dict[str, int] = {}
        self.fastest_hit: Dict[str, float] = {}

        self._tick_task: Optional[asyncio.Task] = None

    def _q_time(self) -> int:
        return max(10, min(40, int(self.room.settings.get("blitz_time", 18))))

    async def cleanup(self) -> None:
        cur = asyncio.current_task()
        if self._tick_task and not self._tick_task.done() and self._tick_task is not cur:
            self._tick_task.cancel()
            try:
                await self._tick_task
            except asyncio.CancelledError:
                pass
        self._tick_task = None
        self._pause_started_ts = 0.0

    def toggle_pause(self) -> bool:
        was_paused = getattr(self.room, "paused", False)
        ok = super().toggle_pause()
        if ok:
            if not was_paused:
                self._pause_started_ts = time.monotonic()
            elif getattr(self, "_pause_started_ts", 0.0) > 0:
                self.question_start_ts += max(0.0, time.monotonic() - self._pause_started_ts)
                self._pause_started_ts = 0.0
        return ok

    def extend_timer(self, seconds: int = 15) -> bool:
        ok = super().extend_timer(seconds)
        if ok and self.phase == "question":
            self.question_duration = min(240, self.question_duration + max(1, min(60, int(seconds))))
        return ok

    async def start(self) -> None:
        if self._starting:
            return
        self._starting = True
        try:
            await self.cleanup()
            if len(self.room.connected_players()) < 1:
                return

            self.phase = "question"
            self.clear_pause()
            self.total_rounds = max(1, min(15, int(self.room.settings.get("blitz_rounds", 6))))
            self.current_round = 0
            self.used_indices.clear()
            self.best_streaks.clear()
            self.fastest_hit.clear()
            for p in self.room.players.values():
                p.score = 0
                p.round_points = 0
                p.guessed = False
                p.streak = 0

            await self.room.broadcast({"type": "game_started", "gameId": self.game_id})
            await self._next_question()
            self._tick_task = asyncio.create_task(self._ticker_loop())
        finally:
            self._starting = False

    async def reset_to_lobby(self) -> None:
        await self.cleanup()
        self.phase = "lobby"
        self.submissions.clear()
        self.room.paused = False
        for p in self.room.players.values():
            p.score = 0
            p.round_points = 0
            p.guessed = False
            p.streak = 0
        await self.room.broadcast_state()

    async def _next_question(self) -> None:
        if self.current_round >= self.total_rounds:
            await self._finish_match()
            return

        self.current_round += 1
        self.submissions.clear()
        for p in self.room.players.values():
            p.round_points = 0
            p.guessed = False

        available = [i for i in range(len(BLITZ_QUIZ_DECK)) if i not in self.used_indices]
        if not available:
            self.used_indices.clear()
            available = list(range(len(BLITZ_QUIZ_DECK)))
        idx = random.choice(available)
        self.used_indices.add(idx)
        self.current_q = dict(BLITZ_QUIZ_DECK[idx])

        self.phase = "question"
        self.clear_pause()
        self._pause_started_ts = 0.0
        self.question_duration = self._q_time()
        self.question_start_ts = time.monotonic()
        self.phase_end_ts = self.question_start_ts + self.question_duration
        await self.room.broadcast_state()

    async def _reveal_question(self) -> None:
        if self.phase != "question":
            return
        self.phase = "reveal"
        self.clear_pause()
        self._pause_started_ts = 0.0
        self.phase_end_ts = time.monotonic() + REVEAL_SECONDS

        correct_idx = int(self.current_q.get("answer", 0))
        for p in list(self.room.players.values()):
            if p.is_audience:
                continue
            sub = self.submissions.get(p.id)
            if sub and sub["choice"] == correct_idx and (p.connected or sub):
                p.streak += 1
                if p.streak > self.best_streaks.get(p.id, 0):
                    self.best_streaks[p.id] = p.streak
                elapsed = sub["elapsed"]
                if p.id not in self.fastest_hit or elapsed < self.fastest_hit[p.id]:
                    self.fastest_hit[p.id] = elapsed
                speed_ratio = max(0.0, 1.0 - (elapsed / max(1.0, float(self.question_duration))))
                streak_bonus = min(200, (p.streak - 1) * 50)
                pts = 150 + int(350 * speed_ratio) + streak_bonus
                p.round_points = pts
                p.score += pts
            else:
                p.streak = 0
                p.round_points = 0

        await self.room.broadcast_state()

    def _compute_awards(self) -> List[Dict[str, str]]:
        awards: List[Dict[str, str]] = []
        if self.fastest_hit:
            pid = min(self.fastest_hit, key=self.fastest_hit.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "⚡ Quiz Lightning",
                    "winner": p.name,
                    "detail": f"Fastest correct tap: {self.fastest_hit[pid]:.1f}s",
                })
        if self.best_streaks:
            pid = max(self.best_streaks, key=self.best_streaks.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "🔥 Streak Legend",
                    "winner": p.name,
                    "detail": f"{self.best_streaks[pid]}x answer streak",
                })
        return awards

    async def _finish_match(self) -> None:
        await self.finish_with_podium(self._compute_awards())

    async def _ticker_loop(self) -> None:
        try:
            while True:
                await asyncio.sleep(1.0)
                if self.phase in ("lobby", "podium"):
                    return
                if self.room.paused:
                    continue
                if len(self.room.connected_players()) < 1:
                    await self.reset_to_lobby()
                    return

                left = self._time_left()
                snap_phase = self.phase
                snap_round = self.current_round
                await self.room.broadcast({"type": "timer_tick", "timeLeft": left})
                if self.phase != snap_phase or self.current_round != snap_round or self.room.paused:
                    continue
                if self._time_left() <= 0:
                    if self.phase == "question":
                        await self._reveal_question()
                    elif self.phase == "reveal":
                        await self._next_question()
        except asyncio.CancelledError:
            return

    async def handle_message(self, player: "Player", msg_type: str, payload: Dict[str, Any]) -> None:
        if msg_type == "blitz_answer" and self.phase == "question" and not player.is_audience:
            if player.id in self.submissions:
                return
            raw_choice = payload.get("choice", -1)
            if isinstance(raw_choice, bool):
                return
            try:
                num = float(raw_choice)
                if not math.isfinite(num):
                    return
                choice = int(num)
            except (TypeError, ValueError, OverflowError):
                return
            opts = self.current_q.get("options", [])
            if not (0 <= choice < len(opts)):
                return
            adj_start = self.question_start_ts
            if self.room.paused and getattr(self, "_pause_started_ts", 0.0) > 0:
                adj_start += max(0.0, time.monotonic() - self._pause_started_ts)
            elapsed = max(0.1, time.monotonic() - adj_start)
            self.submissions[player.id] = {"choice": choice, "elapsed": elapsed}
            player.guessed = True
            if all(p.id in self.submissions for p in self.room.connected_players()):
                await self._reveal_question()
            else:
                await self.room.broadcast_state()
            return

        if msg_type == "host_next_phase" and player.is_host:
            self.clear_pause()
            self._pause_started_ts = 0.0
            if self.phase == "question":
                await self._reveal_question()
            elif self.phase == "reveal":
                await self._next_question()
            return

        if msg_type == "guess_chat":
            await self.emit_chat(player, payload.get("text", ""))
            return

        if msg_type == "play_again" and player.is_host and self.phase == "podium":
            await self.reset_to_lobby()

    async def on_player_join(self, player: "Player", is_reconnect: bool) -> None:
        if self.phase == "podium":
            await self.send_podium_to_player(player, self._compute_awards())

    async def on_player_leave(self, player: "Player") -> None:
        if self.phase in ("question", "reveal"):
            connected = self.room.connected_players()
            if len(connected) < 1:
                await self.reset_to_lobby()
            elif self.phase == "question" and all(p.id in self.submissions for p in connected):
                await self._reveal_question()

    def get_public_state(self, viewer: "Player") -> Dict[str, Any]:
        opts = list(self.current_q.get("options", []))
        tally = [0] * len(opts)
        if self.phase == "reveal":
            for sub in self.submissions.values():
                idx = sub["choice"]
                if 0 <= idx < len(tally):
                    tally[idx] += 1

        your_sub = self.submissions.get(viewer.id)
        return {
            "gameId": self.game_id,
            "displayName": self.display_name,
            "phase": self.phase,
            "currentRound": self.current_round,
            "totalRounds": self.total_rounds,
            "timeLeft": self._time_left(),
            "questionKind": self.current_q.get("kind", "emoji"),
            "prompt": self.current_q.get("prompt", ""),
            "hint": self.current_q.get("hint", "") if self.phase == "reveal" else "",
            "options": opts,
            "correctIndex": self.current_q.get("answer", 0) if self.phase == "reveal" else -1,
            "tally": tally,
            "yourChoice": your_sub["choice"] if your_sub else -1,
            "submittedCount": len(self.submissions),
            "totalPlayers": len(self.room.connected_players()),
        }
