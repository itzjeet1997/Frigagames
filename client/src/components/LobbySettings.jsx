import React, { useState } from "react";
import { makePackCode, parsePackCode } from "../lib/gameMeta";
import { AppleSwitch, GlassSelect, PackChip, SegmentedControl } from "./GlassControls";

function PackShareRow({ kind, getData, onApply, isHost }) {
  const [status, setStatus] = useState("");
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      <button
        type="button"
        className="btn-glass px-3.5 py-1.5 text-xs"
        onClick={async () => {
          const code = makePackCode(kind, getData());
          try {
            await navigator.clipboard.writeText(code);
            setStatus("copied");
          } catch (_) {
            window.prompt("Copy your custom pack code:", code);
          }
          setTimeout(() => setStatus(""), 1800);
        }}
      >
        {status === "copied" ? "✅ Code Copied!" : "📤 Copy Pack Code"}
      </button>
      {isHost && (
        <button
          type="button"
          className="btn-glass px-3.5 py-1.5 text-xs"
          onClick={() => {
            const pasted = window.prompt("Paste a FRIGA:... custom pack code:");
            if (!pasted) return;
            try {
              const data = parsePackCode(pasted, kind);
              if (!data) throw new Error("invalid");
              onApply(data);
              setStatus("imported");
              setTimeout(() => setStatus(""), 1600);
            } catch (_) {
              window.alert("Could not read that FRIGA pack code.");
            }
          }}
        >
          {status === "imported" ? "✅ Imported!" : "📥 Import Code"}
        </button>
      )}
    </div>
  );
}

