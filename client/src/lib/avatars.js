/**
 * Original Friga Games SVG Logo, 25 Persona-Aligned Animated Mascots,
 * and Legacy Critter Fallbacks.
 * 100% original inline vector artwork — zero external assets or gradient ID collisions.
 */

export const AVATAR_IDS = [
  "potato_king",
  "noob_master",
  "chicken_nugget",
  "sleepy_panda",
  "wifi_thief",
  "ladoo_legend",
  "brain_lag",
  "noodle_ninja",
  "biryani_bandit",
  "confused_uncle",
  "drama_llama",
  "pani_puri_boss",
  "keyboard_monkey",
  "lazy_buffalo",
  "gobar_genius",
  "pookie_monster",
  "mango_criminal",
  "samosa_samurai",
  "walking_disaster",
  "quantum_chai",
  "invisible_donkey",
  "angry_coconut",
  "certified_noob",
  "professional_loser",
  "expired_magician",
];

export const AVATAR_META = {
  potato_king: { label: "PotatoKing", pairedName: "PotatoKing", vibe: "Royal Spud", bg: "#fef3c7" },
  noob_master: { label: "NoobMaster", pairedName: "NoobMaster", vibe: "Pro Rookie", bg: "#dbeafe" },
  chicken_nugget: { label: "ChickenNugget", pairedName: "ChickenNugget", vibe: "Crispy Hero", bg: "#ffedd5" },
  sleepy_panda: { label: "SleepyPanda", pairedName: "SleepyPanda", vibe: "Nap Champion", bg: "#e2e8f0" },
  wifi_thief: { label: "WiFiThief", pairedName: "WiFiThief", vibe: "Signal Snatcher", bg: "#ede9fe" },
  ladoo_legend: { label: "LadooLegend", pairedName: "LadooLegend", vibe: "Golden Sweet", bg: "#fef08a" },
  brain_lag: { label: "BrainLag", pairedName: "BrainLag", vibe: "999ms Ping", bg: "#fce7f3" },
  noodle_ninja: { label: "NoodleNinja", pairedName: "NoodleNinja", vibe: "Broth Blade", bg: "#fee2e2" },
  biryani_bandit: { label: "BiryaniBandit", pairedName: "BiryaniBandit", vibe: "Spice Heist", bg: "#ffedd5" },
  confused_uncle: { label: "ConfusedUncle", pairedName: "ConfusedUncle", vibe: "Wait What?", bg: "#e0e7ff" },
  drama_llama: { label: "DramaLlama", pairedName: "DramaLlama", vibe: "Main Character", bg: "#fae8ff" },
  pani_puri_boss: { label: "PaniPuriBoss", pairedName: "PaniPuriBoss", vibe: "Mint Kingpin", bg: "#dcfce7" },
  keyboard_monkey: { label: "KeyboardMonkey", pairedName: "KeyboardMonkey", vibe: "Button Smasher", bg: "#fef3c7" },
  lazy_buffalo: { label: "LazyBuffalo", pairedName: "LazyBuffalo", vibe: "Zero Hurry", bg: "#cbd5e1" },
  gobar_genius: { label: "GobarGenius", pairedName: "GobarGenius", vibe: "300 IQ Chaos", bg: "#ecfccb" },
  pookie_monster: { label: "PookieMonster", pairedName: "PookieMonster", vibe: "Cute Menace", bg: "#fce7f3" },
  mango_criminal: { label: "MangoCriminal", pairedName: "MangoCriminal", vibe: "Pulp Outlaw", bg: "#fef08a" },
  samosa_samurai: { label: "SamosaSamurai", pairedName: "SamosaSamurai", vibe: "Crispy Blade", bg: "#fed7aa" },
  walking_disaster: { label: "WalkingDisaster", pairedName: "WalkingDisaster", vibe: "Oops Again", bg: "#fee2e2" },
  quantum_chai: { label: "QuantumChai", pairedName: "QuantumChai", vibe: "Atomic Sip", bg: "#e0f2fe" },
  invisible_donkey: { label: "InvisibleDonkey", pairedName: "InvisibleDonkey", vibe: "Now You Don't", bg: "#f1f5f9" },
  angry_coconut: { label: "AngryCoconut", pairedName: "AngryCoconut", vibe: "Hard Shell", bg: "#ffedd5" },
  certified_noob: { label: "CertifiedNoob", pairedName: "CertifiedNoob", vibe: "Fresh Hatched", bg: "#fef9c3" },
  professional_loser: { label: "ProfessionalLoser", pairedName: "ProfessionalLoser", vibe: "Silver Vibes", bg: "#e2e8f0" },
  expired_magician: { label: "ExpiredMagician", pairedName: "ExpiredMagician", vibe: "Broke Wand", bg: "#ede9fe" },
  // Legacy critters kept so existing saved links/sessions render cleanly
  fox: { label: "Rusty Fox", bg: "#ffedd5" },
  panda: { label: "Mochi Panda", bg: "#e2e8f0" },
  frog: { label: "Hoppy Frog", bg: "#dcfce7" },
  octo: { label: "Bloop Octo", bg: "#fce7f3" },
  lion: { label: "Sunny Lion", bg: "#fef3c7" },
  dino: { label: "Pip Dino", bg: "#d1fae5" },
  bunny: { label: "Clover Bunny", bg: "#fae8ff" },
  owl: { label: "Hoot Owl", bg: "#e0e7ff" },
  cat: { label: "Miso Cat", bg: "#fee2e2" },
  penguin: { label: "Chilly Pip", bg: "#cffafe" },
  dragon: { label: "Spark Dragon", bg: "#ede9fe" },
  ghostie: { label: "Boo Boo", bg: "#e0f2fe" },
};

export function pickRandomAvatar(excludeId = "") {
  const pool = excludeId ? AVATAR_IDS.filter((id) => id !== excludeId) : AVATAR_IDS;
  const list = pool.length ? pool : AVATAR_IDS;
  return list[Math.floor(Math.random() * list.length)] || "potato_king";
}

export function renderFrigaLogo(compact = false) {
  return `
    <div class="friga-logo ${compact ? "compact" : ""}">
      <svg class="friga-logo-mark" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="fgGrad1" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#6366f1"/>
            <stop offset="52%" stop-color="#ec4899"/>
            <stop offset="100%" stop-color="#f59e0b"/>
          </linearGradient>
          <linearGradient id="fgGrad2" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.5"/>
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0.06"/>
          </linearGradient>
        </defs>
        <rect x="3" y="3" width="58" height="58" rx="19" fill="url(#fgGrad1)"/>
        <rect x="4.5" y="4.5" width="55" height="55" rx="17.5" stroke="url(#fgGrad2)" stroke-width="2.2"/>
        <path d="M21 45V21C21 18.79 22.79 17 25 17H41" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>
        <path d="M21 31H35" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>
        <circle cx="44" cy="40" r="5.4" fill="#fde047"/>
        <path d="M44 29V31.8M44 48.2V51M33 40H35.8M52.2 40H55" stroke="#fde047" stroke-width="2.6" stroke-linecap="round"/>
      </svg>
      <div class="friga-logo-text">
        <span class="friga-wordmark">FrigaGames</span>
      </div>
    </div>
  `;
}

