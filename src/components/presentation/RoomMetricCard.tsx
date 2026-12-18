"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { PresentationRoom, RoomMetric } from "./presentation.types";
import { useGrow } from "./RadarChart";

const CY = "#00D2FF";
const BL = "#3B82F6";
const W = 300;
const H = 150;

function Title({ kicker, title, value, sub }: { kicker: string; title: string; value: string; sub?: string }) {
  return (
    <div className="mb-2">
      <div className="text-[10px] uppercase tracking-[0.18em] text-cyan-300/70">{kicker}</div>
      <div className="mt-0.5 flex items-baseline justify-between gap-2">
        <div className="text-sm font-medium text-white">{title}</div>
        <div className="mono text-lg text-cyan-300">{value}</div>
      </div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

function usePhase(fps = 30) {
  const [ph, setPh] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setPh((p) => p + 0.18), 1000 / fps);
    return () => window.clearInterval(id);
  }, [fps]);
  return ph;
}

function Daylight({ m }: { m: Extract<RoomMetric, { kind: "daylight" }> }) {
  const max = Math.max(...m.series, 400);
  const pts = m.series.map((v, i) => [(i / (m.series.length - 1)) * (W - 30) + 15, H - 22 - (v / max) * (H - 44)] as const);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const ty = H - 22 - (300 / max) * (H - 44);
  return (
    <>
      <Title kicker="Daylight autonomy" title="Hours above 300 lux" value={`${m.hours} h`} sub={`Peak ≈ ${m.peakLux} lux (design estimate)`} />
      <svg viewBox={`0 0 ${W} ${H}`} width="100%">
        <defs>
          <linearGradient id="dl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={CY} stopOpacity="0.45" /><stop offset="1" stopColor={CY} stopOpacity="0" /></linearGradient>
        </defs>
        <line x1={15} x2={W - 15} y1={ty} y2={ty} stroke="#f59e0b" strokeDasharray="4 4" strokeOpacity={0.6} />
        <text x={W - 16} y={ty - 4} textAnchor="end" fontSize={9} fill="#f59e0b">300 lux</text>
        <motion.path d={`${line} L${pts[pts.length - 1][0]},${H - 22} L${pts[0][0]},${H - 22} Z`} fill="url(#dl)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.2, delay: 0.3 }} />
        <motion.path d={line} fill="none" stroke={CY} strokeWidth={2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, ease: "easeOut" }} />
        {["06:00", "12:00", "18:00"].map((l, i) => <text key={l} x={15 + (i * (W - 30)) / 2} y={H - 6} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} fontSize={9} fill="#7b8da8">{l}</text>)}
      </svg>
    </>
  );
}

function Acoustic({ m }: { m: Extract<RoomMetric, { kind: "acoustic" }> }) {
  const ph = usePhase();
  const n = m.series.length;
  const d = m.series.map((v, i) => {
    const amp = (v - m.avgDb) * 7 + Math.sin(i * 0.7 + ph) * 12;
    return `${i ? "L" : "M"}${((i / (n - 1)) * (W - 20) + 10).toFixed(1)},${(H / 2 - 8 + amp).toFixed(1)}`;
  }).join(" ");
  return (
    <>
      <Title kicker="Acoustic profile" title="Ambient noise level" value={`${m.avgDb} dB`} sub={m.avgDb <= 35 ? "Quiet — suitable for sleeping" : "Moderate — consider soft furnishings"} />
      <svg viewBox={`0 0 ${W} ${H}`} width="100%">
        <line x1={10} x2={W - 10} y1={H / 2 - 8} y2={H / 2 - 8} stroke={BL} strokeOpacity={0.35} strokeDasharray="3 5" />
        <path d={d} fill="none" stroke={CY} strokeWidth={2} strokeLinejoin="round" />
        <text x={10} y={H - 6} fontSize={9} fill="#7b8da8">Illustrative waveform from wall build-up (not a measurement)</text>
      </svg>
    </>
  );
}

function Airflow({ m }: { m: Extract<RoomMetric, { kind: "airflow" }> }) {
  const max = Math.max(...m.bars.map((b) => b.value), 1);
  const bw = (W - 30) / m.bars.length;
  return (
    <>
      <Title kicker="Natural ventilation" title="Airflow through openings" value={`${Math.round(m.bars.reduce((s, b) => s + b.value, 0) / m.bars.length)} ${m.unit}`} sub="Average across the day (design estimate)" />
      <svg viewBox={`0 0 ${W} ${H}`} width="100%">
        {m.bars.map((b, i) => {
          const h = (b.value / max) * (H - 50);
          return (
            <g key={b.label}>
              <motion.rect x={15 + i * bw + 6} width={bw - 12} rx={3} fill={i % 2 ? BL : CY} fillOpacity={0.85} initial={{ y: H - 24, height: 0 }} animate={{ y: H - 24 - h, height: h }} transition={{ duration: 0.9, delay: i * 0.1, ease: "easeOut" }} />
              <text x={15 + i * bw + bw / 2} y={H - 10} textAnchor="middle" fontSize={8.5} fill="#7b8da8">{b.label}</text>
              <text x={15 + i * bw + bw / 2} y={H - 28 - h} textAnchor="middle" fontSize={9} fill="#cde9f5" fontFamily="ui-monospace, monospace">{b.value}</text>
            </g>
          );
        })}
      </svg>
    </>
  );
}

