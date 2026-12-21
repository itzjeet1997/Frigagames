"""Abstract base contract & shared helpers for pluggable Friga party games."""

import math
import time
from abc import ABC, abstractmethod
from typing import TYPE_CHECKING, Any, Dict, Iterable, List, Optional

from friga.words import filter_family_text

if TYPE_CHECKING:
    from friga.room_manager import Player, Room


def _clean_score(val: float) -> Any:
    r = round(float(val), 1)
    return int(r) if r.is_integer() else r


class GamePlugin(ABC):
    """Base class for all games hosted inside a Friga room."""

    game_id: str = "base"
    display_name: str = "Base Game"

    def __init__(self, room: "Room") -> None:
        self.room = room
        self.phase: str = "lobby"
        self.phase_end_ts: float = 0.0
        self._paused_remaining: float = 0.0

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
        if self.room.paused:
            self._paused_remaining = min(240.0, self._paused_remaining + seconds)
        else:
            self.phase_end_ts += seconds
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
        text = filter_family_text(str(raw_text or "").strip()[:120], safe)
        if not text:
            return
        lower_text = text.lower()
        for sw in secret_words:
            clean_sw = str(sw or "").strip().lower()
            if clean_sw and clean_sw in lower_text:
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
    ) -> None:
        """Shared end-of-match podium transition across all games."""
        await self.cleanup()
        self.phase = "podium"
        self.room.paused = False
        rankings = self.build_rankings()
        self.room.record_match_results(rankings)
        await self.room.broadcast({
            "type": "match_finished",
            "gameId": self.game_id,
            "rankings": rankings,
            "gallery": gallery if gallery is not None else [],
            "awards": awards,
        })
        await self.room.broadcast_state()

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