// Bespoke 25 mascots: every entry already draws full custom eyes/accessories
const CUSTOM_MASCOTS = {
  potato_king: `
    <g class="critter-float">
      <polygon points="20,19 18,7 27,13 33,4 38,13 47,8 44,19" fill="#fbbf24" stroke="#b45309" stroke-width="1.8" stroke-linejoin="round"/>
      <circle cx="33" cy="13" r="2" fill="#f43f5e"/>
      <circle cx="24" cy="14" r="1.4" fill="#38bdf8"/>
      <circle cx="41" cy="14" r="1.4" fill="#10b981"/>
    </g>
    <path d="M16 32 C16 20, 48 19, 49 34 C50 49, 42 54, 31 54 C19 54, 15 44, 16 32 Z" fill="#d99b52" stroke="#92400e" stroke-width="2"/>
    <ellipse cx="26" cy="27" rx="5" ry="2.5" transform="rotate(-18 26 27)" fill="#f3c68f" opacity="0.75"/>
    <circle cx="19" cy="42" r="1.3" fill="#a16207"/>
    <circle cx="44" cy="44" r="1.5" fill="#a16207"/>
    <ellipse cx="21" cy="39" rx="3.2" ry="1.8" fill="#fb7185" opacity="0.55"/>
    <ellipse cx="43" cy="39" rx="3.2" ry="1.8" fill="#fb7185" opacity="0.55"/>
    <g class="critter-eyes">
      <circle cx="26" cy="34" r="3" fill="#0f172a"/><circle cx="27" cy="33" r="1.1" fill="#ffffff"/>
      <circle cx="39" cy="34" r="3" fill="#0f172a"/><circle cx="40" cy="33" r="1.1" fill="#ffffff"/>
    </g>
    <path d="M27 42 Q32.5 47 38 41.5" stroke="#451a03" stroke-width="2.4" stroke-linecap="round" fill="none"/>
  `,

  noob_master: `
    <path d="M12 33 A20 20 0 0 1 52 33" stroke="#4f46e5" stroke-width="5.2" stroke-linecap="round" fill="none"/>
    <rect x="8" y="27" width="8" height="15" rx="4" fill="#06b6d4" stroke="#1e1b4b" stroke-width="1.6"/>
    <rect x="48" y="27" width="8" height="15" rx="4" fill="#06b6d4" stroke="#1e1b4b" stroke-width="1.6"/>
    <circle cx="32" cy="36" r="17" fill="#60a5fa" stroke="#1d4ed8" stroke-width="2"/>
    <path d="M16 25 Q32 18 48 25 L54 27 Q39 29 22 28 Z" fill="#facc15" stroke="#a16207" stroke-width="1.6"/>
    <rect x="19" y="29" width="26" height="9" rx="4.5" fill="#0f172a" stroke="#38bdf8" stroke-width="1.6"/>
    <line x1="23" y1="33.5" x2="29" y2="33.5" stroke="#22d3ee" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="35" y1="33.5" x2="41" y2="33.5" stroke="#22d3ee" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M12 40 Q15 47 26 46" stroke="#1e1b4b" stroke-width="2" stroke-linecap="round" fill="none"/>
    <circle cx="27" cy="46" r="2" fill="#0f172a"/>
    <path d="M27 42 Q34 46 40 41" stroke="#0f172a" stroke-width="2.3" stroke-linecap="round" fill="none"/>
    <rect x="31" y="42.5" width="3.5" height="3" rx="0.8" fill="#ffffff"/>
  `,

  chicken_nugget: `
    <path d="M15 28 C15 17, 29 14, 37 19 C45 20, 49 26, 47 33 C51 39, 49 48, 39 51 C28 53, 18 51, 15 42 C13 37, 15 32, 15 28 Z" fill="#f59e0b" stroke="#b45309" stroke-width="2"/>
    <path d="M20 26 C22 20, 32 18, 39 22" stroke="#fde68a" stroke-width="2.5" stroke-linecap="round" fill="none"/>
    <circle cx="21" cy="24" r="1.3" fill="#d97706"/>
    <circle cx="42" cy="27" r="1.5" fill="#d97706"/>
    <circle cx="20" cy="44" r="1.4" fill="#d97706"/>
    <ellipse cx="22" cy="39" rx="3" ry="1.8" fill="#fb7185" opacity="0.65"/>
    <ellipse cx="42" cy="39" rx="3" ry="1.8" fill="#fb7185" opacity="0.65"/>
    <g class="critter-eyes">
      <circle cx="25" cy="33" r="3.2" fill="#0f172a"/><circle cx="26" cy="31.8" r="1.2" fill="#ffffff"/>
      <circle cx="38" cy="33" r="3.2" fill="#0f172a"/><circle cx="39" cy="31.8" r="1.2" fill="#ffffff"/>
    </g>
    <path d="M27 40 Q31.5 45 36 40" stroke="#78350f" stroke-width="2.3" stroke-linecap="round" fill="none"/>
    <path d="M40 48 C43 43, 52 43, 52 50 C52 54, 43 54, 40 48 Z" fill="#ef4444" stroke="#991b1b" stroke-width="1.4"/>
  `,

  sleepy_panda: `
    <circle cx="17" cy="18" r="7.5" fill="#1e293b"/>
    <circle cx="47" cy="18" r="7.5" fill="#1e293b"/>
    <ellipse cx="32" cy="37" rx="19.5" ry="17.5" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.8"/>
    <ellipse cx="22" cy="34" rx="6" ry="7" transform="rotate(-15 22 34)" fill="#1e293b"/>
    <ellipse cx="42" cy="34" rx="6" ry="7" transform="rotate(15 42 34)" fill="#1e293b"/>
    <path d="M18.5 34 Q22 37.5 25.5 34" stroke="#f8fafc" stroke-width="2.3" stroke-linecap="round" fill="none"/>
    <path d="M38.5 34 Q42 37.5 45.5 34" stroke="#f8fafc" stroke-width="2.3" stroke-linecap="round" fill="none"/>
    <ellipse cx="32" cy="40" rx="3.2" ry="2.2" fill="#1e293b"/>
    <circle cx="32" cy="45" r="2.1" fill="#f43f5e"/>
    <circle cx="36" cy="47" r="4.2" fill="#e0f2fe" stroke="#38bdf8" stroke-width="1.4" opacity="0.9"/>
    <g class="critter-float">
      <text x="45" y="16" font-size="11" font-weight="900" fill="#6366f1">Z</text>
      <text x="53" y="11" font-size="8" font-weight="900" fill="#818cf8">z</text>
    </g>
  `,

  wifi_thief: `
    <g class="critter-float">
      <path d="M23 14 Q32 7 41 14" stroke="#06b6d4" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <path d="M26 18 Q32 13 38 18" stroke="#22d3ee" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <circle cx="32" cy="21" r="1.7" fill="#06b6d4"/>
    </g>
    <polygon points="15,28 19,16 28,23" fill="#475569"/>
    <polygon points="49,28 45,16 36,23" fill="#475569"/>
    <ellipse cx="32" cy="38" rx="19" ry="16" fill="#94a3b8" stroke="#334155" stroke-width="1.8"/>
    <path d="M16 26 Q32 17 48 26 L48 29 Q32 25 16 29 Z" fill="#6d28d9" stroke="#4c1d95" stroke-width="1.5"/>
    <rect x="14" y="30" width="36" height="10" rx="5" fill="#0f172a"/>
    <g class="critter-eyes">
      <path d="M20 35 L27 33 L27 37 Z" fill="#ffffff"/>
      <path d="M37 33 L44 35 L37 37 Z" fill="#ffffff"/>
      <circle cx="25" cy="35" r="1.3" fill="#0f172a"/>
      <circle cx="39" cy="35" r="1.3" fill="#0f172a"/>
    </g>
    <ellipse cx="32" cy="45" rx="7" ry="4.5" fill="#f1f5f9"/>
    <polygon points="30,42 34,42 32,45" fill="#0f172a"/>
    <path d="M29 47 Q33 49 36 46" stroke="#0f172a" stroke-width="2" stroke-linecap="round" fill="none"/>
  `,

  ladoo_legend: `
    <g class="critter-float">
      <ellipse cx="32" cy="11" rx="13" ry="3.2" stroke="#eab308" stroke-width="2.6" fill="none"/>
      <path d="M12 16 L14 20 L18 22 L14 24 L12 28 L10 24 L6 22 L10 20 Z" fill="#facc15"/>
      <circle cx="52" cy="18" r="2.2" fill="#f59e0b"/>
    </g>
    <circle cx="32" cy="36" r="19" fill="#f59e0b" stroke="#b45309" stroke-width="2"/>
    <circle cx="21" cy="25" r="2" fill="#fb923c"/><circle cx="43" cy="27" r="1.8" fill="#ea580c"/>
    <circle cx="20" cy="44" r="1.7" fill="#fef08a"/><circle cx="43" cy="45" r="2" fill="#22c55e"/>
    <circle cx="33" cy="22" r="1.6" fill="#22c55e"/>
    <ellipse cx="21" cy="39" rx="3" ry="1.8" fill="#ef4444" opacity="0.5"/>
    <ellipse cx="43" cy="39" rx="3" ry="1.8" fill="#ef4444" opacity="0.5"/>
    <g class="critter-eyes">
      <circle cx="25" cy="33" r="3.3" fill="#451a03"/><circle cx="26" cy="32" r="1.2" fill="#ffffff"/>
      <circle cx="39" cy="33" r="3.3" fill="#451a03"/><circle cx="40" cy="32" r="1.2" fill="#ffffff"/>
    </g>
    <path d="M25 41 Q32 48 39 41" stroke="#451a03" stroke-width="2.5" stroke-linecap="round" fill="none"/>
  `,

  brain_lag: `
    <path d="M16 40 C11 36, 12 25, 19 22 C20 15, 29 14, 32 19 C35 14, 44 15, 45 22 C52 25, 53 36, 48 40 C49 48, 41 53, 32 49 C23 53, 15 48, 16 40 Z" fill="#f472b6" stroke="#be185d" stroke-width="2"/>
    <line x1="32" y1="19" x2="32" y2="27" stroke="#be185d" stroke-width="2" stroke-linecap="round"/>
    <path d="M19 27 Q23 23 26 26" stroke="#9d174d" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    <path d="M38 26 Q41 23 45 27" stroke="#9d174d" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    <circle cx="24" cy="34" r="6" fill="#ffffff" stroke="#9d174d" stroke-width="1.6"/>
    <circle cx="40" cy="34" r="6" fill="#ffffff" stroke="#9d174d" stroke-width="1.6"/>
    <g class="critter-spin">
      <circle cx="24" cy="34" r="4.2" fill="none"/>
      <path d="M24 30 A4 4 0 1 1 20.5 36" stroke="#6366f1" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <circle cx="24" cy="34" r="1.4" fill="#6366f1"/>
    </g>
    <g class="critter-spin">
      <circle cx="40" cy="34" r="4.2" fill="none"/>
      <path d="M40 30 A4 4 0 1 1 36.5 36" stroke="#6366f1" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <circle cx="40" cy="34" r="1.4" fill="#6366f1"/>
    </g>
    <path d="M25 44 Q28 41 31 44 Q34 47 37 44 Q39 42 41 44" stroke="#831843" stroke-width="2.1" stroke-linecap="round" fill="none"/>
    <path d="M51 19 C51 19, 55 24, 53 27 C51 29, 49 27, 49 24 Z" fill="#38bdf8"/>
  `,

  noodle_ninja: `
    <line x1="12" y1="12" x2="52" y2="52" stroke="#d97706" stroke-width="3.5" stroke-linecap="round"/>
    <line x1="52" y1="12" x2="12" y2="52" stroke="#b45309" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M22 18 Q26 12 31 17 Q35 12 40 18" stroke="#facc15" stroke-width="3.6" stroke-linecap="round" fill="none"/>
    <circle cx="32" cy="36" r="18.5" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
    <path d="M13.5 30 H50.5 L56 26 L53 33 L57 36 L49 34 H13.5 Z" fill="#ef4444"/>
    <rect x="19" y="32" width="26" height="9" rx="4" fill="#fde68a"/>
    <g class="critter-eyes">
      <path d="M21 34.5 L28 36.5 L21 38 Z" fill="#0f172a"/>
      <path d="M43 34.5 L36 36.5 L43 38 Z" fill="#0f172a"/>
      <circle cx="25.5" cy="36.2" r="1" fill="#facc15"/>
      <circle cx="38.5" cy="36.2" r="1" fill="#facc15"/>
    </g>
  `,

  biryani_bandit: `
    <g class="critter-float">
      <path d="M24 17 Q21 12 25 8" stroke="#fb923c" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <path d="M33 15 Q36 10 32 6" stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <path d="M41 17 Q44 12 40 8" stroke="#fb923c" stroke-width="2.2" stroke-linecap="round" fill="none"/>
    </g>
    <path d="M19 25 Q32 16 45 25 Z" fill="#fde047" stroke="#ca8a04" stroke-width="1.5"/>
    <circle cx="31" cy="21" r="2" fill="#22c55e"/>
    <ellipse cx="32" cy="39" rx="20" ry="15" fill="#ea580c" stroke="#9a3412" stroke-width="2"/>
    <rect x="16" y="24" width="32" height="5" rx="2.5" fill="#c2410c"/>
    <rect x="13" y="32" width="38" height="10" rx="4" fill="#0f172a"/>
    <path d="M51 35 L58 32 L55 39 Z" fill="#ef4444"/>
    <g class="critter-eyes">
      <ellipse cx="24" cy="37" rx="3.2" ry="2.2" fill="#ffffff"/><circle cx="25" cy="37" r="1.3" fill="#0f172a"/>
      <ellipse cx="40" cy="37" rx="3.2" ry="2.2" fill="#ffffff"/><circle cx="41" cy="37" r="1.3" fill="#0f172a"/>
    </g>
  `,

  confused_uncle: `
    <g class="critter-float">
      <text x="45" y="17" font-size="14" font-weight="900" fill="#6366f1">?</text>
    </g>
    <circle cx="15" cy="35" r="5" fill="#cbd5e1"/>
    <circle cx="49" cy="35" r="5" fill="#cbd5e1"/>
    <ellipse cx="32" cy="36" rx="18" ry="18" fill="#fed7aa" stroke="#ea580c" stroke-width="1.8"/>
    <path d="M16 30 Q20 22 28 24" stroke="#94a3b8" stroke-width="3" stroke-linecap="round" fill="none"/>
    <path d="M48 30 Q44 22 36 24" stroke="#94a3b8" stroke-width="3" stroke-linecap="round" fill="none"/>
    <path d="M20 26 Q24 22 28 25" stroke="#475569" stroke-width="2.2" stroke-linecap="round" fill="none"/>
    <line x1="36" y1="28" x2="43" y2="29" stroke="#475569" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="24" cy="34" r="5.5" fill="#ffffff" stroke="#334155" stroke-width="2"/>
    <circle cx="40" cy="35" r="5.5" fill="#ffffff" stroke="#334155" stroke-width="2"/>
    <line x1="29.5" y1="34.5" x2="34.5" y2="34.5" stroke="#334155" stroke-width="2"/>
    <g class="critter-eyes">
      <circle cx="24.5" cy="33.5" r="2.2" fill="#0f172a"/>
      <circle cx="39.5" cy="35.5" r="1.8" fill="#0f172a"/>
    </g>
    <path d="M20 44 Q26 40 32 44 Q38 40 44 44 Q38 48 32 45 Q26 48 20 44 Z" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>
  `,

  drama_llama: `
    <g class="critter-float">
      <path d="M12 16 L13.5 19 L17 20.5 L13.5 22 L12 25 L10.5 22 L7 20.5 L10.5 19 Z" fill="#ec4899"/>
      <path d="M52 14 L53.5 17 L57 18.5 L53.5 20 L52 23 L50.5 20 L47 18.5 L50.5 17 Z" fill="#a855f7"/>
    </g>
    <ellipse cx="21" cy="18" rx="4.5" ry="12" transform="rotate(-12 21 18)" fill="#f3e8ff" stroke="#a855f7" stroke-width="1.8"/>
    <ellipse cx="43" cy="18" rx="4.5" ry="12" transform="rotate(12 43 18)" fill="#f3e8ff" stroke="#a855f7" stroke-width="1.8"/>
    <ellipse cx="32" cy="38" rx="17" ry="17" fill="#faf5ff" stroke="#a855f7" stroke-width="1.8"/>
    <circle cx="26" cy="24" r="5" fill="#f3e8ff"/><circle cx="36" cy="24" r="5.5" fill="#f3e8ff"/><circle cx="31" cy="21" r="4.5" fill="#f3e8ff"/>
    <polygon points="24,25 26,30 31,30 27,33 28.5,38 24,35 19.5,38 21,33 17,30 22,30" fill="#ec4899" stroke="#831843" stroke-width="1.4"/>
    <polygon points="40,25 42,30 47,30 43,33 44.5,38 40,35 35.5,38 37,33 33,30 38,30" fill="#ec4899" stroke="#831843" stroke-width="1.4"/>
    <line x1="29" y1="31" x2="35" y2="31" stroke="#831843" stroke-width="2"/>
    <ellipse cx="32" cy="45" rx="3.4" ry="4.4" fill="#be185d"/>
    <ellipse cx="32" cy="44" rx="1.6" ry="2.2" fill="#fda4af"/>
  `,

  pani_puri_boss: `
    <circle cx="32" cy="36" r="19" fill="#d97706" stroke="#92400e" stroke-width="2"/>
    <circle cx="32" cy="37" r="16" fill="#f59e0b"/>
    <path d="M21 23 C25 16, 39 16, 43 23 C39 26, 25 26, 21 23 Z" fill="#10b981" stroke="#065f46" stroke-width="1.6"/>
    <circle cx="29" cy="21" r="1.4" fill="#d1fae5"/><circle cx="36" cy="21" r="1.8" fill="#a7f3d0"/>
    <polygon points="15,30 31,30 28,39 18,38" fill="#0f172a" stroke="#facc15" stroke-width="1.5"/>
    <polygon points="49,30 33,30 36,39 46,38" fill="#0f172a" stroke="#facc15" stroke-width="1.5"/>
    <line x1="29" y1="31" x2="35" y2="31" stroke="#facc15" stroke-width="2.2"/>
    <line x1="19" y1="32" x2="23" y2="36" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" opacity="0.7"/>
    <line x1="38" y1="32" x2="42" y2="36" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" opacity="0.7"/>
    <path d="M27 44 Q33 47 38 42.5" stroke="#451a03" stroke-width="2.5" stroke-linecap="round" fill="none"/>
  `,

  keyboard_monkey: `
    <circle cx="13" cy="34" r="6.5" fill="#92400e"/><circle cx="13" cy="34" r="3.5" fill="#fde68a"/>
    <circle cx="51" cy="34" r="6.5" fill="#92400e"/><circle cx="51" cy="34" r="3.5" fill="#fde68a"/>
    <circle cx="32" cy="34" r="18" fill="#b45309" stroke="#78350f" stroke-width="1.8"/>
    <ellipse cx="32" cy="40" rx="14" ry="11" fill="#fde68a"/>
    <ellipse cx="25" cy="30" rx="6" ry="5" fill="#fde68a"/>
    <ellipse cx="39" cy="30" rx="6" ry="5" fill="#fde68a"/>
    <rect x="17" y="25" width="12" height="9" rx="2.5" fill="#ffffff" stroke="#0d9488" stroke-width="2.2"/>
    <rect x="35" y="25" width="12" height="9" rx="2.5" fill="#ffffff" stroke="#0d9488" stroke-width="2.2"/>
    <line x1="29" y1="29.5" x2="35" y2="29.5" stroke="#0d9488" stroke-width="2.2"/>
    <g class="critter-eyes">
      <circle cx="23" cy="29.5" r="2.2" fill="#0f172a"/><circle cx="41" cy="29.5" r="2.2" fill="#0f172a"/>
    </g>
    <path d="M26 41 Q32 46 38 41" stroke="#78350f" stroke-width="2.3" stroke-linecap="round" fill="none"/>
    <rect x="20" y="49" width="24" height="6" rx="2" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>
    <line x1="25" y1="52" x2="39" y2="52" stroke="#94a3b8" stroke-width="1.6" stroke-linecap="round"/>
  `,

  lazy_buffalo: `
    <path d="M19 23 C8 19, 8 9, 17 11 C15 16, 17 20, 22 21 Z" fill="#f8fafc" stroke="#64748b" stroke-width="1.6"/>
    <path d="M45 23 C56 19, 56 9, 47 11 C49 16, 47 20, 42 21 Z" fill="#f8fafc" stroke="#64748b" stroke-width="1.6"/>
    <ellipse cx="32" cy="36" rx="19" ry="17" fill="#475569" stroke="#1e293b" stroke-width="2"/>
    <line x1="19" y1="30" x2="27" y2="30" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round"/>
    <line x1="37" y1="30" x2="45" y2="30" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M20 30 A3.5 3.5 0 0 0 26 30 Z" fill="#ffffff"/>
    <path d="M38 30 A3.5 3.5 0 0 0 44 30 Z" fill="#ffffff"/>
    <circle cx="23" cy="31" r="1.4" fill="#0f172a"/><circle cx="41" cy="31" r="1.4" fill="#0f172a"/>
    <ellipse cx="32" cy="43" rx="11" ry="7" fill="#94a3b8"/>
    <circle cx="28" cy="42" r="1.6" fill="#1e293b"/><circle cx="36" cy="42" r="1.6" fill="#1e293b"/>
    <circle cx="32" cy="47.5" r="3" stroke="#facc15" stroke-width="2" fill="none"/>
    <line x1="38" y1="45" x2="53" y2="39" stroke="#22c55e" stroke-width="2.3" stroke-linecap="round"/>
  `,

  gobar_genius: `
    <g class="critter-float">
      <circle cx="32" cy="11" r="5.5" fill="#fde047" stroke="#ca8a04" stroke-width="1.6"/>
      <rect x="29.5" y="16" width="5" height="3" rx="1" fill="#94a3b8"/>
      <line x1="32" y1="2" x2="32" y2="4" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/>
      <line x1="22" y1="7" x2="24" y2="8.5" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/>
      <line x1="42" y1="7" x2="40" y2="8.5" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/>
    </g>
    <path d="M16 30 L12 21 L22 23 L26 17 L32 21 L38 17 L42 23 L52 21 L48 30 Z" fill="#65a30d"/>
    <circle cx="32" cy="37" r="17" fill="#bef264" stroke="#4d7c0f" stroke-width="2"/>
    <circle cx="24" cy="35" r="6.5" fill="#ffffff" stroke="#1e293b" stroke-width="2.2"/>
    <circle cx="40" cy="35" r="6.5" fill="#ffffff" stroke="#1e293b" stroke-width="2.2"/>
    <line x1="30.5" y1="35" x2="33.5" y2="35" stroke="#1e293b" stroke-width="2.2"/>
    <g class="critter-eyes">
      <circle cx="24" cy="35" r="2.6" fill="#0f172a"/><circle cx="40" cy="35" r="1.7" fill="#0f172a"/>
    </g>
    <path d="M24 44 Q32 50 40 44 Z" fill="#7f1d1d"/>
    <rect x="29" y="44" width="6" height="3" fill="#ffffff"/>
  `,

  pookie_monster: `
    <path d="M20 22 L17 12 L26 19 Z" fill="#c084fc"/>
    <path d="M44 22 L47 12 L38 19 Z" fill="#c084fc"/>
    <path d="M15 34 C12 24, 21 16, 32 18 C43 16, 52 24, 49 34 C54 40, 50 51, 40 50 C36 54, 28 54, 24 50 C14 51, 10 40, 15 34 Z" fill="#f9a8d4" stroke="#db2777" stroke-width="1.8"/>
    <polygon points="32,17 24,11 26,19" fill="#f43f5e"/><polygon points="32,17 40,11 38,19" fill="#f43f5e"/><circle cx="32" cy="17" r="2.5" fill="#be123c"/>
    <g class="critter-eyes">
      <circle cx="24" cy="33" r="4.5" fill="#0f172a"/><circle cx="25.5" cy="31.2" r="1.8" fill="#ffffff"/><circle cx="22.8" cy="34.5" r="0.9" fill="#fbcfe8"/>
      <circle cx="40" cy="33" r="4.5" fill="#0f172a"/><circle cx="41.5" cy="31.2" r="1.8" fill="#ffffff"/><circle cx="38.8" cy="34.5" r="0.9" fill="#fbcfe8"/>
    </g>
    <ellipse cx="19" cy="39" rx="3" ry="1.8" fill="#fb7185" opacity="0.7"/>
    <ellipse cx="45" cy="39" rx="3" ry="1.8" fill="#fb7185" opacity="0.7"/>
    <path d="M27 41 Q29.5 44 32 41 Q34.5 44 37 41" stroke="#831843" stroke-width="2.2" stroke-linecap="round" fill="none"/>
  `,

  mango_criminal: `
    <path d="M33 17 Q37 9 46 11 Q42 18 33 17 Z" fill="#22c55e" stroke="#15803d" stroke-width="1.5"/>
    <line x1="33" y1="14" x2="32" y2="20" stroke="#78350f" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M20 22 C28 16, 46 18, 46 33 C46 47, 34 54, 24 51 C15 48, 13 30, 20 22 Z" fill="#f59e0b" stroke="#b45309" stroke-width="2"/>
    <ellipse cx="38" cy="28" rx="6" ry="8" transform="rotate(-15 38 28)" fill="#fb923c" opacity="0.65"/>
    <rect x="16" y="28" width="30" height="9.5" rx="4.5" fill="#0f172a"/>
    <g class="critter-eyes">
      <ellipse cx="25" cy="33" rx="3" ry="1.8" fill="#ffffff"/><circle cx="26" cy="33" r="1.2" fill="#0f172a"/>
      <ellipse cx="38" cy="33" rx="3" ry="1.8" fill="#ffffff"/><circle cx="39" cy="33" r="1.2" fill="#0f172a"/>
    </g>
    <path d="M24 43 Q31 46 36 41.5" stroke="#451a03" stroke-width="2.3" stroke-linecap="round" fill="none"/>
  `,

  samosa_samurai: `
    <line x1="14" y1="12" x2="48" y2="48" stroke="#64748b" stroke-width="3.2" stroke-linecap="round"/>
    <line x1="50" y1="12" x2="16" y2="48" stroke="#475569" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M32 14 L52 48 Q53 52 48 52 L16 52 Q11 52 12 48 Z" fill="#f59e0b" stroke="#92400e" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M18 47 L46 47" stroke="#b45309" stroke-width="2" stroke-dasharray="3 3" stroke-linecap="round"/>
    <path d="M24 14 L21 7 L32 15 L43 7 L40 14 Z" fill="#facc15" stroke="#a16207" stroke-width="1.4"/>
    <path d="M21 29 L43 29 L49 26 L46 33 L21 34 Z" fill="#dc2626"/>
    <g class="critter-eyes">
      <path d="M23 36 L29 38.5 L23 40 Z" fill="#0f172a"/>
      <path d="M41 36 L35 38.5 L41 40 Z" fill="#0f172a"/>
      <circle cx="27" cy="38" r="1" fill="#ffffff"/><circle cx="37" cy="38" r="1" fill="#ffffff"/>
    </g>
    <path d="M28 44 Q32 42 36 44" stroke="#451a03" stroke-width="2.2" stroke-linecap="round" fill="none"/>
  `,

  walking_disaster: `
    <g class="critter-float">
      <polygon points="16,12 17.5,15 21,15.5 18,17.5 19,21 16,19 13,21 14,17.5 11,15.5 14.5,15" fill="#facc15"/>
      <polygon points="48,11 49.5,14 53,14.5 50,16.5 51,20 48,18 45,20 46,16.5 43,14.5 46.5,14" fill="#facc15"/>
    </g>
    <path d="M27 16 Q32 12 37 16 L46 47 L18 47 Z" fill="#f97316" stroke="#c2410c" stroke-width="2" stroke-linejoin="round"/>
    <rect x="13" y="47" width="38" height="6" rx="2.5" fill="#ea580c" stroke="#9a3412" stroke-width="1.6"/>
    <polygon points="24,25 40,25 41.5,30 22.5,30" fill="#f8fafc"/>
    <line x1="23" y1="33" x2="28" y2="38" stroke="#0f172a" stroke-width="2.3" stroke-linecap="round"/>
    <line x1="28" y1="33" x2="23" y2="38" stroke="#0f172a" stroke-width="2.3" stroke-linecap="round"/>
    <circle cx="38.5" cy="35.5" r="4" fill="#ffffff" stroke="#0f172a" stroke-width="1.8"/>
    <circle cx="39" cy="35" r="1.4" fill="#0f172a"/>
    <rect x="38" y="39" width="11" height="4.5" rx="1.5" transform="rotate(-20 43 41)" fill="#fef3c7" stroke="#b45309" stroke-width="1.2"/>
    <path d="M26 43 Q32 40 37 44" stroke="#451a03" stroke-width="2.2" stroke-linecap="round" fill="none"/>
  `,

  quantum_chai: `
    <g class="critter-float">
      <path d="M26 16 Q23 11 27 7" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" fill="none"/>
      <path d="M36 15 Q39 10 35 6" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round" fill="none"/>
    </g>
    <g class="critter-spin">
      <circle cx="32" cy="36" r="24" fill="none"/>
      <ellipse cx="32" cy="36" rx="24" ry="8" transform="rotate(-25 32 36)" stroke="#06b6d4" stroke-width="1.8" fill="none" opacity="0.85"/>
      <ellipse cx="32" cy="36" rx="24" ry="8" transform="rotate(25 32 36)" stroke="#6366f1" stroke-width="1.8" fill="none" opacity="0.85"/>
      <circle cx="53" cy="26" r="2.6" fill="#06b6d4"/>
      <circle cx="11" cy="26" r="2.4" fill="#6366f1"/>
    </g>
    <polygon points="20,21 44,21 40,51 24,51" fill="#f8fafc" stroke="#475569" stroke-width="2" stroke-linejoin="round"/>
    <polygon points="21.5,27 42.5,27 39.2,49.5 24.8,49.5" fill="#d97706"/>
    <ellipse cx="32" cy="27" rx="10.5" ry="2.2" fill="#fde68a"/>
    <g class="critter-eyes">
      <circle cx="27" cy="36" r="3" fill="#0f172a"/><circle cx="28" cy="35" r="1.2" fill="#ffffff"/>
      <circle cx="37" cy="36" r="3" fill="#0f172a"/><circle cx="38" cy="35" r="1.2" fill="#ffffff"/>
    </g>
    <path d="M29 43 Q32 46 35 43" stroke="#451a03" stroke-width="2" stroke-linecap="round" fill="none"/>
  `,

  invisible_donkey: `
    <ellipse cx="22" cy="18" rx="4.5" ry="12" transform="rotate(-14 22 18)" fill="#ffffff" fill-opacity="0.35" stroke="#64748b" stroke-width="1.8" stroke-dasharray="3.5 3"/>
    <ellipse cx="42" cy="18" rx="4.5" ry="12" transform="rotate(14 42 18)" fill="#ffffff" fill-opacity="0.35" stroke="#64748b" stroke-width="1.8" stroke-dasharray="3.5 3"/>
    <path d="M18 32 C18 22, 46 22, 46 32 L43 50 C41 54, 23 54, 21 50 Z" fill="#ffffff" fill-opacity="0.38" stroke="#64748b" stroke-width="2" stroke-dasharray="4 3"/>
    <g class="critter-eyes">
      <circle cx="25" cy="32" r="4" fill="#ffffff" stroke="#334155" stroke-width="1.5"/>
      <circle cx="39" cy="32" r="4" fill="#ffffff" stroke="#334155" stroke-width="1.5"/>
      <circle cx="26" cy="32" r="2" fill="#0f172a"/>
      <circle cx="38" cy="32" r="2" fill="#0f172a"/>
    </g>
    <circle cx="27" cy="40" r="1.4" fill="#475569"/><circle cx="37" cy="40" r="1.4" fill="#475569"/>
    <path d="M25 46 Q32 50 39 46" stroke="#334155" stroke-width="2.2" stroke-linecap="round" fill="none"/>
    <rect x="28" y="47" width="3.5" height="4" rx="0.8" fill="#ffffff" stroke="#334155" stroke-width="1.1"/>
    <rect x="32.5" y="47" width="3.5" height="4" rx="0.8" fill="#ffffff" stroke="#334155" stroke-width="1.1"/>
  `,

  angry_coconut: `
    <g class="critter-float">
      <circle cx="51" cy="18" r="3" fill="#ffffff" opacity="0.9"/>
      <circle cx="54" cy="13" r="2" fill="#ffffff" opacity="0.75"/>
    </g>
    <polygon points="36,22 44,8 48,10 40,24" fill="#fb7185" stroke="#be123c" stroke-width="1.4"/>
    <circle cx="32" cy="37" r="18" fill="#78350f" stroke="#451a03" stroke-width="2"/>
    <path d="M18 27 L24 21 L30 26 L36 20 L46 27 C41 21, 23 21, 18 27 Z" fill="#f8fafc"/>
    <line x1="20" y1="30" x2="29" y2="34" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
    <line x1="44" y1="30" x2="35" y2="34" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
    <g class="critter-eyes">
      <circle cx="25" cy="36" r="2.7" fill="#fef08a"/><circle cx="25.5" cy="36" r="1.4" fill="#0f172a"/>
      <circle cx="39" cy="36" r="2.7" fill="#fef08a"/><circle cx="38.5" cy="36" r="1.4" fill="#0f172a"/>
    </g>
    <ellipse cx="20" cy="42" rx="3" ry="1.8" fill="#ef4444" opacity="0.75"/>
    <ellipse cx="44" cy="42" rx="3" ry="1.8" fill="#ef4444" opacity="0.75"/>
    <rect x="25" y="44" width="14" height="4.5" rx="2" fill="#ffffff" stroke="#0f172a" stroke-width="1.4"/>
    <line x1="29.5" y1="44" x2="29.5" y2="48.5" stroke="#0f172a" stroke-width="1.3"/>
    <line x1="34.5" y1="44" x2="34.5" y2="48.5" stroke="#0f172a" stroke-width="1.3"/>
  `,

  certified_noob: `
    <g class="critter-prop">
      <ellipse cx="32" cy="10" rx="10" ry="2.2" fill="#facc15" stroke="#b45309" stroke-width="1.2"/>
      <circle cx="32" cy="10" r="2.4" fill="#ef4444"/>
    </g>
    <line x1="32" y1="11" x2="32" y2="15" stroke="#334155" stroke-width="2.2"/>
    <path d="M21 23 A11 10 0 0 1 43 23 Z" fill="#2563eb" stroke="#1e3a8a" stroke-width="1.6"/>
    <circle cx="32" cy="34" r="15.5" fill="#fef08a" stroke="#ca8a04" stroke-width="1.8"/>
    <g class="critter-eyes">
      <circle cx="25" cy="32" r="4.8" fill="#ffffff" stroke="#451a03" stroke-width="1.5"/>
      <circle cx="39" cy="32" r="3.4" fill="#ffffff" stroke="#451a03" stroke-width="1.5"/>
      <circle cx="26" cy="32.5" r="1.9" fill="#0f172a"/>
      <circle cx="38" cy="31.5" r="1.5" fill="#0f172a"/>
    </g>
    <polygon points="29,37 35,37 32,42" fill="#f97316" stroke="#c2410c" stroke-width="1.2"/>
    <path d="M16 40 L22 44 L27 39 L32 45 L38 39 L43 44 L48 40 L45 53 L19 53 Z" fill="#ffffff" stroke="#94a3b8" stroke-width="1.8" stroke-linejoin="round"/>
  `,

  professional_loser: `
    <polygon points="22,8 29,22 23,22 16,8" fill="#ef4444"/>
    <polygon points="42,8 35,22 41,22 48,8" fill="#3b82f6"/>
    <circle cx="32" cy="37" r="17.5" fill="#cbd5e1" stroke="#64748b" stroke-width="2.2"/>
    <circle cx="32" cy="37" r="13.5" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.4"/>
    <g class="critter-eyes">
      <circle cx="26" cy="33" r="3" fill="#0f172a"/><circle cx="27" cy="32" r="1.1" fill="#ffffff"/>
      <circle cx="38" cy="33" r="3" fill="#0f172a"/><circle cx="39" cy="32" r="1.1" fill="#ffffff"/>
    </g>
    <path d="M48 25 C48 25, 53 31, 50.5 34 C48 36, 46 33, 46.5 30 Z" fill="#38bdf8" stroke="#0284c7" stroke-width="1.2"/>
    <path d="M24 41 Q32 48 40 41 Z" fill="#ffffff" stroke="#334155" stroke-width="1.6"/>
  `,

  expired_magician: `
    <ellipse cx="19" cy="33" rx="4" ry="11" transform="rotate(-38 19 33)" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/>
    <ellipse cx="45" cy="33" rx="4" ry="11" transform="rotate(38 45 33)" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/>
    <polygon points="21,25 24,7 42,9 43,27" fill="#312e81" stroke="#1e1b4b" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="21.5,21 42.5,23 43,26.5 21,24.5" fill="#ef4444"/>
    <ellipse cx="32" cy="26" rx="20" ry="4" transform="rotate(5 32 26)" fill="#4338ca" stroke="#1e1b4b" stroke-width="1.8"/>
    <ellipse cx="32" cy="40" rx="16.5" ry="13.5" fill="#f8fafc" stroke="#64748b" stroke-width="1.8"/>
    <g class="critter-eyes">
      <circle cx="25" cy="39" r="3" fill="#0f172a"/><circle cx="26" cy="38" r="1.1" fill="#fde047"/>
      <circle cx="39" cy="39" r="3" fill="#0f172a"/><circle cx="40" cy="38" r="1.1" fill="#fde047"/>
    </g>
    <path d="M28 46 Q32 44 36 47" stroke="#475569" stroke-width="2" stroke-linecap="round" fill="none"/>
    <line x1="47" y1="53" x2="55" y2="41" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/>
    <g class="critter-float">
      <circle cx="56" cy="37" r="3" fill="#f9a8d4" opacity="0.85"/>
    </g>
  `,
};