function WorkTriangle({ m }: { m: Extract<RoomMetric, { kind: "workTriangle" }> }) {
  const pts = [m.points.sink, m.points.stove, m.points.fridge];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY, 0.8);
  const sc = (H - 60) / span;
  const norm = pts.map((p) => [W / 2 - ((Math.max(...xs) - minX) * sc) / 2 + (p.x - minX) * sc, 28 + (p.y - minY) * sc] as const);
  const labels = ["Sink", "Stove", "Fridge"];
  const ok = m.total >= 4 && m.total <= 8;
  return (
    <>
      <Title kicker="Kitchen work triangle" title="Total leg length" value={`${m.total.toFixed(1)} m`} sub={ok ? "Within the efficient 4–8 m guideline" : "Outside the common 4–8 m guideline"} />
      <svg viewBox={`0 0 ${W} ${H}`} width="100%">
        <motion.polygon points={norm.map((p) => p.join(",")).join(" ")} fill={CY} fillOpacity={0.1} stroke={CY} strokeWidth={2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3 }} />
        {norm.map((p, i) => {
          const q = norm[(i + 1) % 3];
          return <text key={i} x={(p[0] + q[0]) / 2} y={(p[1] + q[1]) / 2 - 4} textAnchor="middle" fontSize={9.5} fill="#f8d98a" fontFamily="ui-monospace, monospace">{m.legs[i]?.length.toFixed(1)} m</text>;
        })}
        {norm.map((p, i) => (
          <g key={labels[i]}>
            <motion.circle cx={p[0]} cy={p[1]} r={6} fill={BL} stroke="#fff" strokeWidth={1.2} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + i * 0.15 }} />
            <text x={p[0]} y={p[1] + (p[1] > H / 2 ? 18 : -11)} textAnchor="middle" fontSize={10} fill="#cde9f5">{labels[i]}</text>
          </g>
        ))}
      </svg>
    </>
  );
}

function Ventilation({ m }: { m: Extract<RoomMetric, { kind: "ventilation" }> }) {
  const max = Math.max(...m.ach, m.target * 1.3);
  const pts = m.ach.map((v, i) => [(i / (m.ach.length - 1)) * (W - 40) + 25, H - 24 - (v / max) * (H - 44)] as const);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const ty = H - 24 - (m.target / max) * (H - 44);
  const avg = m.ach.reduce((s, v) => s + v, 0) / m.ach.length;
  return (
    <>
      <Title kicker="Ventilation" title="Air changes per hour" value={`${avg.toFixed(1)} ACH`} sub={avg >= m.target ? "Meets the 6 ACH wet-room target" : "Below the 6 ACH wet-room target (estimate)"} />
      <svg viewBox={`0 0 ${W} ${H}`} width="100%">
        <line x1={25} x2={W - 15} y1={ty} y2={ty} stroke="#f59e0b" strokeDasharray="4 4" strokeOpacity={0.7} />
        <text x={W - 16} y={ty - 4} textAnchor="end" fontSize={9} fill="#f59e0b">target {m.target}</text>
        <motion.path d={d} fill="none" stroke={CY} strokeWidth={2.2} strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4 }} />
        {pts.map((p, i) => <motion.circle key={i} cx={p[0]} cy={p[1]} r={2.5} fill={BL} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 + i * 0.06 }} />)}
        <text x={25} y={H - 6} fontSize={9} fill="#7b8da8">00h</text>
        <text x={W - 15} y={H - 6} textAnchor="end" fontSize={9} fill="#7b8da8">24h</text>
      </svg>
    </>
  );
}

function Custom({ m }: { m: Extract<RoomMetric, { kind: "custom" }> }) {
  const p = useGrow(1300);
  const frac = Math.min(1, m.value / m.max) * p;
  const r = 46;
  const circ = 2 * Math.PI * r;
  return (
    <>
      <Title kicker="Room metric" title={m.label} value={`${m.value} ${m.unit}`} sub={m.note} />
      <svg viewBox={`0 0 ${W} ${H - 10}`} width="100%">
        <circle cx={W / 2} cy={70} r={r} fill="none" stroke="#10213a" strokeWidth={10} />
        <circle cx={W / 2} cy={70} r={r} fill="none" stroke={CY} strokeWidth={10} strokeLinecap="round" strokeDasharray={`${circ * frac} ${circ}`} transform={`rotate(-90 ${W / 2} 70)`} />
        <text x={W / 2} y={76} textAnchor="middle" fontSize={20} fill="#e6f7ff" fontFamily="ui-monospace, monospace">{Math.round(frac * 100)}%</text>
      </svg>
    </>
  );
}

/** Chooses the visualisation from the metric's discriminant — each room gets its own chart type. */
export function RoomMetricCard({ room }: { room: PresentationRoom }) {
  const m = room.metric;
  return (
    <div>
      {m.kind === "daylight" && <Daylight m={m} />}
      {m.kind === "acoustic" && <Acoustic m={m} />}
      {m.kind === "airflow" && <Airflow m={m} />}
      {m.kind === "workTriangle" && <WorkTriangle m={m} />}
      {m.kind === "ventilation" && <Ventilation m={m} />}
      {m.kind === "custom" && <Custom m={m} />}
      <p className="mt-2 text-[9px] leading-snug text-slate-500">Design indicators estimated from the plan geometry — not a certified simulation.</p>
    </div>
  );
}
