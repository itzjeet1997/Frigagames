import React, { useEffect, useState } from "react";
import { AVATAR_IDS, AVATAR_META } from "../lib/avatars";
import { GAME_LIST } from "../lib/gameMeta";
import { sound } from "../lib/sound";
import { CritterAvatar, FrigaLogo } from "./CritterAvatar";
import { SegmentedControl } from "./GlassControls";

export function HomeView({
  name,
  setName,
  selectedAvatar,
  setSelectedAvatar,
  selectedGame,
  onSelectGame,
  roomCodeInput,
  setRoomCodeInput,
  homeError,
  theme,
  onToggleTheme,
  muted,
  onOpenSound,
  onOpenSiteQr,
  onCreateRoom,
  onJoinRoom,
  albumItems,
  onClearAlbum,
}) {
  const [avatarsOpen, setAvatarsOpen] = useState(() => (typeof window !== "undefined" ? window.innerWidth > 640 : true));
  const [modeTab, setModeTab] = useState(() => (roomCodeInput ? "join" : "host"));

  useEffect(() => {
    const mq = () => {
      if (typeof window !== "undefined") setAvatarsOpen(window.innerWidth > 640);
    };
    window.addEventListener("resize", mq);
    return () => window.removeEventListener("resize", mq);
  }, []);

  return (
    <main className="relative z-10 max-w-5xl mx-auto px-3.5 sm:px-6 py-5 sm:py-8 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <FrigaLogo
          compact={false}
          onClick={() => {
            setModeTab("host");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            className="btn-glass w-9 h-9 sm:w-10 sm:h-10"
            onClick={onOpenSiteQr}
            title="Share QR Code"
            aria-label="Share QR Code"
          >
            <svg className="w-4 h-4 sm:w-[18px] sm:h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1.2" />
              <rect x="14" y="3" width="7" height="7" rx="1.2" />
              <rect x="3" y="14" width="7" height="7" rx="1.2" />
              <path d="M14 14h3v3h-3zM20 14v3M14 20h7M20 20v1" />
            </svg>
          </button>
          <button type="button" className="btn-glass w-9 h-9 sm:w-10 sm:h-10 text-sm sm:text-base" onClick={onOpenSound} title="Sound Settings" aria-label="Sound Settings">
            {muted ? "🔇" : "🔊"}
          </button>
          <button type="button" className="btn-glass px-2.5 sm:px-3.5 h-9 sm:h-10 text-xs sm:text-sm" onClick={onToggleTheme} title="Switch Theme" aria-label="Switch Theme">
            <span>{theme === "dark" ? "☀️" : "🌙"}</span>
            <span className="hidden min-[420px]:inline">{theme === "dark" ? "Light" : "Dark"}</span>
          </button>
        </div>
      </div>

      <header className="text-center max-w-2xl mx-auto flex flex-col items-center gap-2.5 px-1">
        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.18] sm:leading-[1.14] pb-0.5 break-words">
          Turn any room into game night.
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
          Five original party games built for couches, cafés, and loud living rooms. No logins, no downloads — drop one link and let the laughs begin.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <section className="glass-card p-5 flex flex-col gap-4">
          <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-500">1. Choose Your Critter</div>
          <div className="flex items-center gap-4">
            <CritterAvatar avatar={selectedAvatar} animClass="is-active" className="w-20 h-20 rounded-3xl p-2 shadow-sm" />
            <div className="flex-1 flex flex-col gap-1.5">
              <label htmlFor="input-name" className="text-xs font-bold text-[var(--text-muted)]">
                Your Name
              </label>
              <input
                id="input-name"
                className="friga-input"
                maxLength={18}
                placeholder="Enter nickname..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    if (roomCodeInput.trim().length >= 3) onJoinRoom({ audience: false });
                    else onCreateRoom();
                  }
                }}
              />
            </div>
          </div>

          <details
            className="rounded-2xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] overflow-hidden"
            open={avatarsOpen}
            onToggle={(e) => setAvatarsOpen(e.currentTarget.open)}
          >
            <summary className="cursor-pointer px-4 py-2.5 text-sm font-bold flex justify-between items-center">
              <span>Change Animated Mascot</span>
              <span className="text-xs text-[var(--text-muted)]">▾</span>
            </summary>
            <div className="px-3 pb-3 grid grid-cols-4 sm:grid-cols-6 gap-2">
              {AVATAR_IDS.map((avId) => (
                <button
                  key={avId}
                  type="button"
                  title={AVATAR_META[avId]?.label || avId}
                  onClick={() => {
                    setSelectedAvatar(avId);
                    sound.playSelect();
                  }}
                  className={`rounded-2xl p-1.5 transition border ${
                    selectedAvatar === avId
                      ? "border-indigo-500 ring-2 ring-indigo-500/35 bg-indigo-500/15 scale-105"
                      : "border-transparent hover:bg-[var(--surface-hover)]"
                  }`}
                >
                  <CritterAvatar avatar={avId} className="w-full aspect-square" />
                </button>
              ))}
            </div>
          </details>
        </section>

        <section className="glass-card p-5 flex flex-col gap-3.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-pink-500">2. Host or Join Friends</div>

          <SegmentedControl
            label="Session"
            value={modeTab}
            options={[
              { value: "host", label: "✨ Host New Game" },
              { value: "join", label: "🎟️ Join by Code" },
            ]}
            onChange={setModeTab}
          />

          {modeTab === "host" ? (
            <>
              <div className="flex flex-col gap-2">
                {GAME_LIST.map((game) => {
                  const active = selectedGame === game.id;
                  return (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => {
                        onSelectGame(game.id);
                        sound.playSelect();
                      }}
                      className={`text-left rounded-2xl p-3 flex items-center gap-3 transition border ${
                        active
                          ? "border-indigo-500/75 bg-gradient-to-r from-indigo-500/15 to-pink-500/10 shadow-sm"
                          : "border-[var(--glass-border)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]"
                      }`}
                    >
                      <div className="w-11 h-11 rounded-2xl bg-[var(--glass-bg-elevated)] border border-[var(--glass-border)] flex items-center justify-center text-2xl shrink-0 shadow-sm">
                        {game.badge.split(" ")[0]}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-sm flex flex-wrap items-center gap-1.5 leading-snug">
                          <span className="break-words">{game.name}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-500 shrink-0">
                            {game.badgeCount}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-muted)] leading-snug break-words">{game.tagline}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button type="button" className="btn-primary py-3.5 px-5 text-base w-full" onClick={onCreateRoom}>
                <span>Host New Gathering</span>
                <span>→</span>
              </button>
            </>
          ) : (
            <div className="rounded-2xl p-4 bg-[var(--surface-subtle)] border border-[var(--glass-border)] flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-[var(--text-muted)]">4-Letter Room Code</label>
                <div className="flex gap-2">
                  <input
                    className="friga-input uppercase tracking-[0.25em] font-extrabold text-center text-base"
                    maxLength={6}
                    placeholder="CODE"
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") onJoinRoom({ audience: false });
                    }}
                  />
                  <button type="button" className="btn-primary px-6 text-sm shrink-0" onClick={() => onJoinRoom({ audience: false })}>
                    Join →
                  </button>
                </div>
              </div>
              <button
                type="button"
                className="btn-glass py-2.5 text-xs w-full"
                onClick={() => onJoinRoom({ audience: true })}
              >
                🎟️ Join as Crowd / Audience (Vote &amp; React)
              </button>
            </div>
          )}

          {albumItems.length > 0 && (
            <details className="rounded-2xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] overflow-hidden">
              <summary className="cursor-pointer px-4 py-2.5 text-sm font-bold flex justify-between items-center">
                <span>🖼️ Past Sketches Album ({albumItems.length})</span>
                <span className="text-xs text-[var(--text-muted)]">▾</span>
              </summary>
              <div className="px-3 pb-3 flex flex-col gap-2">
                <div className="grid grid-cols-3 gap-2">
                  {albumItems.map((it, i) => (
                    <div key={i} className="rounded-2xl overflow-hidden border border-[var(--glass-border)] bg-white shadow-sm">
                      <img src={it.dataUrl} alt={it.word || "Sketch"} className="w-full aspect-[3/2] object-cover block" />
                      <div className="px-1.5 py-1 text-[10px] font-bold text-slate-900 truncate">
                        {(it.word || "Art").toUpperCase()} • {it.drawerName}
                      </div>
                    </div>
                  ))}
                </div>
                <button type="button" className="btn-glass py-1.5 text-xs w-full" onClick={onClearAlbum}>
                  Clear Saved Album
                </button>
              </div>
            </details>
          )}

          {homeError && <p className="text-xs font-bold text-rose-500">{homeError}</p>}
        </section>
      </div>

      <footer className="flex flex-wrap justify-center gap-2 text-xs text-[var(--text-muted)] pt-2">
        <span>Created with love for your specials ❤️</span>
      </footer>
    </main>
  );
}