const LEGACY_CRITTER_BODIES = {
  fox: `
    <polygon points="15,24 22,8 30,20" fill="#ea580c"/>
    <polygon points="49,24 42,8 34,20" fill="#ea580c"/>
    <polygon points="18,21 22,12 27,20" fill="#fed7aa"/>
    <polygon points="46,21 42,12 37,20" fill="#fed7aa"/>
    <ellipse cx="32" cy="36" rx="20" ry="18" fill="#f97316"/>
    <path d="M13 38 C20 48, 44 48, 51 38 C46 50, 18 50, 13 38 Z" fill="#fff7ed"/>
    <ellipse cx="32" cy="40" rx="10" ry="7" fill="#fff7ed"/>
    <polygon points="29,38 35,38 32,42" fill="#0f172a"/>
  `,
  panda: `
    <circle cx="17" cy="18" r="8" fill="#1e293b"/>
    <circle cx="47" cy="18" r="8" fill="#1e293b"/>
    <ellipse cx="32" cy="36" rx="20" ry="18" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/>
    <ellipse cx="23" cy="32" rx="6" ry="7" transform="rotate(-15 23 32)" fill="#1e293b"/>
    <ellipse cx="41" cy="32" rx="6" ry="7" transform="rotate(15 41 32)" fill="#1e293b"/>
    <ellipse cx="32" cy="40" rx="3.5" ry="2.4" fill="#1e293b"/>
  `,
  frog: `
    <circle cx="20" cy="20" r="8" fill="#22c55e"/>
    <circle cx="44" cy="20" r="8" fill="#22c55e"/>
    <ellipse cx="32" cy="38" rx="21" ry="16" fill="#4ade80"/>
    <ellipse cx="32" cy="44" rx="15" ry="9" fill="#dcfce7"/>
    <path d="M23 41 Q32 47 41 41" stroke="#15803d" stroke-width="2.5" stroke-linecap="round" fill="none"/>
  `,
  octo: `
    <path d="M16 42 Q14 54 20 52 Q24 44 26 53 Q32 55 34 45 Q38 55 43 52 Q47 44 48 42 Z" fill="#ec4899"/>
    <ellipse cx="32" cy="31" rx="19" ry="18" fill="#f472b6"/>
    <circle cx="21" cy="24" r="3" fill="#fbcfe8" opacity="0.7"/>
    <circle cx="44" cy="26" r="2" fill="#fbcfe8" opacity="0.7"/>
    <path d="M27 39 Q32 43 37 39" stroke="#831843" stroke-width="2.4" stroke-linecap="round" fill="none"/>
  `,
  lion: `
    <circle cx="32" cy="34" r="23" fill="#d97706"/>
    <circle cx="15" cy="22" r="5" fill="#f59e0b"/>
    <circle cx="49" cy="22" r="5" fill="#f59e0b"/>
    <ellipse cx="32" cy="35" rx="16" ry="15" fill="#fbbf24"/>
    <ellipse cx="32" cy="41" rx="8" ry="6" fill="#fef3c7"/>
    <polygon points="29,38 35,38 32,41" fill="#78350f"/>
  `,
  dino: `
    <polygon points="28,10 34,10 31,18" fill="#059669"/>
    <polygon points="18,16 24,13 24,22" fill="#059669"/>
    <polygon points="40,13 46,16 40,22" fill="#059669"/>
    <ellipse cx="32" cy="36" rx="20" ry="18" fill="#10b981"/>
    <ellipse cx="32" cy="44" rx="13" ry="9" fill="#a7f3d0"/>
    <path d="M25 40 Q32 45 39 40" stroke="#065f46" stroke-width="2.5" stroke-linecap="round" fill="none"/>
  `,
  bunny: `
    <ellipse cx="22" cy="17" rx="5.5" ry="14" transform="rotate(-10 22 17)" fill="#f5d0fe"/>
    <ellipse cx="42" cy="17" rx="5.5" ry="14" transform="rotate(10 42 17)" fill="#f5d0fe"/>
    <ellipse cx="22" cy="18" rx="2.5" ry="9" transform="rotate(-10 22 18)" fill="#f472b6"/>
    <ellipse cx="42" cy="18" rx="2.5" ry="9" transform="rotate(10 42 18)" fill="#f472b6"/>
    <ellipse cx="32" cy="38" rx="19" ry="16" fill="#fae8ff" stroke="#e879f9" stroke-width="1.5"/>
    <polygon points="30,39 34,39 32,42" fill="#ec4899"/>
  `,
  owl: `
    <polygon points="15,24 18,12 27,20" fill="#4f46e5"/>
    <polygon points="49,24 46,12 37,20" fill="#4f46e5"/>
    <ellipse cx="32" cy="36" rx="20" ry="18" fill="#6366f1"/>
    <circle cx="23" cy="32" r="8" fill="#e0e7ff"/>
    <circle cx="41" cy="32" r="8" fill="#e0e7ff"/>
    <polygon points="29,37 35,37 32,43" fill="#f59e0b"/>
  `,
  cat: `
    <polygon points="14,28 17,10 29,21" fill="#fb7185"/>
    <polygon points="50,28 47,10 35,21" fill="#fb7185"/>
    <ellipse cx="32" cy="37" rx="20" ry="17" fill="#fda4af"/>
    <polygon points="30,38 34,38 32,41" fill="#be123c"/>
    <path d="M12 37 H20 M12 41 H20 M44 37 H52 M44 41 H52" stroke="#9f1239" stroke-width="1.8" stroke-linecap="round"/>
  `,
  penguin: `
    <ellipse cx="32" cy="36" rx="20" ry="19" fill="#0f172a"/>
    <path d="M16 36 C16 24, 28 24, 32 30 C36 24, 48 24, 48 36 C48 49, 16 49, 16 36 Z" fill="#f8fafc"/>
    <polygon points="28,37 36,37 32,43" fill="#f59e0b"/>
  `,
  dragon: `
    <polygon points="16,22 14,8 26,18" fill="#7c3aed"/>
    <polygon points="48,22 50,8 38,18" fill="#7c3aed"/>
    <ellipse cx="32" cy="37" rx="20" ry="17" fill="#8b5cf6"/>
    <ellipse cx="32" cy="44" rx="12" ry="8" fill="#ddd6fe"/>
    <circle cx="27" cy="39" r="1.6" fill="#4c1d95"/>
    <circle cx="37" cy="39" r="1.6" fill="#4c1d95"/>
  `,
  ghostie: `
    <path d="M14 48 L14 31 A18 18 0 0 1 50 31 L50 48 L43 43 L37 49 L32 43 L27 49 L21 43 Z" fill="#e0f2fe" stroke="#38bdf8" stroke-width="2"/>
    <ellipse cx="22" cy="38" rx="3" ry="1.8" fill="#fb7185" opacity="0.65"/>
    <ellipse cx="42" cy="38" rx="3" ry="1.8" fill="#fb7185" opacity="0.65"/>
    <path d="M28 38 Q32 42 36 38" stroke="#0284c7" stroke-width="2.2" stroke-linecap="round" fill="none"/>
  `,
};

