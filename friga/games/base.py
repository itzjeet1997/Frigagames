"""Abstract base contract & shared helpers for pluggable Friga party games."""

import asyncio
import math
import re
import time
import unicodedata
from abc import ABC, abstractmethod
from typing import TYPE_CHECKING, Any, Dict, Iterable, List, Optional

from friga.words import filter_family_text

if TYPE_CHECKING:
    from friga.room_manager import Player, Room


def _clean_score(val: float) -> Any:
    r = round(float(val), 1)
    return int(r) if r.is_integer() else r


def clean_user_text(raw: Any, max_len: int = 120) -> str:
    """Sanitize user-supplied text, stripping control/BiDi format chars & C0/C1 codes."""
    if not isinstance(raw, str):
        return ""
    clipped = raw[: max_len * 2]
    out: List[str] = []
    mn_run = 0
    for ch in clipped:
        cat = unicodedata.category(ch)
        if cat in ("Cc", "Cf"):
            continue
        if cat == "Mn":
            mn_run += 1
            if mn_run > 2:
                continue
        else:
            mn_run = 0
        out.append(" " if ch in ("\r", "\n", "\t") else ch)
    return " ".join("".join(out).split())[:max_len]


def _collapse_alpha(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text)
    ascii_ish = "".join(ch for ch in nfkd if not unicodedata.combining(ch) and unicodedata.category(ch) != "Cf")
    return re.sub(r"[^a-z0-9]", "", ascii_ish.lower())


class GamePlugin(ABC):
    """Base class for all games hosted inside a Friga room."""

    game_id: str = "base"
    display_name: str = "Base Game"

    def __init__(self, room: "Room") -> None:
        self.room = room
        self.phase: str = "lobby"
        self.phase_end_ts: float = 0.0
        self._paused_remaining: float = 0.0
        self._finishing: bool = False
        self._starting: bool = False
        self._last_awards: List[Dict[str, str]] = []
        self._last_gallery: List[Dict[str, Any]] = []

    def clear_pause(self) -> None:
        self.room.paused = False
        self._paused_remaining = 0.0

    def _time_left(self) -> int:
        if getattr(self.room, "paused", False):
            return max(0, int(math.ceil(self._paused_remaining)))
        if self.phase_end_ts <= 0:
            return 0
        return max(0, int(math.ceil(self.phase_end_ts - time.monotonic())))

    def toggle_pause(self) -> bool:
        if self.phase in ("lobby", "podium") or self.phase_end_ts <= 0:
            return False
        if self.room.paused:
            self.room.paused = False
            self.phase_end_ts = time.monotonic() + max(1.0, self._paused_remaining)
        else:
            self._paused_remaining = max(0.0, self.phase_end_ts - time.monotonic())
            self.room.paused = True
        return True

    def extend_timer(self, seconds: int = 15) -> bool:
        if self.phase in ("lobby", "podium") or self.phase_end_ts <= 0:
            return False
        add_s = max(1, min(60, int(seconds)))
        if self.room.paused:
            self._paused_remaining = min(240.0, self._paused_remaining + add_s)
        else:
            max_end = time.monotonic() + 240.0
            self.phase_end_ts = min(max_end, self.phase_end_ts + add_s)
        return True

    def build_rankings(self) -> List[Dict[str, Any]]:
        """Build sorted leaderboard payload across connected players."""
        return [
            {
                "id": p.id,
                "name": p.name,
                "avatar": p.avatar,
                "color": p.color,
                "score": _clean_score(p.score),
            }
            for p in sorted(self.room.connected_players(), key=lambda x: x.score, reverse=True)
        ]

    async def emit_chat(
        self,
        player: "Player",
        raw_text: Any,
        secret_words: Iterable[str] = (),
        kind: str = "normal",
    ) -> None:
        """Broadcast family-filtered chat while masking any active secret words."""
        safe = bool(self.room.settings.get("safe_mode", False))
        cleaned = clean_user_text(raw_text, max_len=120)
        text = filter_family_text(cleaned, safe)
        if not text:
            return
        lower_text = text.lower()
        collapsed_text = _collapse_alpha(text)
        for sw in secret_words:
            clean_sw = str(sw or "").strip().lower()
            collapsed_sw = _collapse_alpha(clean_sw)
            if (clean_sw and clean_sw in lower_text) or (collapsed_sw and len(collapsed_sw) >= 3 and collapsed_sw in collapsed_text):
                text = "🤫 [word hidden]"
                break
        await self.room.broadcast({
            "type": "chat_message",
            "playerId": player.id,
            "playerName": player.name,
            "avatar": player.avatar,
            "text": text,
            "kind": kind,
        })

    async def finish_with_podium(
        self,
        awards: List[Dict[str, str]],
        gallery: Optional[List[Dict[str, Any]]] = None,
        winner_ids: Optional[set] = None,
        count_night_wins: bool = True,
    ) -> None:
        """Shared end-of-match podium transition across all games."""
        if self.phase == "podium" or self._finishing:
            return
        self._finishing = True
        try:
            self.phase = "podium"
            self.clear_pause()
            await self.cleanup()
            rankings = self.build_rankings()
            self.room.record_match_results(rankings, winner_ids=winner_ids, count_night_wins=count_night_wins)
            gal = gallery if gallery is not None else []
            self._last_awards = awards
            self._last_gallery = gal
            await self.room.broadcast({
                "type": "match_finished",
                "gameId": self.game_id,
                "rankings": rankings,
                "gallery": gal,
                "awards": awards,
            })
            await self.room.broadcast_state()
        finally:
            self._finishing = False

    async def on_spectator_join(self, ws: Any) -> None:
        """Sync podium standings to a newly connected TV spectator."""
        if self.phase == "podium" and not ws.closed:
            await ws.send_json({
                "type": "match_finished",
                "gameId": self.game_id,
                "rankings": self.build_rankings(),
                "gallery": self._last_gallery,
                "awards": self._last_awards,
            })

    async def send_podium_to_player(
        self,
        player: "Player",
        awards: List[Dict[str, str]],
        gallery: Optional[List[Dict[str, Any]]] = None,
    ) -> None:
        """Sync podium standings to a reconnecting or joining player."""
        await self.room.send_to(player.id, {
            "type": "match_finished",
            "gameId": self.game_id,
            "rankings": self.build_rankings(),
            "gallery": gallery if gallery is not None else [],
            "awards": awards,
        })

    @abstractmethod
    async def start(self) -> None:
        """Start a new match from the lobby."""

    @abstractmethod
    async def handle_message(self, player: "Player", msg_type: str, payload: Dict[str, Any]) -> None:
        """Handle a game-specific incoming WebSocket message from a player."""

    @abstractmethod
    async def on_player_join(self, player: "Player", is_reconnect: bool) -> None:
        """Sync current game state to a newly joined or reconnected player."""

    @abstractmethod
    async def on_player_leave(self, player: "Player") -> None:
        """React when a player disconnects or is removed."""

    @abstractmethod
    def get_public_state(self, viewer: "Player") -> Dict[str, Any]:
        """Return viewer-safe state (hiding secret info like the secret word)."""

    @abstractmethod
    async def cleanup(self) -> None:
        """Cancel background timers when a room closes or resets."""
