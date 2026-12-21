"""Hidden Mole: Friga's undercover social-bluffing party game."""

import asyncio
import math
import random
import time
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Set

from friga.games.base import GamePlugin
from friga.words import HIDDEN_MOLE_DECK, HIDDEN_MOLE_PAIRS, filter_family_text

if TYPE_CHECKING:
    from friga.room_manager import Player, Room

ROLE_REVEAL_SECONDS = 12
VOTE_SECONDS = 35
MOLE_GUESS_SECONDS = 15
ROUND_END_SECONDS = 8

BOT_CITIZEN_CLUES = ["classic", "favorite", "weekend", "familiar", "iconic", "chill"]
BOT_MOLE_CLUES = ["interesting", "depends", "vibes", "classic", "maybe", "usual"]


class HiddenMoleGame(GamePlugin):
    """Secret Word vs Undercover Mole social deduction game."""

    game_id = "hidden_mole"
    display_name = "House of Decoy"

    def __init__(self, room: "Room") -> None:
        super().__init__(room)
        self.phase = "lobby"
        self.current_round = 0
        self.total_rounds = 3
        self.phase_end_ts: float = 0.0

        self.used_words: Set[str] = set()
        self.category: str = ""
        self.secret_word: str = ""
        self.decoy_word: str = ""
        self.mole_ids: Set[str] = set()
        self.ready_players: Set[str] = set()

        self.turn_order: List[str] = []
        self.active_speaker_id: Optional[str] = None
        self.clues: List[Dict[str, str]] = []
        self.discussion_ready: Set[str] = set()
        self.votes: Dict[str, str] = {}
        self.caught_mole_id: Optional[str] = None
        self.mole_guess_result: Optional[Dict[str, Any]] = None
        self.round_summary: str = ""

        # Awards tracking
        self.detective_hits: Dict[str, int] = {}
        self.mole_points: Dict[str, int] = {}

        self._tick_task: Optional[asyncio.Task] = None
        self._bot_task: Optional[asyncio.Task] = None

    def _clue_time(self) -> int:
        return max(15, min(60, int(self.room.settings.get("mole_clue_time", 25))))

    def _discussion_time(self) -> int:
        return max(0, min(60, int(self.room.settings.get("mole_discussion_time", 20))))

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
        if len(self.room.connected_players()) < 3:
            await self.room.broadcast({
                "type": "system_notice",
                "message": "House of Decoy needs at least 3 players (or add Practice Bots)!",
                "tone": "warn",
            })
            return

        self.total_rounds = max(1, min(8, int(self.room.settings.get("mole_rounds", 3))))
        self.current_round = 0
        self.used_words.clear()
        self.detective_hits.clear()
        self.mole_points.clear()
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
        self.secret_word = ""
        self.decoy_word = ""
        self.mole_ids.clear()
        self.clues.clear()
        self.votes.clear()
        self.ready_players.clear()
        self.active_speaker_id = None
        for p in self.room.players.values():
            p.score = 0
            p.round_points = 0
            p.guessed = False
        await self.room.broadcast_state()

    async def _start_next_round(self) -> None:
        await self._cancel_bot_task()
        if self.current_round >= self.total_rounds:
            await self._finish_match()
            return

        connected = self.room.connected_players()
        if len(connected) < 3:
            await self._finish_match()
            return

        self.current_round += 1
        self.clues.clear()
        self.votes.clear()
        self.ready_players.clear()
        self.caught_mole_id = None
        self.mole_guess_result = None
        self.round_summary = ""
        for p in self.room.players.values():
            p.round_points = 0
            p.guessed = False

        mode = str(self.room.settings.get("mole_mode", "pairs"))
        if mode == "pairs" and HIDDEN_MOLE_PAIRS:
            avail_pairs = [p for p in HIDDEN_MOLE_PAIRS if f"{p['a']}|{p['b']}" not in self.used_words]
            if not avail_pairs:
                self.used_words.clear()
                avail_pairs = list(HIDDEN_MOLE_PAIRS)
            picked = random.choice(avail_pairs)
            self.used_words.add(f"{picked['a']}|{picked['b']}")
            self.category = picked["category"]
            if random.random() < 0.5:
                self.secret_word, self.decoy_word = picked["a"], picked["b"]
            else:
                self.secret_word, self.decoy_word = picked["b"], picked["a"]
        else:
            available = [d for d in HIDDEN_MOLE_DECK if d["word"] not in self.used_words]
            if not available:
                self.used_words.clear()
                available = list(HIDDEN_MOLE_DECK)
            picked = random.choice(available)
            self.used_words.add(picked["word"])
            self.category = picked["category"]
            self.secret_word = picked["word"]
            self.decoy_word = ""

        mole_count = 2 if (len(connected) >= 7 and self.room.settings.get("mole_two_moles")) else 1
        self.mole_ids = {p.id for p in random.sample(connected, mole_count)}
        self.turn_order = [p.id for p in connected]
        random.shuffle(self.turn_order)

        self.phase = "role_reveal"
        self.phase_end_ts = time.monotonic() + ROLE_REVEAL_SECONDS
        await self.room.broadcast_state()

        if any(p.is_bot for p in connected):
            self._bot_task = asyncio.create_task(self._bots_ready())

    async def _bots_ready(self) -> None:
        try:
            await asyncio.sleep(1.2)
            for p in list(self.room.connected_players()):
                if p.is_bot and self.phase == "role_reveal":
                    await self.handle_message(p, "mole_ready", {})
        except asyncio.CancelledError:
            return

    async def _bot_drop_clue(self, bot: "Player") -> None:
        try:
            await asyncio.sleep(random.uniform(1.4, 2.4))
            if self.phase != "clue_turn" or self.active_speaker_id != bot.id:
                return
            clue = random.choice(BOT_MOLE_CLUES if bot.id in self.mole_ids else BOT_CITIZEN_CLUES)
            await self.handle_message(bot, "mole_submit_clue", {"clue": clue})
        except asyncio.CancelledError:
            return

    async def _bots_cast_votes(self) -> None:
        try:
            for p in list(self.room.connected_players()):
                if p.is_bot and self.phase == "mole_vote":
                    await asyncio.sleep(random.uniform(1.0, 2.0))
                    if self.phase != "mole_vote":
                        return
                    targets = [c.id for c in self.room.connected_players() if c.id != p.id]
                    if targets:
                        await self.handle_message(p, "mole_cast_vote", {"targetId": random.choice(targets)})
        except asyncio.CancelledError:
            return

    async def _bot_final_guess(self, bot: "Player") -> None:
        try:
            await asyncio.sleep(1.8)
            if self.phase == "mole_guess" and self.caught_mole_id == bot.id:
                same_cat = [d["word"] for d in HIDDEN_MOLE_DECK if d["category"] == self.category]
                for pair in HIDDEN_MOLE_PAIRS:
                    if pair["category"] == self.category:
                        same_cat.extend([pair["a"], pair["b"]])
                guess = random.choice(same_cat) if same_cat else "coffee"
                await self.handle_message(bot, "mole_final_guess", {"guess": guess})
        except asyncio.CancelledError:
            return

    async def _advance_clue_turn(self) -> None:
        await self._cancel_bot_task()
        while self.turn_order:
            next_id = self.turn_order.pop(0)
            p = self.room.players.get(next_id)
            if p and p.connected:
                self.active_speaker_id = next_id
                self.phase = "clue_turn"
                self.phase_end_ts = time.monotonic() + self._clue_time()
                await self.room.broadcast_state()
                if p.is_bot:
                    self._bot_task = asyncio.create_task(self._bot_drop_clue(p))
                return

        self.active_speaker_id = None
        disc_time = self._discussion_time()
        if disc_time > 0:
            self.discussion_ready.clear()
            self.phase = "discussion"
            self.phase_end_ts = time.monotonic() + disc_time
            await self.room.broadcast_state()
            return
        await self._start_mole_vote()

    async def _start_mole_vote(self) -> None:
        self.phase = "mole_vote"
        self.phase_end_ts = time.monotonic() + VOTE_SECONDS
        await self.room.broadcast_state()
        if any(p.is_bot for p in self.room.connected_players()):
            self._bot_task = asyncio.create_task(self._bots_cast_votes())

    async def _tally_votes(self) -> None:
        await self._cancel_bot_task()
        tally: Dict[str, int] = {}
        for target_id in self.votes.values():
            tally[target_id] = tally.get(target_id, 0) + 1

        suspected_id: Optional[str] = None
        if tally:
            top_votes = max(tally.values())
            top_candidates = [pid for pid, cnt in tally.items() if cnt == top_votes]
            if len(top_candidates) == 1:
                suspected_id = top_candidates[0]

        if suspected_id and suspected_id in self.mole_ids:
            self.caught_mole_id = suspected_id
            self.phase = "mole_guess"
            self.phase_end_ts = time.monotonic() + MOLE_GUESS_SECONDS
            for p in self.room.connected_players():
                if p.id not in self.mole_ids and self.votes.get(p.id) in self.mole_ids:
                    p.round_points += 200
                    p.score += 200
                    self.detective_hits[p.id] = self.detective_hits.get(p.id, 0) + 1
            await self.room.broadcast_state()
            caught = self.room.players.get(suspected_id)
            if caught and caught.is_bot:
                self._bot_task = asyncio.create_task(self._bot_final_guess(caught))
            return

        for mid in self.mole_ids:
            mole = self.room.players.get(mid)
            if mole:
                mole.round_points += 300
                mole.score += 300
                self.mole_points[mid] = self.mole_points.get(mid, 0) + 300
        for p in self.room.connected_players():
            if p.id not in self.mole_ids and self.votes.get(p.id) in self.mole_ids:
                p.round_points += 100
                p.score += 100
                self.detective_hits[p.id] = self.detective_hits.get(p.id, 0) + 1

        self.round_summary = (
            "Tie vote — the Decoy slipped away!"
            if not suspected_id
            else "Wrong suspect! The Decoy blended right in."
        )
        await self._enter_round_end()

    async def _enter_round_end(self) -> None:
        await self._cancel_bot_task()
        self.phase = "round_end"
        self.phase_end_ts = time.monotonic() + ROUND_END_SECONDS
        await self.room.broadcast_state()

    def _compute_awards(self) -> List[Dict[str, str]]:
        awards: List[Dict[str, str]] = []
        if self.detective_hits:
            pid = max(self.detective_hits, key=self.detective_hits.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "🔍 Sharp Detective",
                    "winner": p.name,
                    "detail": f"{self.detective_hits[pid]} Mole catches",
                })
        if self.mole_points:
            pid = max(self.mole_points, key=self.mole_points.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "🎭 Smooth Operator",
                    "winner": p.name,
                    "detail": f"{self.mole_points[pid]} Mole pts",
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
                if len(self.room.connected_players()) < 3:
                    await self.room.broadcast({
                        "type": "system_notice",
                        "message": "House of Decoy needs 3+ players — returning to lobby.",
                        "tone": "warn",
                    })
                    await self.reset_to_lobby()
                    return

                left = self._time_left()
                await self.room.broadcast({"type": "timer_tick", "timeLeft": left})
                if left <= 0:
                    if self.phase == "role_reveal":
                        await self._advance_clue_turn()
                    elif self.phase == "clue_turn":
                        if self.active_speaker_id:
                            sp = self.room.players.get(self.active_speaker_id)
                            self.clues.append({
                                "playerId": self.active_speaker_id,
                                "name": sp.name if sp else "Player",
                                "avatar": sp.avatar if sp else "fox",
                                "clue": "(passed)",
                            })
                        await self._advance_clue_turn()
                    elif self.phase == "discussion":
                        await self._start_mole_vote()
                    elif self.phase == "mole_vote":
                        await self._tally_votes()
                    elif self.phase == "mole_guess":
                        self.round_summary = "The Mole got caught and couldn't guess the secret word!"
                        await self._enter_round_end()
                    elif self.phase == "round_end":
                        await self._start_next_round()
        except asyncio.CancelledError:
            return

    async def handle_message(self, player: "Player", msg_type: str, payload: Dict[str, Any]) -> None:
        if msg_type == "mole_ready" and self.phase == "role_reveal":
            self.ready_players.add(player.id)
            await self.room.broadcast_state()
            if all(p.id in self.ready_players for p in self.room.connected_players()):
                await self._advance_clue_turn()
            return

        if msg_type == "mole_skip_discussion" and self.phase == "discussion":
            if player.is_host:
                await self._start_mole_vote()
                return
            self.discussion_ready.add(player.id)
            humans = [p for p in self.room.connected_players() if not p.is_bot]
            if len(self.discussion_ready) >= max(1, math.ceil(len(humans) / 2)):
                await self._start_mole_vote()
            else:
                await self.room.broadcast_state()
            return

        if msg_type == "mole_submit_clue" and self.phase == "clue_turn":
            if player.id != self.active_speaker_id:
                return
            safe = bool(self.room.settings.get("safe_mode", False))
            clue = filter_family_text(" ".join(str(payload.get("clue", "")).strip().split())[:32], safe)
            if not clue:
                return
            if player.id not in self.mole_ids and self.secret_word.lower() in clue.lower():
                clue = "🤫 [too direct!]"
            elif player.id in self.mole_ids and self.decoy_word and self.decoy_word.lower() in clue.lower():
                clue = "🤫 [too direct!]"
            self.clues.append({
                "playerId": player.id,
                "name": player.name,
                "avatar": player.avatar,
                "clue": clue,
            })
            await self._advance_clue_turn()
            return

        if msg_type == "mole_cast_vote" and self.phase == "mole_vote":
            target_id = str(payload.get("targetId", ""))
            target = self.room.players.get(target_id)
            if target and not target.is_audience and target_id != player.id:
                self.votes[player.id] = target_id
                player.guessed = True
                await self.room.broadcast_state()
                if all(p.id in self.votes for p in self.room.connected_players()):
                    await self._tally_votes()
            return

        if msg_type == "mole_final_guess" and self.phase == "mole_guess":
            if player.id != self.caught_mole_id:
                return
            guess = " ".join(str(payload.get("guess", "")).strip().lower().split())
            if not guess:
                return
            secret_norm = " ".join(self.secret_word.lower().split())
            if guess == secret_norm:
                player.round_points += 250
                player.score += 250
                self.mole_points[player.id] = self.mole_points.get(player.id, 0) + 250
                self.mole_guess_result = {"success": True, "guess": guess}
                self.round_summary = f"🚨 {player.name} was caught, but nailed the word '{self.secret_word}' for +250!"
            else:
                self.mole_guess_result = {"success": False, "guess": guess}
                self.round_summary = f"🎯 Mole caught! Guessed '{guess}', but the word was '{self.secret_word}'."
            await self._enter_round_end()
            return

        if msg_type == "guess_chat":
            safe = bool(self.room.settings.get("safe_mode", False))
            text = filter_family_text(str(payload.get("text", "")).strip()[:120], safe)
            if text:
                if self.phase not in ("round_end", "podium") and self.secret_word.lower() in text.lower():
                    text = "🤫 [word hidden]"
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
        if self.phase in ("role_reveal", "clue_turn", "mole_vote", "mole_guess", "round_end"):
            if len(self.room.connected_players()) < 3:
                await self.reset_to_lobby()
                return
            if self.phase == "clue_turn" and player.id == self.active_speaker_id:
                await self._advance_clue_turn()

    def get_public_state(self, viewer: "Player") -> Dict[str, Any]:
        is_mole = viewer.id in self.mole_ids
        reveal_roles = self.phase in ("round_end", "podium")
        vote_map = []
        vote_counts = []
        if reveal_roles:
            tally: Dict[str, int] = {}
            for voter_id, target_id in self.votes.items():
                tally[target_id] = tally.get(target_id, 0) + 1
                v = self.room.players.get(voter_id)
                t = self.room.players.get(target_id)
                if v and t:
                    vote_map.append({
                        "voterName": v.name,
                        "voterAvatar": v.avatar,
                        "targetName": t.name,
                        "targetAvatar": t.avatar,
                        "caughtMole": target_id in self.mole_ids,
                    })
            for pid, cnt in sorted(tally.items(), key=lambda kv: kv[1], reverse=True):
                t = self.room.players.get(pid)
                if t:
                    vote_counts.append({
                        "name": t.name,
                        "votes": cnt,
                        "isMole": pid in self.mole_ids,
                    })

        return {
            "gameId": self.game_id,
            "displayName": self.display_name,
            "phase": self.phase,
            "currentRound": self.current_round,
            "totalRounds": self.total_rounds,
            "timeLeft": self._time_left(),
            "category": self.category,
            "moleMode": str(self.room.settings.get("mole_mode", "pairs")),
            "isMole": is_mole,
            "secretWord": self.secret_word if (not is_mole and viewer.id != "__tv__" and not viewer.is_audience) or reveal_roles else "",
            "decoyWord": self.decoy_word if (is_mole and viewer.id != "__tv__" and not viewer.is_audience) or reveal_roles else "",
            "activeSpeakerId": self.active_speaker_id,
            "clues": self.clues,
            "readyCount": len(self.ready_players),
            "youReady": viewer.id in self.ready_players,
            "discussionReady": len(self.discussion_ready),
            "yourVote": self.votes.get(viewer.id, ""),
            "voteCount": len(self.votes),
            "caughtMoleId": self.caught_mole_id,
            "moleIds": list(self.mole_ids) if reveal_roles else [],
            "voteMap": vote_map,
            "voteCounts": vote_counts,
            "roundSummary": self.round_summary,
        }
