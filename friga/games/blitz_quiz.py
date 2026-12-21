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
        self._bot_task: Optional[asyncio.Task] = None

    def _q_time(self) -> int:
        return max(10, min(40, int(self.room.settings.get("blitz_time", 18))))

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

    async def start(self) -> None:
        await self.cleanup()
        if len(self.room.connected_players()) < 1:
            return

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
        await self._cancel_bot_task()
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
        self.question_duration = self._q_time()
        self.question_start_ts = time.monotonic()
        self.phase_end_ts = self.question_start_ts + self.question_duration
        await self.room.broadcast_state()

        if any(p.is_bot for p in self.room.connected_players()):
            self._bot_task = asyncio.create_task(self._bots_answer())

    async def _bots_answer(self) -> None:
        try:
            for bot in list(self.room.connected_players()):
                if bot.is_bot and self.phase == "question":
                    await asyncio.sleep(random.uniform(1.2, 3.0))
                    if self.phase != "question":
                        return
                    opts = self.current_q.get("options", [])
                    ans = int(self.current_q.get("answer", 0))
                    pick = ans if random.random() < 0.7 else random.randrange(max(1, len(opts)))
                    await self.handle_message(bot, "blitz_answer", {"choice": pick})
        except asyncio.CancelledError:
            return

    async def _reveal_question(self) -> None:
        await self._cancel_bot_task()
        self.phase = "reveal"
        self.phase_end_ts = time.monotonic() + REVEAL_SECONDS

        correct_idx = int(self.current_q.get("answer", 0))
        for p in self.room.connected_players():
            sub = self.submissions.get(p.id)
            if sub and sub["choice"] == correct_idx:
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
        await self.cleanup()
        self.phase = "podium"
        self.room.paused = False
        rankings = [
            {
                "id": p.id,
                "name": p.name,
                "avatar": p.avatar,
                "color": p.color,
                "score": p.score,
            }
            for p in sorted(self.room.connected_players(), key=lambda x: x.score, reverse=True)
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
                await self.room.broadcast({"type": "timer_tick", "timeLeft": left})
                if left <= 0:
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
            choice = int(payload.get("choice", -1))
            opts = self.current_q.get("options", [])
            if not (0 <= choice < len(opts)):
                return
            elapsed = max(0.1, time.monotonic() - self.question_start_ts)
            self.submissions[player.id] = {"choice": choice, "elapsed": elapsed}
            player.guessed = True
            await self.room.broadcast_state()
            if all(p.id in self.submissions for p in self.room.connected_players()):
                await self._reveal_question()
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
        if self.phase == "podium":
            rankings = [
                {
                    "id": p.id,
                    "name": p.name,
                    "avatar": p.avatar,
                    "color": p.color,
                    "score": p.score,
                }
                for p in sorted(self.room.connected_players(), key=lambda x: x.score, reverse=True)
            ]
            await self.room.send_to(player.id, {
                "type": "match_finished",
                "gameId": self.game_id,
                "rankings": rankings,
                "gallery": [],
                "awards": self._compute_awards(),
            })

    async def on_player_leave(self, player: "Player") -> None:
        if self.phase in ("question", "reveal") and len(self.room.connected_players()) < 1:
            await self.reset_to_lobby()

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
            "hint": self.current_q.get("hint", ""),
            "options": opts,
            "correctIndex": self.current_q.get("answer", 0) if self.phase == "reveal" else -1,
            "tally": tally,
            "yourChoice": your_sub["choice"] if your_sub else -1,
            "submittedCount": len(self.submissions),
            "totalPlayers": len(self.room.connected_players()),
        }
