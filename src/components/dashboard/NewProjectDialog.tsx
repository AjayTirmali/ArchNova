"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import type { BuildingType, MeasurementUnit } from "@/types/house";
import { TEMPLATES, buildFromTemplate } from "@/features/building-system/templates";
import { api } from "@/lib/database/client";
import { FT } from "@/lib/utilities/units";
import { Btn } from "@/components/shared/ui";

const BUILDING_TYPES: { value: BuildingType; label: string }[] = [
  { value: "villa", label: "Villa" },
  { value: "bungalow", label: "Bungalow" },
  { value: "duplex", label: "Duplex" },
  { value: "townhouse", label: "Townhouse" },
  { value: "apartment", label: "Apartment" },
];

export function NewProjectDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("My new house");
  const [unit, setUnit] = useState<MeasurementUnit>("m");
  const [plotW, setPlotW] = useState(18);
  const [plotL, setPlotL] = useState(22);
  const [floors, setFloors] = useState(2);
  const [type, setType] = useState<BuildingType>("villa");
  const [ceiling, setCeiling] = useState(2.8);
  const [template, setTemplate] = useState("family");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchUnit = (u: MeasurementUnit) => {
    if (u === unit) return;
    const k = u === "ft" ? 1 / FT : FT;
    setPlotW(Number((plotW * k).toFixed(1)));
    setPlotL(Number((plotL * k).toFixed(1)));
    setCeiling(Number((ceiling * k).toFixed(2)));
    setUnit(u);
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const toM = unit === "ft" ? FT : 1;
      const tpl = TEMPLATES.find((t) => t.id === template) ?? TEMPLATES[0];
      const plan = buildFromTemplate(template, {
        name: name.trim() || "Untitled house",
        plotWidth: Math.max(5, plotW * toM),
        plotLength: Math.max(5, plotL * toM),
        unit,
        floors: template === "blank" ? Math.min(6, Math.max(1, floors)) : tpl.floors,
        buildingType: type,
        ceilingHeight: Math.min(4, Math.max(2.2, ceiling * toM)),
      });
      const { id } = await api.create(plan);
      onCreated(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create project");
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-white">New house project</h2>
        <p className="mt-1 text-xs text-slate-400">Pick a starting point, then set the plot and building basics. Everything stays editable afterwards.</p>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTemplate(t.id);
                setFloors(t.floors);
                if (t.minPlot.w > plotW * (unit === "ft" ? FT : 1)) {
                  const k = unit === "ft" ? 1 / FT : 1;
                  setPlotW(Math.round(t.minPlot.w * k));
                  setPlotL(Math.round(t.minPlot.l * k));
                }
              }}
              className={`rounded-lg border p-3 text-left transition ${template === t.id ? "border-cyan-400 bg-cyan-500/10" : "border-slate-700 bg-slate-900/50 hover:border-slate-500"}`}
            >
              <div className="text-sm font-medium text-white">{t.name}</div>
              <div className="mt-1 text-[11px] leading-snug text-slate-400">{t.description}</div>
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-xs text-slate-400 sm:col-span-2">
            Project name
            <input className="hc-input mt-1" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="text-xs text-slate-400">
            Measurement system
            <div className="mt-1 flex gap-2">
              <Btn active={unit === "m"} onClick={() => switchUnit("m")} className="flex-1">Meters</Btn>
              <Btn active={unit === "ft"} onClick={() => switchUnit("ft")} className="flex-1">Feet / inches</Btn>
            </div>
          </label>
          <label className="text-xs text-slate-400">
            Building type
            <select className="hc-input mt-1" value={type} onChange={(e) => setType(e.target.value as BuildingType)}>
              {BUILDING_TYPES.map((b) => (
                <option key={b.value} value={b.value}>{b.label}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-400">
            Plot width ({unit})
            <input type="number" min={5} className="hc-input mono mt-1" value={plotW} onChange={(e) => setPlotW(parseFloat(e.target.value) || 0)} />
          </label>
          <label className="text-xs text-slate-400">
            Plot length ({unit})
            <input type="number" min={5} className="hc-input mono mt-1" value={plotL} onChange={(e) => setPlotL(parseFloat(e.target.value) || 0)} />
          </label>
          <label className="text-xs text-slate-400">
            Floors {template !== "blank" && <span className="text-slate-600">(set by template)</span>}
            <input type="number" min={1} max={6} disabled={template !== "blank"} className="hc-input mono mt-1" value={template === "blank" ? floors : (TEMPLATES.find((t) => t.id === template)?.floors ?? 1)} onChange={(e) => setFloors(parseInt(e.target.value) || 1)} />
          </label>
          <label className="text-xs text-slate-400">
            Default ceiling height ({unit})
            <input type="number" step={0.1} className="hc-input mono mt-1" value={ceiling} onChange={(e) => setCeiling(parseFloat(e.target.value) || 0)} />
          </label>
        </div>

        {error && <p className="mt-3 rounded bg-red-500/10 p-2 text-xs text-red-300">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" onClick={create} disabled={busy}>
            {busy ? "Creating…" : "Create & open editor"}
          </Btn>
        </div>
      </motion.div>
    </div>
  );
}
