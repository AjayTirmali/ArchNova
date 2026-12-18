"use client";

import { useEffect, useRef, useState } from "react";
import { useHouseStore } from "@/store/houseStore";
import { useSceneStore } from "@/store/sceneStore";
import { Btn, Slider, Toggle } from "@/components/shared/ui";
import { centroid } from "@/lib/geometry/polygon";
import { walkInput, walkState, defaultSpawn } from "./WalkController";
import { bbox } from "@/lib/geometry/polygon";

function HoldButton({ k, children, className = "" }: { k: keyof typeof walkInput; children: React.ReactNode; className?: string }) {
  const set = (v: number | boolean) => {
    (walkInput as Record<string, number | boolean>)[k] = v;
  };
  return (
    <button
      className={`grid h-10 w-10 select-none place-items-center rounded-md bg-slate-800/80 text-slate-200 active:bg-cyan-500/40 ${className}`}
      onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture(e.pointerId); set(k === "run" ? true : 1); }}
      onPointerUp={() => set(k === "run" ? false : 0)}
      onPointerCancel={() => set(k === "run" ? false : 0)}
    >
      {children}
    </button>
  );
}

/** Walkthrough HUD: live minimap, speed / FOV / eye-height controls, teleport to rooms and floors. */
export function WalkOverlay() {
  const plan = useHouseStore((s) => s.plan);
  const walk = useSceneStore((s) => s.walk);
  const setWalk = useSceneStore((s) => s.setWalk);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(true);
  const [help, setHelp] = useState(true);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 100);
    return () => {
      window.clearInterval(id);
      if (raf.current) cancelAnimationFrame(raf.current);
      Object.assign(walkInput, { f: 0, b: 0, l: 0, r: 0, tl: 0, tr: 0, run: false });
    };
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => setHelp(false), 9000);
    return () => window.clearTimeout(t);
  }, []);
  void tick;
  if (!plan) return null;
  const floor = plan.floors[walkState.floorIdx] ?? plan.floors[0];
  const pts = floor.rooms.flatMap((r) => r.polygon2D);
  const b = pts.length ? bbox(pts) : { minX: 0, minY: 0, maxX: 10, maxY: 10, width: 10, height: 10 };
  const pad = 2;
  const vb = `${b.minX - pad} ${b.minY - pad} ${b.width + pad * 2} ${b.height + pad * 2}`;
  const yawDeg = (-walkState.yaw * 180) / Math.PI;
  const rooms = plan.floors.flatMap((f) => f.rooms.map((r) => ({ f, r })));

  const teleport = (floorId: string, x: number, y: number, yaw?: number) => setWalk({ spawn: { x, y, floorId, yaw, nonce: Date.now() } });

  return (
    <>
      {help && (
        <div className="pointer-events-none absolute inset-x-0 top-4 mx-auto w-fit rounded-lg bg-black/65 px-4 py-2 text-center text-xs text-slate-200 backdrop-blur">
          <b className="text-cyan-300">Walkthrough</b> · Click the view to look around (Esc releases the mouse) · <b>WASD</b> / arrows move · <b>Shift</b> run · <b>Q/E</b> turn
        </div>
      )}
      <div className="absolute right-3 top-3 flex flex-col items-end gap-2">
        <div className="rounded-lg border border-[var(--line)] bg-black/60 p-1.5 backdrop-blur">
          <div className="mb-1 flex items-center justify-between px-1 text-[10px] text-slate-400">
            <span>{floor.name}</span>
            <span className="mono">{(walkState.ground).toFixed(2)} m</span>
          </div>
          <svg width={190} height={150} viewBox={vb} preserveAspectRatio="xMidYMid meet" className="rounded bg-[#0b1220]">
            {floor.rooms.map((r) => (
              <polygon key={r.id} points={r.polygon2D.map((p) => `${p.x},${p.y}`).join(" ")} fill="#1e3a5f" fillOpacity={0.55} stroke="#38bdf8" strokeWidth={0.06} />
            ))}
            {plan.walls.filter((w) => w.floorId === floor.id).map((w) => (
              <line key={w.id} x1={w.start.x} y1={w.start.y} x2={w.end.x} y2={w.end.y} stroke="#cbd5e1" strokeWidth={Math.max(0.1, w.thickness)} />
            ))}
            <g transform={`translate(${walkState.x} ${walkState.z}) rotate(${yawDeg})`}>
              <path d="M0 -0.9 L0.5 0.5 L0 0.25 L-0.5 0.5 Z" fill="#00d2ff" stroke="#fff" strokeWidth={0.05} transform="scale(1.3)" />
            </g>
          </svg>
        </div>
        <Btn onClick={() => setOpen((v) => !v)}>{open ? "Hide controls" : "Walk controls"}</Btn>
        {open && (
          <div className="w-64 space-y-2.5 rounded-lg border border-[var(--line)] bg-[var(--panel)]/92 p-3 text-xs backdrop-blur">
            <Slider label="Walk speed" min={0.8} max={6} step={0.1} value={walk.speed} onChange={(v) => setWalk({ speed: v })} format={(v) => `${v.toFixed(1)} m/s`} />
            <Slider label="Run multiplier" min={1.2} max={4} step={0.1} value={walk.runMultiplier} onChange={(v) => setWalk({ runMultiplier: v })} format={(v) => `×${v.toFixed(1)}`} />
            <Slider label="Field of view" min={40} max={110} step={1} value={walk.fov} onChange={(v) => setWalk({ fov: v })} format={(v) => `${v}°`} />
            <Slider label="Eye height" min={0.8} max={2.1} step={0.05} value={walk.eyeHeight} onChange={(v) => setWalk({ eyeHeight: v })} format={(v) => `${v.toFixed(2)} m`} />
            <Slider label="Look sensitivity" min={0.3} max={2.5} step={0.1} value={walk.sensitivity} onChange={(v) => setWalk({ sensitivity: v })} format={(v) => `×${v.toFixed(1)}`} />
            <div className="grid grid-cols-2 gap-1.5">
              <Toggle label="Collisions" checked={walk.collisions} onChange={(v) => setWalk({ collisions: v })} />
              <Toggle label="Head bob" checked={walk.headBob} onChange={(v) => setWalk({ headBob: v })} />
              <Toggle label="Invert Y" checked={walk.invertY} onChange={(v) => setWalk({ invertY: v })} />
            </div>
            <div>
              <div className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Go to room</div>
              <select className="hc-input" value="" onChange={(e) => {
                const hit = rooms.find((x) => x.r.id === e.target.value);
                if (hit) { const c = centroid(hit.r.polygon2D); teleport(hit.f.id, c.x, c.y); }
              }}>
                <option value="">Choose room…</option>
                {rooms.map(({ f, r }) => (
                  <option key={r.id} value={r.id}>{f.name} · {r.name}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-1">
              {plan.floors.map((f) => (
                <Btn key={f.id} active={f.id === floor.id} onClick={() => {
                  const r = f.rooms[0];
                  const c = r ? centroid(r.polygon2D) : { x: walkState.x, y: walkState.z };
                  teleport(f.id, c.x, c.y);
                }}>{f.name}</Btn>
              ))}
              <Btn onClick={() => { const d = defaultSpawn(plan); teleport(d.floorId, d.x, d.y, 0); }}>Reset position</Btn>
            </div>
          </div>
        )}
      </div>
      <div className="absolute bottom-4 left-4 grid grid-cols-3 gap-1">
        <span />
        <HoldButton k="f">▲</HoldButton>
        <span />
        <HoldButton k="tl">⟲</HoldButton>
        <HoldButton k="b">▼</HoldButton>
        <HoldButton k="tr">⟳</HoldButton>
        <HoldButton k="l">◀</HoldButton>
        <HoldButton k="run" className="text-[10px]">RUN</HoldButton>
        <HoldButton k="r">▶</HoldButton>
      </div>
    </>
  );
}
