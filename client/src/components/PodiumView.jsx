import React, { useEffect, useRef, useState } from "react";
import { animateActionsToCanvas, CANVAS_H, CANVAS_W, exportCanvasReel, renderActionsToCanvas } from "../lib/canvas";
import { GAME_META } from "../lib/gameMeta";
import { CritterAvatar, FrigaLogo } from "./CritterAvatar";

function GalleryCard({ item, onToast }) {
  const cvsRef = useRef(null);
  const stopRef = useRef(null);
  const [replaying, setReplaying] = useState(false);
  const [savingReel, setSavingReel] = useState(false);

  useEffect(() => {
    if (cvsRef.current) {
      renderActionsToCanvas(cvsRef.current, item.actions || []);
    }
    return () => {
      if (stopRef.current) stopRef.current();
    };
  }, [item]);

  return (
    <div className="glass-card p-3 flex flex-col gap-2">
      <canvas ref={cvsRef} width={CANVAS_W} height={CANVAS_H} className="w-full h-auto rounded-xl bg-white" />
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <strong className="block text-sm">{(item.word || "").toUpperCase()}</strong>
          <span className="text-xs text-[var(--text-muted)]">by {item.drawerName}</span>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={replaying}
            className="btn-glass px-2.5 py-1 text-xs"
            onClick={() => {
              if (!cvsRef.current) return;
              if (stopRef.current) stopRef.current();
              setReplaying(true);
              stopRef.current = animateActionsToCanvas(cvsRef.current, item.actions || [], () => setReplaying(false));
            }}
          >
            ▶ Replay
          </button>
          <button
            type="button"
            className="btn-glass px-2.5 py-1 text-xs"
            onClick={() => {
              if (!cvsRef.current) return;
              const a = document.createElement("a");
              a.href = cvsRef.current.toDataURL("image/png");
              a.download = `frigagames-${(item.word || "art").replace(/\s+/g, "-")}.png`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
            }}
          >
            Save PNG
          </button>
          <button
            type="button"
            disabled={savingReel}
            className="btn-glass px-2.5 py-1 text-xs"
            onClick={() => {
              setSavingReel(true);
              exportCanvasReel(item.actions || [], `frigagames-${(item.word || "art").replace(/\s+/g, "-")}`, (mode) => {
                setSavingReel(false);
                onToast(mode === "webm" ? "🎞️ Animated WebM Reel saved!" : "📸 PNG fallback saved!");
              });
            }}
          >
            {savingReel ? "⏳..." : "🎞️ Reel"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PodiumView({ roomState, podiumData, isHost, onPlayAgain, onLeave, onToast }) {
  const meta = GAME_META[roomState.gameId] || { name: "FrigaGames" };
  const rankings = podiumData.rankings || [];
  const awards = podiumData.awards || [];
  const gallery = podiumData.gallery || [];
  const top3 = rankings.slice(0, 3);
  const podiumOrder = top3.length >= 2 ? [top3[1], top3[0], ...(top3[2] ? [top3[2]] : [])] : top3;

  return (
    <section className="relative z-10 max-w-4xl mx-auto px-4 py-6 sm:py-8 flex flex-col gap-5 phase-enter">
      <div className="flex items-center justify-between gap-2">
        <FrigaLogo compact onClick={onLeave} />
        <button type="button" className="btn-glass px-3 py-1.5 text-xs" onClick={onLeave}>
          🚪 Exit Hub
        </button>
      </div>
      <header className="text-center flex flex-col items-center gap-2">
        <span className="text-xs font-bold px-3 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--glass-border)]">
          🏆 Match Complete
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold leading-[1.2] break-words">{meta.name} — Final Standings</h1>
        {roomState.game?.winReason && <p className="text-sm text-[var(--text-muted)] break-words">{roomState.game.winReason}</p>}
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        {podiumOrder.map((p) => {
          const rankIdx = rankings.findIndex((r) => r.id === p.id);
          const isFirst = rankIdx === 0;
          const medal = ["🥇", "🥈", "🥉"][rankIdx] || "🏅";
          return (
            <div
              key={p.id}
              className={`glass-card p-4 flex flex-col items-center text-center gap-2 transition ${
                isFirst
                  ? "order-first sm:order-none py-6 border-2 border-amber-400/70 ring-2 ring-amber-400/25 shadow-xl bg-[var(--accent-soft)]"
                  : rankIdx === 1
                    ? "sm:py-4"
                    : "sm:py-3 opacity-95"
              }`}
            >
              <div className={isFirst ? "text-4xl" : "text-2xl"}>{medal}</div>
              <CritterAvatar
                avatar={p.avatar}
                animClass={isFirst ? "is-celebrating" : ""}
                className={isFirst ? "w-20 h-20" : "w-14 h-14"}
              />
              <div className={`font-extrabold ${isFirst ? "text-lg" : "text-sm"}`}>
                {isFirst ? "👑 " : ""}
                {p.name}
              </div>
              <div className="text-sm font-extrabold text-[var(--accent-text)]">{p.score} pts</div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        {isHost && (
          <button type="button" className="btn-primary px-6 py-3 text-base" onClick={onPlayAgain}>
            Play Again in Lobby 🔁
          </button>
        )}
        <button type="button" className="btn-glass px-5 py-3 text-sm" onClick={onLeave}>
          Switch Game / Home
        </button>
      </div>

      {awards.length > 0 && (
        <section className="glass-card p-4 flex flex-col gap-2.5">
          <h3 className="font-bold text-base">🏅 Night&apos;s Highlights</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {awards.map((a, i) => (
              <div key={i} className="rounded-xl p-3 bg-[var(--surface-subtle)] border border-[var(--glass-border)] flex flex-col gap-0.5">
                <strong className="text-sm">
                  {a.badge} — {a.winner}
                </strong>
                <span className="text-xs text-[var(--text-muted)]">{a.detail}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="glass-card p-4 flex flex-col gap-2">
        <h3 className="font-bold text-base">Full Leaderboard</h3>
        <ul className="flex flex-col gap-1.5">
          {rankings.map((p, idx) => (
            <li key={p.id} className="flex items-center justify-between p-2 rounded-xl bg-[var(--surface-subtle)]">
              <div className="flex items-center gap-2.5">
                <CritterAvatar avatar={p.avatar} className="w-8 h-8" />
                <span className="text-sm font-semibold">
                  #{idx + 1} {p.name}
                </span>
              </div>
              <strong className="text-sm">{p.score} pts</strong>
            </li>
          ))}
        </ul>
      </section>

      {gallery.length > 0 && (
        <section className="glass-card p-4 flex flex-col gap-3">
          <div>
            <h3 className="font-bold text-base">🖼️ Tonight&apos;s Sketch Gallery</h3>
            <p className="text-xs text-[var(--text-muted)]">Save PNGs or animated WebM Reels of your friends&apos; artwork</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {gallery.map((item, idx) => (
              <GalleryCard key={idx} item={item} onToast={onToast} />
            ))}
          </div>
        </section>
      )}

      {gallery.length >= 3 && (
        <div className="flex flex-wrap justify-center gap-3">
          {isHost && (
            <button type="button" className="btn-primary px-6 py-3 text-base" onClick={onPlayAgain}>
              Play Again in Lobby 🔁
            </button>
          )}
          <button type="button" className="btn-glass px-6 py-3 text-base" onClick={onLeave}>
            Exit to FrigaGames Hub
          </button>
        </div>
      )}
    </section>
  );
}
