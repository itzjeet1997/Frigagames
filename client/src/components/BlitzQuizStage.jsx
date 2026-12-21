import React from "react";

const SHAPES = ["▲", "◆", "●", "■"];
const BTN_STYLES = [
  "bg-gradient-to-br from-rose-500 to-red-600",
  "bg-gradient-to-br from-blue-500 to-indigo-600",
  "bg-gradient-to-br from-amber-500 to-orange-600",
  "bg-gradient-to-br from-emerald-500 to-teal-600",
];

export function BlitzQuizStage({ roomState, sendWs }) {
  const g = roomState.game || {};
  const players = roomState.players || [];
  const you = players.find((p) => p.id === roomState.youId);
  const opts = g.options || [];
  const locked = roomState.isSpectator || roomState.isAudience || g.yourChoice !== -1 || g.phase !== "question";
  const totalTally = Math.max(1, (g.tally || []).reduce((a, b) => a + b, 0));

  return (
    <div className="w-full max-w-3xl mx-auto my-auto flex flex-col gap-3 phase-enter">
      <div className="glass-card p-5 text-center flex flex-col items-center gap-2">
        <div className="flex flex-wrap justify-center gap-2">
          <span className="text-xs font-bold px-3 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
            {g.questionKind === "tf" ? "⚡ True or False" : "🧩 Emoji Riddle"}
          </span>
          {you && (you.streak || 0) >= 2 && (
            <span className="text-xs font-extrabold px-3 py-0.5 rounded-full bg-gradient-to-r from-orange-500 to-rose-500 text-white">
              🔥 {you.streak}x Streak!
            </span>
          )}
        </div>
        <h2 className={g.questionKind === "emoji" ? "text-4xl sm:text-5xl tracking-widest leading-tight my-2 break-words max-w-full" : "text-xl sm:text-2xl font-extrabold leading-[1.24] my-1 break-words max-w-full"}>
          {g.prompt || ""}
        </h2>
        {g.phase === "reveal" && g.hint ? (
          <p className="text-sm font-bold text-[var(--accent-text)]">💡 {g.hint}</p>
        ) : g.phase === "question" ? (
          <p className="text-xs text-[var(--text-muted)]">
            {g.submittedCount || 0}/{g.totalPlayers || 0} locked in
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {opts.map((optText, idx) => {
          const isSelected = g.yourChoice === idx;
          const isCorrect = g.phase === "reveal" && g.correctIndex === idx;
          const isWrong = g.phase === "reveal" && isSelected && g.correctIndex !== idx;
          const dimmed = g.phase === "reveal" && !isCorrect && !isSelected;

          return (
            <button
              key={idx}
              type="button"
              disabled={locked}
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(14);
                sendWs({ type: "blitz_answer", choice: idx });
              }}
              className={`rounded-2xl px-4 py-3.5 text-white font-bold text-left flex items-center gap-3 border-2 transition ${
                BTN_STYLES[idx % BTN_STYLES.length]
              } ${isSelected ? "border-white ring-2 ring-indigo-400" : "border-transparent"} ${
                isCorrect ? "ring-4 ring-emerald-400" : ""
              } ${isWrong || dimmed ? "opacity-50" : "hover:-translate-y-0.5"}`}
            >
              <span className="w-7 h-7 rounded-lg bg-white/25 flex items-center justify-center text-sm shrink-0">
                {SHAPES[idx % SHAPES.length]}
              </span>
              <span className="text-sm sm:text-base min-w-0 leading-snug break-words">{optText}</span>
            </button>
          );
        })}
      </div>

      {g.phase === "reveal" && (
        <div className="glass-card p-3.5 flex flex-col gap-2">
          <h4 className="font-bold text-sm">📊 Room Answer Breakdown</h4>
          {opts.map((optText, idx) => {
            const cnt = (g.tally || [])[idx] || 0;
            const pct = Math.round((cnt / totalTally) * 100);
            return (
              <div key={idx} className="grid grid-cols-[minmax(80px,1.2fr)_2fr_auto] items-center gap-2 text-xs">
                <span className="truncate font-semibold">
                  {g.correctIndex === idx ? "✅ " : ""}
                  {optText}
                </span>
                <div className="h-3 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${g.correctIndex === idx ? "bg-emerald-500" : "bg-indigo-400"}`}
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
                <span className="font-bold text-[var(--text-muted)]">{cnt}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