const EYE_POSITIONS = {
  frog: [20, 20, 44, 20],
  octo: [24, 31, 40, 31],
  owl: [23, 32, 41, 32],
  ghostie: [25, 31, 39, 31],
};

export function renderAvatarSvg(avatarId, extraClass = "") {
  if (CUSTOM_MASCOTS[avatarId]) {
    return `
      <svg class="critter-svg ${extraClass}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g class="critter-body">
          ${CUSTOM_MASCOTS[avatarId]}
        </g>
      </svg>
    `;
  }

  const id = LEGACY_CRITTER_BODIES[avatarId] ? avatarId : "fox";
  const body = LEGACY_CRITTER_BODIES[id];
  const [lx, ly, rx, ry] = EYE_POSITIONS[id] || [23, 32, 41, 32];
  const pupilColor = id === "panda" ? "#ffffff" : "#0f172a";
  const glintColor = id === "panda" ? "#38bdf8" : "#ffffff";

  return `
    <svg class="critter-svg ${extraClass}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g class="critter-body">
        ${body}
        <g class="critter-eyes">
          ${id === "panda" ? `<circle cx="${lx}" cy="${ly}" r="3.4" fill="#ffffff"/><circle cx="${rx}" cy="${ry}" r="3.4" fill="#ffffff"/>` : ""}
          <circle cx="${lx}" cy="${ly}" r="${id === "panda" ? 2.1 : 3.4}" fill="${id === "panda" ? "#0f172a" : pupilColor}"/>
          <circle cx="${rx}" cy="${ry}" r="${id === "panda" ? 2.1 : 3.4}" fill="${id === "panda" ? "#0f172a" : pupilColor}"/>
          <circle cx="${lx + 1}" cy="${ly - 1}" r="1.2" fill="${glintColor}"/>
          <circle cx="${rx + 1}" cy="${ry - 1}" r="1.2" fill="${glintColor}"/>
        </g>
      </g>
    </svg>
  `;
}
