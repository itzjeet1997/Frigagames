"""That's Odd: Friga's 5-category lateral-thinking party game (obvious loses, weirdly relevant wins)."""

import asyncio
import math
import random
import re
import secrets
import time
import unicodedata
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Set

from friga.ai_judge import (
    _compute_scores_from_judgement,
    configured_provider_label,
    judge_thats_odd_round,
)
from friga.games.base import GamePlugin, clean_user_text
from friga.games.ink_rush import levenshtein
from friga.words import THATS_ODD_CATEGORIES, filter_family_text, get_thats_odd_categories

if TYPE_CHECKING:
    from friga.room_manager import Player, Room

VOTE_DURATION = 22
REVEAL_DURATION = 7
REVEAL_AI_DURATION = 10
JUDGING_TIMEOUT = 8


def _norm_answer(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text)
    ascii_ish = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    cleaned = re.sub(r"[^a-z0-9\s]", "", ascii_ish.lower()).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    if cleaned.endswith("s") and len(cleaned) >= 4 and not cleaned.endswith(("ss", "us", "is")):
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
        return levenshtein(ca, cb) <= 1
    return False


ODD_TIER_THEMES: List[Dict[str, Any]] = [
    {
        "id": "oddball",
        "name": "Twist & Oddball",
        "tiers": {
            "most_weird": "🦄 Pure Oddball",
            "weird": "🌀 Plot Twist",
            "clever": "💡 Fresh Spin",
            "safe": "🙂 Played Safe",
            "common": "🐑 Too Obvious",
            "irrelevant": "❌ Way Off",
        },
    },
    {
        "id": "spice",
        "name": "Spice Meter",
        "tiers": {
            "most_weird": "🌋 Extra Spicy",
            "weird": "🌶️ Hot Take",
            "clever": "✨ Light Zest",
            "safe": "🥛 Mild & Safe",
            "common": "🍞 Plain Toast",
            "irrelevant": "🧊 Ice Cold",
        },
    },
    {
        "id": "ladder",
        "name": "Oddity Ladder",
        "tiers": {
            "most_weird": "🤯 Mind-Bender",
            "weird": "🤪 Oddly Good",
            "clever": "🎨 Original",
            "safe": "🤷 Basic",
            "common": "👯 Twin Mind",
            "irrelevant": "🚫 Miss",
        },
    },
    {
        "id": "arcade",
        "name": "Arcade Ranks",
        "tiers": {
            "most_weird": "👑 Legend",
            "weird": "⚡ Wild Card",
            "clever": "🎯 Sharp",
            "safe": "🧱 Standard",
            "common": "😴 NPC",
            "irrelevant": "💥 Zero Hit",
        },
    },
    {
        "id": "kitchen",
        "name": "Secret Sauce",
        "tiers": {
            "most_weird": "👨‍🍳 Masterpiece",
            "weird": "🔮 Secret Sauce",
            "clever": "🍯 Tasty Twist",
            "safe": "🥣 Home Style",
            "common": "🍚 Plain Rice",
            "irrelevant": "🗑️ Burnt!",
        },
    },
]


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
        self.odd_card_map: Dict[str, str] = {}
        self.odd_pid_to_card: Dict[str, str] = {}
        self.odd_votes: Dict[str, str] = {}
        self.offtopic_flags: Dict[str, Set[str]] = {}
        self.voters_done: Set[str] = set()

        self.total_odd_votes: Dict[str, int] = {}
        self.ai_top_counts: Dict[str, int] = {}
        self.common_counts: Dict[str, int] = {}
        self.judge_provider: str = configured_provider_label()
        self.tier_theme: Dict[str, Any] = random.choice(ODD_TIER_THEMES)

        self._tick_task: Optional[asyncio.Task] = None
        self._judge_task: Optional[asyncio.Task] = None

    def _is_ai_mode(self) -> bool:
        return str(self.room.settings.get("odd_mode", "ai")) != "vote"

    def _answer_time(self) -> int:
        return max(20, min(90, int(self.room.settings.get("odd_answer_time", 40))))

    async def cleanup(self) -> None:
        cur = asyncio.current_task()
        for t_attr in ("_tick_task", "_judge_task"):
            task = getattr(self, t_attr, None)
            if task and not task.done() and task is not cur:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
            setattr(self, t_attr, None)

    async def start(self) -> None:
        if self._starting:
            return
        self._starting = True
        try:
            await self.cleanup()
            if len(self.room.connected_players()) < 2:
                await self.room.broadcast({
                    "type": "system_notice",
                    "message": "Need at least 2 players to play That's Odd!",
                    "tone": "warn",
                })
                return

            self.phase = "answering"
            self.clear_pause()
            self.total_rounds = max(1, min(10, int(self.room.settings.get("odd_rounds", 5))))
            self.current_round = 0
            self.used_prompts.clear()
            self.total_odd_votes.clear()
            self.ai_top_counts.clear()
            self.common_counts.clear()
            self.judge_provider = configured_provider_label()
            other_themes = [t for t in ODD_TIER_THEMES if t["id"] != self.tier_theme.get("id")]
            self.tier_theme = random.choice(other_themes or ODD_TIER_THEMES)
            for p in self.room.players.values():
                p.score = 0
                p.round_points = 0
                p.guessed = False
                p.streak = 0

            await self.room.broadcast({"type": "game_started", "gameId": self.game_id})
            await self._start_next_round()
            self._tick_task = asyncio.create_task(self._ticker_loop())
        finally:
            self._starting = False

    async def reset_to_lobby(self) -> None:
        await self.cleanup()
        self.phase = "lobby"
        self.clear_pause()
        self.answers.clear()
        self.shuffled_order.clear()
        self.odd_card_map.clear()
        self.odd_pid_to_card.clear()
        self.odd_votes.clear()
        self.offtopic_flags.clear()
        self.voters_done.clear()
        for p in self.room.players.values():
            p.score = 0
            p.round_points = 0
            p.guessed = False
            p.streak = 0
        await self.room.broadcast_state()

    def _pick_prompt(self) -> None:
        candidates: List[tuple] = []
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
            for cid in valid_cats:
                cat = THATS_ODD_CATEGORIES[cid]
                for prompt in cat["prompts"]:  # type: ignore[index]
                    candidates.append((cid, str(cat["label"]), str(cat["emoji"]), str(prompt)))

        cid, label, emoji, prompt = random.choice(candidates)
        self.used_prompts.add(prompt)
        self.current_category = {"id": cid, "label": label, "emoji": emoji}
        self.current_prompt = prompt

    async def _start_next_round(self) -> None:
        cur = asyncio.current_task()
        if self._judge_task and not self._judge_task.done() and self._judge_task is not cur:
            self._judge_task.cancel()
            try:
                await self._judge_task
            except asyncio.CancelledError:
                pass
        self._judge_task = None

        if self.current_round >= self.total_rounds:
            await self._finish_match()
            return

        self.current_round += 1
        self.phase = "answering"
        self.clear_pause()
        self.answers.clear()
        self.shuffled_order.clear()
        self.odd_card_map.clear()
        self.odd_pid_to_card.clear()
        self.odd_votes.clear()
        self.offtopic_flags.clear()
        self.voters_done.clear()
        for p in self.room.players.values():
            p.round_points = 0
            p.guessed = False

        self._pick_prompt()
        self.phase_end_ts = time.monotonic() + self._answer_time()
        await self.room.broadcast_state()

    def _votable_targets(self, pid: str) -> List[str]:
        return [
            tid for tid, ans in self.answers.items()
            if tid != pid and not ans.get("isCommon", False)
        ]

    async def _begin_voting(self) -> None:
        if self.phase != "answering":
            return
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
        self.odd_card_map.clear()
        self.odd_pid_to_card.clear()
        for pid in self.shuffled_order:
            cid = f"c_{secrets.token_hex(3)}"
            self.odd_card_map[cid] = pid
            self.odd_pid_to_card[pid] = cid

        connected = self.room.connected_players()
        audience = self.room.audience_players()
        all_voters = connected + audience
        any_can_vote = any(len(self._votable_targets(p.id)) > 0 for p in all_voters)

        self.clear_pause()
        if self._is_ai_mode():
            cur = asyncio.current_task()
            if self._judge_task and not self._judge_task.done() and self._judge_task is not cur:
                self._judge_task.cancel()
            self.phase = "judging"
            self.phase_end_ts = time.monotonic() + JUDGING_TIMEOUT
            await self.room.broadcast_state()
            snap_round = self.current_round
            self._judge_task = asyncio.create_task(self._run_ai_judgement(snap_round))
            return

        self.phase = "voting"
        if (len(connected) <= 2 and not audience) or not any_can_vote:
            await self.room.broadcast({
                "type": "system_notice",
                "message": "⚡ Instant Reveal — scoring Unique (+140) vs Common (+50) automatically!",
                "tone": "info",
            })
            await self._reveal_round()
            return

        self.phase_end_ts = time.monotonic() + VOTE_DURATION
        await self.room.broadcast_state()

    async def _run_ai_judgement(self, snap_round: int) -> None:
        try:
            safe_mode = bool(self.room.settings.get("safe_mode", False))
            items = [self.answers[pid] for pid in self.shuffled_order if pid in self.answers]
            verdicts, provider = await judge_thats_odd_round(
                self.current_prompt,
                str(self.current_category.get("label", "Prompt")),
                items,
                safe_mode=safe_mode,
            )
            if self.phase != "judging" or self.current_round != snap_round:
                return
            await self._apply_ai_verdicts(verdicts, provider)
        except asyncio.CancelledError:
            return
        except Exception:
            if self.phase == "judging" and self.current_round == snap_round:
                await self._fallback_ai_reveal()

    async def _fallback_ai_reveal(self) -> None:
        safe_mode = bool(self.room.settings.get("safe_mode", False))
        indexed = []
        for idx, pid in enumerate(self.shuffled_order):
            ans = self.answers.get(pid)
            if not ans:
                continue
            indexed.append({
                "pid": pid,
                "alias": f"a{idx}",
                "text": ans["text"],
                "norm": ans["norm"],
                "isCommon": bool(ans.get("isCommon", False)),
            })
        verdicts, provider = _compute_scores_from_judgement(indexed, None, "smart", safe_mode)
        await self._apply_ai_verdicts(verdicts, provider)

    async def _apply_ai_verdicts(self, verdicts: Dict[str, Dict[str, Any]], provider: str) -> None:
        if self.phase != "judging":
            return
        self.judge_provider = provider or "smart"
        self.phase = "reveal"
        self.clear_pause()
        self.phase_end_ts = time.monotonic() + REVEAL_AI_DURATION

        for pid, ans in self.answers.items():
            v = verdicts.get(pid, {})
            is_common = bool(v.get("isCommon", ans.get("isCommon", False)))
            tier = str(v.get("tier", "clever"))
            pts = max(0, min(100, int(v.get("points", 50))))

            ans["isCommon"] = is_common
            ans["tier"] = tier
            ans["points"] = pts
            ans["votes"] = 0
            ans["offtopicFlags"] = 0
            ans["aiComment"] = str(v.get("aiComment", ""))
            ans["creativity"] = int(v.get("creativity", pts))
            ans["relevance"] = int(v.get("relevance", 0))

            if tier == "common":
                self.common_counts[pid] = self.common_counts.get(pid, 0) + 1
            elif tier in ("weird", "most_weird"):
                self.ai_top_counts[pid] = self.ai_top_counts.get(pid, 0) + 1

            player = self.room.players.get(pid)
            if player:
                if tier in ("clever", "weird", "most_weird"):
                    player.streak += 1
                else:
                    player.streak = 0
                player.round_points = pts
                player.score += pts

        await self.room.broadcast_state()

    async def _reveal_round(self) -> None:
        if self.phase != "voting":
            return
        self.phase = "reveal"
        self.clear_pause()
        self.phase_end_ts = time.monotonic() + REVEAL_DURATION

        connected_count = len(self.room.connected_players())
        offtopic_threshold = max(2, math.ceil(connected_count / 2)) if connected_count >= 3 else 999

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
        elif self.ai_top_counts:
            pid = max(self.ai_top_counts, key=self.ai_top_counts.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                top_badge = self.tier_theme.get("tiers", {}).get("most_weird", "🤖 AI Genius")
                awards.append({
                    "badge": top_badge,
                    "winner": p.name,
                    "detail": f"{self.ai_top_counts[pid]} top-tier AI picks",
                })
        if self.common_counts:
            pid = max(self.common_counts, key=self.common_counts.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                common_badge = (
                    self.tier_theme.get("tiers", {}).get("common", "🐑 Hivemind Twin")
                    if self._is_ai_mode()
                    else "🐑 Hivemind Twin"
                )
                awards.append({
                    "badge": common_badge,
                    "winner": p.name,
                    "detail": f"{self.common_counts[pid]} common answers",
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
                if len(self.room.connected_players()) < 2:
                    await self.reset_to_lobby()
                    return

                left = self._time_left()
                snap_phase = self.phase
                snap_round = self.current_round
                await self.room.broadcast({"type": "timer_tick", "timeLeft": left})
                if self.phase != snap_phase or self.current_round != snap_round or self.room.paused:
                    continue
                if self._time_left() <= 0:
                    if self.phase == "answering":
                        await self._begin_voting()
                    elif self.phase == "judging":
                        cur = asyncio.current_task()
                        if self._judge_task and not self._judge_task.done() and self._judge_task is not cur:
                            self._judge_task.cancel()
                        await self._fallback_ai_reveal()
                    elif self.phase == "voting":
                        await self._reveal_round()
                    elif self.phase == "reveal":
                        await self._start_next_round()
        except asyncio.CancelledError:
            return

    async def handle_message(self, player: "Player", msg_type: str, payload: Dict[str, Any]) -> None:
        safe = bool(self.room.settings.get("safe_mode", False))
        if msg_type == "odd_submit_answer" and self.phase == "answering" and not player.is_audience:
            raw = filter_family_text(clean_user_text(payload.get("text", ""), max_len=64), safe)
            norm = _norm_answer(raw)
            if not raw or not norm:
                await self.room.send_to(player.id, {
                    "type": "system_notice",
                    "message": "Type at least one letter or number for your answer!",
                    "tone": "warn",
                })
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
            if all(p.id in self.answers for p in self.room.connected_players()):
                await self._begin_voting()
            else:
                await self.room.broadcast_state()
            return

        if msg_type == "odd_vote" and self.phase == "voting":
            raw_tid = str(payload.get("targetId", ""))
            target_id = self.odd_card_map.get(raw_tid, "")
            if target_id in self.answers and target_id != player.id and not self.answers[target_id].get("isCommon", False):
                self.odd_votes[player.id] = target_id
                self.voters_done.add(player.id)
                if player.id in self.offtopic_flags.get(target_id, set()):
                    self.offtopic_flags[target_id].discard(player.id)
                await self._check_all_voted()
                if self.phase == "voting":
                    await self.room.broadcast_state()
            return

        if msg_type == "odd_flag_offtopic" and self.phase == "voting" and not player.is_audience:
            if len(self.room.connected_players()) < 3:
                return
            raw_tid = str(payload.get("targetId", ""))
            target_id = self.odd_card_map.get(raw_tid, "")
            if target_id in self.answers and target_id != player.id:
                bucket = self.offtopic_flags.setdefault(target_id, set())
                if player.id in bucket:
                    bucket.remove(player.id)
                else:
                    bucket.add(player.id)
                    if self.odd_votes.get(player.id) == target_id:
                        del self.odd_votes[player.id]
                        self.voters_done.discard(player.id)
                await self.room.broadcast_state()
            return

        if msg_type == "odd_done_voting" and self.phase == "voting":
            if len(self._votable_targets(player.id)) > 0:
                await self.room.send_to(player.id, {
                    "type": "system_notice",
                    "message": "🔥 Pick an Out-of-the-Box card to cast your vote!",
                    "tone": "warn",
                })
                return
            self.voters_done.add(player.id)
            await self._check_all_voted()
            if self.phase == "voting":
                await self.room.broadcast_state()
            return

        if msg_type == "host_next_phase" and player.is_host:
            self.clear_pause()
            if self.phase == "answering":
                await self._begin_voting()
            elif self.phase == "judging":
                if self._judge_task and not self._judge_task.done():
                    self._judge_task.cancel()
                await self._fallback_ai_reveal()
            elif self.phase == "voting":
                await self._reveal_round()
            elif self.phase == "reveal":
                await self._start_next_round()
            return

        if msg_type == "guess_chat":
            await self.emit_chat(player, payload.get("text", ""))
            return

        if msg_type == "play_again" and player.is_host and self.phase == "podium":
            await self.reset_to_lobby()

    async def _check_all_voted(self) -> None:
        connected = self.room.connected_players()
        if all(p.id in self.voters_done for p in connected):
            await self._reveal_round()

    async def on_player_join(self, player: "Player", is_reconnect: bool) -> None:
        if self.phase == "podium":
            await self.send_podium_to_player(player, self._compute_awards())

    async def on_player_leave(self, player: "Player") -> None:
        if player.is_audience:
            return
        if self.phase in ("answering", "voting", "reveal"):
            connected = self.room.connected_players()
            if len(connected) < 2:
                await self.reset_to_lobby()
                return
            if self.phase == "answering" and all(p.id in self.answers for p in connected):
                await self._begin_voting()
            elif self.phase == "voting" and all(p.id in self.voters_done for p in connected):
                await self._reveal_round()

    def get_public_state(self, viewer: "Player") -> Dict[str, Any]:
        cards = []
        for idx, pid in enumerate(self.shuffled_order):
            ans = self.answers.get(pid)
            if not ans:
                continue
            author = self.room.players.get(pid)
            show_author = self.phase == "reveal" or pid == viewer.id
            cid = self.odd_pid_to_card.get(pid, f"c_{idx}")
            cards.append({
                "id": cid,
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
                "aiComment": ans.get("aiComment", "") if self.phase == "reveal" else "",
                "creativity": ans.get("creativity", 0) if self.phase == "reveal" else 0,
            })

        return {
            "gameId": self.game_id,
            "displayName": self.display_name,
            "mode": "ai" if self._is_ai_mode() else "vote",
            "judgeProvider": self.judge_provider,
            "aiConfigured": configured_provider_label() != "smart",
            "tierTheme": self.tier_theme,
            "phase": self.phase,
            "currentRound": self.current_round,
            "totalRounds": self.total_rounds,
            "timeLeft": self._time_left(),
            "category": self.current_category,
            "prompt": self.current_prompt,
            "submittedCount": len(self.answers),
            "yourAnswer": self.answers.get(viewer.id, {}).get("text", ""),
            "cards": cards,
            "totalVotes": len(self.odd_votes),
            "hasCrowd": bool(self.room.audience_players()),
            "doneVoting": viewer.id in self.voters_done,
            "canSkipVote": len(self._votable_targets(viewer.id)) == 0,
        }
