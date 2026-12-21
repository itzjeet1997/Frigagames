"""Abstract base contract for pluggable Friga party games."""

import math
import time
from abc import ABC, abstractmethod
from typing import TYPE_CHECKING, Any, Dict

if TYPE_CHECKING:
    from friga.room_manager import Player, Room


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
