import React, { useEffect, useRef, useState } from "react";
import { GAME_META, getActiveModifiersList, QUICK_PHRASES } from "../lib/gameMeta";
import { sound } from "../lib/sound";
import { BlitzQuizStage } from "./BlitzQuizStage";
import { CritterAvatar, FrigaLogo } from "./CritterAvatar";
import { HiddenMoleStage } from "./HiddenMoleStage";
import { InkRushStage } from "./InkRushStage";
import { SignalGridStage } from "./SignalGridStage";
import { ThatsOddStage } from "./ThatsOddStage";

export function ArenaView({
  roomState,
  secretWord,
  chatLog,
  closeGuess,
  shareUrl,
  theme,
  onToggleTheme,
  muted,
  onOpenSound,
  onOpenInvite,
  canvasRef,
  boardRef,
  wordChoices,
  turnEndInfo,
  reactions,
  onClearChoices,
  onLeave,
  onToast,
  sendWs,
}) {
  const [mobilePlayersOpen, setMobilePlayersOpen] = useState(false);
  const [chatText, setChatText] = useState("");
  const [kbOpen, setKbOpen] = useState(false);
  const chatEndRef = useRef(null);
  const chatInpRef = useRef(null);

  const g = roomState.game || {};
  const gid = roomState.gameId || "ink_rush";
  const meta = GAME_META[gid] || GAME_META.ink_rush;
  const players = roomState.players || [];
  const you = players.find((p) => p.id === roomState.youId) || null;
  const isHost = Boolean(you && you.isHost);
  const modifiers = getActiveModifiersList(gid, roomState.settings);
  const showHostClock = isHost && g.phase !== "lobby" && g.phase !== "podium";

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: "end" });
  }, [chatLog.length]);

  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);

  const getStatusText = (p) => {
    if (!p.connected) return "Reconnecting...";
    if (p.isAudience) return "🎟️ Crowd";
    let base = "Playing";
    if (gid === "ink_rush") base = p.id === g.drawerId ? "✏️ Drawing" : p.guessed ? "✅ Guessed" : "Guessing";
    else if (gid === "thats_odd") base = p.guessed ? "✅ Answered" : "Thinking...";
    else if (gid === "hidden_mole") {
      const elim = (g.eliminatedIds || []).includes(p.id);
      base = elim ? "👻 Eliminated" : p.id === g.activeSpeakerId ? "🎤 Clue" : p.guessed ? "✅ Voted" : "Alive";
    }
    else if (gid === "signal_grid") {
      const t = (g.teams || {})[p.id] === "blue" ? "🔵" : "🔴";
      const r = (g.roles || {})[p.id] === "lead" ? "Lead" : "Operative";
      base = `${t} ${r}`;
    } else if (gid === "blitz_quiz") base = p.guessed ? "✅ Locked" : "Thinking...";
    return (p.streak || 0) >= 2 ? `${base} • 🔥${p.streak}x` : base;
  };

  const renderHudCenter = () => {
    if (gid !== "ink_rush") {
      let sub = "";
      if (gid === "thats_odd") sub = g.phase === "voting" ? "VOTE TIME" : g.phase === "reveal" ? "REVEAL" : "THINK SIDEWAYS";
      else if (gid === "hidden_mole") sub = `CATEGORY: ${(g.category || "").toUpperCase()}`;
      else if (gid === "signal_grid") sub = g.subphase === "clue" ? "WAITING FOR SIGNAL" : "TAP MATCHING TILES";
      else if (gid === "blitz_quiz") sub = g.phase === "reveal" ? "ANSWER REVEAL" : "FASTEST FINGER WINS";
      return (
        <>
          <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">{meta.name}</div>
          <div className="text-xs sm:text-sm font-bold truncate">{sub}</div>
        </>
      );
    }
    if (g.phase === "knockoff_draw" || g.phase === "knockoff_vote") {
      return (
        <>
          <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">
            {g.phase === "knockoff_draw" ? "SPEED KNOCK-OFF" : "CROWN THE BEST"}
          </div>
          <div className="text-sm font-extrabold text-emerald-500">{(g.maskedWord || "").toUpperCase()}</div>
        </>
      );
    }
    if (g.phase === "relay_draw" || g.phase === "relay_guess" || g.phase === "relay_reveal") {
      return (
        <>
          <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">RELAY CHAIN</div>
          <div className="text-xs sm:text-sm font-extrabold">
            {g.phase === "relay_reveal"
              ? "CHAIN REVEAL"
              : g.relayActiveId === roomState.youId
                ? g.relayWord
                  ? `DRAW: ${g.relayWord.toUpperCase()}`
                  : "CAPTION THIS SKETCH"
                : "TELEPHONE IN PROGRESS"}
          </div>
        </>
      );
    }
    const isDrawer = g.drawerId === roomState.youId;
    if (g.phase === "choosing") {
      return (
        <>
          <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">
            {isDrawer ? "PICK YOUR WORD" : "NEXT UP"}
          </div>
        </>
      );
    }
    const revealed = isDrawer || (you && you.guessed) || g.phase === "turn_end";
    const display = revealed && secretWord ? secretWord.toUpperCase() : g.maskedWord || "";
    return (
      <>
        <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">
          {isDrawer ? "DRAW THIS WORD" : you?.guessed ? "YOU GUESSED IT!" : `GUESS (${g.wordLength || 0} LETTERS)`}
        </div>
        <div className={`font-display font-bold tracking-widest text-sm sm:text-base leading-[1.3] break-words max-w-full ${revealed ? "text-emerald-500" : ""}`}>
          {display}
        </div>
      </>
    );
  };

  return (
    <section className={`arena-shell relative z-10 ${kbOpen ? "kb-open" : ""}`}>
      <header className="arena-hud glass-bar mx-2 sm:mx-3 mt-1.5 rounded-2xl px-2.5 sm:px-3.5 py-1.5 sm:py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1 shrink-0">
        <div className="flex items-center gap-1.5 shrink-0 min-w-0">
          <FrigaLogo compact hideWordmarkMobile onClick={onLeave} />
          <button type="button" className="btn-glass px-2 py-1 text-xs lg:hidden" onClick={() => setMobilePlayersOpen((o) => !o)}>
            👥 {players.length}
          </button>
          <span className="hidden md:inline-block text-xs font-bold px-2.5 py-1 rounded-full bg-[var(--surface-subtle)]">
            {meta.badge}
          </span>
          <span className="px-2 py-1 rounded-lg bg-[var(--surface-subtle)] border border-[var(--glass-border)] text-xs font-bold">
            {gid === "signal_grid" ? (g.coopMode ? "CO-OP" : "5×5") : `R${g.currentRound || 1}/${g.totalRounds || 1}`}
          </span>
          <span
            className={`px-2 py-1 rounded-lg text-xs font-extrabold tabular-nums border ${
              roomState.paused
                ? "bg-amber-500/20 border-amber-500/50 text-amber-600"
                : (g.timeLeft ?? 99) <= 10 && (g.timeLeft ?? 0) > 0
                  ? "bg-rose-500/20 border-rose-500/60 text-rose-500 animate-pulse"
                  : "bg-indigo-500/15 border-indigo-500/35"
            }`}
          >
            {roomState.paused
              ? "⏸ PAUSED"
              : gid === "signal_grid"
                ? `${g.activeTeam === "blue" ? "🔵" : "🔴"}${g.blitzEnabled ? ` ${g.timeLeft ?? 0}s` : " TURN"}`
                : `${g.timeLeft ?? 0}s`}
          </span>
        </div>

        <div className="order-last w-full pt-1 border-t border-[var(--glass-border)] sm:order-none sm:w-auto sm:flex-1 sm:pt-0 sm:border-t-0 min-w-0 text-center flex flex-col items-center">
          {renderHudCenter()}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {showHostClock && (
            <>
              <button type="button" className="btn-glass px-2 py-1 text-xs" onClick={() => sendWs({ type: "toggle_pause" })}>
                {roomState.paused ? "▶️" : "⏸️"}
              </button>
              <button type="button" className="btn-glass px-2 py-1 text-xs" onClick={() => sendWs({ type: "extend_timer" })}>
                +15s
              </button>
            </>
          )}
          {gid === "ink_rush" && (g.phase === "drawing" || g.phase === "choosing") && !roomState.isSpectator && (
            <button type="button" className="btn-glass px-2 py-1 text-xs" onClick={() => sendWs({ type: "skip_turn" })}>
              {isHost || g.drawerId === roomState.youId ? "⏩ Skip" : `⏩ (${g.skipVotes || 0}/${g.skipNeeded || 2})`}
            </button>
          )}
          {isHost && g.phase !== "lobby" && g.phase !== "podium" && (
            <button
              type="button"
              className="btn-glass px-2.5 py-1 text-xs font-bold text-indigo-600 dark:text-indigo-300"
              onClick={() => sendWs({ type: "host_next_phase" })}
              title="Move to next question, turn, or result"
            >
              ⏭️ Next
            </button>
          )}
          <button type="button" className="btn-glass px-2 py-1 text-xs hidden sm:inline-flex kb-hide" onClick={onOpenInvite}>
            📲
          </button>
          <button type="button" className="btn-glass w-8 h-8 text-xs kb-hide" onClick={onToggleTheme}>
            {theme === "dark" ? "☀️" : "🌙"}
          </button>
          <button type="button" className="btn-glass w-8 h-8 text-xs kb-hide" onClick={onOpenSound} title="Sound Settings">
            {muted ? "🔇" : "🔊"}
          </button>
          <button type="button" className="btn-glass px-2 sm:px-2.5 h-8 text-xs text-rose-500" onClick={onLeave} title="Leave Room">
            <span>🚪</span>
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </header>

      {roomState.isSpectator && (
        <div className="mx-3 mt-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-indigo-500/15 to-pink-500/15 border border-[var(--glass-border)] text-center text-xs sm:text-sm font-bold shrink-0">
          📺 JOIN ON YOUR PHONE: {shareUrl} • ROOM CODE: {roomState.roomCode}
        </div>
      )}

      {!kbOpen && modifiers.length > 0 && (
        <div className="arena-mod-strip mx-3 mt-1 flex flex-wrap justify-center gap-1.5 shrink-0">
          {modifiers.map((m) => (
            <span key={m} className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--surface-subtle)] border border-[var(--glass-border)]">
              {m}
            </span>
          ))}
        </div>
      )}

      <div className="arena-grid">
        <aside
          className={`glass-card p-3 flex-col gap-2 min-h-0 ${
            mobilePlayersOpen ? "fixed inset-x-3 top-16 max-h-[55dvh] z-40 flex bg-[var(--glass-bg-elevated)]" : "hidden lg:flex"
          }`}
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">Players</h3>
            <button type="button" className="btn-glass w-6 h-6 text-xs lg:hidden" onClick={() => setMobilePlayersOpen(false)}>
              ✕
            </button>
          </div>
          <ul className="overflow-y-auto flex flex-col gap-1.5">
            {sortedPlayers.map((p, idx) => (
              <li
                key={p.id}
                className={`flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--surface-subtle)] ${
                  p.guessed ? "ring-1 ring-emerald-500/50 bg-emerald-500/10" : ""
                } ${!p.connected ? "opacity-50" : ""}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CritterAvatar
                    avatar={p.avatar}
                    animClass={p.guessed ? "is-celebrating" : p.id === g.drawerId || p.id === g.activeSpeakerId ? "is-active" : ""}
                    className="w-8 h-8"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">
                      #{idx + 1} {p.isHost ? "👑 " : ""}
                      {p.name}
                      {p.id === roomState.youId ? " (You)" : ""}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">{getStatusText(p)}</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-extrabold">{p.score}</div>
                  {p.roundPoints > 0 && <div className="text-[10px] font-bold text-emerald-500">+{p.roundPoints}</div>}
                </div>
              </li>
            ))}
          </ul>
        </aside>

        <div className="flex flex-col items-center justify-start min-h-0 overflow-y-auto lg:col-auto min-[680px]:max-lg:portrait:col-span-2">
          {gid === "ink_rush" && (
            <InkRushStage
              roomState={roomState}
              canvasRef={canvasRef}
              boardRef={boardRef}
              wordChoices={wordChoices}
              turnEndInfo={turnEndInfo}
              reactions={reactions}
              onClearChoices={onClearChoices}
              onToast={onToast}
              sendWs={sendWs}
            />
          )}
          {gid === "thats_odd" && <ThatsOddStage roomState={roomState} sendWs={sendWs} />}
          {gid === "hidden_mole" && <HiddenMoleStage roomState={roomState} sendWs={sendWs} />}
          {gid === "signal_grid" && <SignalGridStage roomState={roomState} sendWs={sendWs} />}
          {gid === "blitz_quiz" && <BlitzQuizStage roomState={roomState} sendWs={sendWs} />}
        </div>

        <aside className="arena-chat-panel glass-card p-2.5 sm:p-3 flex flex-col gap-1.5 min-h-0">
          <div className="arena-chat-log flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 text-xs pr-1">
            {chatLog.map((m, idx) => (
              <div
                key={idx}
                className={`px-2.5 py-1.5 rounded-lg break-words ${
                  m.kind === "guessed"
                    ? "bg-emerald-500/18 text-emerald-600 dark:text-emerald-300 font-semibold"
                    : m.isSystem
                      ? "bg-indigo-500/12 text-indigo-500 font-semibold"
                      : "bg-[var(--surface-subtle)]"
                }`}
              >
                {m.isSystem ? (
                  <span>{m.text}</span>
                ) : (
                  <>
                    <strong className="mr-1.5">{m.playerName}:</strong>
                    <span>{m.text}</span>
                  </>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {closeGuess && (
            <div className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/45 text-amber-600 dark:text-amber-200 text-xs font-bold shrink-0">
              {closeGuess}
            </div>
          )}

          {!kbOpen && !roomState.isSpectator && (
            <div className="arena-quick-bar flex gap-1.5 overflow-x-auto pb-0.5 shrink-0">
              {QUICK_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[var(--surface-subtle)] border border-[var(--glass-border)] hover:bg-[var(--surface-hover)]"
                  onClick={() => {
                    sound.playClick();
                    sendWs({ type: "guess_chat", text: phrase });
                  }}
                >
                  {phrase}
                </button>
              ))}
            </div>
          )}

          {!roomState.isSpectator && (
            <form
              className="flex gap-1.5 shrink-0"
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatText.trim()) return;
                sendWs({ type: "guess_chat", text: chatText.trim() });
                setChatText("");
              }}
            >
              <input
                id="arena-chat-input"
                ref={chatInpRef}
                className="friga-input py-2 text-xs sm:text-sm min-w-0 flex-1"
                maxLength={120}
                autoComplete="off"
                placeholder={
                  roomState.isAudience
                    ? "Crowd banter..."
                    : gid === "ink_rush" && g.drawerId === roomState.youId && g.phase === "drawing"
                      ? "Chat (word auto-hidden)..."
                      : meta.chatHint
                }
                value={chatText}
                onFocus={() => {
                  setKbOpen(true);
                  setTimeout(() => chatInpRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 150);
                }}
                onBlur={() => setKbOpen(false)}
                onChange={(e) => setChatText(e.target.value)}
              />
              <button type="submit" className="btn-primary px-3.5 text-xs shrink-0">
                Send
              </button>
            </form>
          )}
        </aside>
      </div>
    </section>
  );
}
