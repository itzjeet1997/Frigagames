import React from "react";
import { GAME_META } from "../lib/gameMeta";

function PreviewSketchRoulette() {
  return (
    <svg className="game-preview-svg gp-anim-ink w-full h-auto block" viewBox="0 0 360 154" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* Top Round Pill */}
      <rect x="14" y="8" width="84" height="22" rx="11" fill="var(--surface-subtle)" stroke="var(--glass-border)" />
      <text x="24" y="22.5" fontSize="9.5" fontWeight="800" fill="var(--text-main)">🎨 Sketching</text>

      <rect x="108" y="8" width="144" height="22" rx="11" fill="var(--accent-soft)" stroke="var(--accent-1)" strokeOpacity="0.45" />
      <text x="180" y="22.5" textAnchor="middle" fontSize="10" fontWeight="900" letterSpacing="2" fill="var(--accent-text)" className="gp-ink-hint-1">_ _ _ _ _</text>
      <text x="180" y="22.5" textAnchor="middle" fontSize="10" fontWeight="900" letterSpacing="2" fill="var(--accent-text)" className="gp-ink-hint-2">P I Z _ A</text>

      <rect x="262" y="8" width="84" height="22" rx="11" fill="var(--surface-subtle)" stroke="var(--glass-border)" />
      <text x="304" y="22.5" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="var(--text-muted)">⏱ Rapid Round</text>

      {/* Mini Drawing Canvas */}
      <rect x="14" y="37" width="174" height="106" rx="14" fill="#ffffff" stroke="rgba(15,23,42,0.12)" strokeWidth="1.4" />
      <line x1="26" y1="53" x2="176" y2="53" stroke="#f1f5f9" strokeWidth="1" />
      {/* Animated Pizza Sketch */}
      <path
        d="M52 118 L101 56 L146 116 Q100 132 52 118 Z"
        stroke="#f97316"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength="100"
        className="gp-ink-stroke-1"
      />
      <path
        d="M49 114 Q98 134 149 114"
        stroke="#d97706"
        strokeWidth="6.5"
        strokeLinecap="round"
        pathLength="100"
        className="gp-ink-stroke-2"
      />
      <circle cx="98" cy="86" r="6" fill="#ef4444" className="gp-ink-dot-1" />
      <circle cx="84" cy="105" r="5.5" fill="#ef4444" className="gp-ink-dot-2" />
      <circle cx="115" cy="103" r="6" fill="#ef4444" className="gp-ink-dot-3" />

      {/* Animated Pen Brush Nib */}
      <g className="gp-ink-pen">
        <circle cx="0" cy="0" r="6" fill="#ec4899" fillOpacity="0.2" />
        <path d="M0 0 L6 -13 L11 -8 L2 2 Z" fill="#ec4899" stroke="#ffffff" strokeWidth="1.2" />
      </g>

      {/* Live Guessing Chat Feed */}
      <g className="gp-ink-msg-1">
        <rect x="198" y="42" width="146" height="27" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" />
        <text x="210" y="59" fontSize="10" fontWeight="700" fill="var(--text-muted)">🙈 Leo: banana?</text>
      </g>

      <g className="gp-ink-msg-2">
        <rect x="198" y="76" width="146" height="27" rx="11" fill="rgba(245,158,11,0.16)" stroke="rgba(245,158,11,0.5)" />
        <text x="210" y="93" fontSize="10" fontWeight="800" fill="#d97706">🔥 Maya: close! pita?</text>
      </g>

      <g className="gp-ink-msg-3">
        <rect x="198" y="110" width="146" height="30" rx="12" fill="#10b981" />
        <text x="210" y="128.5" fontSize="10.5" fontWeight="900" fill="#ffffff">✓ Sam: PIZZA! +450</text>
      </g>
    </svg>
  );
}

