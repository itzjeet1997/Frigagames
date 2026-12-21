/**
 * Subtle graphical SVG background watermarks aligned to each Friga game.
 */

const WATERMARK_PATTERNS = {
  hub: `
    <svg class="wm-svg" viewBox="0 0 1200 800" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M130 140 l14 28 l30 4 l-22 21 l5 30 l-27 -14 l-27 14 l5 -30 l-22 -21 l30 -4 z"/>
        <circle cx="980" cy="140" r="46" stroke-dasharray="10 10"/>
        <rect x="190" y="540" width="90" height="90" rx="24" transform="rotate(-14 190 540)"/>
        <path d="M900 560 h110 a22 22 0 0 1 22 22 v42 a22 22 0 0 1 -22 22 h-68 l-24 22 v-22 h-18 a22 22 0 0 1 -22 -22 v-42 a22 22 0 0 1 22 -22 z"/>
        <path d="M560 95 q30 -35 60 0 t60 0"/>
        <circle cx="620" cy="670" r="24"/>
        <path d="M1070 360 l22 22 M1092 360 l-22 22"/>
      </g>
    </svg>
  `,
  ink_rush: `
    <svg class="wm-svg" viewBox="0 0 1200 800" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <!-- Giant flowing brush ribbon -->
        <path d="M60 220 C220 80, 340 320, 520 180 C680 50, 820 280, 1080 130" stroke-dasharray="14 12"/>
        <!-- Pencil icon -->
        <g transform="translate(130 500) rotate(-32)">
          <rect x="0" y="0" width="140" height="34" rx="8"/>
          <polygon points="140,0 176,17 140,34"/>
          <line x1="28" y1="0" x2="28" y2="34"/>
        </g>
        <!-- Artist Palette -->
        <path d="M940 470 c48 -32 126 -10 132 50 c5 48 -42 82 -82 64 c-22 -10 -14 -36 -38 -42 c-36 -8 -58 -42 -12 -72 z"/>
        <circle cx="965" cy="500" r="8"/>
        <circle cx="1010" cy="495" r="8"/>
        <circle cx="1032" cy="532" r="8"/>
        <!-- Spiral -->
        <path d="M620 620 c0 -22 32 -22 32 0 c0 36 -54 36 -54 0 c0 -52 78 -52 78 0"/>
      </g>
    </svg>
  `,
  thats_odd: `
    <svg class="wm-svg" viewBox="0 0 1200 800" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <!-- Tilted Balance Scale -->
        <g transform="translate(110 140) rotate(-9)">
          <line x1="100" y1="10" x2="100" y2="140"/>
          <line x1="20" y1="45" x2="180" y2="25"/>
          <path d="M20 45 l-18 46 h36 z"/>
          <path d="M180 25 l-18 46 h36 z"/>
          <line x1="65" y1="140" x2="135" y2="140"/>
        </g>
        <!-- Lightning Spark -->
        <polygon points="980,100 940,185 985,185 960,260 1035,160 985,160"/>
        <!-- Quirky Question & Exclamation -->
        <path d="M210 540 c0 -32 52 -32 52 0 c0 24 -26 24 -26 48"/>
        <circle cx="236" cy="616" r="5" fill="currentColor"/>
        <path d="M980 510 l18 -58 M972 544 r 4" />
        <circle cx="972" cy="544" r="5" fill="currentColor"/>
        <!-- Zigzag thought wave -->
        <polyline points="470,660 510,630 550,670 590,630 630,670 670,640"/>
      </g>
    </svg>
  `,
  hidden_mole: `
    <svg class="wm-svg" viewBox="0 0 1200 800" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <!-- Magnifying Glass -->
        <circle cx="200" cy="210" r="62"/>
        <circle cx="200" cy="210" r="44" stroke-dasharray="8 8"/>
        <line x1="246" y1="256" x2="310" y2="320" stroke-width="8"/>
        <!-- Secret Eye -->
        <path d="M890 190 Q980 120 1070 190 Q980 260 890 190 Z"/>
        <circle cx="980" cy="190" r="24"/>
        <circle cx="980" cy="190" r="9" fill="currentColor"/>
        <!-- Footprints trail -->
        <ellipse cx="200" cy="590" rx="14" ry="24" transform="rotate(20 200 590)"/>
        <ellipse cx="255" cy="545" rx="14" ry="24" transform="rotate(25 255 545)"/>
        <ellipse cx="305" cy="605" rx="14" ry="24" transform="rotate(18 305 605)"/>
        <!-- Detective Hat Silhouette -->
        <path d="M900 590 h160 M930 590 l14 -56 c14 -12 58 -12 72 0 l14 56"/>
      </g>
    </svg>
  `,
  signal_grid: `
    <svg class="wm-svg" viewBox="0 0 1200 800" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <!-- Radar Rings -->
        <circle cx="210" cy="200" r="36"/>
        <circle cx="210" cy="200" r="72" stroke-dasharray="10 8"/>
        <circle cx="210" cy="200" r="108" stroke-dasharray="6 12"/>
        <line x1="210" y1="200" x2="290" y2="140"/>
        <!-- 3x3 Node Matrix -->
        <rect x="890" y="130" width="38" height="38" rx="8"/>
        <rect x="942" y="130" width="38" height="38" rx="8"/>
        <rect x="994" y="130" width="38" height="38" rx="8"/>
        <rect x="890" y="182" width="38" height="38" rx="8"/>
        <rect x="942" y="182" width="38" height="38" rx="8" fill="currentColor" fill-opacity="0.25"/>
        <rect x="994" y="182" width="38" height="38" rx="8"/>
        <rect x="890" y="234" width="38" height="38" rx="8"/>
        <rect x="942" y="234" width="38" height="38" rx="8"/>
        <rect x="994" y="234" width="38" height="38" rx="8"/>
        <!-- Signal Waves -->
        <path d="M160 610 a60 60 0 0 1 85 -85"/>
        <path d="M185 635 a95 95 0 0 1 135 -135"/>
        <!-- Crosshair -->
        <circle cx="970" cy="570" r="48"/>
        <line x1="905" y1="570" x2="1035" y2="570"/>
        <line x1="970" y1="505" x2="970" y2="635"/>
      </g>
    </svg>
  `,
  blitz_quiz: `
    <svg class="wm-svg" viewBox="0 0 1200 800" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="180,140 240,240 120,240"/>
        <rect x="920" y="120" width="90" height="90" rx="14" transform="rotate(45 965 165)"/>
        <circle cx="220" cy="580" r="56"/>
        <rect x="920" y="530" width="104" height="104" rx="20"/>
        <polygon points="600,110 565,185 605,185 582,250 645,165 602,165"/>
      </g>
    </svg>
  `,
};

export function getWatermarkSvg(gameKey) {
  return WATERMARK_PATTERNS[gameKey] || WATERMARK_PATTERNS.hub;
}

export function applyWatermark(gameKey) {
  const layer = document.getElementById("watermark-layer");
  if (!layer) return;
  const key = WATERMARK_PATTERNS[gameKey] ? gameKey : "hub";
  if (layer.dataset.game === key) return;
  layer.dataset.game = key;
  layer.innerHTML = WATERMARK_PATTERNS[key];
}
