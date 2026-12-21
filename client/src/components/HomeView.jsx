import React, { useEffect, useRef, useState } from "react";
import { AVATAR_IDS, AVATAR_META, pickRandomAvatar } from "../lib/avatars";
import { GAME_LIST } from "../lib/gameMeta";
import { sound } from "../lib/sound";
import { CritterAvatar, FrigaLogo } from "./CritterAvatar";
import { GamePreviewSvg } from "./GamePreviewSvg";
import { SegmentedControl } from "./GlassControls";

function GameOptionCard({ game, active = false, onClick, trailing = null, role, ariaSelected, ariaExpanded, ariaHaspopup }) {
  return (
    <button
      type="button"
      role={role}
      aria-selected={ariaSelected}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      onClick={onClick}
      className={`w-full text-left rounded-2xl p-3 flex items-center gap-3 transition border ${
        active
          ? "border-[var(--accent-1)] bg-[var(--accent-soft)] shadow-sm ring-1 ring-[var(--accent-soft)]"
          : "border-[var(--glass-border)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]"
      }`}
    >
      <div className="w-10 h-10 rounded-2xl bg-[var(--glass-bg-elevated)] border border-[var(--glass-border)] flex items-center justify-center text-xl shrink-0 shadow-sm">
        {game.badge.split(" ")[0]}
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-bold text-sm flex flex-wrap items-center gap-1.5 leading-snug">
          <span className="break-words">{game.name}</span>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] shrink-0">
            {game.badgeCount}
          </span>
        </div>
        <div className="text-[11px] text-[var(--text-muted)] leading-snug line-clamp-2">{game.tagline}</div>
      </div>
      {trailing}
    </button>
  );
}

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
  const [avatarsOpen, setAvatarsOpen] = useState(false);
  const [gameMenuOpen, setGameMenuOpen] = useState(false);
  const gameMenuRef = useRef(null);
  const [modeTab, setModeTab] = useState(() => (roomCodeInput ? "join" : "host"));

  useEffect(() => {
    if (roomCodeInput && modeTab !== "join") {
      setModeTab("join");
    }
  }, [roomCodeInput]);

  useEffect(() => {
    if (!gameMenuOpen) return;
    const onOutside = (e) => {
      if (gameMenuRef.current && !gameMenuRef.current.contains(e.target)) {
        setGameMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setGameMenuOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [gameMenuOpen]);

  const currentGame = GAME_LIST.find((g) => g.id === selectedGame) || GAME_LIST[0];

  return (
    <main className="relative z-10 max-w-5xl mx-auto px-3.5 sm:px-6 py-4 sm:py-7 flex flex-col gap-4 sm:gap-5">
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

      <header className="text-center max-w-2xl mx-auto flex flex-col items-center gap-1.5 sm:gap-2 px-1">
        <h1 className="text-2xl sm:text-5xl font-extrabold tracking-tight leading-[1.18] sm:leading-[1.14] pb-0.5 break-words">
          Turn any room into game night.
        </h1>
        <p className="text-xs sm:text-base text-[var(--text-muted)] leading-relaxed">
          Five party games built for couches, cafés, and living rooms. Drop one link — zero logins, zero downloads.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">
        <section className="glass-card p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--accent-text)]">1. Choose Your Mascot</div>
            <button
              type="button"
              className="btn-glass px-2.5 py-1 text-[11px]"
              onClick={() => {
                const pick = pickRandomAvatar(selectedAvatar);
                setSelectedAvatar(pick, true);
                sound.playSelect();
              }}
              title="Randomize Mascot"
            >
              🎲 Randomize
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setAvatarsOpen((o) => !o)}
              className="shrink-0 rounded-3xl transition hover:scale-105 active:scale-95"
              title="Tap to change Mascot"
            >
              <CritterAvatar avatar={selectedAvatar} animClass="is-active" className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl p-2 shadow-sm" />
            </button>
            <div className="flex-1 flex flex-col gap-1 min-w-0">
              <label htmlFor="input-name" className="text-xs font-bold text-[var(--text-muted)]">
                Your Name <span className="font-normal opacity-75">(optional)</span>
              </label>
              <input
                id="input-name"
                className="friga-input"
                maxLength={18}
                placeholder={
                  name.trim()
                    ? "Your party nickname"
                    : `Blank = ${AVATAR_META[selectedAvatar]?.pairedName || "fun random name!"}`
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    if (modeTab === "join" && roomCodeInput.trim().length >= 3) onJoinRoom({ audience: false });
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
            <summary className="cursor-pointer px-3.5 py-2 text-xs font-bold flex justify-between items-center gap-2">
              <span className="truncate">
                Change Mascot · {AVATAR_META[selectedAvatar]?.label || selectedAvatar}
                {AVATAR_META[selectedAvatar]?.vibe ? ` (${AVATAR_META[selectedAvatar].vibe})` : ""}
              </span>
              <span className="text-xs text-[var(--text-muted)] shrink-0">▾</span>
            </summary>
            <div className="px-3 pb-3 grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-5 gap-2 max-h-64 overflow-y-auto pr-1">
              {AVATAR_IDS.map((avId) => (
                <button
                  key={avId}
                  type="button"
                  title={
                    AVATAR_META[avId]?.vibe
                      ? `${AVATAR_META[avId].label} — ${AVATAR_META[avId].vibe}`
                      : AVATAR_META[avId]?.label || avId
                  }
                  onClick={() => {
                    setSelectedAvatar(avId, true);
                    sound.playSelect();
                  }}
                  className={`rounded-2xl p-1 transition border ${
                    selectedAvatar === avId
                      ? "border-[var(--accent-1)] ring-2 ring-[var(--accent-soft)] bg-[var(--accent-soft)] scale-105"
                      : "border-transparent hover:bg-[var(--surface-hover)]"
                  }`}
                >
                  <CritterAvatar avatar={avId} className="w-full aspect-square" />
                </button>
              ))}
            </div>
          </details>
        </section>

        <section className="glass-card relative z-20 p-4 sm:p-5 flex flex-col gap-3.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--accent-text)]">2. Host or Join Friends</div>

          <SegmentedControl
            label="Session"
            value={modeTab}
            options={[
              { value: "host", label: "✨ Host New Game" },
              { value: "join", label: "🎟️ Join by Code" },
            ]}
            onChange={(val) => {
              setGameMenuOpen(false);
              setModeTab(val);
            }}
          />

          {modeTab === "host" ? (
            <>
              <div ref={gameMenuRef} className="relative">
                <GameOptionCard
                  game={currentGame}
                  active
                  ariaHaspopup="listbox"
                  ariaExpanded={gameMenuOpen}
                  onClick={() => {
                    setGameMenuOpen((o) => !o);
                    sound.playClick();
                  }}
                  trailing={
                    <span
                      className={`w-7 h-7 rounded-xl bg-[var(--glass-bg-elevated)] border border-[var(--glass-border)] flex items-center justify-center text-xs font-extrabold text-[var(--accent-text)] shrink-0 transition-transform duration-150 ${
                        gameMenuOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    >
                      ▾
                    </span>
                  }
                />

                {gameMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Choose a game"
                    className="absolute left-0 right-0 top-full mt-2 z-50 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-elevated)] backdrop-blur-2xl shadow-2xl p-2 flex flex-col gap-1.5 max-h-[60vh] overflow-y-auto"
                  >
                    {GAME_LIST.map((game) => {
                      const active = selectedGame === game.id;
                      return (
                        <GameOptionCard
                          key={game.id}
                          game={game}
                          active={active}
                          role="option"
                          ariaSelected={active}
                          onClick={() => {
                            onSelectGame(game.id);
                            setGameMenuOpen(false);
                            sound.playSelect();
                          }}
                          trailing={
                            active ? (
                              <span className="text-xs font-extrabold text-[var(--accent-text)] shrink-0 px-1" aria-hidden="true">
                                ✓
                              </span>
                            ) : null
                          }
                        />
                      );
                    })}
                  </div>
                )}
              </div>

              <GamePreviewSvg gameId={currentGame.id} />

              <button
                type="button"
                className="btn-primary py-3.5 px-5 text-base w-full"
                onClick={() => {
                  setGameMenuOpen(false);
                  onCreateRoom();
                }}
              >
                <span>Host {currentGame.name}</span>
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