function PreviewThatsOdd() {
  return (
    <svg className="game-preview-svg gp-anim-odd w-full h-auto block" viewBox="0 0 360 154" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* Category Header */}
      <rect x="14" y="8" width="332" height="24" rx="12" fill="var(--accent-soft)" stroke="var(--accent-1)" strokeOpacity="0.4" />
      <text x="180" y="23.5" textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--text-main)">
        ⚡ Prompt: Things with wheels
      </text>

      {/* Card 1: Duplicate Common */}
      <g className="gp-odd-card-1">
        <rect x="14" y="42" width="102" height="98" rx="14" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" strokeWidth="1.4" />
        <text x="65" y="79" textAnchor="middle" fontSize="14" fontWeight="900" fill="var(--text-main)">CAR</text>
        <g className="gp-odd-lock">
          <rect x="23" y="98" width="84" height="24" rx="9" fill="rgba(100,116,139,0.16)" stroke="rgba(100,116,139,0.35)" />
          <text x="65" y="113.5" textAnchor="middle" fontSize="8.8" fontWeight="800" fill="var(--text-muted)">🐑 Common +50</text>
        </g>
      </g>

      {/* Card 2: Duplicate Common */}
      <g className="gp-odd-card-2">
        <rect x="129" y="42" width="102" height="98" rx="14" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" strokeWidth="1.4" />
        <text x="180" y="79" textAnchor="middle" fontSize="14" fontWeight="900" fill="var(--text-main)">CAR</text>
        <g className="gp-odd-lock">
          <rect x="138" y="98" width="84" height="24" rx="9" fill="rgba(100,116,139,0.16)" stroke="rgba(100,116,139,0.35)" />
          <text x="180" y="113.5" textAnchor="middle" fontSize="8.8" fontWeight="800" fill="var(--text-muted)">🐑 Common +50</text>
        </g>
      </g>

      {/* Card 3: Unique Winner */}
      <g className="gp-odd-card-3">
        <rect x="244" y="42" width="102" height="98" rx="14" fill="var(--glass-bg-elevated)" stroke="var(--accent-1)" strokeWidth="2" />
        <text x="295" y="75" textAnchor="middle" fontSize="11.5" fontWeight="900" fill="var(--text-main)">SKATEBOARD</text>
        <text x="295" y="90" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--accent-text)">🛹 Out-of-Box!</text>
        <g className="gp-odd-win">
          <rect x="253" y="98" width="84" height="24" rx="9" fill="#10b981" />
          <text x="295" y="113.5" textAnchor="middle" fontSize="9.2" fontWeight="900" fill="#ffffff">🔥 Voted! +290</text>
        </g>
      </g>

      {/* Animated Tap Cursor */}
      <g className="gp-odd-cursor">
        <circle cx="0" cy="0" r="9" fill="var(--accent-1)" fillOpacity="0.24" />
        <circle cx="0" cy="0" r="4.5" fill="var(--accent-1)" stroke="#ffffff" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

