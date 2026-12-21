"""Ink Rush: Friga's sketching suite (Classic, Knock-Off Speed Copy, and Relay Chain)."""

import asyncio
import math
import random
import re
import time
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Set

from friga.games.base import GamePlugin
from friga.words import collect_words, filter_family_text

if TYPE_CHECKING:
    from friga.room_manager import Player, Room
    from friga.ws import WebSocketConnection

CANVAS_WIDTH = 900
CANVAS_HEIGHT = 600
CHOOSE_DURATION = 12
TURN_END_DURATION = 5
KNOCKOFF_DRAW_DURATION = 35
KNOCKOFF_VOTE_DURATION = 22
RELAY_DRAW_DURATION = 28
RELAY_GUESS_DURATION = 20
MAX_ACTIONS_PER_TURN = 4000
ALLOWED_REACTIONS = {"🔥", "😂", "👏", "❤️", "🤯", "❓"}
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


def _sanitize_color(raw: Any, default: str = "#111827") -> str:
    val = str(raw or "").strip()
    return val if HEX_COLOR_RE.match(val) else default


def _safe_int(val: Any, default: int, lo: int, hi: int) -> int:
    try:
        return max(lo, min(hi, int(val)))
    except (TypeError, ValueError):
        return default


def _sanitize_actions(raw_actions: Any, max_actions: int = 250) -> List[Dict[str, Any]]:
    """Validate client canvas actions to prevent oversized payloads or malformed strokes."""
    if not isinstance(raw_actions, list):
        return []
    clean: List[Dict[str, Any]] = []
    for item in raw_actions[:max_actions]:
        if not isinstance(item, dict):
            continue
        kind = item.get("kind")
        if kind == "fill":
            try:
                x = max(0, min(CANVAS_WIDTH - 1, int(item.get("x", 0))))
                y = max(0, min(CANVAS_HEIGHT - 1, int(item.get("y", 0))))
            except (TypeError, ValueError):
                continue
            clean.append({
                "kind": "fill",
                "strokeId": str(item.get("strokeId", ""))[:40],
                "x": x,
                "y": y,
                "color": _sanitize_color(item.get("color")),
            })
        elif kind == "stroke":
            tool = "eraser" if item.get("tool") == "eraser" else "pen"
            try:
                size = max(2, min(48, int(item.get("size", 6))))
            except (TypeError, ValueError):
                size = 6
            pts_raw = item.get("points", [])
            if not isinstance(pts_raw, list):
                continue
            pts: List[List[float]] = []
            for pt in pts_raw[:120]:
                if isinstance(pt, (list, tuple)) and len(pt) == 2:
                    try:
                        px = round(max(0.0, min(float(CANVAS_WIDTH), float(pt[0]))), 1)
                        py = round(max(0.0, min(float(CANVAS_HEIGHT), float(pt[1]))), 1)
                    except (TypeError, ValueError):
                        continue
                    pts.append([px, py])
            if not pts:
                continue
            clean.append({
                "kind": "stroke",
                "strokeId": str(item.get("strokeId", ""))[:40],
                "tool": tool,
                "color": "#ffffff" if tool == "eraser" else _sanitize_color(item.get("color")),
                "size": size,
                "points": pts,
            })
    return clean


def levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if len(a) < len(b):
        a, b = b, a
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[-1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def normalize_guess(text: str) -> str:
    return " ".join(text.strip().lower().split())


def mask_word(word: str, revealed_indices: Set[int]) -> str:
    out = []
    for idx, ch in enumerate(word):
        if ch in (" ", "-", "'"):
            out.append(ch)
        elif idx in revealed_indices:
            out.append(ch.upper())
        else:
            out.append("_")
    return "".join(out)


class InkRushGame(GamePlugin):
    """Turn-based drawing & guessing + Knock-Off Speed Copy + Relay Chain."""

    game_id = "ink_rush"
    display_name = "Sketch Roulette"

    def __init__(self, room: "Room") -> None:
        super().__init__(room)
        self.phase = "lobby"
        self.mode = "classic"  # "classic" | "knockoff" | "relay"
        self.current_round = 0
        self.total_rounds = 3
        self.turn_queue: List[str] = []
        self.drawer_id: Optional[str] = None

        self.word_pool: List[str] = []
        self.used_words: Set[str] = set()
        self.word_choices: List[str] = []
        self.secret_word: str = ""
        self.revealed_indices: Set[int] = set()
        self.hint_schedule: List[int] = []

        self.turn_start_ts: float = 0.0
        self.turn_duration: int = 80
        self.canvas_actions: List[Dict[str, Any]] = []
        self.stroke_index_by_id: Dict[str, int] = {}
        self.round_gallery: List[Dict[str, Any]] = []

        self.skip_votes: Set[str] = set()
        self.guess_order: List[str] = []
        self.last_reaction_ts: Dict[str, float] = {}

        # Knock-Off state
        self.knockoff_submissions: Dict[str, List[Dict[str, Any]]] = {}
        self.knockoff_votes: Dict[str, str] = {}

        # Relay Chain state
        self.relay_order: List[str] = []
        self.relay_step: int = 0
        self.relay_chain: List[Dict[str, Any]] = []
        self.relay_active_id: Optional[str] = None

        # Match stats for Podium awards
        self.first_guess_counts: Dict[str, int] = {}
        self.best_guess_time: Dict[str, float] = {}
        self.drawer_total_pts: Dict[str, int] = {}

        self._tick_task: Optional[asyncio.Task] = None

    def _settings(self) -> Dict[str, Any]:
        return self.room.settings

    def _draw_time(self) -> int:
        return max(20, min(180, int(self._settings().get("draw_time", 80))))

    def _choice_count(self) -> int:
        return max(2, min(5, int(self._settings().get("word_choices", 3))))

    def _max_hints(self) -> int:
        return max(0, min(4, int(self._settings().get("max_hints", 2))))

    async def cleanup(self) -> None:
        if self._tick_task and not self._tick_task.done():
            self._tick_task.cancel()
            try:
                await self._tick_task
            except asyncio.CancelledError:
                pass
        self._tick_task = None

    async def start(self) -> None:
        await self.cleanup()
        connected = self.room.connected_players()
        if len(connected) < 2:
            await self.room.broadcast({
                "type": "system_notice",
                "message": "Need at least 2 players to start Sketch Roulette!",
                "tone": "warn",
            })
            return

        self.mode = str(self._settings().get("ink_mode", "classic"))
        if self.mode not in ("classic", "knockoff", "relay"):
            self.mode = "classic"
        if self.mode == "knockoff" and not self.room.audience_players():
            self.mode = "classic"
            self.room.settings["ink_mode"] = "classic"

        self.total_rounds = max(1, min(10, int(self._settings().get("rounds", 3))))
        self.current_round = 1
        self.used_words.clear()
        self.round_gallery.clear()
        self.first_guess_counts.clear()
        self.best_guess_time.clear()
        self.drawer_total_pts.clear()
        self.room.paused = False

        self.word_pool = collect_words(self._settings().get("packs", []))
        for p in self.room.players.values():
            p.score = 0
            p.guessed = False
            p.round_points = 0
            p.streak = 0

        await self.room.broadcast({
            "type": "game_started",
            "gameId": self.game_id,
            "totalRounds": self.total_rounds,
        })

        if self.mode == "knockoff":
            await self._start_knockoff_round()
        elif self.mode == "relay":
            await self._start_relay_round()
        else:
            self.turn_queue = [p.id for p in connected]
            random.shuffle(self.turn_queue)
            await self._start_next_turn()

        self._tick_task = asyncio.create_task(self._ticker_loop())

    async def reset_to_lobby(self) -> None:
        await self.cleanup()
        self.phase = "lobby"
        self.drawer_id = None
        self.secret_word = ""
        self.word_choices = []
        self.canvas_actions.clear()
        self.stroke_index_by_id.clear()
        self.skip_votes.clear()
        self.knockoff_submissions.clear()
        self.knockoff_votes.clear()
        self.relay_chain.clear()
        self.relay_active_id = None
        self.room.paused = False
        for p in self.room.players.values():
            p.score = 0
            p.guessed = False
            p.round_points = 0
            p.streak = 0
        await self.room.broadcast_state()

    def _draw_words_for_choice(self, count: int) -> List[str]:
        available = [w for w in self.word_pool if w not in self.used_words]
        if len(available) < count:
            self.used_words.clear()
            available = list(self.word_pool)
        if not available:
            available = ["pizza", "rocket", "penguin"]
        return random.sample(available, min(count, len(available)))

    # ---------------- KNOCK-OFF MODE (Speed-Copy) ----------------
    async def _start_knockoff_round(self) -> None:
        self.knockoff_submissions.clear()
        self.knockoff_votes.clear()
        for p in self.room.players.values():
            p.guessed = False
            p.round_points = 0
        self.secret_word = self._draw_words_for_choice(1)[0]
        self.used_words.add(self.secret_word)
        self.phase = "knockoff_draw"
        self.phase_end_ts = time.monotonic() + KNOCKOFF_DRAW_DURATION
        await self.room.broadcast({"type": "draw_clear"})
        await self.room.broadcast_state()

    async def _start_knockoff_vote(self) -> None:
        if self.phase != "knockoff_draw":
            return
        if not self.knockoff_submissions:
            await self._advance_knockoff_or_finish()
            return
        self.phase = "knockoff_vote"
        self.phase_end_ts = time.monotonic() + KNOCKOFF_VOTE_DURATION
        await self.room.broadcast_state()

    async def _end_knockoff_round(self) -> None:
        if self.phase != "knockoff_vote":
            return
        tally: Dict[str, int] = {}
        for tid in self.knockoff_votes.values():
            tally[tid] = tally.get(tid, 0) + 1
        for pid, acts in self.knockoff_submissions.items():
            p = self.room.players.get(pid)
            votes = tally.get(pid, 0)
            pts = 80 + votes * 200
            if p:
                p.round_points = pts
                p.score += pts
                if votes > 0:
                    p.streak += 1
                    self.drawer_total_pts[pid] = self.drawer_total_pts.get(pid, 0) + pts
        if self.knockoff_submissions:
            best_pid = max(self.knockoff_submissions, key=lambda pid: tally.get(pid, 0))
            best_p = self.room.players.get(best_pid)
            if best_p and self.knockoff_submissions[best_pid]:
                self.round_gallery.append({
                    "word": f"{self.secret_word} (Knock-Off)",
                    "drawerName": best_p.name,
                    "drawerAvatar": best_p.avatar,
                    "actions": self.knockoff_submissions[best_pid],
                })
        self.phase = "turn_end"
        self.phase_end_ts = time.monotonic() + TURN_END_DURATION
        await self.room.broadcast_state()

    async def _advance_knockoff_or_finish(self) -> None:
        if self.current_round >= self.total_rounds:
            await self._finish_match()
        else:
            self.current_round += 1
            await self._start_knockoff_round()

    # ---------------- RELAY CHAIN MODE (Telephone) ----------------
    async def _start_relay_round(self) -> None:
        connected = self.room.connected_players()
        if len(connected) < 2:
            await self._finish_match()
            return
        self.relay_order = [p.id for p in connected]
        random.shuffle(self.relay_order)
        self.relay_step = 0
        seed_word = self._draw_words_for_choice(1)[0]
        self.used_words.add(seed_word)
        self.secret_word = seed_word
        self.relay_chain = [{"kind": "seed", "text": seed_word, "byName": "Prompt"}]
        await self._advance_relay_step()

    async def _advance_relay_step(self) -> None:
        if self.relay_step >= len(self.relay_order):
            self.phase = "relay_reveal"
            self.phase_end_ts = time.monotonic() + 8
            for p in self.room.connected_players():
                p.round_points = 120
                p.score += 120
            await self.room.broadcast_state()
            return

        pid = self.relay_order[self.relay_step]
        self.relay_active_id = pid
        self.canvas_actions.clear()
        self.stroke_index_by_id.clear()
        is_draw_step = (self.relay_step % 2 == 0)
        if is_draw_step:
            self.drawer_id = pid
            self.secret_word = str(self.relay_chain[-1].get("text", "rocket"))
            self.phase = "relay_draw"
            self.phase_end_ts = time.monotonic() + RELAY_DRAW_DURATION
            await self.room.broadcast({"type": "draw_clear"})
            await self.room.broadcast_state()
        else:
            self.drawer_id = None
            prev_actions = self.relay_chain[-1].get("actions", [])
            self.canvas_actions = list(prev_actions)
            self.phase = "relay_guess"
            self.phase_end_ts = time.monotonic() + RELAY_GUESS_DURATION
            await self.room.broadcast_state()
            await self.room.send_to(pid, {"type": "canvas_replay", "actions": self.canvas_actions})

    async def _commit_relay_step(self, guess_text: str = "") -> None:
        p = self.room.players.get(self.relay_active_id or "")
        name = p.name if p else "Player"
        avatar = p.avatar if p else "fox"
        if self.phase == "relay_draw":
            self.relay_chain.append({
                "kind": "draw",
                "byName": name,
                "byAvatar": avatar,
                "actions": list(self.canvas_actions),
            })
            if self.canvas_actions:
                self.round_gallery.append({
                    "word": self.secret_word,
                    "drawerName": name,
                    "drawerAvatar": avatar,
                    "actions": list(self.canvas_actions),
                })
        elif self.phase == "relay_guess":
            safe = bool(self._settings().get("safe_mode", False))
            clean = filter_family_text(guess_text.strip()[:48] or "mystery doodle", safe)
            self.relay_chain.append({
                "kind": "guess",
                "byName": name,
                "byAvatar": avatar,
                "text": clean,
            })
        self.relay_step += 1
        await self._advance_relay_step()

    # ---------------- CLASSIC MODE ----------------
    async def _start_next_turn(self) -> None:
        while self.turn_queue:
            candidate_id = self.turn_queue.pop(0)
            player = self.room.players.get(candidate_id)
            if player and player.connected:
                self.drawer_id = candidate_id
                break
        else:
            if self.current_round >= self.total_rounds:
                await self._finish_match()
                return
            self.current_round += 1
            connected = self.room.connected_players()
            if len(connected) < 2:
                await self._finish_match()
                return
            self.turn_queue = [p.id for p in connected]
            random.shuffle(self.turn_queue)
            await self._start_next_turn()
            return

        for p in self.room.players.values():
            p.guessed = False
            p.round_points = 0

        self.phase = "choosing"
        self.secret_word = ""
        self.revealed_indices.clear()
        self.hint_schedule.clear()
        self.canvas_actions.clear()
        self.stroke_index_by_id.clear()
        self.skip_votes.clear()
        self.guess_order.clear()
        self.word_choices = self._draw_words_for_choice(self._choice_count())
        self.phase_end_ts = time.monotonic() + CHOOSE_DURATION

        await self.room.broadcast({"type": "draw_clear"})
        await self.room.broadcast_state()
        drawer = self.room.players.get(self.drawer_id)
        if drawer and drawer.connected:
            await self.room.send_to(drawer.id, {
                "type": "word_choices",
                "choices": self.word_choices,
                "timeLeft": CHOOSE_DURATION,
            })

    async def _begin_drawing(self, chosen_word: str) -> None:
        self.secret_word = chosen_word
        self.used_words.add(chosen_word)
        self.word_choices = []
        self.phase = "drawing"
        self.turn_duration = self._draw_time()
        self.turn_start_ts = time.monotonic()
        self.phase_end_ts = self.turn_start_ts + self.turn_duration
        self.revealed_indices.clear()

        hints = self._max_hints()
        letter_positions = [i for i, ch in enumerate(self.secret_word) if ch.isalnum()]
        max_revealable = max(0, len(letter_positions) - max(2, (len(letter_positions) + 1) // 2))
        actual_hints = min(hints, max_revealable)
        self.hint_schedule = []
        if actual_hints > 0:
            step = self.turn_duration / (actual_hints + 1)
            for k in range(1, actual_hints + 1):
                self.hint_schedule.append(max(5, int(self.turn_duration - k * step)))

        await self.room.broadcast_state()
        if self.drawer_id:
            await self.room.send_to(self.drawer_id, {
                "type": "secret_word",
                "word": self.secret_word,
            })

    async def _reveal_one_hint(self) -> None:
        candidates = [
            i for i, ch in enumerate(self.secret_word)
            if ch.isalnum() and i not in self.revealed_indices
        ]
        if not candidates:
            return
        idx = random.choice(candidates)
        self.revealed_indices.add(idx)
        masked = mask_word(self.secret_word, self.revealed_indices)
        for p in self.room.connected_players():
            if p.id != self.drawer_id:
                await self.room.send_to(p.id, {
                    "type": "hint_update",
                    "maskedWord": masked,
                })
        for ws in list(self.room.spectators.values()):
            if not ws.closed:
                await ws.send_json({"type": "hint_update", "maskedWord": masked})

    async def _end_turn(self, reason: str) -> None:
        if self.phase not in ("choosing", "drawing"):
            return
        self.phase = "turn_end"
        self.phase_end_ts = time.monotonic() + TURN_END_DURATION

        for p in self.room.connected_players():
            if p.id != self.drawer_id and not p.guessed:
                p.streak = 0

        drawer = self.room.players.get(self.drawer_id or "")
        eligible_guessers = [
            p for p in self.room.players.values()
            if p.id != self.drawer_id and not p.is_audience and (p.connected or p.guessed)
        ]
        if drawer and self.guess_order and eligible_guessers:
            ratio = len(self.guess_order) / max(1, len(eligible_guessers))
            drawer_pts = min(450, 60 * len(self.guess_order) + int(150 * ratio))
            drawer.round_points += drawer_pts
            drawer.score += drawer_pts
            self.drawer_total_pts[drawer.id] = self.drawer_total_pts.get(drawer.id, 0) + drawer_pts

        if self.secret_word and self.canvas_actions and drawer:
            self.round_gallery.append({
                "word": self.secret_word,
                "drawerName": drawer.name,
                "drawerAvatar": drawer.avatar,
                "actions": list(self.canvas_actions),
            })
            if len(self.round_gallery) > 8:
                self.round_gallery.pop(0)

        turn_scores = [
            {
                "id": p.id,
                "name": p.name,
                "avatar": p.avatar,
                "roundPoints": p.round_points,
                "totalScore": p.score,
                "guessed": p.guessed,
            }
            for p in sorted(self.room.connected_players(), key=lambda x: x.score, reverse=True)
        ]

        await self.room.broadcast({
            "type": "turn_ended",
            "reason": reason,
            "word": self.secret_word or "(skipped)",
            "drawerId": self.drawer_id,
            "scores": turn_scores,
            "timeLeft": TURN_END_DURATION,
        })
        await self.room.broadcast_state()

    def _compute_awards(self) -> List[Dict[str, str]]:
        awards: List[Dict[str, str]] = []
        if self.best_guess_time:
            pid = min(self.best_guess_time, key=self.best_guess_time.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "⚡ Fastest Fingers",
                    "winner": p.name,
                    "detail": f"Guessed in {self.best_guess_time[pid]:.1f}s",
                })
        if self.drawer_total_pts:
            pid = max(self.drawer_total_pts, key=self.drawer_total_pts.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "🎨 Top Artist",
                    "winner": p.name,
                    "detail": f"{self.drawer_total_pts[pid]} drawer pts",
                })
        return awards

    async def _finish_match(self) -> None:
        self.drawer_id = None
        await self.finish_with_podium(self._compute_awards(), gallery=self.round_gallery)

    async def _ticker_loop(self) -> None:
        try:
            while True:
                await asyncio.sleep(1.0)
                if self.phase in ("lobby", "podium"):
                    return
                if self.room.paused:
                    continue

                connected = self.room.connected_players()
                if len(connected) < 2:
                    await self.room.broadcast({
                        "type": "system_notice",
                        "message": "Not enough players connected — returning to lobby.",
                        "tone": "warn",
                    })
                    await self.reset_to_lobby()
                    return

                left = self._time_left()
                await self.room.broadcast({"type": "timer_tick", "timeLeft": left})

                if self.mode == "knockoff":
                    if self.phase == "knockoff_draw" and left <= 0:
                        await self._start_knockoff_vote()
                    elif self.phase == "knockoff_vote" and left <= 0:
                        await self._end_knockoff_round()
                    elif self.phase == "turn_end" and left <= 0:
                        await self._advance_knockoff_or_finish()
                elif self.mode == "relay":
                    if self.phase in ("relay_draw", "relay_guess") and left <= 0:
                        await self._commit_relay_step("")
                    elif self.phase == "relay_reveal" and left <= 0:
                        if self.current_round >= self.total_rounds:
                            await self._finish_match()
                        else:
                            self.current_round += 1
                            await self._start_relay_round()
                else:
                    if self.phase == "choosing" and left <= 0:
                        fallback = random.choice(self.word_choices) if self.word_choices else "pizza"
                        await self._begin_drawing(fallback)
                    elif self.phase == "drawing":
                        while self.hint_schedule and left <= self.hint_schedule[0]:
                            self.hint_schedule.pop(0)
                            await self._reveal_one_hint()
                        if left <= 0:
                            await self._end_turn("time_up")
                    elif self.phase == "turn_end" and left <= 0:
                        await self._start_next_turn()
        except asyncio.CancelledError:
            return

    async def handle_message(self, player: "Player", msg_type: str, payload: Dict[str, Any]) -> None:
        if msg_type == "choose_word":
            if self.phase == "choosing" and player.id == self.drawer_id:
                word = str(payload.get("word", "")).strip().lower()
                if word in self.word_choices:
                    await self._begin_drawing(word)
            return

        if msg_type == "knockoff_submit" and self.phase == "knockoff_draw" and not player.is_audience:
            clean_actions = _sanitize_actions(payload.get("actions", []), max_actions=300)
            self.knockoff_submissions[player.id] = clean_actions
            player.guessed = True
            if all(p.id in self.knockoff_submissions for p in self.room.connected_players()):
                await self._start_knockoff_vote()
            else:
                await self.room.broadcast_state()
            return

        if msg_type == "knockoff_vote" and self.phase == "knockoff_vote":
            tid = str(payload.get("targetId", ""))
            if tid in self.knockoff_submissions and tid != player.id:
                self.knockoff_votes[player.id] = tid
                voters = self.room.connected_players()
                if voters and all(p.id in self.knockoff_votes for p in voters):
                    await self._end_knockoff_round()
                else:
                    await self.room.broadcast_state()
            return

        if msg_type == "relay_submit":
            if player.id == self.relay_active_id and self.phase in ("relay_draw", "relay_guess"):
                await self._commit_relay_step(str(payload.get("text", "")))
            return

        if msg_type in ("draw_stroke", "draw_fill", "draw_undo", "draw_clear"):
            allowed_draw = (
                (self.phase == "drawing" and player.id == self.drawer_id)
                or (self.phase == "relay_draw" and player.id == self.relay_active_id)
            )
            if not allowed_draw:
                return
            await self._handle_draw_event(player, msg_type, payload)
            return

        if msg_type == "guess_chat":
            await self._handle_chat(player, str(payload.get("text", "")))
            return

        if msg_type == "reaction":
            emoji = str(payload.get("emoji", ""))
            now = time.monotonic()
            if emoji in ALLOWED_REACTIONS and now - self.last_reaction_ts.get(player.id, 0) >= 0.4:
                self.last_reaction_ts[player.id] = now
                await self.room.broadcast({
                    "type": "reaction",
                    "playerId": player.id,
                    "playerName": player.name,
                    "emoji": emoji,
                })
            return

        if msg_type == "skip_turn":
            if self.phase in ("choosing", "drawing"):
                if player.is_host or player.id == self.drawer_id:
                    await self.room.broadcast({
                        "type": "system_notice",
                        "message": f"{player.name} skipped the turn.",
                        "tone": "info",
                    })
                    await self._end_turn("skipped")
                else:
                    self.skip_votes.add(player.id)
                    players = self.room.connected_players()
                    needed = max(2, math.ceil(len(players) / 2))
                    await self.room.broadcast({
                        "type": "skip_vote_update",
                        "votes": len(self.skip_votes),
                        "needed": needed,
                    })
                    if len(self.skip_votes) >= needed:
                        await self.room.broadcast({
                            "type": "system_notice",
                            "message": "Players voted to skip this turn!",
                            "tone": "info",
                        })
                        await self._end_turn("vote_skipped")
            return

        if msg_type == "host_next_phase" and player.is_host:
            if self.mode == "knockoff":
                if self.phase == "knockoff_draw":
                    await self._start_knockoff_vote()
                elif self.phase == "knockoff_vote":
                    await self._end_knockoff_round()
                elif self.phase == "turn_end":
                    await self._advance_knockoff_or_finish()
            elif self.mode == "relay":
                if self.phase in ("relay_draw", "relay_guess"):
                    await self._commit_relay_step("")
                elif self.phase == "relay_reveal":
                    if self.current_round >= self.total_rounds:
                        await self._finish_match()
                    else:
                        self.current_round += 1
                        await self._start_relay_round()
            else:
                if self.phase == "choosing":
                    fallback = random.choice(self.word_choices) if self.word_choices else "pizza"
                    await self._begin_drawing(fallback)
                elif self.phase == "drawing":
                    await self._end_turn("host_next")
                elif self.phase == "turn_end":
                    await self._start_next_turn()
            return

        if msg_type == "play_again":
            if player.is_host and self.phase == "podium":
                await self.reset_to_lobby()
            return

    async def _handle_draw_event(self, player: "Player", msg_type: str, payload: Dict[str, Any]) -> None:
        relay_private = (self.phase == "relay_draw")
        if msg_type == "draw_clear":
            self.canvas_actions.clear()
            self.stroke_index_by_id.clear()
            if not relay_private:
                await self.room.broadcast_except(player.id, {"type": "draw_clear"})
            return

        if msg_type == "draw_undo":
            if not self.canvas_actions:
                return
            removed = self.canvas_actions.pop()
            sid = removed.get("strokeId")
            if sid and sid in self.stroke_index_by_id:
                del self.stroke_index_by_id[sid]
            if not relay_private:
                await self.room.broadcast_except(player.id, {
                    "type": "canvas_replay",
                    "actions": self.canvas_actions,
                })
            return

        if len(self.canvas_actions) >= MAX_ACTIONS_PER_TURN:
            return

        if msg_type == "draw_fill":
            x = _safe_int(payload.get("x"), 0, 0, CANVAS_WIDTH - 1)
            y = _safe_int(payload.get("y"), 0, 0, CANVAS_HEIGHT - 1)
            color = _sanitize_color(payload.get("color"))
            stroke_id = str(payload.get("strokeId", ""))[:40]
            action = {"kind": "fill", "strokeId": stroke_id, "x": x, "y": y, "color": color}
            self.canvas_actions.append(action)
            if not relay_private:
                await self.room.broadcast_except(player.id, {"type": "draw_fill", **action})
            return

        if msg_type == "draw_stroke":
            stroke_id = str(payload.get("strokeId", ""))[:40]
            tool = "eraser" if payload.get("tool") == "eraser" else "pen"
            color = "#ffffff" if tool == "eraser" else _sanitize_color(payload.get("color"))
            size = _safe_int(payload.get("size"), 4, 2, 48)
            raw_points = payload.get("points", [])
            if not isinstance(raw_points, list) or not raw_points:
                return

            clean_points = []
            for pt in raw_points[:120]:
                if isinstance(pt, (list, tuple)) and len(pt) == 2:
                    try:
                        px = round(max(0.0, min(float(CANVAS_WIDTH), float(pt[0]))), 1)
                        py = round(max(0.0, min(float(CANVAS_HEIGHT), float(pt[1]))), 1)
                    except (TypeError, ValueError):
                        continue
                    clean_points.append([px, py])
            if not clean_points:
                return

            if stroke_id and stroke_id in self.stroke_index_by_id:
                idx = self.stroke_index_by_id[stroke_id]
                if 0 <= idx < len(self.canvas_actions):
                    cur_pts = self.canvas_actions[idx]["points"]
                    if len(cur_pts) < 2000:
                        cur_pts.extend(clean_points)
            else:
                action = {
                    "kind": "stroke",
                    "strokeId": stroke_id,
                    "tool": tool,
                    "color": color,
                    "size": size,
                    "points": clean_points,
                }
                if stroke_id:
                    self.stroke_index_by_id[stroke_id] = len(self.canvas_actions)
                self.canvas_actions.append(action)

            if not relay_private:
                await self.room.broadcast_except(player.id, {
                    "type": "draw_stroke",
                    "strokeId": stroke_id,
                    "tool": tool,
                    "color": color,
                    "size": size,
                    "points": clean_points,
                    "isStart": bool(payload.get("isStart", False)),
                })

    async def _handle_chat(self, player: "Player", raw_text: str) -> None:
        safe = bool(self._settings().get("safe_mode", False))
        text = filter_family_text(raw_text.strip(), safe)
        if not text:
            return
        text = text[:120]

        if self.phase != "drawing":
            await self.room.broadcast({
                "type": "chat_message",
                "playerId": player.id,
                "playerName": player.name,
                "avatar": player.avatar,
                "text": text,
                "kind": "normal",
            })
            return

        norm_guess = normalize_guess(raw_text)
        norm_secret = normalize_guess(self.secret_word)

        if player.id == self.drawer_id or player.guessed or player.is_audience:
            safe_text = text
            if norm_secret and norm_secret in norm_guess:
                safe_text = "🤫 [word hidden]"
            await self.room.broadcast({
                "type": "chat_message",
                "playerId": player.id,
                "playerName": player.name,
                "avatar": player.avatar,
                "text": safe_text,
                "kind": "guessed_chat",
            })
            return

        if norm_guess == norm_secret or (norm_secret and norm_guess.replace(" ", "") == norm_secret.replace(" ", "")):
            player.guessed = True
            player.streak += 1
            self.guess_order.append(player.id)
            elapsed = max(0.2, time.monotonic() - self.turn_start_ts)
            if player.id not in self.best_guess_time or elapsed < self.best_guess_time[player.id]:
                self.best_guess_time[player.id] = elapsed

            time_left = self._time_left()
            is_first = len(self.guess_order) == 1
            if is_first:
                self.first_guess_counts[player.id] = self.first_guess_counts.get(player.id, 0) + 1
            first_bonus = 50 if is_first else 0
            streak_bonus = min(100, (player.streak - 1) * 25)
            points = 100 + int(400 * (time_left / max(1, self.turn_duration))) + first_bonus + streak_bonus
            player.round_points += points
            player.score += points

            if is_first and self._settings().get("ink_panic") and time_left > 20:
                self.phase_end_ts = time.monotonic() + 20
                await self.room.broadcast({
                    "type": "system_notice",
                    "message": "⚡ Panic Mode! Clock dropped to 20s!",
                    "tone": "warn",
                })

            await self.room.broadcast({
                "type": "player_guessed",
                "playerId": player.id,
                "playerName": player.name,
                "avatar": player.avatar,
                "points": points,
                "totalScore": player.score,
                "streak": player.streak,
                "isFirst": is_first,
            })
            await self.room.send_to(player.id, {
                "type": "secret_word",
                "word": self.secret_word,
            })

            remaining = [
                p for p in self.room.connected_players()
                if p.id != self.drawer_id and not p.guessed
            ]
            if not remaining:
                await self._end_turn("all_guessed")
            else:
                await self.room.broadcast_state()
            return

        if len(norm_secret) >= 3 and len(norm_guess) >= 2:
            dist = levenshtein(norm_guess, norm_secret)
            threshold = 2 if len(norm_secret) >= 6 else 1
            if dist <= threshold:
                await self.room.send_to(player.id, {
                    "type": "close_guess",
                    "guess": text,
                })
                return

        await self.room.broadcast({
            "type": "chat_message",
            "playerId": player.id,
            "playerName": player.name,
            "avatar": player.avatar,
            "text": text,
            "kind": "normal",
        })

    async def on_spectator_join(self, ws: "WebSocketConnection") -> None:
        if self.phase == "drawing":
            await ws.send_json({"type": "canvas_replay", "actions": self.canvas_actions})

    async def on_player_join(self, player: "Player", is_reconnect: bool) -> None:
        if self.phase == "drawing":
            await self.room.send_to(player.id, {
                "type": "canvas_replay",
                "actions": self.canvas_actions,
            })
            if player.id == self.drawer_id or player.guessed:
                await self.room.send_to(player.id, {
                    "type": "secret_word",
                    "word": self.secret_word,
                })
        elif self.phase == "relay_guess" and player.id == self.relay_active_id:
            await self.room.send_to(player.id, {
                "type": "canvas_replay",
                "actions": self.canvas_actions,
            })
        elif self.phase == "choosing" and player.id == self.drawer_id:
            await self.room.send_to(player.id, {
                "type": "word_choices",
                "choices": self.word_choices,
                "timeLeft": self._time_left(),
            })
        elif self.phase == "podium":
            await self.send_podium_to_player(player, self._compute_awards(), gallery=self.round_gallery)

    async def on_player_leave(self, player: "Player") -> None:
        if player.is_audience:
            return
        connected = self.room.connected_players()
        if len(connected) < 2 and self.phase not in ("lobby", "podium"):
            await self.reset_to_lobby()
            return
        if self.phase in ("choosing", "drawing"):
            if player.id == self.drawer_id:
                await self.room.broadcast({
                    "type": "system_notice",
                    "message": f"{player.name} disconnected — moving to next turn.",
                    "tone": "warn",
                })
                await self._end_turn("drawer_left")
            else:
                remaining = [
                    p for p in connected
                    if p.id != self.drawer_id and not p.guessed
                ]
                if self.phase == "drawing" and not remaining:
                    await self._end_turn("all_guessed")
        elif self.phase == "knockoff_draw":
            if all(p.id in self.knockoff_submissions for p in connected):
                await self._start_knockoff_vote()
        elif self.phase == "knockoff_vote":
            if connected and all(p.id in self.knockoff_votes for p in connected):
                await self._end_knockoff_round()
        elif self.phase in ("relay_draw", "relay_guess") and player.id == self.relay_active_id:
            await self._commit_relay_step("")

    def get_public_state(self, viewer: "Player") -> Dict[str, Any]:
        can_see_word = (
            viewer.id == self.drawer_id
            or viewer.guessed
            or self.phase in ("turn_end", "podium")
            or (self.phase == "knockoff_draw")
            or (self.phase == "relay_draw" and viewer.id == self.relay_active_id)
        )
        word_display = ""
        if self.phase in ("drawing", "turn_end", "knockoff_draw", "knockoff_vote") and self.secret_word:
            word_display = (
                self.secret_word.upper()
                if can_see_word
                else mask_word(self.secret_word, self.revealed_indices)
            )

        knockoff_cards = []
        if self.phase == "knockoff_vote":
            for pid, acts in self.knockoff_submissions.items():
                knockoff_cards.append({
                    "id": pid,
                    "authorName": None,
                    "actions": acts,
                    "isSelf": pid == viewer.id,
                    "votedByYou": self.knockoff_votes.get(viewer.id) == pid,
                })

        return {
            "gameId": self.game_id,
            "displayName": self.display_name,
            "mode": self.mode,
            "phase": self.phase,
            "currentRound": self.current_round,
            "totalRounds": self.total_rounds,
            "drawerId": self.drawer_id,
            "timeLeft": self._time_left(),
            "drawTime": self._draw_time(),
            "maskedWord": word_display,
            "wordLength": len(self.secret_word.replace(" ", "")) if self.secret_word else 0,
            "vanishingInk": bool(self._settings().get("ink_vanishing", False)),
            "panicMode": bool(self._settings().get("ink_panic", False)),
            "knockoffSubmitted": viewer.id in self.knockoff_submissions,
            "knockoffCards": knockoff_cards,
            "relayActiveId": self.relay_active_id,
            "relayWord": self.secret_word if (self.phase == "relay_draw" and viewer.id == self.relay_active_id) else "",
            "relayChain": self.relay_chain if self.phase == "relay_reveal" else [],
            "skipVotes": len(self.skip_votes),
            "skipNeeded": max(2, math.ceil(max(1, len(self.room.connected_players())) / 2)),
        }
