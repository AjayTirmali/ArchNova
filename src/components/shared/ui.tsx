"use client";

import { useEffect, useState, type ReactNode, type ButtonHTMLAttributes } from "react";
import type { MeasurementUnit } from "@/types/house";
import { formatLength, fromDisplay, parseLength, toDisplay, unitLabel } from "@/lib/utilities/units";

export function Btn({
  active,
  variant = "ghost",
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; variant?: "ghost" | "primary" | "danger" }) {
  const base = "inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none px-2.5 py-1.5";
  const v =
    variant === "primary"
      ? "bg-cyan-500 text-slate-950 hover:bg-cyan-400"
      : variant === "danger"
        ? "bg-red-500/15 text-red-300 hover:bg-red-500/25 border border-red-500/30"
        : active
          ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/50"
          : "bg-slate-800/60 text-slate-300 hover:bg-slate-700/70 border border-slate-700/60";
  return <button type="button" className={`${base} ${v} ${className}`} {...p} />;
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-b border-[var(--line)] px-3 py-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{title}</h3>
        {right}
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="grid grid-cols-[92px_1fr] items-center gap-2 text-[11px] text-slate-400">
      <span title={hint}>{label}</span>
      <div>{children}</div>
    </label>
  );
}

/** Length input: shows the value in the project's display unit, accepts 12'6", 3.5m, 120cm… and commits on blur / Enter. */
export function LengthInput({
  value,
  onCommit,
  unit,
  min,
  max,
  disabled,
}: {
  value: number;
  onCommit: (meters: number) => void;
  unit: MeasurementUnit;
  min?: number;
  max?: number;
  disabled?: boolean;
}) {
  const fmt = (v: number) => toDisplay(v, unit).toFixed(unit === "ft" ? 2 : 3).replace(/\.?0+$/, "");
  const [text, setText] = useState(fmt(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setText(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, unit, focus]);
  const commit = () => {
    const parsed = parseLength(text, unit);
    if (parsed === null || !Number.isFinite(parsed)) return setText(fmt(value));
    let v = parsed;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    if (Math.abs(v - value) > 1e-6) onCommit(v);
    setText(fmt(v));
  };
  return (
    <div className="relative">
      <input
        className="hc-input mono pr-7"
        value={text}
        disabled={disabled}
        title={formatLength(value, unit)}
        onFocus={() => setFocus(true)}
        onBlur={() => {
          setFocus(false);
          commit();
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setText(fmt(value));
            (e.target as HTMLInputElement).blur();
          }
          e.stopPropagation();
        }}
      />
      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">{unitLabel(unit)}</span>
    </div>
  );
}

export function NumInput({
  value,
  onCommit,
  step = 1,
  min,
  max,
  suffix,
  disabled,
  decimals = 2,
}: {
  value: number;
  onCommit: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  disabled?: boolean;
  decimals?: number;
}) {
  const fmt = (v: number) => Number(v.toFixed(decimals)).toString();
  const [text, setText] = useState(fmt(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setText(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, focus]);
  const commit = () => {
    let v = parseFloat(text);
    if (!Number.isFinite(v)) return setText(fmt(value));
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    if (Math.abs(v - value) > 1e-9) onCommit(v);
    setText(fmt(v));
  };
  return (
    <div className="relative">
      <input
        type="text"
        inputMode="decimal"
        className={`hc-input mono ${suffix ? "pr-7" : ""}`}
        value={text}
        disabled={disabled}
        onFocus={() => setFocus(true)}
        onBlur={() => {
          setFocus(false);
          commit();
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const v = (parseFloat(text) || 0) + (e.key === "ArrowUp" ? step : -step);
            const c = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
            setText(fmt(c));
            onCommit(c);
          }
        }}
      />
      {suffix && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">{suffix}</span>}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-cyan-400" />
      {label}
    </label>
  );
}

export function Slider({ value, min, max, step, onChange, label, format }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string; format?: (v: number) => string }) {
  return (
    <div className="text-[11px] text-slate-400">
      <div className="mb-0.5 flex justify-between">
        <span>{label}</span>
        <span className="mono text-slate-300">{format ? format(value) : value}</span>
      </div>
      <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
    </div>
  );
}

export function Select<T extends string>({ value, options, onChange, disabled }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <select className="hc-input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff"} onChange={(e) => onChange(e.target.value)} className="h-6 w-8 cursor-pointer rounded border border-slate-700 bg-transparent" />
      <span className="mono text-[10px] text-slate-500">{value}</span>
    </div>
  );
}

export { fromDisplay };
