"""House of Decoy: Civilians vs Imposters vs Whites social-deduction party game."""

import asyncio
import math
import random
import re
import time
from typing import TYPE_CHECKING, Any, Dict, Iterable, List, Optional, Set

from friga.games.base import GamePlugin, clean_user_text
from friga.words import HIDDEN_MOLE_PAIRS, filter_family_text

if TYPE_CHECKING:
    from friga.room_manager import Player, Room

ROLE_REVEAL_SECONDS = 12
VOTE_SECONDS = 35
WHITE_GUESS_SECONDS = 15
ROUND_END_SECONDS = 9


def _clean_pts(val: float) -> Any:
    r = round(float(val), 1)
    return int(r) if r.is_integer() else r


def compute_mole_role_counts(total_players: int) -> tuple[int, int, int]:
    """Return (civilians, imposters, whites) preserving Civilians > Imposter >= White."""
    n = max(3, int(total_players))
    max_bad = max(1, (n - 1) // 2)
    imp_n = (max_bad + 1) // 2
    white_n = max_bad - imp_n
    civ_n = n - max_bad
    return civ_n, imp_n, white_n


class HiddenMoleGame(GamePlugin):
    """Civilians vs Imposters (similar word) vs Whites (no word) deduction game."""

    game_id = "hidden_mole"
    display_name = "House of Decoy"

    def __init__(self, room: "Room") -> None:
        super().__init__(room)
        self.phase = "lobby"
        self.current_round = 0
        self.total_rounds = 3
        self.cycle = 1
        self.phase_end_ts: float = 0.0

        self.used_words: Set[str] = set()
        self.category: str = ""
        self.secret_word: str = ""
        self.decoy_word: str = ""

        # Roles for the current word round
        self.roles: Dict[str, str] = {}
        self.civilian_ids: Set[str] = set()
        self.imposter_ids: Set[str] = set()
        self.white_ids: Set[str] = set()
        self.eliminated_ids: Set[str] = set()

        self.ready_players: Set[str] = set()
        self.turn_order: List[str] = []
        self.active_speaker_id: Optional[str] = None
        self.clues: List[Dict[str, str]] = []
        self.discussion_ready: Set[str] = set()
        self.votes: Dict[str, str] = {}
        self.caught_white_id: Optional[str] = None
        self.last_eliminated: Optional[Dict[str, str]] = None
        self.white_guess_result: Optional[Dict[str, Any]] = None
        self.round_summary: str = ""
        self.consecutive_ties: int = 0

        # Awards tracking
        self.detective_hits: Dict[str, int] = {}
        self.enemy_points: Dict[str, float] = {}

        self._tick_task: Optional[asyncio.Task] = None

    def _clue_time(self) -> int:
        return max(15, min(60, int(self.room.settings.get("mole_clue_time", 25))))

    def _discussion_time(self) -> int:
        return max(0, min(60, int(self.room.settings.get("mole_discussion_time", 25))))

    def _alive_players(self) -> List["Player"]:
        return [
            p for p in self.room.connected_players()
            if p.id not in self.eliminated_ids and self.roles.get(p.id) in ("civilian", "imposter", "white")
        ]

    async def cleanup(self) -> None:
        cur = asyncio.current_task()
        if self._tick_task and not self._tick_task.done() and self._tick_task is not cur:
            self._tick_task.cancel()
            try:
                await self._tick_task
            except asyncio.CancelledError:
                pass
        self._tick_task = None

    async def start(self) -> None:
        if self._starting:
            return
        self._starting = True
        try:
            await self.cleanup()
            if len(self.room.connected_players()) < 3:
                await self.room.broadcast({
                    "type": "system_notice",
                    "message": "House of Decoy needs at least 3 players!",
                    "tone": "warn",
                })
                return

            self.phase = "role_reveal"
            self.clear_pause()
            self.total_rounds = max(1, min(8, int(self.room.settings.get("mole_rounds", 3))))
            self.current_round = 0
            self.used_words.clear()
            self.detective_hits.clear()
            self.enemy_points.clear()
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
        self.secret_word = ""
        self.decoy_word = ""
        self.roles.clear()
        self.civilian_ids.clear()
        self.imposter_ids.clear()
        self.white_ids.clear()
        self.eliminated_ids.clear()
        self.clues.clear()
        self.votes.clear()
        self.ready_players.clear()
        self.active_speaker_id = None
        self.caught_white_id = None
        self.last_eliminated = None
        for p in self.room.players.values():
            p.score = 0
            p.round_points = 0
            p.guessed = False
            p.streak = 0
        await self.room.broadcast_state()

    def _assign_roles(self, connected: List["Player"]) -> None:
        _, imp_n, white_n = compute_mole_role_counts(len(connected))

        pool = list(connected)
        random.shuffle(pool)
        self.roles.clear()
        self.imposter_ids = {p.id for p in pool[:imp_n]}
        self.white_ids = {p.id for p in pool[imp_n : imp_n + white_n]}
        self.civilian_ids = {p.id for p in pool[imp_n + white_n :]}

        for pid in self.imposter_ids:
            self.roles[pid] = "imposter"
        for pid in self.white_ids:
            self.roles[pid] = "white"
        for pid in self.civilian_ids:
            self.roles[pid] = "civilian"

    async def _start_next_round(self) -> None:
        if self.current_round >= self.total_rounds:
            await self._finish_match()
            return

        connected = self.room.connected_players()
        if len(connected) < 3:
            await self._finish_match()
            return

        self.current_round += 1
        self.cycle = 1
        self.clues.clear()
        self.votes.clear()
        self.ready_players.clear()
        self.eliminated_ids.clear()
        self.caught_white_id = None
        self.last_eliminated = None
        self.white_guess_result = None
        self.round_summary = ""
        self.consecutive_ties = 0
        for p in self.room.players.values():
            p.round_points = 0
            p.guessed = False

        # Classic Bank only (1,000 word pairs)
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

        self._assign_roles(connected)
        self.phase = "role_reveal"
        self.clear_pause()
        self.phase_end_ts = time.monotonic() + ROLE_REVEAL_SECONDS
        await self.room.broadcast_state()

    async def _start_clue_cycle(self) -> None:
        alive = self._alive_players()
        self.clues.clear()
        self.votes.clear()
        self.clear_pause()
        for p in self.room.players.values():
            p.guessed = False
        self.turn_order = [p.id for p in alive]
        random.shuffle(self.turn_order)
        await self._advance_clue_turn()

    async def _advance_clue_turn(self) -> None:
        while self.turn_order:
            next_id = self.turn_order.pop(0)
            p = self.room.players.get(next_id)
            if p and p.connected and p.id not in self.eliminated_ids:
                self.active_speaker_id = next_id
                self.phase = "clue_turn"
                self.clear_pause()
                self.phase_end_ts = time.monotonic() + self._clue_time()
                await self.room.broadcast_state()
                return

        self.active_speaker_id = None
        disc_time = self._discussion_time()
        if disc_time > 0:
            self.discussion_ready.clear()
            self.phase = "discussion"
            self.clear_pause()
            self.phase_end_ts = time.monotonic() + disc_time
            await self.room.broadcast_state()
            return
        await self._start_mole_vote()

    async def _start_mole_vote(self) -> None:
        self.votes.clear()
        self.clear_pause()
        for p in self.room.players.values():
            p.guessed = False
        self.phase = "mole_vote"
        self.phase_end_ts = time.monotonic() + VOTE_SECONDS
        await self.room.broadcast_state()

    def _award_points(self, player_ids: Iterable[str], total_points: float, is_enemy: bool = False) -> None:
        targets = [self.room.players[pid] for pid in player_ids if pid in self.room.players]
        if not targets:
            return
        share = round(total_points / len(targets), 1)
        for p in targets:
            p.round_points = _clean_pts(p.round_points + share)
            p.score = _clean_pts(p.score + share)
            if is_enemy:
                self.enemy_points[p.id] = self.enemy_points.get(p.id, 0.0) + share

    def _check_round_winner(self, prefix_msg: str = "") -> Optional[str]:
        alive = self._alive_players()
        c_alive = sum(1 for p in alive if self.roles.get(p.id) == "civilian")
        i_alive = sum(1 for p in alive if self.roles.get(p.id) == "imposter")
        w_alive = sum(1 for p in alive if self.roles.get(p.id) == "white")
        bad_alive = i_alive + w_alive

        if bad_alive == 0:
            self._award_points(self.civilian_ids, 10.0, is_enemy=False)
            return f"{prefix_msg} 🎉 All threats caught — Civilians win & split 10 pts!".strip()

        if c_alive < bad_alive or (len(alive) <= 2 and bad_alive >= 1):
            alive_imposters = {p.id for p in alive if p.id in self.imposter_ids}
            alive_whites = {p.id for p in alive if p.id in self.white_ids}
            if alive_imposters and not alive_whites:
                self._award_points(alive_imposters, 10.0, is_enemy=True)
                return f"{prefix_msg} 🕵️ Civilians outnumbered — Imposters win & split 10 pts!".strip()
            if alive_whites and not alive_imposters:
                self._award_points(alive_whites, 10.0, is_enemy=True)
                return f"{prefix_msg} ⬜ Civilians outnumbered — White outlasted everyone for +10 pts!".strip()
            self._award_points(alive_imposters | alive_whites, 10.0, is_enemy=True)
            return f"{prefix_msg} 🕵️ Civilians outnumbered — surviving Threats split 10 pts!".strip()
        return None

    async def _check_win_or_continue(self, prefix_msg: str = "") -> None:
        summary = self._check_round_winner(prefix_msg)
        if summary is not None:
            self.round_summary = summary
            await self._enter_round_end()
            return

        # Continue elimination hunt on the same Secret Word
        self.cycle += 1
        if prefix_msg:
            await self.room.broadcast({
                "type": "system_notice",
                "message": f"{prefix_msg} Next clue round starting!",
                "tone": "info",
            })
        await self._start_clue_cycle()

    async def _tally_votes(self) -> None:
        tally: Dict[str, int] = {}
        for target_id in self.votes.values():
            tally[target_id] = tally.get(target_id, 0) + 1

        suspected_id: Optional[str] = None
        tie_broken_msg = ""
        if tally:
            top_votes = max(tally.values())
            top_candidates = [pid for pid, cnt in tally.items() if cnt == top_votes]
            if len(top_candidates) == 1:
                suspected_id = top_candidates[0]
            elif len(top_candidates) > 1:
                self.consecutive_ties += 1
                if self.consecutive_ties >= 2:
                    suspected_id = random.choice(top_candidates)
                    p_tie = self.room.players.get(suspected_id)
                    tie_broken_msg = f"🎲 Second tie in a row — tiebreaker picked {p_tie.name if p_tie else 'player'}!"

        if not suspected_id or suspected_id not in self.room.players:
            await self._check_win_or_continue("⚖️ Tie vote — nobody eliminated! Another tie next cycle forces a tiebreaker.")
            return

        self.consecutive_ties = 0

        target = self.room.players[suspected_id]
        role = self.roles.get(suspected_id, "civilian")
        self.eliminated_ids.add(suspected_id)
        self.last_eliminated = {"id": target.id, "name": target.name, "role": role}

        for voter_id, tid in self.votes.items():
            if tid == suspected_id and role in ("imposter", "white"):
                self.detective_hits[voter_id] = self.detective_hits.get(voter_id, 0) + 1

        if role == "white":
            self.caught_white_id = suspected_id
            self.phase = "mole_guess"
            self.phase_end_ts = time.monotonic() + WHITE_GUESS_SECONDS
            await self.room.broadcast({
                "type": "system_notice",
                "message": (f"{tie_broken_msg} " if tie_broken_msg else "") + f"⬜ {target.name} is WHITE! Last chance to guess the Civilians' word for 10 pts...",
                "tone": "warn",
            })
            await self.room.broadcast_state()
            return

        role_badge = "🕵️ Imposter" if role == "imposter" else "🏡 Civilian"
        prefix = f"{tie_broken_msg} 🚨 {target.name} was caught ({role_badge})!".strip()
        await self._check_win_or_continue(prefix)

    async def _enter_round_end(self) -> None:
        self.phase = "round_end"
        self.clear_pause()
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
                    "detail": f"{self.detective_hits[pid]} suspect catches",
                })
        if self.enemy_points:
            pid = max(self.enemy_points, key=self.enemy_points.get)  # type: ignore[arg-type]
            p = self.room.players.get(pid)
            if p:
                awards.append({
                    "badge": "🎭 Master Deceiver",
                    "winner": p.name,
                    "detail": f"{_clean_pts(self.enemy_points[pid])} pts scored under the radar",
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
                if len(self.room.connected_players()) < 3:
                    await self.room.broadcast({
                        "type": "system_notice",
                        "message": "House of Decoy needs 3+ players — returning to lobby.",
                        "tone": "warn",
                    })
                    await self.reset_to_lobby()
                    return

                left = self._time_left()
                snap_phase = self.phase
                snap_round = self.current_round
                snap_cycle = self.cycle
                snap_speaker = self.active_speaker_id
                await self.room.broadcast({"type": "timer_tick", "timeLeft": left})
                if (
                    self.phase != snap_phase
                    or self.current_round != snap_round
                    or self.cycle != snap_cycle
                    or self.active_speaker_id != snap_speaker
                    or self.room.paused
                ):
                    continue
                if self._time_left() <= 0:
                    if self.phase == "role_reveal":
                        await self._start_clue_cycle()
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
                        caught = self.room.players.get(self.caught_white_id or "")
                        cname = caught.name if caught else "White"
                        self.white_guess_result = {"success": False, "guess": ""}
                        await self._check_win_or_continue(f"⬜ {cname} (White) ran out of time to guess!")
                    elif self.phase == "round_end":
                        await self._start_next_round()
        except asyncio.CancelledError:
            return

    async def handle_message(self, player: "Player", msg_type: str, payload: Dict[str, Any]) -> None:
        if msg_type == "mole_ready" and self.phase == "role_reveal" and not player.is_audience:
            if player.id in self.eliminated_ids:
                return
            self.ready_players.add(player.id)
            if all(p.id in self.ready_players for p in self._alive_players()):
                await self._start_clue_cycle()
            else:
                await self.room.broadcast_state()
            return

        if msg_type == "mole_skip_discussion" and self.phase == "discussion" and not player.is_audience:
            if player.id in self.eliminated_ids and not player.is_host:
                return
            if player.is_host:
                await self._start_mole_vote()
                return
            self.discussion_ready.add(player.id)
            alive = self._alive_players()
            if len(self.discussion_ready) >= max(1, math.ceil(len(alive) / 2)):
                await self._start_mole_vote()
            else:
                await self.room.broadcast_state()
            return

        if msg_type == "mole_submit_clue" and self.phase == "clue_turn" and not player.is_audience:
            if player.id != self.active_speaker_id or player.id in self.eliminated_ids:
                return
            safe = bool(self.room.settings.get("safe_mode", False))
            clue = filter_family_text(clean_user_text(payload.get("clue", ""), max_len=32), safe)
            if not clue:
                return
            role = self.roles.get(player.id, "civilian")
            own_word = self.secret_word if role == "civilian" else (self.decoy_word if role == "imposter" else "")
            if own_word and re.search(rf"(?<![a-z0-9]){re.escape(own_word)}(?![a-z0-9])", clue, re.IGNORECASE):
                await self.room.send_to(player.id, {
                    "type": "system_notice",
                    "message": "🤫 Your clue contains your secret word — send a subtler clue!",
                    "tone": "warn",
                })
                return
            self.clues.append({
                "playerId": player.id,
                "name": player.name,
                "avatar": player.avatar,
                "clue": clue,
            })
            await self._advance_clue_turn()
            return

        if msg_type == "mole_cast_vote" and self.phase == "mole_vote" and not player.is_audience:
            if player.id in self.eliminated_ids:
                return
            target_id = str(payload.get("targetId", ""))
            target = self.room.players.get(target_id)
            if target and not target.is_audience and target.connected and target_id not in self.eliminated_ids and target_id != player.id:
                self.votes[player.id] = target_id
                player.guessed = True
                alive = self._alive_players()
                if all(p.id in self.votes for p in alive):
                    await self._tally_votes()
                else:
                    await self.room.broadcast_state()
            return

        if msg_type == "mole_final_guess" and self.phase == "mole_guess" and not player.is_audience:
            if player.id != self.caught_white_id:
                return
            safe = bool(self.room.settings.get("safe_mode", False))
            guess_raw = clean_user_text(payload.get("guess", ""), max_len=40).lower()
            if not guess_raw:
                return
            secret_norm = " ".join(self.secret_word.lower().split())
            collapsed_guess = re.sub(r"[^a-z0-9]", "", guess_raw)
            collapsed_secret = re.sub(r"[^a-z0-9]", "", secret_norm)
            if guess_raw == secret_norm or (collapsed_secret and collapsed_guess == collapsed_secret):
                self._award_points({player.id}, 10.0, is_enemy=True)
                self.white_guess_result = {"success": True, "guess": guess_raw}
                self.round_summary = (
                    f"🚨 {player.name} (White) was caught, but guessed '{self.secret_word}' right and won +10 pts!"
                )
                await self._enter_round_end()
            else:
                safe_guess = filter_family_text(guess_raw, safe)
                self.white_guess_result = {"success": False, "guess": safe_guess}
                await self._check_win_or_continue(
                    f"⬜ {player.name} (White) guessed '{safe_guess}' — wrong!"
                )
            return

        if msg_type == "host_next_phase" and player.is_host:
            self.clear_pause()
            if self.phase == "role_reveal":
                await self._start_clue_cycle()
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
                caught = self.room.players.get(self.caught_white_id or "")
                cname = caught.name if caught else "White"
                self.white_guess_result = {"success": False, "guess": ""}
                await self._check_win_or_continue(f"⬜ {cname} (White) moved on without guessing!")
            elif self.phase == "round_end":
                await self._start_next_round()
            return

        if msg_type == "guess_chat":
            if self.phase == "mole_guess":
                await self.room.send_to(player.id, {
                    "type": "system_notice",
                    "message": "🤫 Chat is paused while White makes their final guess!",
                    "tone": "info",
                })
                return
            if self.phase in ("round_end", "podium", "lobby"):
                words: Iterable[str] = ()
            elif player.id in self.civilian_ids:
                words = (self.secret_word,)
            elif player.id in self.imposter_ids:
                words = (self.decoy_word,)
            else:
                words = ()
            await self.emit_chat(player, payload.get("text", ""), secret_words=words)
            return

        if msg_type == "play_again" and player.is_host and self.phase == "podium":
            await self.reset_to_lobby()

    async def on_player_join(self, player: "Player", is_reconnect: bool) -> None:
        if self.phase == "podium":
            await self.send_podium_to_player(player, self._compute_awards())
            return
        if not is_reconnect and not player.is_audience and self.phase in ("role_reveal", "clue_turn", "discussion", "mole_vote", "mole_guess"):
            self.eliminated_ids.add(player.id)
            self.roles[player.id] = "spectating_round"

    async def on_player_leave(self, player: "Player") -> None:
        if player.is_audience or player.id not in self.roles or self.roles.get(player.id) == "spectating_round":
            return
        if self.phase in ("role_reveal", "clue_turn", "discussion", "mole_vote", "mole_guess", "round_end"):
            if len(self.room.connected_players()) < 3:
                if self.phase == "round_end":
                    await self._finish_match()
                else:
                    await self.reset_to_lobby()
                return
            self.eliminated_ids.add(player.id)
            if self.phase == "round_end":
                return
            if self.phase == "role_reveal":
                summary = self._check_round_winner(f"📡 {player.name} left.")
                if summary is not None:
                    self.round_summary = summary
                    await self._enter_round_end()
                    return
                alive = self._alive_players()
                if alive and all(p.id in self.ready_players for p in alive):
                    await self._start_clue_cycle()
                else:
                    await self.room.broadcast_state()
                return
            if self.phase == "mole_guess" and player.id == self.caught_white_id:
                await self._check_win_or_continue(f"⬜ {player.name} (White) left.")
                return
            summary = self._check_round_winner(f"📡 {player.name} left.")
            if summary is not None:
                self.round_summary = summary
                await self._enter_round_end()
                return
            if self.phase == "clue_turn":
                if player.id == self.active_speaker_id:
                    await self._advance_clue_turn()
                else:
                    await self.room.broadcast_state()
            elif self.phase == "discussion":
                alive = self._alive_players()
                if alive and len(self.discussion_ready) >= max(1, math.ceil(len(alive) / 2)):
                    await self._start_mole_vote()
                else:
                    await self.room.broadcast_state()
            elif self.phase == "mole_vote":
                alive = self._alive_players()
                if alive and all(p.id in self.votes for p in alive):
                    await self._tally_votes()
                else:
                    await self.room.broadcast_state()

    def get_public_state(self, viewer: "Player") -> Dict[str, Any]:
        reveal_roles = self.phase in ("round_end", "podium")
        viewer_role = self.roles.get(viewer.id, "spectating_round") if self.phase != "lobby" else "civilian"
        is_viewer_special = viewer.id == "__tv__" or viewer.is_audience or viewer_role == "spectating_round"

        your_word = ""
        if reveal_roles:
            your_word = self.secret_word
        elif not is_viewer_special:
            if viewer_role == "civilian":
                your_word = self.secret_word
            elif viewer_role == "imposter":
                your_word = self.decoy_word
            else:
                your_word = ""  # Whites get NO word

        vote_counts = []
        if reveal_roles:
            for pid, role in self.roles.items():
                if role == "spectating_round":
                    continue
                p = self.room.players.get(pid)
                if p:
                    vote_counts.append({
                        "name": p.name,
                        "role": role,
                        "eliminated": pid in self.eliminated_ids,
                        "roundPoints": _clean_pts(p.round_points),
                        "score": _clean_pts(p.score),
                    })

        alive = self._alive_players()
        threat_count = sum(1 for p in alive if self.roles.get(p.id) in ("imposter", "white"))
        return {
            "gameId": self.game_id,
            "displayName": self.display_name,
            "phase": self.phase,
            "currentRound": self.current_round,
            "totalRounds": self.total_rounds,
            "cycle": self.cycle,
            "aliveCount": len(alive),
            "threatCount": threat_count,
            "timeLeft": self._time_left(),
            "category": self.category,
            "yourRole": "spectator" if (viewer.id == "__tv__" or viewer.is_audience) else viewer_role,
            "isEliminated": viewer.id in self.eliminated_ids,
            "eliminatedIds": list(self.eliminated_ids),
            "lastEliminated": self.last_eliminated,
            "secretWord": your_word,
            "decoyWord": self.decoy_word if reveal_roles else "",
            "activeSpeakerId": self.active_speaker_id,
            "clues": self.clues,
            "readyCount": len(self.ready_players),
            "youReady": viewer.id in self.ready_players,
            "discussionReady": len(self.discussion_ready),
            "yourVote": self.votes.get(viewer.id, ""),
            "voteCount": len(self.votes),
            "caughtWhiteId": self.caught_white_id,
            "roles": {k: v for k, v in self.roles.items() if v != "spectating_round"} if reveal_roles else {},
            "voteCounts": vote_counts,
            "roundSummary": self.round_summary,
        }
