import React from "react";
import { AVATAR_META, renderAvatarSvg } from "../lib/avatars";

export function FrigaLogo({ compact = false, onClick, hideWordmarkMobile = false, className = "" }) {
  const inner = (
    <>
      <svg
        className={`shrink-0 drop-shadow-[0_10px_20px_rgba(99,102,241,0.34)] ${
          compact ? "w-8 h-8 sm:w-10 sm:h-10" : "w-10 h-10 sm:w-14 sm:h-14 md:w-16 md:h-16"
        }`}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="fgGrad1" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6366f1" />
            <stop offset="52%" stopColor="#ec4899" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <linearGradient id="fgGrad2" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.06" />
          </linearGradient>
        </defs>
        <rect x="3" y="3" width="58" height="58" rx="19" fill="url(#fgGrad1)" />
        <rect x="4.5" y="4.5" width="55" height="55" rx="17.5" stroke="url(#fgGrad2)" strokeWidth="2.2" />
        <path d="M21 45V21C21 18.79 22.79 17 25 17H41" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" />
        <path d="M21 31H35" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" />
        <circle cx="44" cy="40" r="5.4" fill="#fde047" />
        <path d="M44 29V31.8M44 48.2V51M33 40H35.8M52.2 40H55" stroke="#fde047" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      <span
        className={`friga-wordmark font-extrabold tracking-tight ${
          compact ? "text-lg sm:text-2xl" : "text-xl min-[390px]:text-2xl sm:text-[2.1rem]"
        } ${hideWordmarkMobile ? "hidden sm:inline-block" : ""}`}
      >
        FrigaGames
      </span>
    </>
  );

  const baseCls = `inline-flex items-center select-none min-w-0 shrink-0 ${
    compact ? "gap-2" : "gap-2.5 sm:gap-3.5"
  } ${onClick ? "cursor-pointer bg-transparent border-0 p-0 text-left hover:opacity-90 active:scale-[0.98] transition" : ""} ${className}`;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseCls} title="Go to FrigaGames Hub" aria-label="Go to FrigaGames Hub">
        {inner}
      </button>
    );
  }
  return <div className={baseCls}>{inner}</div>;
}

export function CritterAvatar({ avatar = "fox", animClass = "", className = "w-10 h-10", bgFallback }) {
  const meta = AVATAR_META[avatar];
  const bg = meta ? meta.bg : bgFallback || "rgba(99, 102, 241, 0.2)";
  return (
    <div
      className={`rounded-xl shrink-0 p-1 flex items-center justify-center ${className}`}
      style={{ background: bg }}
      dangerouslySetInnerHTML={{ __html: renderAvatarSvg(avatar, animClass) }}
    />
  );
}
