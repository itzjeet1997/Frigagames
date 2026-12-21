"""That's Odd: Friga's 5-category lateral-thinking party game (obvious loses, weirdly relevant wins)."""

import asyncio
import math
import random
import re
import time
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Set

from friga.games.base import GamePlugin
from friga.games.ink_rush import levenshtein
from friga.words import THATS_ODD_CATEGORIES, filter_family_text, get_thats_odd_categories

if TYPE_CHECKING:
    from friga.room_manager import Player, Room

VOTE_DURATION = 22
REVEAL_DURATION = 7

BOT_ANSWERS = [
    "A melting ice cube wearing sunglasses",
    "Grandma's haunted toaster",
    "Sparkly duct tape",
    "An overly confident pigeon",
    "Leftover birthday garlic bread",
    "A kazoo solo at midnight",
    "Expired coupons",
    "A tiny umbrella for a squirrel",
]


def _norm_answer(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]", "", text.lower()).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    if cleaned.endswith("s") and len(cleaned) > 4:
        cleaned = cleaned[:-1]
    return cleaned


def _answers_similar(a: str, b: str) -> bool:
    if a == b:
        return True
    ca, cb = a.replace(" ", ""), b.replace(" ", "")
    if ca == cb:
        return True
    max_len = max(len(ca), len(cb))
    if max_len >= 6:
        return levenshtein(ca, cb) <= 2
    if max_len >= 4:
        return levenshtein(ca, cb) <= 1
    return False


