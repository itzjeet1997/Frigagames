import React from "react";
import { AppleSwitch, GlassSelect, PackChip, SegmentedControl } from "./GlassControls";

function formatDrawTime(sec) {
  const s = Number(sec || 0);
  if (s < 60) return `${s}sec`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}min ${rem}sec` : `${m}min`;
}

export function LobbySettings({ roomState, isHost, isSpectator, isAudience, sendWs, onUpdateSettings }) {
  const gid = roomState.gameId || "ink_rush";
  const s = roomState.settings || {};

  if (gid === "ink_rush") {
    const activePacks = new Set(s.packs || []);
    const activeCount = (roomState.players || []).filter((p) => p.connected && !p.isAudience).length;
    const audienceCount = (roomState.players || []).filter((p) => p.connected && p.isAudience).length;
    const modeOptions = [
      { value: "classic", label: "🎨 Classic" },
      ...(audienceCount > 0 ? [{ value: "knockoff", label: "⚡ Knock-Off" }] : []),
      { value: "relay", label: activeCount >= 4 ? "🔗 Relay" : "🔗 Relay (4+)" },
    ];
    return (
      <div className="flex flex-col gap-3">
        {/* Segmented Control for Ink Mode (Knock-Off appears only when Crowd/Audience is present) */}
        <SegmentedControl
          label="Sketch Roulette Mode"
          subtitle={
            s.ink_mode === "relay"
              ? activeCount >= 4
                ? "Telephone Chain (Scored)"
                : "Needs 4+ Players"
              : s.ink_mode === "knockoff" && audienceCount > 0
                ? "Crowd & Players Vote"
                : "Draw & Guess"
          }
          value={audienceCount === 0 && s.ink_mode === "knockoff" ? "classic" : s.ink_mode || "classic"}
          disabled={!isHost}
          options={modeOptions}
          onChange={(v) => onUpdateSettings({ ink_mode: v })}
        />

        {/* Mix of Segmented Rounds & Dropdown Timing/Hints */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <SegmentedControl
            label="Rounds"
            value={s.rounds ?? 3}
            disabled={!isHost}
            options={[2, 3, 5, 7, 10]}
            onChange={(v) => onUpdateSettings({ rounds: Number(v) })}
          />
          <SegmentedControl
            label="Word Choices"
            value={s.word_choices ?? 3}
            disabled={!isHost}
            options={[2, 3, 4, 5]}
            onChange={(v) => onUpdateSettings({ word_choices: Number(v) })}
          />
          <GlassSelect
            label="Draw Time"
            options={[30, 45, 60, 90, 120, 150, 180]}
            value={s.draw_time ?? 90}
            format={formatDrawTime}
            disabled={!isHost}
            onChange={(v) => onUpdateSettings({ draw_time: v })}
          />
          <GlassSelect
            label="Auto Letter Hints"
            options={[0, 1, 2, 3]}
            value={s.max_hints ?? 2}
            format={(v) => (v === 0 ? "Off (Hardcore)" : `${v} hint letter${v > 1 ? "s" : ""}`)}
            disabled={!isHost}
            onChange={(v) => onUpdateSettings({ max_hints: v })}
          />
        </div>

        {/* Apple-style Switch Toggles */}
        <details className="rounded-2xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] p-3" open>
          <summary className="cursor-pointer text-sm font-bold flex items-center justify-between">
            <span>✨ Party Modifiers &amp; Safety</span>
            <span className="text-xs text-[var(--text-muted)]">▾</span>
          </summary>
          <div className="flex flex-col gap-2 mt-2.5">
            <AppleSwitch
              icon="⚡"
              label="Panic Mode"
              description="Drops clock to 20s after 1st guess with fair panic-window scoring"
              checked={Boolean(s.ink_panic)}
              disabled={!isHost}
              onChange={(val) => onUpdateSettings({ ink_panic: val })}
            />
            <AppleSwitch
              icon="👶"
              label="Family-Safe Filter"
              description="Auto-masks spicy words in chat & custom prompts"
              checked={Boolean(s.safe_mode)}
              disabled={!isHost}
              onChange={(val) => onUpdateSettings({ safe_mode: val })}
            />
          </div>
        </details>

        {/* Multi-Select Word Pack Chips */}
        <details className="rounded-2xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] p-3" open>
          <summary className="cursor-pointer text-sm font-bold flex items-center justify-between">
            <span>🎨 Word Packs ({activePacks.size} active)</span>
            <span className="text-xs text-[var(--text-muted)]">▾</span>
          </summary>
          <div className="flex flex-wrap gap-2 mt-2.5">
            {(roomState.packCatalog || []).map((pack) => (
              <PackChip
                key={pack.id}
                label={`${pack.emoji} ${pack.label}`}
                active={activePacks.has(pack.id)}
                disabled={!isHost}
                onToggle={() => {
                  const next = new Set(s.packs || []);
                  if (next.has(pack.id)) {
                    if (next.size > 1) next.delete(pack.id);
                  } else next.add(pack.id);
                  onUpdateSettings({ packs: Array.from(next) });
                }}
              />
            ))}
          </div>
        </details>
      </div>
    );
  }

  if (gid === "thats_odd") {
    const activeCats = new Set(s.odd_categories || []);
    const audienceCount = (roomState.players || []).filter((p) => p.connected && p.isAudience).length;
    const aiReady = Boolean(roomState.game?.aiConfigured);
    const oddMode = s.odd_mode || "ai";
    return (
      <div className="flex flex-col gap-3">
        <SegmentedControl
          label="Scoring Engine"
          subtitle={
            oddMode === "ai"
              ? aiReady
                ? "Free-Tier LLM Judge · No Voting"
                : "Smart Auto-Judge · Add API Key for LLM"
              : audienceCount > 0
                ? "Crowd & Friends Vote"
                : "Friends Vote on Cards"
          }
          value={oddMode}
          disabled={!isHost}
          options={[
            { value: "ai", label: "🤖 AI Judge (Core)" },
            { value: "vote", label: audienceCount > 0 ? "🗳️ Friends & Crowd" : "🗳️ Classic Vote" },
          ]}
          onChange={(v) => onUpdateSettings({ odd_mode: v })}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <SegmentedControl
            label="Rounds"
            value={s.odd_rounds ?? 5}
            disabled={!isHost}
            options={[3, 5, 7, 10]}
            onChange={(v) => onUpdateSettings({ odd_rounds: Number(v) })}
          />
          <GlassSelect
            label="Answer Time"
            options={[25, 40, 60, 75]}
            value={s.odd_answer_time ?? 40}
            format={(v) => `${v} seconds`}
            disabled={!isHost}
            onChange={(v) => onUpdateSettings({ odd_answer_time: v })}
          />
        </div>

        <details className="rounded-2xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] p-3" open>
          <summary className="cursor-pointer text-sm font-bold flex items-center justify-between">
            <span>📂 Question Categories ({activeCats.size}/5)</span>
            <span className="text-xs text-[var(--text-muted)]">▾</span>
          </summary>
          <div className="flex flex-wrap gap-2 mt-2.5">
            {(roomState.oddCategories || []).map((cat) => (
              <PackChip
                key={cat.id}
                label={`${cat.emoji} ${cat.label}`}
                active={activeCats.has(cat.id)}
                disabled={!isHost}
                onToggle={() => {
                  const next = new Set(s.odd_categories || []);
                  if (next.has(cat.id)) {
                    if (next.size > 1) next.delete(cat.id);
                  } else next.add(cat.id);
                  onUpdateSettings({ odd_categories: Array.from(next) });
                }}
              />
            ))}
          </div>
        </details>

        <AppleSwitch
          icon="👶"
          label="Family-Safe Filter"
          description="Keep answers & chat friendly for all ages"
          checked={Boolean(s.safe_mode)}
          disabled={!isHost}
          onChange={(val) => onUpdateSettings({ safe_mode: val })}
        />
      </div>
    );
  }

  if (gid === "hidden_mole") {
    const activeCount = Math.max(
      3,
      (roomState.players || []).filter((p) => p.connected && !p.isAudience).length
    );
    const maxBad = Math.max(1, Math.floor((activeCount - 1) / 2));
    const autoImp = Math.floor((maxBad + 1) / 2);
    const autoWhite = maxBad - autoImp;
    const autoCiv = activeCount - maxBad;

    return (
      <div className="flex flex-col gap-3">
        <div className="rounded-2xl p-3.5 bg-[var(--surface-subtle)] border border-[var(--glass-border)] text-xs text-[var(--text-muted)] leading-relaxed flex flex-col gap-2">
          <div>
            <strong className="text-[var(--text-main)]">Classic Bank (1,000 Word Pairs):</strong> Roles scale automatically with room size (<strong className="text-[var(--text-main)]">Civilians &gt; Imposter &ge; White</strong>).
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
              🕵️ {autoCiv} Civilians
            </span>
            <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold">
              🎭 {autoImp} Imposter{autoImp > 1 ? "s" : ""}
            </span>
            {autoWhite > 0 ? (
              <span className="px-2.5 py-1 rounded-full bg-slate-500/15 text-[var(--text-main)] font-bold">
                ⬜ {autoWhite} White{autoWhite === 1 ? "" : "s"}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-slate-500/10 text-[var(--text-muted)] font-semibold">
                ⬜ Whites join at 5+ players
              </span>
            )}
          </div>
        </div>
        <SegmentedControl
          label="Rounds"
          value={s.mole_rounds ?? 3}
          disabled={!isHost}
          options={[
            { value: 1, label: "1 Round" },
            { value: 3, label: "3 Rounds" },
            { value: 5, label: "5 Rounds" },
          ]}
          onChange={(v) => onUpdateSettings({ mole_rounds: Number(v) })}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <GlassSelect
            label="Clue Time"
            options={[20, 25, 40, 60]}
            value={s.mole_clue_time ?? 25}
            format={(v) => `${v} seconds`}
            disabled={!isHost}
            onChange={(v) => onUpdateSettings({ mole_clue_time: v })}
          />
          <GlassSelect
            label="Debate Timer"
            options={[0, 15, 25, 45]}
            value={s.mole_discussion_time ?? 25}
            format={(v) => (v === 0 ? "Skip Straight to Vote" : `${v} seconds`)}
            disabled={!isHost}
            onChange={(v) => onUpdateSettings({ mole_discussion_time: v })}
          />
        </div>
        <AppleSwitch
          icon="👶"
          label="Family-Safe Filter"
          checked={Boolean(s.safe_mode)}
          disabled={!isHost}
          onChange={(val) => onUpdateSettings({ safe_mode: val })}
        />
      </div>
    );
  }

  if (gid === "blitz_quiz") {
    return (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <SegmentedControl
            label="Questions"
            value={s.blitz_rounds ?? 6}
            disabled={!isHost}
            options={[3, 6, 8, 12]}
            onChange={(v) => onUpdateSettings({ blitz_rounds: Number(v) })}
          />
          <GlassSelect
            label="Answer Timer"
            options={[12, 18, 25, 30]}
            value={s.blitz_time ?? 18}
            format={(v) => `${v} seconds`}
            disabled={!isHost}
            onChange={(v) => onUpdateSettings({ blitz_time: v })}
          />
        </div>
        <AppleSwitch
          icon="👶"
          label="Family-Safe Filter"
          checked={Boolean(s.safe_mode)}
          disabled={!isHost}
          onChange={(val) => onUpdateSettings({ safe_mode: val })}
        />
      </div>
    );
  }

  if (gid === "signal_grid") {
    const g = roomState.game || {};
    const teams = g.teams || {};
    const roles = g.roles || {};
    const activeCount = (roomState.players || []).filter((p) => p.connected && !p.isAudience).length;

    return (
      <div className="flex flex-col gap-3">
        <SegmentedControl
          label="Turn Timer"
          value={s.grid_turn_time ?? 0}
          disabled={!isHost}
          options={[
            { value: 0, label: "Off (Relaxed)" },
            { value: 60, label: "60 sec" },
            { value: 90, label: "90 sec" },
          ]}
          onChange={(v) => onUpdateSettings({ grid_turn_time: Number(v) })}
        />
        <div className="flex flex-col gap-2">
          <AppleSwitch
            icon="👶"
            label="Family-Safe Filter"
            checked={Boolean(s.safe_mode)}
            disabled={!isHost}
            onChange={(val) => onUpdateSettings({ safe_mode: val })}
          />
          {isHost && (
            <button type="button" className="btn-glass px-4 py-2.5 text-xs w-full" onClick={() => sendWs({ type: "swap_grid_teams" })}>
              🔀 Swap Squads &amp; Signal Leads
            </button>
          )}
        </div>
        {activeCount < 4 ? (
          <div className="rounded-2xl p-3.5 bg-[var(--surface-subtle)] border border-[var(--glass-border)] text-xs text-[var(--text-muted)] flex flex-col gap-2">
            <div>
              <strong className="block text-[var(--text-main)] mb-1">Co-op Mode (2–3 Players)</strong>
              With 2–3 friends, Blind Matrix plays in Co-op mode! With 4+ players it splits into Red Team vs Blue Team (Yellow = Common Word, Black = Dead/Kill Word).
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(roomState.players || [])
                .filter((p) => p.connected && !p.isAudience)
                .map((p) => (
                  <span key={p.id} className="px-2.5 py-1 rounded-xl bg-[var(--glass-bg-elevated)] border border-[var(--glass-border)] text-[var(--text-main)] font-semibold">
                    {p.name}
                    {roles[p.id] === "lead" ? " • 📡 Co-op Lead" : " • Operative"}
                  </span>
                ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {["red", "blue"].map((teamId) => (
              <div key={teamId} className={`rounded-2xl p-3 border ${teamId === "red" ? "border-red-500/40 bg-red-500/10" : "border-blue-500/40 bg-blue-500/10"}`}>
                <h4 className="font-bold text-sm mb-2">{teamId === "red" ? "🔴 Red Team" : "🔵 Blue Team"}</h4>
                <div className="flex flex-col gap-1 mb-2.5">
                  {(roomState.players || [])
                    .filter((p) => !p.isAudience && (teams[p.id] || "red") === teamId)
                    .map((p) => (
                      <div key={p.id} className="text-xs px-2.5 py-1 rounded-xl bg-[var(--surface-subtle)]">
                        {p.name}
                        {roles[p.id] === "lead" ? " • 🕵️ Lead" : ""}
                      </div>
                    ))}
                </div>
                {!isSpectator && !isAudience && (
                  <div className="flex gap-1.5">
                    <button type="button" className="btn-glass flex-1 py-1.5 text-xs" onClick={() => sendWs({ type: "grid_join_team", team: teamId, role: "operative" })}>
                      Join Team
                    </button>
                    <button type="button" className="btn-primary flex-1 py-1.5 text-xs" onClick={() => sendWs({ type: "grid_join_team", team: teamId, role: "lead" })}>
                      Be Lead
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return null;
}
