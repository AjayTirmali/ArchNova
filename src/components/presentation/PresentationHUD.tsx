"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { PresentationData, TimelineStep } from "./presentation.types";
import { usePresentationStore } from "@/store/presentationStore";
import { RoomMetricCard } from "./RoomMetricCard";
import { RadarChart } from "./RadarChart";
import { formatArea, formatLength } from "@/lib/utilities/units";

export interface HudActions {
  onToggle: () => void;
  onNext: () => void;
  onPrev: () => void;
  onRestart: () => void;
  onSkip: (i: number) => void;
  onExit: () => void;
  onTakeControl: () => void;
  onQuality: (q: "low" | "balanced" | "high") => void;
}

const panelAnim = { initial: { opacity: 0, x: -28 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -28 }, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } };
const panelAnimR = { initial: { opacity: 0, x: 28 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: 28 }, transition: { duration: 0.5, delay: 0.15, ease: [0.22, 1, 0.36, 1] as const } };

export function PresentationHUD({ data, steps, projectName, actions }: { data: PresentationData; steps: TimelineStep[]; projectName: string; actions: HudActions }) {
  const { step, t, playing, ended, manual, quality } = usePresentationStore();
  const cur = steps[step];
  const room = cur.roomId ? data.rooms.find((r) => r.id === cur.roomId) : undefined;
  const unit = data.housePlan.metadata.measurementUnit;
  const total = steps.reduce((s, x) => s + x.duration, 0);
  const elapsed = steps.slice(0, step).reduce((s, x) => s + x.duration, 0) + t;
  const pct = Math.round((elapsed / total) * 100);
  const status = manual ? "MANUAL CONTROL" : ended ? "COMPLETE" : playing ? "PLAYING" : "PAUSED";

  return (
    <div className="pointer-events-none absolute inset-0 z-10 text-slate-200">
      {/* top-left */}
      <div className="absolute left-5 top-4">
        <div className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-md border border-cyan-400/50 bg-cyan-400/10 text-sm font-bold text-cyan-300">H</div>
          <div>
            <div className="text-xs font-semibold tracking-[0.2em] text-white">HOMECRAFT</div>
            <div className="max-w-[260px] truncate text-[11px] text-slate-400">{projectName}</div>
          </div>
        </div>
        <div className="mono mt-2 flex items-center gap-2 text-[10px] tracking-widest text-cyan-300">
          <span className={`h-1.5 w-1.5 rounded-full ${playing && !manual ? "animate-pulse bg-cyan-300" : "bg-slate-500"}`} />
          {status}
        </div>
      </div>

      {/* top-right */}
      <div className="absolute right-5 top-4 w-64 text-right">
        <div className="mono text-lg tracking-[0.15em] text-white">{cur.counter}</div>
        <div className="truncate text-xs text-cyan-300">{cur.label}</div>
        <div className="mt-2 h-[3px] w-full overflow-hidden rounded bg-white/10">
          <div className="h-full bg-gradient-to-r from-cyan-400 to-blue-500" style={{ width: `${pct}%` }} />
        </div>
        <div className="mono mt-1 text-[10px] text-slate-500">{pct}% · {Math.round(elapsed)}s / {Math.round(total)}s</div>
      </div>

      {/* left panel */}
      <div className="absolute left-5 top-28 w-[290px]">
        <AnimatePresence mode="wait">
          {cur.kind === "room" && room && (
            <motion.div key={`l-${room.id}`} {...panelAnim} className="hud-panel p-5">
              <div className="mono text-6xl font-light leading-none text-cyan-300">{room.index}</div>
              <div className="mt-3 text-xl font-semibold text-white">{room.name}</div>
              <div className="mt-0.5 text-[11px] uppercase tracking-[0.16em] text-slate-400">{room.floorName}</div>
              <dl className="mono mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
                <dt className="text-slate-500">AREA</dt><dd className="text-right text-white">{formatArea(room.area, unit)}</dd>
                <dt className="text-slate-500">SIZE</dt><dd className="text-right text-white">{formatLength(room.dimensions.width, unit)} × {formatLength(room.dimensions.length, unit)}</dd>
                <dt className="text-slate-500">HEIGHT</dt><dd className="text-right text-white">{formatLength(room.wallHeight, unit)}</dd>
                <dt className="text-slate-500">FACING</dt><dd className="text-right text-white">{room.orientation}</dd>
              </dl>
              <p className="mt-4 border-t border-cyan-400/15 pt-3 text-xs leading-relaxed text-slate-300">{room.summary}</p>
            </motion.div>
          )}
          {cur.kind === "blueprint" && (
            <motion.div key="l-bp" {...panelAnim} className="hud-panel p-5">
              <div className="text-[10px] uppercase tracking-[0.2em] text-cyan-300">Stage 00</div>
              <div className="mt-1 text-xl font-semibold text-white">Blueprint to structure</div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">The 2D floor plan is extruded into a 3D building directly from the editable plan data.</p>
              <dl className="mono mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
                <dt className="text-slate-500">FLOORS</dt><dd className="text-right text-white">{data.housePlan.floors.length}</dd>
                <dt className="text-slate-500">ROOMS</dt><dd className="text-right text-white">{data.metadata.totalRooms}</dd>
                <dt className="text-slate-500">AREA</dt><dd className="text-right text-white">{formatArea(data.metadata.totalArea, unit)}</dd>
                <dt className="text-slate-500">CEILING</dt><dd className="text-right text-white">{formatLength(data.metadata.ceilingHeight, unit)}</dd>
              </dl>
            </motion.div>
          )}
          {cur.kind === "walkthrough" && room && (
            <motion.div key={`w-${room.id}`} {...panelAnim} className="hud-panel p-4">
              <div className="text-[10px] uppercase tracking-[0.2em] text-cyan-300">Interior walkthrough</div>
              <div className="mt-1 text-lg font-semibold text-white">{room.name}</div>
              <div className="mono mt-1 text-[11px] text-slate-400">{room.floorName} · {formatArea(room.area, unit)}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* right panel */}
      <div className="absolute right-5 top-36 w-[320px]">
        <AnimatePresence mode="wait">
          {cur.kind === "room" && room && (
            <motion.div key={`r-${room.id}`} {...panelAnimR} className="hud-panel p-4">
              <RoomMetricCard room={room} />
            </motion.div>
          )}
          {cur.kind === "overview" && (
            <motion.div key="r-ov" {...panelAnimR} className="hud-panel p-4">
              <div className="text-[10px] uppercase tracking-[0.2em] text-cyan-300/80">Overall design score</div>
              <div className="mono mt-1 flex items-baseline gap-2">
                <span className="text-5xl font-light text-white">{data.metadata.overallScore}</span>
                <span className="text-sm text-slate-500">/ 100</span>
              </div>
              <RadarChart metrics={data.metadata.radarMetrics} replayKey={step} />
              <p className="text-[9px] leading-snug text-slate-500">Six design indicators derived from the plan — heuristic, not a simulation.</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* final headline */}
      <AnimatePresence>
        {cur.kind === "overview" && (
          <motion.div key="headline" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.9, delay: 0.4 }} className="absolute inset-x-0 bottom-32 mx-auto w-fit text-center">
            <div className="text-5xl font-light tracking-tight text-white drop-shadow-[0_0_24px_rgba(0,210,255,0.35)]">From Plan to Home</div>
            <div className="mono mt-3 text-sm tracking-[0.2em] text-cyan-300">TOTAL AREA · {formatArea(data.metadata.totalArea, unit)}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* bottom */}
      <div className="absolute inset-x-5 bottom-4">
        <div className="hud-panel pointer-events-auto mx-auto max-w-4xl px-4 py-3">
          <div className="mb-2.5 flex h-2.5 gap-[2px]">
            {steps.map((s, i) => {
              const fill = i < step ? 1 : i === step ? Math.min(1, t / s.duration) : 0;
              return (
                <button key={s.index} title={`${s.counter} · ${s.label}`} aria-label={`Skip to ${s.label}`} onClick={() => actions.onSkip(i)} className="group relative h-full overflow-hidden rounded-[2px] bg-white/10 transition-all hover:bg-white/20" style={{ flexGrow: s.kind === "walkthrough" ? 0.6 : s.duration }}>
                  <span className={`absolute inset-y-0 left-0 ${s.kind === "walkthrough" ? "bg-blue-400" : "bg-cyan-400"}`} style={{ width: `${fill * 100}%` }} />
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <button className="rounded border border-cyan-400/30 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-cyan-400/10" onClick={actions.onRestart} title="Restart">⟲ Restart</button>
            <button className="rounded border border-cyan-400/30 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-cyan-400/10" onClick={actions.onPrev} title="Previous step (←)">⏮ Prev</button>
            <button className="min-w-24 rounded border border-cyan-400/60 bg-cyan-400/15 px-3 py-1.5 text-xs font-medium text-cyan-100 hover:bg-cyan-400/25" onClick={actions.onToggle} title="Play / pause (Space)">
              {ended ? "⟲ Replay" : playing ? "⏸ Pause" : "▶ Play"}
            </button>
            <button className="rounded border border-cyan-400/30 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-cyan-400/10" onClick={actions.onNext} title="Next step (→)">Next ⏭</button>
            <div className="mono ml-3 hidden text-[10px] tracking-widest text-slate-500 md:block">{cur.counter}</div>
            <div className="ml-auto flex items-center gap-2">
              {cur.kind === "walkthrough" && !manual && (
                <button className="rounded border border-blue-400/50 bg-blue-500/15 px-2.5 py-1.5 text-xs text-blue-100 hover:bg-blue-500/25" onClick={actions.onTakeControl}>🎮 Take manual control</button>
              )}
              {manual && (
                <button className="rounded border border-blue-400/50 bg-blue-500/15 px-2.5 py-1.5 text-xs text-blue-100 hover:bg-blue-500/25" onClick={actions.onTakeControl}>Resume automated tour</button>
              )}
              <select value={quality} onChange={(e) => actions.onQuality(e.target.value as "low" | "balanced" | "high")} className="rounded border border-cyan-400/30 bg-transparent px-2 py-1.5 text-xs text-slate-300" title="Render quality">
                <option value="low" className="bg-slate-900">Low quality</option>
                <option value="balanced" className="bg-slate-900">Balanced</option>
                <option value="high" className="bg-slate-900">High quality</option>
              </select>
              <button className="rounded border border-red-400/40 px-2.5 py-1.5 text-xs text-red-200 hover:bg-red-500/10" onClick={actions.onExit} title="Exit (Esc)">✕ Exit</button>
            </div>
          </div>
          {manual && cur.kind === "walkthrough" && <div className="mono mt-2 text-center text-[10px] text-slate-400">WASD / arrows move · click + drag to look · Shift run</div>}
        </div>
      </div>
    </div>
  );
}
