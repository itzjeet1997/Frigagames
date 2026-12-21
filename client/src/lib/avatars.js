/**
 * Original Friga Games SVG Logo & 12 Animated SVG Party Critters.
 * 100% original vector artwork — zero external assets or trademarked characters.
 */

export const AVATAR_IDS = [
  "fox", "panda", "frog", "octo",
  "lion", "dino", "bunny", "owl",
  "cat", "penguin", "dragon", "ghostie",
];

export const AVATAR_META = {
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
        <!-- Stylized 'F' + Party Spark -->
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

const CRITTER_BODIES = {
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
  const id = CRITTER_BODIES[avatarId] ? avatarId : "fox";
  const body = CRITTER_BODIES[id];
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