function PreviewHouseOfDecoy() {
  return (
    <svg className="game-preview-svg gp-anim-mole w-full h-auto block" viewBox="0 0 360 154" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="14" y="8" width="332" height="24" rx="12" fill="var(--surface-subtle)" stroke="var(--glass-border)" />
      <text x="180" y="23.5" textAnchor="middle" fontSize="9.8" fontWeight="800" fill="var(--text-main)">
        🕵️ Give 1-word clues — spot the Decoy &amp; White!
      </text>

      {/* Civilian Card */}
      <g className="gp-mole-c1">
        <rect x="14" y="42" width="102" height="100" rx="14" fill="var(--glass-bg-elevated)" stroke="#10b981" strokeOpacity="0.55" strokeWidth="1.6" />
        <text x="65" y="59" textAnchor="middle" fontSize="8.8" fontWeight="800" fill="#10b981">😇 CIVILIAN</text>
        <rect x="26" y="66" width="78" height="24" rx="8" fill="rgba(16,185,129,0.14)" />
        <text x="65" y="82" textAnchor="middle" fontSize="11.5" fontWeight="900" fill="var(--text-main)">COFFEE</text>
        <g className="gp-mole-b1">
          <rect x="22" y="99" width="86" height="26" rx="13" fill="var(--surface-subtle)" stroke="var(--glass-border)" />
          <text x="65" y="115" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="var(--text-main)">"Morning!"</text>
        </g>
      </g>

      {/* Imposter Card */}
      <g className="gp-mole-c2">
        <rect x="129" y="42" width="102" height="100" rx="14" fill="var(--glass-bg-elevated)" stroke="#e11d48" strokeOpacity="0.7" strokeWidth="1.8" />
        <text x="180" y="59" textAnchor="middle" fontSize="8.8" fontWeight="800" fill="#f43f5e">🕵️ IMPOSTER</text>
        <rect x="141" y="66" width="78" height="24" rx="8" fill="rgba(244,63,94,0.14)" />
        <text x="180" y="82" textAnchor="middle" fontSize="11.5" fontWeight="900" fill="var(--text-main)">TEA</text>
        <g className="gp-mole-b2">
          <rect x="137" y="99" width="86" height="26" rx="13" fill="var(--surface-subtle)" stroke="var(--glass-border)" />
          <text x="180" y="115" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="var(--text-main)">"Leafy?"</text>
        </g>
        <g className="gp-mole-caught">
          <rect x="137" y="99" width="86" height="26" rx="10" fill="#e11d48" />
          <text x="180" y="115.5" textAnchor="middle" fontSize="9.2" fontWeight="900" fill="#ffffff">🎯 Caught!</text>
        </g>
      </g>

      {/* White Card */}
      <g className="gp-mole-c3">
        <rect x="244" y="42" width="102" height="100" rx="14" fill="var(--glass-bg-elevated)" stroke="var(--text-muted)" strokeDasharray="5 3" strokeWidth="1.6" />
        <text x="295" y="59" textAnchor="middle" fontSize="8.8" fontWeight="800" fill="var(--text-muted)">⬜ WHITE</text>
        <rect x="256" y="66" width="78" height="24" rx="8" fill="var(--surface-subtle)" />
        <text x="295" y="82" textAnchor="middle" fontSize="11.5" fontWeight="900" fill="var(--text-muted)">? ? ?</text>
        <g className="gp-mole-b3">
          <rect x="252" y="99" width="86" height="26" rx="13" fill="var(--surface-subtle)" stroke="var(--glass-border)" />
          <text x="295" y="115" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="var(--text-main)">"Uh... Hot!"</text>
        </g>
      </g>
    </svg>
  );
}

function PreviewBlindMatrix() {
  return (
    <svg className="game-preview-svg gp-anim-grid w-full h-auto block" viewBox="0 0 360 154" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* Clue Header */}
      <rect x="14" y="8" width="210" height="24" rx="12" fill="rgba(239,68,68,0.14)" stroke="#ef4444" strokeOpacity="0.55" />
      <text x="119" y="23.5" textAnchor="middle" fontSize="10" fontWeight="900" fill="#ef4444" className="gp-grid-clue">
        📡 Lead Clue: OCEAN : 2
      </text>
      <rect x="232" y="8" width="114" height="24" rx="12" fill="#0f172a" stroke="#475569" />
      <text x="289" y="23.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#f8fafc">💀 Avoid Black!</text>

      {/* 4x2 Word Board */}
      <g className="gp-grid-t1">
        <rect x="14" y="42" width="78" height="44" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" strokeWidth="1.4" className="gp-grid-tile-1-bg" />
        <text x="53" y="68" textAnchor="middle" fontSize="10" fontWeight="900" fill="var(--text-main)" className="gp-grid-tile-1-txt">CORAL</text>
      </g>

      <rect x="99" y="42" width="78" height="44" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" strokeWidth="1.4" />
      <text x="138" y="68" textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--text-muted)">CLOUD</text>

      <g className="gp-grid-t2">
        <rect x="184" y="42" width="78" height="44" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" strokeWidth="1.4" className="gp-grid-tile-2-bg" />
        <text x="223" y="68" textAnchor="middle" fontSize="10" fontWeight="900" fill="var(--text-main)" className="gp-grid-tile-2-txt">WAVE</text>
      </g>

      <rect x="269" y="42" width="77" height="44" rx="11" fill="rgba(37,99,235,0.16)" stroke="#3b82f6" strokeOpacity="0.6" strokeWidth="1.4" />
      <text x="307.5" y="68" textAnchor="middle" fontSize="10" fontWeight="900" fill="#3b82f6">TRAIN</text>

      {/* Bottom Row */}
      <rect x="14" y="94" width="78" height="44" rx="11" fill="rgba(245,158,11,0.16)" stroke="#f59e0b" strokeOpacity="0.55" strokeWidth="1.4" />
      <text x="53" y="120" textAnchor="middle" fontSize="9.8" fontWeight="800" fill="#d97706">SAND</text>

      <g className="gp-grid-black">
        <rect x="99" y="94" width="78" height="44" rx="11" fill="#0f172a" stroke="#475569" strokeWidth="1.6" />
        <text x="138" y="120" textAnchor="middle" fontSize="10" fontWeight="900" fill="#f8fafc">VOID 💀</text>
      </g>

      <rect x="184" y="94" width="78" height="44" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" strokeWidth="1.4" />
      <text x="223" y="120" textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--text-muted)">PIANO</text>

      <rect x="269" y="94" width="77" height="44" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" strokeWidth="1.4" />
      <text x="307.5" y="120" textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--text-muted)">BREAD</text>

      {/* Tap Cursor */}
      <g className="gp-grid-cursor">
        <circle cx="0" cy="0" r="9" fill="#ef4444" fillOpacity="0.24" />
        <circle cx="0" cy="0" r="4.5" fill="#ef4444" stroke="#ffffff" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

