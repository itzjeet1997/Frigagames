import React from "react";

/**
 * Apple-style Sliding Segmented Control for compact pill choices.
 */
export function SegmentedControl({ label, subtitle, options, value, onChange, disabled = false }) {
  return (
    <div className="rounded-2xl p-3 bg-[var(--surface-subtle)] border border-[var(--glass-border)] flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">{label}</span>
        {subtitle && <span className="text-[11px] font-semibold text-indigo-500">{subtitle}</span>}
      </div>
      <div className="ios-segment-track">
        {options.map((opt) => {
          const optVal = typeof opt === "object" ? opt.value : opt;
          const optLabel = typeof opt === "object" ? opt.label : String(opt);
          const isActive = String(value) === String(optVal);
          return (
            <button
              key={String(optVal)}
              type="button"
              disabled={disabled}
              onClick={() => !disabled && onChange(optVal)}
              className={`ios-segment-btn ${isActive ? "active" : ""}`}
            >
              {optLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * iOS-style Animated Pill Toggle Switch inside a frosted settings row.
 */
export function AppleSwitch({ label, description, icon, checked, onChange, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className="w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] border border-[var(--glass-border)] transition cursor-pointer disabled:opacity-65 disabled:cursor-default"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {icon && (
          <span className="w-8 h-8 rounded-xl bg-[var(--glass-bg-elevated)] border border-[var(--glass-border)] flex items-center justify-center text-sm shrink-0 shadow-sm">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-bold leading-[1.3] break-words">{label}</div>
          {description && <div className="text-[11px] text-[var(--text-muted)] leading-[1.3] break-words">{description}</div>}
        </div>
      </div>
      <span
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 p-0.5 ${
          checked
            ? "bg-gradient-to-r from-indigo-500 to-emerald-500 shadow-inner"
            : "bg-slate-400/35 dark:bg-slate-600/50"
        }`}
      >
        <span
          className={`inline-block h-6 w-6 rounded-full bg-white shadow-md transform transition-transform duration-200 ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

/**
 * Apple Frosted Dropdown Picker with custom up/down chevrons.
 */
export function GlassSelect({ label, options, value, format, disabled = false, onChange, asString = false }) {
  return (
    <div className="rounded-2xl p-3 bg-[var(--surface-subtle)] border border-[var(--glass-border)] flex flex-col gap-1.5">
      <label className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">{label}</label>
      <select
        className="glass-select-field"
        disabled={disabled}
        value={String(value)}
        onChange={(e) => onChange(asString ? e.target.value : Number(e.target.value))}
      >
        {options.map((opt) => (
          <option key={String(opt)} value={String(opt)}>
            {format(opt)}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Multi-select Capsule Chip with luminous active checkmark.
 */
export function PackChip({ label, active, disabled = false, onToggle }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => !disabled && onToggle(!active)}
      className={`px-3 py-1.5 rounded-full text-xs font-bold border inline-flex items-center gap-1.5 transition-all duration-150 cursor-pointer disabled:opacity-65 ${
        active
          ? "border-indigo-500/70 bg-gradient-to-r from-indigo-500/20 to-pink-500/15 text-[var(--text-main)] shadow-sm"
          : "border-[var(--glass-border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
      }`}
    >
      <span
        className={`w-2 h-2 rounded-full transition ${
          active ? "bg-indigo-500 scale-110" : "bg-slate-400/50"
        }`}
      />
      <span>{label}</span>
    </button>
  );
}