class ThatsOddGame(GamePlugin):
    """Prompt -> Answer -> Relevance & Weirdness Vote -> Reveal."""

    game_id = "thats_odd"
    display_name = "That's Odd"

    def __init__(self, room: "Room") -> None:
        super().__init__(room)
        self.phase = "lobby"
        self.current_round = 0
        self.total_rounds = 5
        self.phase_end_ts: float = 0.0

        self.current_category: Dict[str, str] = {}
        self.current_prompt: str = ""
        self.used_prompts: Set[str] = set()

        self.answers: Dict[str, Dict[str, Any]] = {}
        self.shuffled_order: List[str] = []
        self.odd_votes: Dict[str, str] = {}
        self.offtopic_flags: Dict[str, Set[str]] = {}
        self.voters_done: Set[str] = set()

        self.total_odd_votes: Dict[str, int] = {}
        self.common_counts: Dict[str, int] = {}

        self._tick_task: Optional[asyncio.Task] = None
        self._bot_task: Optional[asyncio.Task] = None

    def _answer_time(self) -> int:
        return max(20, min(90, int(self.room.settings.get("odd_answer_time", 40))))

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
        if len(self.room.connected_players()) < 2:
            await self.room.broadcast({
                "type": "system_notice",
                "message": "Need at least 2 players (or add a Practice Bot) to play That's Odd!",
                "tone": "warn",
            })
            return

        self.total_rounds = max(1, min(10, int(self.room.settings.get("odd_rounds", 5))))
        self.current_round = 0
        self.used_prompts.clear()
        self.total_odd_votes.clear()
        self.common_counts.clear()
        for p in self.room.players.values():
            p.score = 0
            p.round_points = 0
            p.guessed = False

        await self.room.broadcast({"type": "game_started", "gameId": self.game_id})
        await self._start_next_round()
        self._tick_task = asyncio.create_task(self._ticker_loop())

    async def reset_to_lobby(self) -> None:
        await self.cleanup()
        self.phase = "lobby"
        self.answers.clear()
        self.odd_votes.clear()
        self.offtopic_flags.clear()
        self.voters_done.clear()
        for p in self.room.players.values():
            p.score = 0
            p.round_points = 0
            p.guessed = False
        await self.room.broadcast_state()

    def _pick_prompt(self) -> None:
        custom_prompts = [
            str(p).strip()
            for p in self.room.settings.get("odd_custom_prompts", [])
            if str(p).strip()
        ]
        custom_only = bool(self.room.settings.get("odd_custom_only", False))

        candidates: List[tuple] = []
        for cp in custom_prompts:
            if cp not in self.used_prompts:
                candidates.append(("custom", "Inside Jokes", "✨", cp))

        if not (custom_only and custom_prompts):
            active_cats = self.room.settings.get("odd_categories") or list(THATS_ODD_CATEGORIES.keys())
            valid_cats = [c for c in active_cats if c in THATS_ODD_CATEGORIES]
            if not valid_cats:
                valid_cats = list(THATS_ODD_CATEGORIES.keys())
            for cid in valid_cats:
                cat = THATS_ODD_CATEGORIES[cid]
                for prompt in cat["prompts"]:  # type: ignore[index]
                    if str(prompt) not in self.used_prompts:
                        candidates.append((cid, str(cat["label"]), str(cat["emoji"]), str(prompt)))

        if not candidates:
            self.used_prompts.clear()
            if custom_only and custom_prompts:
                candidates = [("custom", "Inside Jokes", "✨", cp) for cp in custom_prompts]
            else:
                for cid, cat in THATS_ODD_CATEGORIES.items():
                    for prompt in cat["prompts"]:  # type: ignore[index]
                        candidates.append((cid, str(cat["label"]), str(cat["emoji"]), str(prompt)))

        cid, label, emoji, prompt = random.choice(candidates)
        self.used_prompts.add(prompt)
        self.current_category = {"id": cid, "label": label, "emoji": emoji}
        self.current_prompt = prompt

    async def _start_next_round(self) -> None:
        await self._cancel_bot_task()
        if self.current_round >= self.total_rounds:
            await self._finish_match()
            return

        self.current_round += 1
        self.phase = "answering"
        self.answers.clear()
        self.shuffled_order.clear()
        self.odd_votes.clear()
        self.offtopic_flags.clear()
        self.voters_done.clear()
        for p in self.room.players.values():
            p.round_points = 0
            p.guessed = False

        self._pick_prompt()
        self.phase_end_ts = time.monotonic() + self._answer_time()
        await self.room.broadcast_state()

        if any(p.is_bot for p in self.room.connected_players()):
            self._bot_task = asyncio.create_task(self._bots_submit_answers())

    async def _bots_submit_answers(self) -> None:
        try:
            bots = [p for p in self.room.connected_players() if p.is_bot]
            pool = list(BOT_ANSWERS)
            random.shuffle(pool)
            for idx, bot in enumerate(bots):
                await asyncio.sleep(random.uniform(1.2, 2.5))
                if self.phase != "answering":
                    return
                ans_text = pool[idx % len(pool)]
                await self.handle_message(bot, "odd_submit_answer", {"text": ans_text})
        except asyncio.CancelledError:
            return

    async def _bots_cast_votes(self) -> None:
        try:
            bots = [p for p in self.room.connected_players() if p.is_bot]
            for bot in bots:
                await asyncio.sleep(random.uniform(1.0, 2.0))
                if self.phase != "voting":
                    return
                targets = [pid for pid in self.answers if pid != bot.id]
                if targets:
                    await self.handle_message(bot, "odd_vote", {"targetId": random.choice(targets)})
                else:
                    await self.handle_message(bot, "odd_done_voting", {})
        except asyncio.CancelledError:
            return

    async def _begin_voting(self) -> None:
        await self._cancel_bot_task()
        if not self.answers:
            await self.room.broadcast({
                "type": "system_notice",
                "message": "No answers submitted — moving to next prompt!",
                "tone": "info",
            })
            await self._start_next_round()
            return

        # Fuzzy duplicate detection across submitted answers
        items = list(self.answers.values())
        for i, ans_a in enumerate(items):
            for j, ans_b in enumerate(items):
                if i != j and _answers_similar(ans_a["norm"], ans_b["norm"]):
                    ans_a["isCommon"] = True
                    break

        self.shuffled_order = list(self.answers.keys())
        random.shuffle(self.shuffled_order)
        self.phase = "voting"
        self.phase_end_ts = time.monotonic() + VOTE_DURATION
        await self.room.broadcast_state()

        if any(p.is_bot for p in self.room.connected_players()):
            self._bot_task = asyncio.create_task(self._bots_cast_votes())

    async def _reveal_round(self) -> None:
        await self._cancel_bot_task()
        self.phase = "reveal"
        self.phase_end_ts = time.monotonic() + REVEAL_DURATION

        connected_count = max(2, len(self.room.connected_players()))
        offtopic_threshold = max(1, math.ceil((connected_count - 1) / 2))

        vote_tally: Dict[str, int] = {}
        for target_id in self.odd_votes.values():
            vote_tally[target_id] = vote_tally.get(target_id, 0) + 1

        for pid, ans in self.answers.items():
            flags = len(self.offtopic_flags.get(pid, set()))
            votes = vote_tally.get(pid, 0)
            is_offtopic = flags >= offtopic_threshold
            if is_offtopic:
                pts = 0
                tier = "offtopic"
            elif ans["isCommon"]:
                pts = 50 + votes * 40
                tier = "common"
                self.common_counts[pid] = self.common_counts.get(pid, 0) + 1
            elif votes > 0:
                pts = 150 + votes * 110
                tier = "out_of_box"
                self.total_odd_votes[pid] = self.total_odd_votes.get(pid, 0) + votes
            else:
                pts = 140
                tier = "unique"

            ans["votes"] = votes
            ans["offtopicFlags"] = flags
            ans["points"] = pts
            ans["tier"] = tier

            player = self.room.players.get(pid)
            if player:
                if tier in ("unique", "out_of_box"):
                    player.streak += 1
                    streak_bonus = min(120, (player.streak - 1) * 40)
                    pts += streak_bonus
                    ans["points"] = pts
                else:
                    player.streak = 0
                player.round_points = pts
                player.score += pts

        await self.room.broadcast_state()

    def _compute_awards(self) -> List[Dict[str, str]]:
        awards: List[Dict[str, str]] = []
        if self.total_odd_votes:
            pid = max(self.total_odd_votes, key=self.total_odd_votes.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "🤯 Chaos Brain",
                    "winner": p.name,
                    "detail": f"{self.total_odd_votes[pid]} Out-of-the-Box votes",
                })
        if self.common_counts:
            pid = max(self.common_counts, key=self.common_counts.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "🐑 Hivemind Twin",
                    "winner": p.name,
                    "detail": f"{self.common_counts[pid]} common answers",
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
                if len(self.room.connected_players()) < 2:
                    await self.reset_to_lobby()
                    return

                left = self._time_left()
                await self.room.broadcast({"type": "timer_tick", "timeLeft": left})
                if left <= 0:
                    if self.phase == "answering":
                        await self._begin_voting()
                    elif self.phase == "voting":
                        await self._reveal_round()
                    elif self.phase == "reveal":
                        await self._start_next_round()
        except asyncio.CancelledError:
            return

    async def handle_message(self, player: "Player", msg_type: str, payload: Dict[str, Any]) -> None:
        safe = bool(self.room.settings.get("safe_mode", False))
        if msg_type == "odd_submit_answer" and self.phase == "answering" and not player.is_audience:
            raw = filter_family_text(" ".join(str(payload.get("text", "")).strip().split())[:64], safe)
            if not raw:
                return
            norm = _norm_answer(raw)
            if not norm:
                return
            self.answers[player.id] = {
                "id": player.id,
                "text": raw,
                "norm": norm,
                "isCommon": False,
                "votes": 0,
                "offtopicFlags": 0,
                "points": 0,
                "tier": "pending",
            }
            player.guessed = True
            await self.room.broadcast_state()
            if all(p.id in self.answers for p in self.room.connected_players()):
                await self._begin_voting()
            return

        if msg_type == "odd_vote" and self.phase == "voting":
            target_id = str(payload.get("targetId", ""))
            if target_id in self.answers and target_id != player.id:
                self.odd_votes[player.id] = target_id
                self.voters_done.add(player.id)
                await self.room.broadcast_state()
                await self._check_all_voted()
            return

        if msg_type == "odd_flag_offtopic" and self.phase == "voting":
            target_id = str(payload.get("targetId", ""))
            if target_id in self.answers and target_id != player.id:
                bucket = self.offtopic_flags.setdefault(target_id, set())
                if player.id in bucket:
                    bucket.remove(player.id)
                else:
                    bucket.add(player.id)
                    if self.odd_votes.get(player.id) == target_id:
                        del self.odd_votes[player.id]
                await self.room.broadcast_state()
            return

        if msg_type == "odd_done_voting" and self.phase == "voting":
            self.voters_done.add(player.id)
            await self.room.broadcast_state()
            await self._check_all_voted()
            return

        if msg_type == "guess_chat":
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

    async def _check_all_voted(self) -> None:
        connected = self.room.connected_players()
        if all(p.id in self.voters_done for p in connected):
            await self._reveal_round()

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
        if self.phase in ("answering", "voting", "reveal") and len(self.room.connected_players()) < 2:
            await self.reset_to_lobby()

    def get_public_state(self, viewer: "Player") -> Dict[str, Any]:
        cards = []
        for idx, pid in enumerate(self.shuffled_order):
            ans = self.answers.get(pid)
            if not ans:
                continue
            author = self.room.players.get(pid)
            show_author = self.phase == "reveal" or pid == viewer.id
            cards.append({
                "id": pid,
                "label": f"Answer #{idx + 1}",
                "text": ans["text"],
                "isSelf": pid == viewer.id,
                "isCommon": ans["isCommon"],
                "authorName": author.name if (show_author and author) else None,
                "authorAvatar": author.avatar if (show_author and author) else None,
                "votes": ans["votes"] if self.phase == "reveal" else 0,
                "flaggedByYou": viewer.id in self.offtopic_flags.get(pid, set()),
                "flagCount": len(self.offtopic_flags.get(pid, set())),
                "votedByYou": self.odd_votes.get(viewer.id) == pid,
                "points": ans["points"] if self.phase == "reveal" else 0,
                "tier": ans["tier"] if self.phase == "reveal" else "pending",
            })

        return {
            "gameId": self.game_id,
            "displayName": self.display_name,
            "phase": self.phase,
            "currentRound": self.current_round,
            "totalRounds": self.total_rounds,
            "timeLeft": self._time_left(),
            "category": self.current_category,
            "prompt": self.current_prompt,
            "categoriesCatalog": get_thats_odd_categories(),
            "submittedCount": len(self.answers),
            "yourAnswer": self.answers.get(viewer.id, {}).get("text", ""),
            "cards": cards,
            "totalVotes": len(self.odd_votes),
            "doneVoting": viewer.id in self.voters_done,
        }
