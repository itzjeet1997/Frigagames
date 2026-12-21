import React, { useState } from "react";
import { CritterAvatar } from "./CritterAvatar";

const ROLE_META = {
  civilian: { badge: "🏡 Civilian", cls: "border-emerald-500/45 bg-emerald-500/10" },
  imposter: { badge: "🕵️ Imposter", cls: "border-rose-500/60 bg-rose-500/10" },
  white: { badge: "⬜ White", cls: "border-slate-400/60 bg-slate-500/10" },
};

export function HiddenMoleStage({ roomState, sendWs }) {
  const [hidden, setHidden] = useState(true);
  const [peeking, setPeeking] = useState(false);
  const [clueInput, setClueInput] = useState("");
  const [guessInput, setGuessInput] = useState("");

  const g = roomState.game || {};
  const players = roomState.players || [];
  const speaker = players.find((p) => p.id === g.activeSpeakerId);
  const caughtWhite = players.find((p) => p.id === g.caughtWhiteId);
  const isSpectatingRound = yourRole === "spectating_round";
  const isViewerRestricted = roomState.isSpectator || roomState.isAudience || isSpectatingRound;
  const eliminatedSet = new Set(g.eliminatedIds || []);
  const alivePlayers = players.filter((p) => p.connected && !p.isAudience && !eliminatedSet.has(p.id));
  const isEliminated = Boolean(g.isEliminated);
  const yourRole = g.yourRole || "civilian";
  const roleInfo = ROLE_META[yourRole] || ROLE_META.civilian;
  const showSecret = !hidden || peeking || g.phase === "round_end";
  const cluedIds = new Set((g.clues || []).map((c) => c.playerId));

  return (
    <div className="w-full max-w-3xl mx-auto my-auto flex flex-col gap-3 phase-enter">
      <div
        className={`glass-card p-3.5 flex items-center justify-between gap-3 ${
          !isViewerRestricted && showSecret ? roleInfo.cls : ""
        }`}
      >
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
              📂 {g.category || "—"}
            </span>
            {!isViewerRestricted && showSecret && (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--surface-subtle)] border border-[var(--glass-border)]">
                {roleInfo.badge}
              </span>
            )}
            {isEliminated && (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-500">
                👻 Eliminated
              </span>
            )}
          </div>
          <div className="font-extrabold text-sm sm:text-base leading-[1.3] break-words">
            {isViewerRestricted
              ? g.phase === "round_end"
                ? `🔑 Civilian Word: ${g.secretWord}`
                : roomState.isAudience
                  ? "🎟️ Audience Watch — Listen to clues & enjoy the bluffing!"
                  : isSpectatingRound
                    ? "⏳ Joined mid-round — you play in the next round!"
                    : "📺 TV Display — Secret roles & words are on players' phones"
              : !showSecret
                ? "🙈 Secret Cloaked (Hold button or tap Lock to view)"
                : g.phase === "round_end"
                  ? `Civilian Word: ${g.secretWord}`
                  : yourRole === "white"
                    ? "⬜ YOU ARE WHITE — You have NO word! Listen & blend in."
                    : yourRole === "imposter"
                      ? `🕵️ YOU ARE AN IMPOSTER — Word: ${g.secretWord}`
                      : `🔑 YOUR WORD: ${g.secretWord}`}
          </div>
        </div>
        {!isViewerRestricted && g.phase !== "round_end" && (
          <div className="flex items-center gap-1.5 shrink-0">
            {hidden && (
              <button
                type="button"
                className="btn-primary px-3 py-1.5 text-xs select-none touch-none"
                onPointerDown={() => setPeeking(true)}
                onPointerUp={() => setPeeking(false)}
                onPointerLeave={() => setPeeking(false)}
                onPointerCancel={() => setPeeking(false)}
                title="Press and hold to privately peek"
              >
                👆 Hold Peek
              </button>
            )}
            <button type="button" className="btn-glass px-2.5 py-1.5 text-xs" onClick={() => setHidden((h) => !h)}>
              {hidden ? "🔓" : "🙈 Cloak"}
            </button>
          </div>
        )}
      </div>

      {g.phase === "clue_turn" && alivePlayers.length > 0 && (
        <div className="flex items-center justify-center gap-1.5 flex-wrap">
          {alivePlayers.map((p) => {
            const isSpeaking = p.id === g.activeSpeakerId;
            const spoke = cluedIds.has(p.id);
            return (
              <div
                key={p.id}
                className={`flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold border transition ${
                  isSpeaking
                    ? "border-[var(--accent-1)] bg-[var(--accent-soft)] text-[var(--accent-text)] scale-105"
                    : spoke
                      ? "border-emerald-500/40 bg-emerald-500/10 opacity-85"
                      : "border-[var(--glass-border)] bg-[var(--surface-subtle)] opacity-65"
                }`}
              >
                <CritterAvatar avatar={p.avatar} className="w-4 h-4" />
                <span className="truncate max-w-[72px]">{p.name}</span>
                <span>{isSpeaking ? "🎤" : spoke ? "✅" : "⏳"}</span>
              </div>
            );
          })}
        </div>
      )}

      {g.phase !== "role_reveal" && g.phase !== "round_end" && (g.aliveCount > 0 || g.threatCount > 0) && (
        <div className="flex flex-wrap justify-center gap-2 text-[11px] font-bold">
          <span className="px-2.5 py-0.5 rounded-full bg-[var(--surface-subtle)] border border-[var(--glass-border)]">
            👥 {g.aliveCount} Alive
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30">
            🕵️ {g.threatCount} Hidden Threat{g.threatCount === 1 ? "" : "s"} Left
          </span>
        </div>
      )}

      {g.lastEliminated && g.phase !== "round_end" && (
        <div className="glass-card px-3.5 py-2 text-xs font-bold text-center bg-amber-500/10 border-amber-500/35">
          🚨 Eliminated last vote: <strong>{g.lastEliminated.name}</strong> ({ROLE_META[g.lastEliminated.role]?.badge || g.lastEliminated.role})
        </div>
      )}

      {g.phase === "role_reveal" && (
        <div className="glass-card p-5 text-center flex flex-col items-center gap-3">
          <h2 className="text-xl font-bold">Memorize Your Role &amp; Word!</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Civilians share one word, Imposters get a similar word, and Whites get no word. Tap Ready when set.
          </p>
          {!isViewerRestricted && (
            <button
              type="button"
              disabled={Boolean(g.youReady)}
              className={`${g.youReady ? "btn-glass" : "btn-primary"} px-6 py-2.5 text-sm`}
              onClick={() => sendWs({ type: "mole_ready" })}
            >
              {g.youReady ? `✅ Ready (${g.readyCount || 0}/${alivePlayers.length})` : "I'm Ready! 👍"}
            </button>
          )}
        </div>
      )}

      {((g.clues || []).length > 0 || g.phase === "clue_turn") && (
        <div className="glass-card p-3.5 flex flex-col gap-2">
          <h3 className="font-bold text-sm">Clue Trail (Vote Cycle {g.cycle || 1})</h3>
          <div className="flex flex-wrap gap-2">
            {(g.clues || []).length === 0 ? (
              <span className="text-xs text-[var(--text-muted)]">Waiting for first clue...</span>
            ) : (
              (g.clues || []).map((c, idx) => (
                <div key={idx} className="flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--glass-border)] text-xs leading-snug">
                  <CritterAvatar avatar={c.avatar} className="w-5 h-5" />
                  <strong className="shrink-0">{c.name}:</strong>
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">{c.clue}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {g.phase === "clue_turn" && (
        <div className="glass-card p-5 text-center flex flex-col items-center gap-3">
          {!isViewerRestricted && !isEliminated && g.activeSpeakerId === roomState.youId ? (
            <>
              <h3 className="font-bold text-base">🎤 Your Turn! Give a subtle clue</h3>
              <form
                className="flex w-full max-w-md gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!clueInput.trim()) return;
                  sendWs({ type: "mole_submit_clue", clue: clueInput.trim() });
                  setClueInput("");
                }}
              >
                <input
                  className="friga-input"
                  maxLength={32}
                  placeholder={yourRole === "civilian" ? "Hint without spoiling..." : "Bluff smoothly (1–2 words)..."}
                  value={clueInput}
                  onChange={(e) => setClueInput(e.target.value)}
                />
                <button type="submit" className="btn-primary px-4 text-sm shrink-0">
                  Drop Clue
                </button>
              </form>
            </>
          ) : (
            <h3 className="font-bold text-base">Waiting for {speaker ? speaker.name : "player"}&apos;s clue...</h3>
          )}
        </div>
      )}

      {g.phase === "discussion" && (
        <div className="glass-card p-5 text-center flex flex-col items-center gap-3">
          <div className="text-3xl">🗣️</div>
          <h3 className="font-bold text-lg">Debate Time! Interrogate the Suspects</h3>
          <p className="text-xs text-[var(--text-muted)]">
            Discuss clues face-to-face. Voting unlocks when the clock hits zero or alive players tap ready.
          </p>
          {!isViewerRestricted && !isEliminated && (
            <button type="button" className="btn-primary px-5 py-2 text-sm" onClick={() => sendWs({ type: "mole_skip_discussion" })}>
              Ready to Vote ({g.discussionReady || 0}) →
            </button>
          )}
        </div>
      )}

      {g.phase === "mole_vote" && (
        <div className="glass-card p-4 text-center flex flex-col gap-3">
          <h3 className="font-bold text-lg">🕵️ Vote Out a Suspect!</h3>
          <p className="text-xs text-[var(--text-muted)]">
            {isEliminated
              ? `You were eliminated earlier — watch as remaining players vote (${g.voteCount || 0}/${alivePlayers.length})`
              : `Tap who you think is an Imposter or White (${g.voteCount || 0}/${alivePlayers.length} voted)`}
          </p>
          {!isViewerRestricted && !isEliminated && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {alivePlayers
                .filter((p) => p.id !== roomState.youId)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => sendWs({ type: "mole_cast_vote", targetId: p.id })}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-1.5 border transition ${
                      g.yourVote === p.id
                        ? "border-indigo-500 bg-indigo-500/20 ring-2 ring-indigo-500/40"
                        : "border-[var(--glass-border)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]"
                    }`}
                  >
                    <CritterAvatar avatar={p.avatar} className="w-11 h-11" />
                    <strong className="text-xs max-w-full truncate">{p.name}</strong>
                  </button>
                ))}
            </div>
          )}
        </div>
      )}

      {g.phase === "mole_guess" && (
        <div className="glass-card p-5 text-center flex flex-col items-center gap-3">
          {!isViewerRestricted && g.caughtWhiteId === roomState.youId ? (
            <>
              <h3 className="font-bold text-base">⬜ You were caught! Guess Civilians&apos; word for 10 pts!</h3>
              <p className="text-xs text-[var(--text-muted)]">Category: &ldquo;{g.category}&rdquo;</p>
              <form
                className="flex w-full max-w-md gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!guessInput.trim()) return;
                  sendWs({ type: "mole_final_guess", guess: guessInput.trim() });
                  setGuessInput("");
                }}
              >
                <input
                  className="friga-input"
                  placeholder="Type Civilians' secret word..."
                  value={guessInput}
                  onChange={(e) => setGuessInput(e.target.value)}
                />
                <button type="submit" className="btn-primary px-4 text-sm shrink-0">
                  Final Guess!
                </button>
              </form>
            </>
          ) : (
            <>
              <h3 className="font-bold text-base">⬜ {caughtWhite ? caughtWhite.name : "White"} was caught!</h3>
              <p className="text-xs text-[var(--text-muted)]">They get one chance to guess Civilians&apos; secret word for 10 points...</p>
            </>
          )}
        </div>
      )}

      {g.phase === "round_end" && (
        <>
          <div className="glass-card p-5 text-center border-2 border-[var(--accent-1)] bg-[var(--accent-soft)]">
            <div className="text-xs font-extrabold tracking-widest mb-1">HOUSE OF DECOY — ROUND RESULTS</div>
            <h2 className="text-lg sm:text-xl font-extrabold leading-snug break-words">{g.roundSummary || "Round Complete"}</h2>
            <p className="text-xs text-[var(--text-muted)] mt-1.5">
              Civilian Word: <strong>&ldquo;{g.secretWord}&rdquo;</strong>
              {g.decoyWord ? ` • Imposter Word: "${g.decoyWord}"` : ""}
            </p>
          </div>

          {(g.voteCounts || []).length > 0 && (
            <div className="glass-card p-3.5 flex flex-col gap-2">
              <h4 className="font-bold text-sm">🎭 Secret Roles &amp; Round Payout (10-pt Pool)</h4>
              {(g.voteCounts || []).map((vc, i) => {
                const badge = ROLE_META[vc.role]?.badge || vc.role;
                return (
                  <div key={i} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--surface-subtle)] text-xs">
                    <div className="min-w-0">
                      <strong className="truncate">{vc.name}</strong>
                      <span className="ml-2 text-[var(--text-muted)]">{badge}</span>
                      {vc.eliminated && <span className="ml-1.5 text-[10px] text-rose-500">(Eliminated)</span>}
                    </div>
                    <strong className={vc.roundPoints > 0 ? "text-emerald-500 shrink-0" : "text-[var(--text-muted)] shrink-0"}>
                      {vc.roundPoints > 0 ? `+${vc.roundPoints} pts` : "+0"}
                    </strong>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
