"use client";

import { useMemo } from "react";
import { useHouseStore } from "@/store/houseStore";
import { useEditorStore } from "@/store/editorStore";
import { Btn } from "@/components/shared/ui";
import { addFloor, alignFloorToBelow, duplicateFloor, removeFloor } from "@/features/building-system/operations";
import { validatePlan } from "@/features/measurements/engine";
import { formatArea } from "@/lib/utilities/units";

export function BottomBar() {
  const plan = useHouseStore((s) => s.plan);
  const activeFloorId = useEditorStore((s) => s.activeFloorId);
  const view = useEditorStore((s) => s.view);
  const tool = useEditorStore((s) => s.tool);
  const issues = useMemo(() => (plan ? validatePlan(plan) : []), [plan]);
  if (!plan) return null;
  const notify = useEditorStore.getState().notify;
  const unit = plan.metadata.measurementUnit;
  const active = plan.floors.find((f) => f.id === activeFloorId) ?? plan.floors[0];
  const errors = issues.filter((i) => i.severity === "error").length;
  const warns = issues.filter((i) => i.severity === "warning").length;
  const H = useHouseStore.getState;

  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-t border-[var(--line)] bg-[var(--panel)] px-3 text-xs">
      <span className="text-[10px] uppercase tracking-widest text-slate-500">Floors</span>
      <div className="flex gap-1">
        {[...plan.floors].reverse().map((f) => (
          <div key={f.id} className={`flex items-center overflow-hidden rounded-md border ${f.id === active.id ? "border-cyan-400/60 bg-cyan-500/15" : "border-slate-700 bg-slate-800/60"}`}>
            <button className={`px-2.5 py-1 ${f.id === active.id ? "text-cyan-100" : "text-slate-300"} ${!f.visible ? "line-through opacity-60" : ""}`} onClick={() => useEditorStore.getState().set({ activeFloorId: f.id, selection: [] })}>
              {f.name} <span className="mono text-[9px] text-slate-500">{f.elevation.toFixed(1)}m</span>
            </button>
            <button title="Show / hide floor" className="px-1.5 py-1 text-slate-400 hover:text-white" onClick={() => H().mutate((d) => { const t = d.floors.find((x) => x.id === f.id); if (t) t.visible = !t.visible; })}>{f.visible ? "👁" : "◌"}</button>
            <button title="Lock / unlock floor" className={`px-1.5 py-1 ${f.locked ? "text-amber-300" : "text-slate-500"} hover:text-white`} onClick={() => H().mutate((d) => { const t = d.floors.find((x) => x.id === f.id); if (t) t.locked = !t.locked; })}>🔒</button>
          </div>
        ))}
      </div>
      <Btn onClick={() => { let id = ""; H().mutate((d) => { id = addFloor(d); }); useEditorStore.getState().set({ activeFloorId: id }); }}>+ Floor</Btn>
      <Btn onClick={() => { let id = ""; H().mutate((d) => { id = duplicateFloor(d, active.id); }); if (id) useEditorStore.getState().set({ activeFloorId: id }); }} title="Duplicate the active floor above itself">Duplicate</Btn>
      <Btn onClick={() => { let ok = false; H().mutate((d) => { ok = alignFloorToBelow(d, active.id); }); if (!ok) notify("Nothing to align (needs a floor below with rooms).", "warn"); }} title="Move this floor so its footprint lines up with the floor below">Align to below</Btn>
      <Btn variant="danger" onClick={() => {
        if (plan.floors.length <= 1) return notify("A project needs at least one floor.", "warn");
        if (!confirm(`Delete “${active.name}” and everything on it?`)) return;
        let next = plan.floors[0].id;
        H().mutate((d) => { removeFloor(d, active.id); next = d.floors[0].id; });
        useEditorStore.getState().set({ activeFloorId: next, selection: [] });
      }}>Remove</Btn>

      <div className="mx-auto flex items-center gap-3 text-[11px] text-slate-400">
        <span className="mono">{view.toUpperCase()} · {tool}</span>
        <span className="mono">Built-up {formatArea(plan.metadata.totalArea, unit)}</span>
        <button onClick={() => H().mutate((d) => { d.metadata.measurementUnit = unit === "ft" ? "m" : "ft"; })} className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-300 hover:border-cyan-400" title="Switch display units (data is stored in metres)">
          Units: {unit === "ft" ? "ft / in" : "metres"}
        </button>
      </div>
      <button
        className={`rounded px-2 py-1 text-[11px] ${errors ? "bg-red-500/15 text-red-300" : warns ? "bg-amber-500/15 text-amber-200" : "bg-emerald-500/10 text-emerald-300"}`}
        onClick={() => useEditorStore.getState().set({ selection: [] })}
        title="Open the design checks in the inspector (select nothing)"
      >
        {errors ? `${errors} error${errors > 1 ? "s" : ""}` : "0 errors"} · {warns} warning{warns === 1 ? "" : "s"}
      </button>
    </div>
  );
}
