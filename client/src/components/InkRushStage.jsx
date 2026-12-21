import React, { useEffect, useRef, useState } from "react";
import { CANVAS_H, CANVAS_W, PALETTE_COLORS, renderActionsToCanvas } from "../lib/canvas";
import { REACTION_EMOJIS } from "../lib/gameMeta";
import { sound } from "../lib/sound";
import { CritterAvatar } from "./CritterAvatar";

function MiniActionCanvas({ actions }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) renderActionsToCanvas(ref.current, actions || []);
  }, [actions]);
  return <canvas ref={ref} width={CANVAS_W} height={CANVAS_H} className="w-full h-auto rounded-xl bg-white" />;
}

export function InkRushStage({
  roomState,
  canvasRef,
  boardRef,
  wordChoices,
  turnEndInfo,
  reactions,
  onClearChoices,
  onToast,
  sendWs,
}) {
  const [openPanel, setOpenPanel] = useState(null); // null | "color" | "size"
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState("#0f172a");
  const [size, setSize] = useState(4);
  const [zoom, setZoom] = useState(1);
  const [clearArmed, setClearArmed] = useState(false);
  const [relayCaption, setRelayCaption] = useState("");
  const clearTimerRef = useRef(null);

  const g = roomState.game || {};
  const players = roomState.players || [];
  const isKnockDraw = g.phase === "knockoff_draw";
  const isKnockVote = g.phase === "knockoff_vote";
  const isRelayDraw = g.phase === "relay_draw";
  const isRelayGuess = g.phase === "relay_guess";
  const isRelayReveal = g.phase === "relay_reveal";

  const isDrawer =
    !roomState.isSpectator &&
    !roomState.isAudience &&
    !roomState.paused &&
    ((g.phase === "drawing" && g.drawerId === roomState.youId) ||
      (isKnockDraw && !g.knockoffSubmitted) ||
      (isRelayDraw && g.relayActiveId === roomState.youId));
  const canDrawNow = isDrawer && (g.phase === "drawing" || isKnockDraw || isRelayDraw);

  useEffect(() => {
    if (boardRef.current) {
      boardRef.current.onColorPicked = (hex) => {
        setColor(hex);
        setTool("pen");
        onToast(`Picked color ${hex}`);
      };
      boardRef.current.setCanDraw(canDrawNow);
      if (!canDrawNow) {
        setOpenPanel(null);
        setZoom(1);
      }
    }
  }, [canDrawNow, boardRef, onToast]);

  // Auto-submit Knock-Off sketch right before timer hits 0 so art isn't lost
  useEffect(() => {
    if (
      isKnockDraw &&
      !roomState.isSpectator &&
      !roomState.isAudience &&
      !g.knockoffSubmitted &&
      (g.timeLeft ?? 99) <= 1
    ) {
      sendWs({ type: "knockoff_submit", actions: boardRef.current?.localActions || [] });
    }
  }, [isKnockDraw, g.knockoffSubmitted, g.timeLeft, roomState.isSpectator, roomState.isAudience, boardRef, sendWs]);

  const hideCanvasForSpecial =
    isKnockVote || isRelayReveal || (isRelayGuess && g.relayActiveId !== roomState.youId);

  const drawerPlayer = players.find((p) => p.id === g.drawerId);
  const relayPlayer = players.find((p) => p.id === g.relayActiveId);

  const toolMeta = {
    pen: { icon: "✏️", label: "Pen" },
    fill: { icon: "🪣", label: "Fill" },
    eyedropper: { icon: "🧪", label: "Pick" },
    eraser: { icon: "🧽", label: "Erase" },
    pan: { icon: "✋", label: "Pan" },
  };
  const sizeNames = { 4: "Small", 8: "Medium", 16: "Large", 28: "XL" };
  const activeSwatchColor = tool === "eraser" ? "#ffffff" : color;

  const pickTool = (t) => {
    setTool(t);
    boardRef.current?.setTool(t);
    sound.playSelect();
  };
  const pickColor = (hex) => {
    setColor(hex);
    if (tool === "eraser") setTool("pen");
    boardRef.current?.setColor(hex);
    sound.playSelect();
  };
  const pickSize = (sz) => {
    setSize(sz);
    boardRef.current?.setSize(sz);
    sound.playSelect();
  };

  return (
    <div className="w-full max-w-[820px] my-auto flex flex-col items-center gap-2">
      <div
        className={`ink-canvas-frame glass-card relative w-[min(100%,calc(44dvh*1.5))] sm:w-[min(100%,calc((100dvh-215px)*1.5))] max-w-full max-h-[44dvh] sm:max-h-[calc(100dvh-215px)] aspect-[3/2] p-1 sm:p-1.5 rounded-2xl overflow-hidden flex items-center justify-center ${
          hideCanvasForSpecial ? "hidden" : ""
        }`}
      >
        <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            onPointerDown={() => {
              if (openPanel) setOpenPanel(null);
            }}
            className="ink-paper-surface w-full h-full bg-white rounded-xl block touch-none select-none"
          />

          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {reactions.map((r) => (
              <div key={r.id} className="floating-reaction" style={{ left: `${r.left}%` }}>
                {r.emoji}
              </div>
            ))}
          </div>

          {g.phase === "choosing" && g.drawerId === roomState.youId && wordChoices.length > 0 && (
            <div className="absolute inset-1.5 rounded-xl bg-[var(--glass-bg-elevated)] backdrop-blur-md grid place-items-center p-4 z-10">
              <div className="text-center flex flex-col gap-3 max-w-md">
                <h2 className="text-lg sm:text-xl font-extrabold">Choose a Word to Draw!</h2>
                <div className="flex flex-wrap justify-center gap-2">
                  {wordChoices.map((w) => (
                    <button
                      key={w}
                      type="button"
                      className="btn-primary px-4 py-2.5 text-sm uppercase"
                      onClick={() => {
                        sendWs({ type: "choose_word", word: w });
                        onClearChoices();
                      }}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {g.phase === "choosing" && (g.drawerId !== roomState.youId || roomState.isSpectator || roomState.isAudience) && (
            <div className="absolute inset-1.5 rounded-xl bg-[var(--glass-bg-elevated)] backdrop-blur-md grid place-items-center p-4 z-10">
              <div className="text-center flex flex-col items-center gap-2">
                <CritterAvatar avatar={drawerPlayer?.avatar || "fox"} animClass="is-active" className="w-14 h-14" />
                <h2 className="text-base sm:text-lg font-extrabold">{drawerPlayer?.name || "Drawer"} is picking a word...</h2>
                <p className="text-xs text-[var(--text-muted)]">Get ready to shout your guess fast!</p>
              </div>
            </div>
          )}

          {g.phase === "turn_end" && turnEndInfo && (
            <div className="absolute inset-1.5 rounded-xl bg-[var(--glass-bg-elevated)] backdrop-blur-md grid place-items-center p-4 z-10 overflow-y-auto">
              <div className="text-center flex flex-col gap-2 w-full max-w-sm">
                <h3 className="font-extrabold text-base">
                  {{
                    all_guessed: "🎉 Everyone guessed it!",
                    time_up: "⏰ Time's up!",
                    skipped: "⏭️ Turn skipped",
                    vote_skipped: "⏭️ Turn vote-skipped",
                    drawer_left: "📡 Drawer disconnected",
                    knockoff_done: "⚡ Speed Knock-Off Results!",
                  }[turnEndInfo.reason] || "Turn Over"}
                </h3>
                <div className="text-lg font-extrabold text-[var(--accent-text)]">
                  Word: {(turnEndInfo.word || "").toUpperCase()}
                </div>
                <div className="flex flex-col gap-1 text-xs">
                  {(turnEndInfo.scores || []).slice(0, 5).map((s, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>{s.name}</span>
                      <strong className={s.roundPoints > 0 ? "text-emerald-500" : "text-[var(--text-muted)]"}>
                        {s.roundPoints > 0 ? `+${s.roundPoints}` : "+0"}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
      </div>

      {isKnockDraw && !roomState.isSpectator && !roomState.isAudience && (
        <div className="glass-card w-full px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <strong>
            {g.knockoffSubmitted ? "✅ Speed sketch locked! Waiting for friends..." : `⚡ Draw "${g.maskedWord || ""}" fast!`}
          </strong>
          {!g.knockoffSubmitted && (
            <button
              type="button"
              className="btn-primary px-3 py-1.5 text-xs shrink-0"
              onClick={() => sendWs({ type: "knockoff_submit", actions: boardRef.current?.localActions || [] })}
            >
              🔒 Lock In Sketch
            </button>
          )}
        </div>
      )}

      {isRelayDraw && (
        <div className="glass-card w-full px-3 py-2 flex items-center justify-between gap-2 text-xs">
          {!roomState.isSpectator && !roomState.isAudience && g.relayActiveId === roomState.youId ? (
            <>
              <strong>🔗 Draw &ldquo;{g.relayWord || ""}&rdquo; for the next player!</strong>
              <button type="button" className="btn-primary px-3 py-1.5 text-xs shrink-0" onClick={() => sendWs({ type: "relay_submit" })}>
                Pass Next →
              </button>
            </>
          ) : (
            <span>🔗 {relayPlayer?.name || "A player"} is secretly sketching the next Relay step...</span>
          )}
        </div>
      )}

      {isKnockVote && (
        <div className="glass-card w-full p-4 flex flex-col gap-3">
          <div className="text-center">
            <h3 className="font-extrabold text-base">⚡ Vote the Best Speed Sketch for &ldquo;{g.maskedWord}&rdquo;</h3>
            <p className="text-xs text-[var(--text-muted)]">
              {Number(roomState.audienceCount || 0) > 0 ? "Crowd & Players pick the crown!" : "Players pick the crown!"}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(g.knockoffCards || []).map((card) => (
              <div
                key={card.id}
                className={`glass-card p-2 flex flex-col gap-2 border ${
                  card.votedByYou ? "border-indigo-500 ring-2 ring-indigo-500/35" : ""
                }`}
              >
                <MiniActionCanvas actions={card.actions} />
                <div className="flex items-center justify-between text-xs px-1">
                  <strong>{card.isSelf ? "You" : "Anonymous Sketch"}</strong>
                  {!roomState.isSpectator && !card.isSelf && (
                    <button
                      type="button"
                      className={`${card.votedByYou ? "btn-primary" : "btn-glass"} px-2.5 py-1 text-xs`}
                      onClick={() => sendWs({ type: "knockoff_vote", targetId: card.id })}
                    >
                      {card.votedByYou ? "🏆 Picked" : "🏆 Vote"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {isRelayGuess && (
        <div className="glass-card w-full p-4 text-center flex flex-col items-center gap-2.5">
          {!roomState.isSpectator && !roomState.isAudience && g.relayActiveId === roomState.youId ? (
            <>
              <h3 className="font-bold text-base">🔗 Relay Caption — What did they draw?</h3>
              <form
                className="flex w-full max-w-md gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!relayCaption.trim()) return;
                  sendWs({ type: "relay_submit", text: relayCaption.trim() });
                  setRelayCaption("");
                }}
              >
                <input
                  className="friga-input"
                  maxLength={40}
                  placeholder="Describe the sketch in 1–3 words..."
                  value={relayCaption}
                  onChange={(e) => setRelayCaption(e.target.value)}
                />
                <button type="submit" className="btn-primary px-4 text-sm shrink-0">
                  Pass Next →
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="text-3xl">✍️</div>
              <h3 className="font-bold text-base">{relayPlayer?.name || "Next player"} is captioning the sketch...</h3>
            </>
          )}
        </div>
      )}

      {isRelayReveal && (
        <div className="glass-card w-full p-4 flex flex-col gap-3">
          <div className="text-center">
            <h2 className="font-extrabold text-lg">🔗 Telephone Relay Album</h2>
            <p className="text-xs text-[var(--text-muted)]">Vote for the funniest drawing or caption (+120 pts)!</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(g.relayChain || []).map((step, idx) => (
              <div
                key={step.stepId || idx}
                className={`glass-card p-2.5 flex flex-col gap-2 border ${
                  step.votedByYou ? "border-indigo-500 ring-2 ring-indigo-500/35" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-500">
                    #{idx + 1} {step.byName || step.authorName || "Chain"}
                  </span>
                  {step.points > 0 && (
                    <span className="text-[11px] font-bold text-emerald-500">+{step.points}</span>
                  )}
                </div>
                {step.kind === "draw" ? (
                  <MiniActionCanvas actions={step.actions} />
                ) : (
                  <div className="p-4 rounded-xl bg-[var(--surface-subtle)] text-center font-extrabold text-base">
                    &ldquo;{step.text || ""}&rdquo;
                  </div>
                )}
                {step.kind !== "seed" && (
                  <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                    <span className="text-[var(--text-muted)]">{step.votes ? `🏆 ${step.votes} vote${step.votes > 1 ? "s" : ""}` : ""}</span>
                    {!roomState.isSpectator && !step.isSelf && !roomState.paused && (
                      <button
                        type="button"
                        className={`${step.votedByYou ? "btn-primary" : "btn-glass"} px-2.5 py-1 text-xs`}
                        onClick={() => sendWs({ type: "relay_vote", stepId: step.stepId })}
                      >
                        {step.votedByYou ? "🏆 Voted!" : "🏆 Vote Best"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Compact 1-Row Quick Dock: Pen, Eraser, Fill, Eyedropper (+Pan) + Dedicated Color & Size Buttons + Utilities */}
      {canDrawNow && (
        <div className="relative w-full shrink-0">
          {openPanel === "color" && (
            <div className="absolute bottom-full mb-2 left-0 right-0 sm:right-auto sm:w-[340px] z-30 p-3 rounded-2xl flex flex-col gap-2 glass-card bg-[var(--glass-bg-elevated)] shadow-2xl phase-enter">
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span className="inline-flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full border-2 border-white shadow" style={{ background: activeSwatchColor }} />
                  <span>Choose Color</span>
                </span>
                <button type="button" className="btn-glass px-2.5 py-0.5 text-[11px]" onClick={() => setOpenPanel(null)}>
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {PALETTE_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    title={hex}
                    onClick={() => {
                      pickColor(hex);
                      setOpenPanel(null);
                    }}
                    style={{ background: hex }}
                    className={`w-full h-7 rounded-lg border-2 cursor-pointer transition ${
                      color === hex && tool !== "eraser"
                        ? "border-[var(--text-main)] ring-2 ring-[var(--accent-1)] scale-105"
                        : "border-slate-900/20 dark:border-white/25"
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {openPanel === "size" && (
            <div className="absolute bottom-full mb-2 left-0 right-0 sm:right-auto sm:w-[280px] z-30 p-3 rounded-2xl flex flex-col gap-2 glass-card bg-[var(--glass-bg-elevated)] shadow-2xl phase-enter">
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span>Brush Size ({sizeNames[size] || `${size}px`})</span>
                <button type="button" className="btn-glass px-2.5 py-0.5 text-[11px]" onClick={() => setOpenPanel(null)}>
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { s: 4, label: "Small", dot: "w-1.5 h-1.5" },
                  { s: 8, label: "Med", dot: "w-2.5 h-2.5" },
                  { s: 16, label: "Large", dot: "w-3.5 h-3.5" },
                  { s: 28, label: "XL", dot: "w-5 h-5" },
                ].map((b) => (
                  <button
                    key={b.s}
                    type="button"
                    onClick={() => {
                      pickSize(b.s);
                      setOpenPanel(null);
                    }}
                    className={`py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-1 border transition ${
                      size === b.s
                        ? "border-[var(--accent-1)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                        : "border-[var(--glass-border)] bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <span className="h-5 flex items-center justify-center">
                      <span className={`block rounded-full bg-[var(--text-main)] ${b.dot}`} />
                    </span>
                    <span className="text-[10px] font-bold leading-none">{b.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="glass-card w-full px-1.5 sm:px-2 py-1.5 flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 min-w-0 flex-wrap sm:flex-nowrap">
              <button
                type="button"
                title="Pencil / Pen"
                onClick={() => pickTool("pen")}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border text-sm transition ${
                  tool === "pen" ? "border-[var(--accent-1)] bg-[var(--accent-soft)]" : "btn-glass"
                }`}
              >
                ✏️
              </button>
              <button
                type="button"
                title="Eraser"
                onClick={() => pickTool("eraser")}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border text-sm transition ${
                  tool === "eraser" ? "border-[var(--accent-1)] bg-[var(--accent-soft)]" : "btn-glass"
                }`}
              >
                🧽
              </button>
              <button
                type="button"
                title="Fill Bucket"
                onClick={() => pickTool("fill")}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border text-sm transition ${
                  tool === "fill" ? "border-[var(--accent-1)] bg-[var(--accent-soft)]" : "btn-glass"
                }`}
              >
                🪣
              </button>
              <button
                type="button"
                title="Color Picker (Eyedropper)"
                onClick={() => pickTool("eyedropper")}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border text-sm transition ${
                  tool === "eyedropper" ? "border-[var(--accent-1)] bg-[var(--accent-soft)]" : "btn-glass"
                }`}
              >
                🧪
              </button>
              {zoom > 1 && (
                <button
                  type="button"
                  title="Pan Canvas"
                  onClick={() => pickTool("pan")}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center border text-sm transition ${
                    tool === "pan" ? "border-[var(--accent-1)] bg-[var(--accent-soft)]" : "btn-glass"
                  }`}
                >
                  ✋
                </button>
              )}

              <button
                type="button"
                className={`btn-glass px-2 h-8 rounded-lg text-xs flex items-center gap-1 ${
                  openPanel === "color" ? "border-[var(--accent-1)] bg-[var(--accent-soft)]" : ""
                }`}
                onClick={() => {
                  setOpenPanel((p) => (p === "color" ? null : "color"));
                  sound.playModal();
                }}
                title="Choose Color"
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border-2 border-white/85 shadow-sm shrink-0"
                  style={{ background: activeSwatchColor }}
                />
                <span className="hidden min-[380px]:inline font-bold">Color</span>
              </button>

              <button
                type="button"
                className={`btn-glass px-2 h-8 rounded-lg text-xs flex items-center gap-1 ${
                  openPanel === "size" ? "border-[var(--accent-1)] bg-[var(--accent-soft)]" : ""
                }`}
                onClick={() => {
                  setOpenPanel((p) => (p === "size" ? null : "size"));
                  sound.playModal();
                }}
                title="Choose Brush Size"
              >
                <span className="w-2.5 h-2.5 flex items-center justify-center">
                  <span
                    className="rounded-full bg-[var(--text-main)]"
                    style={{
                      width: size >= 28 ? 10 : size >= 16 ? 8 : size >= 8 ? 6 : 4,
                      height: size >= 28 ? 10 : size >= 16 ? 8 : size >= 8 ? 6 : 4,
                    }}
                  />
                </span>
                <span className="font-bold">{sizeNames[size] || `${size}px`}</span>
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                className={`w-8 h-8 rounded-lg flex items-center justify-center border text-sm ${
                  zoom > 1 ? "bg-[var(--accent-1)] text-white border-transparent" : "btn-glass"
                }`}
                title="Toggle 2x Zoom"
                onClick={() => {
                  if (!boardRef.current) return;
                  const z = boardRef.current.toggleZoom();
                  setZoom(z);
                  if (z === 1 && tool === "pan") setTool("pen");
                  sound.playSelect();
                  onToast(z > 1 ? "🔍 2x Zoom ON — tap ✋ to Pan" : "🔍 Reset to 1x view");
                }}
              >
                🔍
              </button>
              <button
                type="button"
                className="btn-glass w-8 h-8 rounded-lg text-sm"
                title="Undo"
                onClick={() => {
                  sound.playUndo();
                  boardRef.current?.undoLocal();
                }}
              >
                ↩️
              </button>
              <button
                type="button"
                className="btn-glass w-8 h-8 rounded-lg text-sm"
                title="Clear Canvas (tap twice)"
                onClick={() => {
                  if (!clearArmed) {
                    setClearArmed(true);
                    onToast("Tap 🗑️ again to clear canvas");
                    clearTimeout(clearTimerRef.current);
                    clearTimerRef.current = setTimeout(() => setClearArmed(false), 2500);
                    return;
                  }
                  setClearArmed(false);
                  clearTimeout(clearTimerRef.current);
                  boardRef.current?.clearAndEmit();
                }}
              >
                🗑️
              </button>
            </div>
          </div>
        </div>
      )}

      {!canDrawNow && !roomState.isSpectator && !isKnockVote && !isRelayReveal && (
        <div className="arena-reaction-bar glass-bar rounded-full px-3 py-1 flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[var(--text-muted)] mr-1">React:</span>
          {REACTION_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              className="w-8 h-8 rounded-full bg-[var(--surface-subtle)] hover:scale-110 transition text-base grid place-items-center"
              onClick={() => {
                sound.playReaction();
                if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(8);
                sendWs({ type: "reaction", emoji: em });
              }}
            >
              {em}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
