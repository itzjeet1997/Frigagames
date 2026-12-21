import React, { useEffect, useState } from "react";

export function SignalGridStage({ roomState, sendWs }) {
  const [shield, setShield] = useState(false);
  const [clueWord, setClueWord] = useState("");
  const [clueCount, setClueCount] = useState(2);
  const [pendingIdx, setPendingIdx] = useState(null);

  const g = roomState.game || {};
  const blockedViewer = roomState.isSpectator || roomState.isAudience;
  const isLead = g.yourRole === "lead" && !blockedViewer;
  const isYourTurn = g.yourTeam === g.activeTeam && !blockedViewer;
  const canGuess = isYourTurn && (!isLead || Boolean(g.soloCanTap));

  useEffect(() => {
    setPendingIdx(null);
  }, [g.activeTeam, g.subphase, g.currentRound]);

  const activePending = g.subphase === "guess" && canGuess ? pendingIdx : null;
  const pendingTile = activePending !== null ? (g.tiles || [])[activePending] : null;

  const tileColorCls = (color, revealed, isKeymap) => {
    if (revealed) {
      if (color === "red") return "bg-red-600 text-white border-red-700";
      if (color === "blue") return "bg-blue-600 text-white border-blue-700";
      if (color === "hazard") return "bg-black text-white border-zinc-700";
      return "bg-yellow-300 text-slate-950 border-yellow-500";
    }
    if (isKeymap) {
      if (color === "red") return "border-red-500 bg-red-500/20";
      if (color === "blue") return "border-blue-500 bg-blue-500/20";
      if (color === "hazard") return "border-zinc-900 dark:border-white bg-black text-white";
      if (color === "neutral") return "border-yellow-400 bg-yellow-300/25";
    }
    return "bg-[var(--surface-subtle)] border-[var(--glass-border)]";
  };

  const glyphFor = (color, showKeymap, revealed) => {
    if (!revealed && !showKeymap) return "";
    if (color === "red") return "◆";
    if (color === "blue") return "●";
    if (color === "hazard") return "💀";
    return "★";
  };

  return (
    <div className="w-full max-w-3xl mx-auto my-auto flex flex-col gap-2.5 phase-enter">
      <div className="glass-card p-3 flex items-center justify-between gap-2 flex-wrap text-xs font-bold">
        <div className="flex gap-2 flex-wrap">
          <span className="px-2.5 py-1 rounded-full bg-red-500/15 text-red-500">🔴 Red: {g.redRemaining || 0} left</span>
          {!g.coopMode ? (
            <span className="px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-500">🔵 Blue: {g.blueRemaining || 0} left</span>
          ) : (
            <span className="px-2.5 py-1 rounded-full bg-[var(--surface-subtle)]">⏳ Co-op Turns: {g.coopTurnsLeft || 0}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full bg-[var(--surface-subtle)]">
            {blockedViewer
              ? roomState.isAudience
                ? "🎟️ Crowd Seat"
                : "📺 TV Display"
              : `${g.yourTeam === "red" ? "🔴" : "🔵"} ${isLead ? "Signal Lead" : "Operative"}`}
          </span>
          {isLead && (
            <button type="button" className="btn-glass px-2.5 py-1 text-xs" onClick={() => setShield((s) => !s)}>
              {shield ? "👁️ Show Map" : "🙈 Hide Map"}
            </button>
          )}
        </div>
      </div>

      <div
        className={`glass-card p-3 flex items-center justify-between gap-2 flex-wrap border ${
          g.activeTeam === "blue" ? "border-blue-500/55 bg-blue-500/10" : "border-red-500/55 bg-red-500/10"
        }`}
      >
        {g.subphase === "clue" ? (
          isLead && isYourTurn ? (
            <form
              className="flex w-full items-center gap-2 flex-wrap"
              onSubmit={(e) => {
                e.preventDefault();
                if (!clueWord.trim()) return;
                sendWs({ type: "grid_give_clue", word: clueWord.trim(), count: clueCount });
                setClueWord("");
              }}
            >
              <input
                className="friga-input flex-1 min-w-[140px] py-1.5 text-sm"
                maxLength={20}
                placeholder="1-word clue..."
                value={clueWord}
                onChange={(e) => setClueWord(e.target.value)}
              />
              <select className="glass-select-field w-auto py-1.5 text-sm" value={clueCount} onChange={(e) => setClueCount(Number(e.target.value))}>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "∞" : n}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn-primary px-4 py-2 text-xs">
                Send Signal
              </button>
            </form>
          ) : (
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              Waiting for {g.activeTeam === "blue" ? "🔵 Blue" : "🔴 Red"} Signal Lead&apos;s clue...
            </div>
          )
        ) : (
          <>
            <div className="text-sm font-extrabold">
              {g.currentClue
                ? `📡 Clue: ${(g.currentClue.word || "").toUpperCase()} — ${g.currentClue.count === 0 ? "∞" : g.currentClue.count}`
                : "Tap matching tiles"}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-muted)]">
                Guesses left: {g.guessesLeft > 20 ? "∞" : g.guessesLeft}
              </span>
              {canGuess && (
                <button type="button" className="btn-glass px-2.5 py-1 text-xs" onClick={() => sendWs({ type: "grid_end_turn" })}>
                  End Turn
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {(g.clueHistory || []).length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px]">
          {(g.clueHistory || []).slice(-4).map((ch, idx) => (
            <span
              key={idx}
              className={`shrink-0 px-2 py-0.5 rounded-full font-bold border ${
                ch.team === "blue" ? "border-blue-500/40 bg-blue-500/10 text-blue-500" : "border-red-500/40 bg-red-500/10 text-red-500"
              }`}
            >
              {ch.team === "blue" ? "🔵" : "🔴"} {ch.word} ({ch.count === 0 ? "∞" : ch.count})
            </span>
          ))}
        </div>
      )}

      {pendingTile && (
        <div className="rounded-xl px-3 py-2 text-xs font-bold text-amber-600 dark:text-amber-300 bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-center gap-2 text-center">
          <span>Tap &ldquo;{pendingTile.word}&rdquo; again to reveal</span>
          <button
            type="button"
            className="btn-glass px-2.5 py-1 text-[11px]"
            onClick={() => {
              sendWs({ type: "grid_ping_tile", index: pendingTile.index });
              setPendingIdx(null);
            }}
          >
            👀 Suggest to Team
          </button>
        </div>
      )}

      <div className="grid grid-cols-5 gap-1 sm:gap-2">
        {(g.tiles || []).map((tile) => {
          const isPending = activePending === tile.index && !tile.revealed;
          const showKeymap = !tile.revealed && isLead && !shield;
          const disabled = tile.revealed || g.subphase !== "guess" || !canGuess;
          const pings = tile.pings || [];
          const glyph = glyphFor(tile.color, showKeymap, tile.revealed);

          return (
            <button
              key={tile.index}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (activePending === tile.index) {
                  setPendingIdx(null);
                  sendWs({ type: "grid_tap_tile", index: tile.index });
                } else {
                  setPendingIdx(tile.index);
                }
              }}
              className={`relative min-w-0 w-full min-h-[48px] sm:min-h-[62px] rounded-xl px-1 py-1.5 text-[clamp(8.5px,2.3vw,12px)] font-extrabold uppercase tracking-tight border flex flex-col items-center justify-center text-center leading-[1.22] overflow-hidden [overflow-wrap:anywhere] transition ${tileColorCls(
                tile.color,
                tile.revealed,
                showKeymap
              )} ${isPending ? "ring-2 ring-amber-400 scale-[1.03]" : ""} ${!disabled ? "hover:scale-[1.02] cursor-pointer" : ""}`}
            >
              {glyph && <span className="absolute top-0.5 right-1 text-[9px] opacity-80 leading-none">{glyph}</span>}
              {isPending && <span className="absolute top-0.5 left-1 text-[9px] leading-none">✓</span>}
              <span className="max-w-full">{tile.word}</span>
              {pings.length > 0 && !tile.revealed && (
                <span className="text-[9px] font-bold opacity-85 leading-none mt-0.5 truncate max-w-full">
                  👀 {pings.join(", ")}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