function PreviewBlitzGambit() {
  return (
    <svg className="game-preview-svg gp-anim-quiz w-full h-auto block" viewBox="0 0 360 154" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* Timer Bar + Streak */}
      <rect x="14" y="11" width="232" height="10" rx="5" fill="var(--surface-subtle)" stroke="var(--glass-border)" />
      <rect x="14" y="11" width="232" height="10" rx="5" fill="var(--accent-1)" className="gp-quiz-bar" />

      <g className="gp-quiz-streak">
        <rect x="256" y="7" width="90" height="20" rx="10" fill="rgba(245,158,11,0.18)" stroke="#f59e0b" strokeOpacity="0.6" />
        <text x="301" y="20.5" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#d97706">🔥 Streak ×3!</text>
      </g>

      {/* Emoji Riddle Prompt */}
      <rect x="14" y="33" width="332" height="38" rx="13" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" strokeWidth="1.4" />
      <text x="180" y="57.5" textAnchor="middle" fontSize="14.5" fontWeight="900" fill="var(--text-main)">
        🍅 + 🧀 + 🥖  =  ?
      </text>

      {/* 2x2 Fast Answer Grid */}
      <rect x="14" y="79" width="161" height="28" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" />
      <text x="94.5" y="97" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="var(--text-muted)">A · SOUP</text>

      <g className="gp-quiz-right">
        <rect x="185" y="79" width="161" height="28" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" className="gp-quiz-right-bg" />
        <text x="265.5" y="97" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="var(--text-main)" className="gp-quiz-before">B · PIZZA</text>
        <text x="265.5" y="97" textAnchor="middle" fontSize="10.5" fontWeight="900" fill="#ffffff" className="gp-quiz-after">✓ PIZZA! +160</text>
      </g>

      <rect x="14" y="114" width="161" height="28" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" />
      <text x="94.5" y="132" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="var(--text-muted)">C · TACO</text>

      <rect x="185" y="114" width="161" height="28" rx="11" fill="var(--glass-bg-elevated)" stroke="var(--glass-border)" />
      <text x="265.5" y="132" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="var(--text-muted)">D · CAKE</text>

      {/* Cursor */}
      <g className="gp-quiz-cursor">
        <circle cx="0" cy="0" r="9" fill="#10b981" fillOpacity="0.25" />
        <circle cx="0" cy="0" r="4.5" fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

const PREVIEW_COMPONENTS = {
  ink_rush: PreviewSketchRoulette,
  thats_odd: PreviewThatsOdd,
  hidden_mole: PreviewHouseOfDecoy,
  signal_grid: PreviewBlindMatrix,
  blitz_quiz: PreviewBlitzGambit,
};

export function GamePreviewSvg({ gameId }) {
  const Preview = PREVIEW_COMPONENTS[gameId] || PreviewSketchRoulette;
  const meta = GAME_META[gameId] || GAME_META.ink_rush;
  return (
    <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] p-2.5 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--accent-text)]">
          🎬 How {meta.name} Plays
        </span>
        <span className="text-[10px] font-semibold text-[var(--text-muted)]">Animated Preview</span>
      </div>
      <div key={gameId} className="rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] overflow-hidden">
        <Preview />
      </div>
    </div>
  );
}