export function LobbySettings({ roomState, isHost, isSpectator, isAudience, sendWs, onUpdateSettings }) {
  const gid = roomState.gameId || "ink_rush";
  const s = roomState.settings || {};

  if (gid === "ink_rush") {
    const activePacks = new Set(s.packs || []);
    return (
      <div className="flex flex-col gap-3">
        {/* Segmented Control for Ink Mode */}
        <SegmentedControl
          label="Sketch Roulette Mode"
          subtitle={s.ink_mode === "relay" ? "Telephone Chain" : s.ink_mode === "knockoff" ? "Speed Vote" : "Draw & Guess"}
          value={s.ink_mode || "classic"}
          disabled={!isHost}
          options={[
            { value: "classic", label: "🎨 Classic" },
            { value: "knockoff", label: "⚡ Knock-Off" },
            { value: "relay", label: "🔗 Relay" },
          ]}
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
            options={[30, 45, 60, 80, 100, 120]}
            value={s.draw_time ?? 80}
            format={(v) => `${v} seconds`}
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
              icon="👻"
              label="Vanishing Ink"
              description="Strokes fade out after 3.5 seconds"
              checked={Boolean(s.ink_vanishing)}
              disabled={!isHost}
              onChange={(val) => onUpdateSettings({ ink_vanishing: val })}
            />
            <AppleSwitch
              icon="⚡"
              label="Panic Mode"
              description="Drops clock to 20s after the 1st correct guess"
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

        <details className="rounded-2xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] p-3">
          <summary className="cursor-pointer text-sm font-bold flex items-center justify-between">
            <span>✍️ Custom Words &amp; Pack Share {(s.custom_words || []).length > 0 ? `(${(s.custom_words || []).length})` : ""}</span>
            <span className="text-xs text-[var(--text-muted)]">▾</span>
          </summary>
          <div className="flex flex-col gap-2.5 mt-2.5">
            <AppleSwitch
              icon="📌"
              label="Use Custom Words Only"
              checked={Boolean(s.custom_only)}
              disabled={!isHost}
              onChange={(val) => onUpdateSettings({ custom_only: val })}
            />
            {isHost && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-glass px-3 py-1.5 text-xs"
                  onClick={() => sendWs({ type: "load_custom_1000" })}
                >
                  📥 Load 1,000-Word Mega List
                </button>
                {(s.custom_words || []).length > 0 && (
                  <button
                    type="button"
                    className="btn-glass px-3 py-1.5 text-xs"
                    onClick={() => onUpdateSettings({ custom_words: "" })}
                  >
                    🗑️ Clear Custom Words
                  </button>
                )}
              </div>
            )}
            <textarea
              key={`cw_${(s.custom_words || []).length}`}
              rows={2}
              className="friga-input text-xs"
              disabled={!isHost}
              placeholder="Comma-separated words: midnight ramen, Goa trip..."
              defaultValue={(s.custom_words || []).join(", ")}
              onBlur={(e) => onUpdateSettings({ custom_words: e.target.value })}
            />
            <PackShareRow
              kind="ink"
              isHost={isHost}
              getData={() => ({ words: s.custom_words || [] })}
              onApply={(d) => Array.isArray(d.words) && onUpdateSettings({ custom_words: d.words.join(", ") })}
            />
          </div>
        </details>
      </div>
    );
  }

  if (gid === "thats_odd") {
    const activeCats = new Set(s.odd_categories || []);
    return (
      <div className="flex flex-col gap-3">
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

        <details className="rounded-2xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] p-3">
          <summary className="cursor-pointer text-sm font-bold flex items-center justify-between">
            <span>✍️ Custom Prompts &amp; Pack Share</span>
            <span className="text-xs text-[var(--text-muted)]">▾</span>
          </summary>
          <div className="flex flex-col gap-2.5 mt-2.5">
            <AppleSwitch
              icon="📌"
              label="Use Custom Prompts Only"
              checked={Boolean(s.odd_custom_only)}
              disabled={!isHost}
              onChange={(val) => onUpdateSettings({ odd_custom_only: val })}
            />
            <textarea
              rows={2}
              className="friga-input text-xs"
              disabled={!isHost}
              placeholder="One custom prompt per line..."
              defaultValue={(s.odd_custom_prompts || []).join("\n")}
              onBlur={(e) => onUpdateSettings({ odd_custom_prompts: e.target.value })}
            />
            <PackShareRow
              kind="odd"
              isHost={isHost}
              getData={() => ({ prompts: s.odd_custom_prompts || [] })}
              onApply={(d) => Array.isArray(d.prompts) && onUpdateSettings({ odd_custom_prompts: d.prompts.join("\n") })}
            />
          </div>
        </details>
      </div>
    );
  }

  if (gid === "hidden_mole") {
    return (
      <div className="flex flex-col gap-3">
        <SegmentedControl
          label="Decoy Mode"
          subtitle={s.mole_mode === "blank" ? "No cover word" : "1,000 Lookalike Pairs"}
          value={s.mole_mode || "pairs"}
          disabled={!isHost}
          options={[
            { value: "pairs", label: "🃏 Word Pairs" },
            { value: "blank", label: "🙈 Classic Blank" },
          ]}
          onChange={(v) => onUpdateSettings({ mole_mode: v })}
        />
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
        <div className="flex flex-col gap-2">
          <AppleSwitch
            icon="🕵️"
            label="Double Decoys"
            description="Assigns 2 Decoys when 7+ players join"
            checked={Boolean(s.mole_two_moles)}
            disabled={!isHost}
            onChange={(val) => onUpdateSettings({ mole_two_moles: val })}
          />
          <AppleSwitch
            icon="👶"
            label="Family-Safe Filter"
            checked={Boolean(s.safe_mode)}
            disabled={!isHost}
            onChange={(val) => onUpdateSettings({ safe_mode: val })}
          />
        </div>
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
          <div className="rounded-2xl p-3.5 bg-[var(--surface-subtle)] border border-[var(--glass-border)] text-xs text-[var(--text-muted)]">
            <strong className="block text-[var(--text-main)] mb-1">Co-op Squad Mode (2–3 Players)</strong>
            With 2–3 friends, Blind Matrix automatically plays in Co-op mode! With 4+ players it splits into Crimson vs Azure Squads.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {["red", "blue"].map((teamId) => (
              <div key={teamId} className={`rounded-2xl p-3 border ${teamId === "red" ? "border-rose-500/35 bg-rose-500/10" : "border-blue-500/35 bg-blue-500/10"}`}>
                <h4 className="font-bold text-sm mb-2">{teamId === "red" ? "🔴 Crimson Squad" : "🔵 Azure Squad"}</h4>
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
                      Join Squad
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
