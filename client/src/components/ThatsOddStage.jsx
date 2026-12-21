import React, { useState } from "react";

export function ThatsOddStage({ roomState, sendWs }) {
  const [answer, setAnswer] = useState("");
  const g = roomState.game || {};
  const cat = g.category || {};
  const players = roomState.players || [];
  const activeCount = players.filter((p) => p.connected && !p.isAudience).length;
  const hasCrowd = Boolean(g.hasCrowd || players.some((p) => p.connected && p.isAudience));
  const isAiMode = g.mode !== "vote";
  const totalV = Math.max(1, Number(g.totalVotes || 0));
  const maxAiPts = 100;
  const themeTiers = g.tierTheme?.tiers || {};
  const themeName = g.tierTheme?.name || "Twist & Oddball";
  const providerTitle =
    g.judgeProvider === "gemini"
      ? "Gemini AI Judge"
      : g.judgeProvider === "groq"
        ? "Groq AI Judge"
        : "Smart Auto-Judge";

  return (
    <div className="w-full max-w-3xl mx-auto my-auto flex flex-col gap-3 phase-enter">
      <div className="glass-card p-4 text-center flex flex-col items-center gap-1.5">
        <span className="text-xs font-bold px-3 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
          {cat.emoji || "💡"} {cat.label || "Prompt"}
        </span>
        <h2 className="text-xl sm:text-2xl font-extrabold leading-[1.24] break-words max-w-full">{g.prompt || ""}</h2>
      </div>

      {g.phase === "answering" && (
        <div className="glass-card p-5 text-center flex flex-col items-center gap-3">
          {roomState.isSpectator || roomState.isAudience ? (
            <>
              <div className="text-3xl">{roomState.isAudience ? "🎟️" : "📺"}</div>
              <h3 className="font-bold text-lg">
                {g.submittedCount || 0}/{activeCount} answers locked in
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {roomState.isAudience
                  ? isAiMode
                    ? "Hang tight — the AI Judge is grading everyone next!"
                    : "Hang tight — you'll vote on their answers next!"
                  : "Players are typing on their phones..."}
              </p>
            </>
          ) : g.yourAnswer ? (
            <>
              <div className="text-3xl">✅</div>
              <h3 className="font-bold text-lg">Locked in: &ldquo;{g.yourAnswer}&rdquo;</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Waiting for friends ({g.submittedCount || 0}/{activeCount} submitted)...
              </p>
            </>
          ) : (
            <>
              <p className="text-xs text-[var(--text-muted)]">
                {isAiMode
                  ? `${themeTiers.most_weird || "🦄 Pure Oddball"} (81–100) → ${themeTiers.common || "🐑 Too Obvious"} (1–20) · ${themeTiers.irrelevant || "❌ Way Off"} = 0`
                  : "Type a relevant answer — obvious ones earn less, clever & weird ones score big!"}
              </p>
              <form
                className="flex w-full max-w-md gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!answer.trim()) return;
                  sendWs({ type: "odd_submit_answer", text: answer.trim() });
                  setAnswer("");
                }}
              >
                <input
                  className="friga-input"
                  maxLength={64}
                  placeholder="Your wildly relevant answer..."
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                />
                <button type="submit" className="btn-primary px-4 text-sm shrink-0">
                  Lock Answer
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {g.phase === "judging" && (
        <div className="glass-card p-6 text-center flex flex-col items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft)] border border-[var(--glass-border)] flex items-center justify-center text-3xl animate-bounce">
            🤖
          </div>
          <h3 className="font-extrabold text-lg">AI Judge is grading every answer...</h3>
          <p className="text-xs text-[var(--text-muted)] max-w-sm">
            Spotting sneaky duplicates, catching off-topic stretches, and scoring your cleverness ({g.submittedCount || 0} answers locked in).
          </p>
        </div>
      )}

      {(g.phase === "voting" || g.phase === "reveal") && (
        <>
          <div className="text-center text-xs font-bold text-[var(--text-muted)]">
            {g.phase === "voting"
              ? "Pick the most Out-of-the-Box relevant answer 🔥 (or flag off-topic ❌)"
              : isAiMode
                ? `🤖 ${providerTitle} · ${themeName} (Scored /100)`
                : "Round Results — Common vs Out-of-the-Box!"}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(g.cards || []).map((card) => {
              const tierLabels = {
                most_weird: themeTiers.most_weird || "🦄 Pure Oddball",
                weird: themeTiers.weird || "🌀 Plot Twist",
                clever: themeTiers.clever || "💡 Fresh Spin",
                safe: themeTiers.safe || "🙂 Played Safe",
                common: isAiMode ? themeTiers.common || "🐑 Too Obvious" : "🐑 Common Mind",
                irrelevant: themeTiers.irrelevant || "❌ Way Off",
                out_of_box: "🤯 Out-of-the-Box!",
                unique: "✨ Creative & Unique",
                offtopic: "❌ Off-Topic",
              };
              const isTopTier = card.tier === "most_weird" || card.tier === "weird" || card.tier === "out_of_box";
              const isZeroTier = card.tier === "irrelevant" || card.tier === "offtopic";
              return (
                <div
                  key={card.id}
                  className={`glass-card p-3.5 flex flex-col gap-2 border ${
                    card.votedByYou
                      ? "border-indigo-500 ring-2 ring-indigo-500/30"
                      : isTopTier
                        ? "border-amber-400"
                        : isZeroTier
                          ? "opacity-65"
                          : ""
                  }`}
                >
                  <div className="flex justify-between items-center gap-2 text-xs font-bold text-[var(--text-muted)]">
                    <span className="truncate min-w-0">{card.authorName || card.label}</span>
                    {card.isCommon && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 shrink-0">
                        {isAiMode ? themeTiers.common || "🐑 Too Obvious" : "🐑 Common"}
                      </span>
                    )}
                  </div>
                  <div className="text-base font-extrabold leading-[1.3] break-words [overflow-wrap:anywhere]">{card.text}</div>

                  {g.phase === "voting" ? (
                    roomState.isSpectator ? (
                      <div className="text-xs text-[var(--text-muted)]">Voting on phones...</div>
                    ) : card.isSelf ? (
                      <div className="text-xs text-[var(--text-muted)]">Your submission</div>
                    ) : (
                      <div className="flex gap-2">
                        {card.isCommon ? (
                          <span className="flex-1 text-center py-1.5 px-2 rounded-xl bg-amber-500/10 text-amber-600 text-[11px] font-bold">
                            🐑 Common (Locked)
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={`${card.votedByYou ? "btn-primary" : "btn-glass"} flex-1 py-1.5 text-xs`}
                            onClick={() => sendWs({ type: "odd_vote", targetId: card.id })}
                          >
                            {card.votedByYou ? "🔥 Voted!" : "🔥 Out-of-Box"}
                          </button>
                        )}
                        {activeCount >= 3 && (
                          <button
                            type="button"
                            className={`btn-glass px-3 py-1.5 text-xs ${card.flaggedByYou ? "border-rose-500 text-rose-500" : ""}`}
                            onClick={() => sendWs({ type: "odd_flag_offtopic", targetId: card.id })}
                          >
                            {card.flaggedByYou ? "❌ Flagged" : "❌ Off-Topic"}
                          </button>
                        )}
                      </div>
                    )
                  ) : (
                    <div className="flex flex-col gap-1.5 pt-1">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-[var(--text-muted)]">{tierLabels[card.tier] || ""}</span>
                        <strong className={`text-sm ${card.points > 0 ? "text-emerald-500" : "text-rose-500"}`}>
                          {isAiMode ? `${card.points}/100` : `+${card.points}`}
                        </strong>
                      </div>
                      {isAiMode && card.aiComment && (
                        <div className="text-[11px] font-semibold italic px-2.5 py-1.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--glass-border)] text-[var(--text-main)] leading-snug">
                          🤖 &ldquo;{card.aiComment}&rdquo;
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {g.phase === "reveal" && (g.cards || []).length > 0 && (
            <div className="glass-card p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-sm">
                  {isAiMode
                    ? `🤖 ${providerTitle} Scoreboard`
                    : `📊 ${hasCrowd ? "Player & Crowd Vote Chart" : "Vote Breakdown"} (${g.totalVotes || 0} votes)`}
                </h4>
                {isAiMode && g.judgeProvider === "smart" && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--text-muted)]">
                    Auto Mode
                  </span>
                )}
              </div>
              {[...(g.cards || [])]
                .sort((a, b) => (isAiMode ? (b.points || 0) - (a.points || 0) : (b.votes || 0) - (a.votes || 0)))
                .map((card) => {
                  const pct = isAiMode
                    ? Math.round(((card.points || 0) / maxAiPts) * 100)
                    : Math.round(((card.votes || 0) / totalV) * 100);
                  return (
                    <div key={card.id} className="grid grid-cols-[minmax(80px,1.2fr)_2fr_auto] items-center gap-2 text-xs">
                      <span className="truncate font-semibold">
                        {card.authorName || card.label}: &ldquo;{card.text}&rdquo;
                      </span>
                      <div className="h-3 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            card.tier === "most_weird" || card.tier === "weird" || card.tier === "out_of_box"
                              ? "bg-gradient-to-r from-amber-400 to-pink-500"
                              : card.tier === "irrelevant" || card.tier === "offtopic"
                                ? "bg-rose-500/70"
                                : card.tier === "clever"
                                  ? "bg-gradient-to-r from-emerald-400 to-cyan-500"
                                  : "bg-gradient-to-r from-indigo-500 to-pink-500"
                          }`}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                      <span className="font-bold text-[var(--text-muted)]">
                        {isAiMode ? `${card.points || 0}/100` : `${card.votes || 0} (${pct}%)`}
                      </span>
                    </div>
                  );
                })}
            </div>
          )}

          {g.phase === "voting" && !roomState.isSpectator && (
            g.doneVoting ? (
              <div className="self-center text-xs font-bold text-emerald-500 px-4 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/30">
                ✅ Vote locked — waiting for the room...
              </div>
            ) : g.canSkipVote ? (
              <button type="button" className="btn-glass self-center px-5 py-2 text-xs" onClick={() => sendWs({ type: "odd_done_voting" })}>
                Skip / Done Voting →
              </button>
            ) : (
              <div className="self-center text-xs font-semibold text-[var(--text-muted)]">
                🔥 Pick an Out-of-Box answer above to lock your vote!
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}
