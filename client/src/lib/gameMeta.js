export const GAME_META = {
  ink_rush: {
    id: "ink_rush",
    name: "Sketch Roulette",
    badge: "🎨 Sketch Roulette",
    badgeCount: "2+ Players",
    minPlayers: 2,
    setupTitle: "Sketch Roulette Lobby",
    tagline: "Draw fast, shout faster — rapid-fire sketching & guessing.",
    chatHint: "Type your guess here...",
  },
  thats_odd: {
    id: "thats_odd",
    name: "That's Odd",
    badge: "⚡ That's Odd",
    badgeCount: "2+ Players",
    minPlayers: 2,
    setupTitle: "That's Odd Lobby",
    tagline: "5 categories. Obvious answers lose — weirdly relevant answers win big.",
    chatHint: "Table banter...",
  },
  hidden_mole: {
    id: "hidden_mole",
    name: "House of Decoy",
    badge: "🕵️ House of Decoy",
    badgeCount: "3+ Players",
    minPlayers: 3,
    setupTitle: "House of Decoy Lobby",
    tagline: "Civilians share one word, Imposters get a lookalike, Whites get none!",
    chatHint: "Table debate (word auto-hidden)...",
  },
  signal_grid: {
    id: "signal_grid",
    name: "Blind Matrix",
    badge: "📡 Blind Matrix",
    badgeCount: "2+ / 4+",
    minPlayers: 2,
    setupTitle: "Blind Matrix Lobby",
    tagline: "Red vs Blue on a 5×5 word board — watch out for the Black Kill Word!",
    chatHint: "Team chat...",
  },
  blitz_quiz: {
    id: "blitz_quiz",
    name: "Blitz Gambit",
    badge: "🧠 Blitz Gambit",
    badgeCount: "1+ Players",
    minPlayers: 1,
    setupTitle: "Blitz Gambit Lobby",
    tagline: "Emoji riddles, True or False twists, and speed-streak multipliers.",
    chatHint: "Quiz banter...",
  },
};

export const GAME_LIST = Object.values(GAME_META);

export const QUICK_PHRASES = [
  "So close! 😱",
  "Genius! 🧠",
  "Haha 😂",
  "Plot twist! 🤯",
  "No way! 🙅",
  "Hurry! ⏰",
];

export const REACTION_EMOJIS = ["🔥", "😂", "👏", "❤️", "🤯", "❓"];

export function getActiveModifiersList(gameId, settings = {}) {
  const mods = [];
  if (settings.safe_mode) mods.push("👶 Family-Safe");
  if (gameId === "ink_rush") {
    if (settings.ink_mode === "knockoff") mods.push("⚡ Knock-Off");
    else if (settings.ink_mode === "relay") mods.push("🔗 Relay Chain");
    if (settings.ink_vanishing) mods.push("👻 Vanishing Ink");
    if (settings.ink_panic) mods.push("⏱️ Panic 20s");
  } else if (gameId === "hidden_mole") {
    const imp = Number(settings.mole_imposters ?? 1);
    const wht = Number(settings.mole_whites ?? 1);
    if (imp > 0) mods.push(`🕵️ ${imp} Imposter${imp > 1 ? "s" : ""}`);
    if (wht > 0) mods.push(`⬜ ${wht} White${wht > 1 ? "s" : ""}`);
    if (Number(settings.mole_discussion_time || 0) > 0) {
      mods.push(`🗣️ ${settings.mole_discussion_time}s Debate`);
    }
  } else if (gameId === "signal_grid") {
    if (Number(settings.grid_turn_time || 0) > 0) {
      mods.push(`⏱️ ${settings.grid_turn_time}s Turn`);
    }
  }
  return mods;
}
