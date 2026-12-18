"use client";

import { useEffect, useState } from "react";
import type { RadarMetrics } from "./presentation.types";

const AXES: { key: keyof RadarMetrics; label: string }[] = [
  { key: "daylight", label: "Daylight" },
  { key: "airflow", label: "Airflow" },
  { key: "acoustics", label: "Acoustics" },
  { key: "privacy", label: "Privacy" },
  { key: "circulation", label: "Circulation" },
  { key: "comfort", label: "Comfort" },
];

/** Hook: eased 0→1 progress, restarts when `key` changes. Cleans up its rAF on unmount. */
export function useGrow(duration = 1400, key: unknown = 0, delay = 0) {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    let start = 0;
    setP(0);
    const tick = (now: number) => {
      if (!start) start = now + delay;
      const x = Math.min(1, Math.max(0, (now - start) / duration));
      setP(1 - Math.pow(1 - x, 3));
      if (x < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration, key, delay]);
  return p;
}

export function RadarChart({ metrics, size = 260, replayKey = 0 }: { metrics: RadarMetrics; size?: number; replayKey?: unknown }) {
  const p = useGrow(1500, replayKey);
  const c = size / 2;
  const R = size / 2 - 38;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / AXES.length;
    return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v] as const;
  };
  const poly = AXES.map((ax, i) => pt(i, (metrics[ax.key] / 100) * p).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: size }} role="img" aria-label="House quality radar chart">
      {[0.25, 0.5, 0.75, 1].map((lv) => (
        <polygon key={lv} points={AXES.map((_, i) => pt(i, lv).join(",")).join(" ")} fill="none" stroke="#00D2FF" strokeOpacity={lv === 1 ? 0.35 : 0.15} strokeWidth={1} />
      ))}
      {AXES.map((_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="#00D2FF" strokeOpacity={0.18} />;
      })}
      <polygon points={poly} fill="#00D2FF" fillOpacity={0.2} stroke="#00D2FF" strokeWidth={1.8} strokeLinejoin="round" />
      {AXES.map((ax, i) => {
        const [x, y] = pt(i, (metrics[ax.key] / 100) * p);
        const [lx, ly] = pt(i, 1.2);
        return (
          <g key={ax.key}>
            <circle cx={x} cy={y} r={3.2} fill="#3B82F6" stroke="#fff" strokeWidth={0.8} />
            <text x={lx} y={ly - 2} textAnchor="middle" fontSize={10} fill="#9fb4d1" style={{ letterSpacing: "0.06em" }}>{ax.label.toUpperCase()}</text>
            <text x={lx} y={ly + 10} textAnchor="middle" fontSize={10.5} fill="#00D2FF" fontFamily="ui-monospace, monospace">{Math.round(metrics[ax.key] * p)}</text>
          </g>
        );
      })}
    </svg>
  );
}
