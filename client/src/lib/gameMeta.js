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
    tagline: "Everyone holds the secret word except one bluffer inside the house. Expose the decoy!",
    chatHint: "Table debate (word auto-hidden)...",
  },
  signal_grid: {
    id: "signal_grid",
    name: "Blind Matrix",
    badge: "📡 Blind Matrix",
    badgeCount: "2+ / 4+",
    minPlayers: 2,
    setupTitle: "Blind Matrix Lobby",
    tagline: "One 5×5 word board, razor-sharp one-word clues, zero room for error.",
    chatHint: "Squad chat...",
  },
  blitz_quiz: {
    id: "blitz_quiz",
    name: "Blitz Gambit",
    badge: "🧠 Blitz Gambit",
    badgeCount: "2+ Players",
    minPlayers: 2,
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

export function makePackCode(kind, payload) {
  const json = JSON.stringify({ v: 1, kind, data: payload });
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return `FRIGA:${btoa(bin)}`;
}

export function parsePackCode(code, expectedKind) {
  const clean = String(code || "").trim();
  if (!clean.startsWith("FRIGA:")) return null;
  const bin = atob(clean.slice(6).trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const parsed = JSON.parse(new TextDecoder().decode(bytes));
  if (!parsed || parsed.kind !== expectedKind || !parsed.data) return null;
  return parsed.data;
}

export function getActiveModifiersList(gameId, settings = {}) {
  const mods = [];
  if (settings.safe_mode) mods.push("👶 Family-Safe");
  if (gameId === "ink_rush") {
    if (settings.ink_mode === "knockoff") mods.push("⚡ Knock-Off");
    else if (settings.ink_mode === "relay") mods.push("🔗 Relay Chain");
    if (settings.ink_vanishing) mods.push("👻 Vanishing Ink");
    if (settings.ink_panic) mods.push("⏱️ Panic 20s");
  } else if (gameId === "hidden_mole") {
    if (settings.mole_two_moles) mods.push("🕵️ 2 Moles (7+)");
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
