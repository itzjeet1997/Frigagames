"""Pluggable game registry for Friga Games."""

from friga.games.base import GamePlugin
from friga.games.blitz_quiz import BlitzQuizGame
from friga.games.hidden_mole import HiddenMoleGame
from friga.games.ink_rush import InkRushGame
from friga.games.signal_grid import SignalGridGame
from friga.games.thats_odd import ThatsOddGame

GAME_REGISTRY = {
    "ink_rush": InkRushGame,
    "thats_odd": ThatsOddGame,
    "hidden_mole": HiddenMoleGame,
    "signal_grid": SignalGridGame,
    "blitz_quiz": BlitzQuizGame,
}

__all__ = [
    "GamePlugin",
    "InkRushGame",
    "ThatsOddGame",
    "HiddenMoleGame",
    "SignalGridGame",
    "BlitzQuizGame",
    "GAME_REGISTRY",
]
