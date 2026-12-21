import React, { useState } from "react";
import { CritterAvatar } from "./CritterAvatar";

export function HiddenMoleStage({ roomState, sendWs }) {
  const [hidden, setHidden] = useState(false);
  const [clueInput, setClueInput] = useState("");
  const [guessInput, setGuessInput] = useState("");

  const g = roomState.game || {};
  const players = roomState.players || [];
  const speaker = players.find((p) => p.id === g.activeSpeakerId);
  const caught = players.find((p) => p.id === g.caughtMoleId);
  const isViewerRestricted = roomState.isSpectator || roomState.isAudience;
  const activeCount = players.filter((p) => p.connected && !p.isAudience).length;

  return (
    <div className="w-full max-w-3xl mx-auto my-auto flex flex-col gap-3">
      <div
        className={`glass-card p-3.5 flex items-center justify-between gap-3 ${
          !isViewerRestricted && g.isMole && !hidden ? "border-rose-500/60 bg-rose-500/10" : ""
        }`}
      >
        <div className="flex flex-col gap-1 min-w-0">
          <span className="self-start text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-500">
            📂 Category: {g.category || "—"}
          </span>
          <div className="font-extrabold text-sm sm:text-base leading-[1.3] break-words">
            {isViewerRestricted
              ? g.phase === "round_end"
                ? `🔑 Secret Word: ${g.secretWord}`
                : roomState.isAudience
                  ? "🎟️ Audience Watch — Vote during Accusation!"
                  : "📺 TV Display — Secret roles are on players' phones"
              : hidden
                ? "🙈 Secret Hidden (Tap Peek to reveal)"
                : g.phase === "round_end"
                  ? `Secret Word: ${g.secretWord}`
                  : g.isMole
                    ? g.decoyWord
                      ? `🕵️ YOU ARE THE DECOY — Cover Word: ${g.decoyWord}`
                      : "🕵️ YOU ARE THE DECOY — Blend into the house!"
                    : `🔑 Secret Word: ${g.secretWord}`}
          </div>
        </div>
        {!isViewerRestricted && (
          <button type="button" className="btn-glass px-3 py-1.5 text-xs shrink-0" onClick={() => setHidden((h) => !h)}>
            {hidden ? "👁️ Peek" : "🙈 Hide"}
          </button>
        )}
      </div>

      {g.phase === "role_reveal" && (
        <div className="glass-card p-5 text-center flex flex-col items-center gap-3">
          <h2 className="text-xl font-bold">Memorize Your Role!</h2>
          <p className="text-xs text-[var(--text-muted)]">Hide your screen if friends are next to you. Tap Ready when set.</p>
          {!isViewerRestricted && (
            <button
              type="button"
              disabled={Boolean(g.youReady)}
              className={`${g.youReady ? "btn-glass" : "btn-primary"} px-6 py-2.5 text-sm`}
              onClick={() => sendWs({ type: "mole_ready" })}
            >
              {g.youReady ? `✅ Ready (${g.readyCount || 0}/${activeCount})` : "I'm Ready! 👍"}
            </button>
          )}
        </div>
      )}

      {((g.clues || []).length > 0 || g.phase === "clue_turn") && (
        <div className="glass-card p-3.5 flex flex-col gap-2">
          <h3 className="font-bold text-sm">Clue Trail</h3>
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
          {!isViewerRestricted && g.activeSpeakerId === roomState.youId ? (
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
                  placeholder={g.isMole ? "Bluff smoothly (1–2 words)..." : "Hint without spoiling..."}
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
            Discuss the Clue Trail face-to-face. Voting unlocks when the clock hits zero or players tap ready.
          </p>
          {!isViewerRestricted && (
            <button type="button" className="btn-primary px-5 py-2 text-sm" onClick={() => sendWs({ type: "mole_skip_discussion" })}>
              Ready to Vote ({g.discussionReady || 0}) →
            </button>
          )}
        </div>
      )}

      {g.phase === "mole_vote" && (
        <div className="glass-card p-4 text-center flex flex-col gap-3">
          <h3 className="font-bold text-lg">🕵️ Who is the Decoy?</h3>
          <p className="text-xs text-[var(--text-muted)]">Debate out loud &amp; tap your suspect ({g.voteCount || 0} voted)</p>
          {!roomState.isSpectator && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {players
                .filter((p) => p.connected && !p.isAudience && p.id !== roomState.youId)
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
          {!isViewerRestricted && g.caughtMoleId === roomState.youId ? (
            <>
              <h3 className="font-bold text-base">🚨 You were caught! Last chance to steal +250!</h3>
              <p className="text-xs text-[var(--text-muted)]">Guess the Citizens&apos; secret word in &ldquo;{g.category}&rdquo;:</p>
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
                  placeholder="Type the secret word..."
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
              <h3 className="font-bold text-base">🎯 {caught ? caught.name : "The Mole"} was caught!</h3>
              <p className="text-xs text-[var(--text-muted)]">Waiting to see if they can guess the secret word...</p>
            </>
          )}
        </div>
      )}

      {g.phase === "round_end" && (
        <>
          {(() => {
            const moles = (g.moleIds || []).map((id) => players.find((p) => p.id === id)?.name).filter(Boolean);
            const summaryText = g.roundSummary || "Round Complete";
            const moleCaught = summaryText.includes("caught") && !summaryText.includes("stole");
            return (
              <div
                className={`glass-card p-5 text-center border-2 ${
                  moleCaught ? "border-emerald-500/60 bg-emerald-500/10" : "border-rose-500/60 bg-rose-500/10"
                }`}
              >
                <div className="text-xs font-extrabold tracking-widest mb-1">
                  {moleCaught ? "🚨 SUSPECT EJECTED" : "🕵️ MOLE SLIPPED AWAY"}
                </div>
                <h2 className="text-xl font-extrabold">{summaryText}</h2>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Decoy: {moles.join(", ") || "—"} • Secret Word: &ldquo;{g.secretWord}&rdquo;
                  {g.decoyWord ? ` • Cover Word: "${g.decoyWord}"` : ""}
                </p>
              </div>
            );
          })()}

          {(g.voteCounts || []).length > 0 && (
            <div className="glass-card p-3.5 flex flex-col gap-2">
              <h4 className="font-bold text-sm">📊 Suspicion Vote Tally</h4>
              {(() => {
                const total = Math.max(1, (g.voteCounts || []).reduce((acc, v) => acc + v.votes, 0));
                return (g.voteCounts || []).map((vc, i) => {
                  const pct = Math.round((vc.votes / total) * 100);
                  return (
                    <div key={i} className="grid grid-cols-[minmax(80px,1.2fr)_2fr_auto] items-center gap-2 text-xs">
                      <span className="truncate font-semibold">
                        {vc.name}
                        {vc.isMole ? " 🕵️" : ""}
                      </span>
                      <div className="h-3 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            vc.isMole ? "bg-gradient-to-r from-rose-500 to-amber-500" : "bg-gradient-to-r from-indigo-500 to-pink-500"
                          }`}
                          style={{ width: `${Math.max(5, pct)}%` }}
                        />
                      </div>
                      <span className="font-bold text-[var(--text-muted)]">
                        {vc.votes} vote{vc.votes === 1 ? "" : "s"}
                      </span>
                    </div>
                  );
                });
              })()}
            </div>
          )}
        </>
      )}
    </div>
  );
}
