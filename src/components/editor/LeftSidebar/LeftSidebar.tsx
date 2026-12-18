"use client";

import { useState } from "react";
import { useHouseStore } from "@/store/houseStore";
import { useEditorStore, type LeftTab, type Tool } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { Btn, ColorInput, Field, LengthInput, Section, Select, Slider, Toggle, NumInput } from "@/components/shared/ui";
import { ROOM_TYPES, roomMeta } from "@/features/building-system/factory";
import { addFurniture, addRoomBySize, updateEntity } from "@/features/building-system/operations";
import { FURNITURE, FURNITURE_CATEGORIES, ROOM_SUGGESTIONS } from "@/features/furniture/catalog";
import { materialsFor } from "@/features/materials/library";
import { centroid } from "@/lib/geometry/polygon";
import type { RoomType } from "@/types/house";

const TOOLS: { id: Tool; label: string; key: string; icon: string }[] = [
  { id: "select", label: "Select", key: "V", icon: "⌖" },
  { id: "wall", label: "Wall", key: "W", icon: "▭" },
  { id: "line", label: "Line", key: "L", icon: "╱" },
  { id: "room", label: "Room", key: "R", icon: "▣" },
  { id: "rectangle", label: "Rectangle", key: "T", icon: "□" },
  { id: "polygon", label: "Polygon", key: "P", icon: "⬠" },
  { id: "door", label: "Door", key: "D", icon: "🚪" },
  { id: "window", label: "Window", key: "N", icon: "▥" },
  { id: "stair", label: "Staircase", key: "S", icon: "≣" },
  { id: "column", label: "Column", key: "C", icon: "●" },
  { id: "measure", label: "Measure", key: "M", icon: "↔" },
];

const TABS: { id: LeftTab; label: string }[] = [
  { id: "draw", label: "Draw" },
  { id: "rooms", label: "Rooms" },
  { id: "furniture", label: "Furniture" },
  { id: "exterior", label: "Exterior" },
];

const typeOptions = ROOM_TYPES.map((r) => ({ value: r.type, label: r.label }));

function DrawTab() {
  const ed = useEditorStore();
  const plan = useHouseStore((s) => s.plan);
  if (!plan) return null;
  const unit = plan.metadata.measurementUnit;
  return (
    <>
      <Section title="Tools">
        <div className="grid grid-cols-2 gap-1.5">
          {TOOLS.map((t) => (
            <Btn key={t.id} active={ed.tool === t.id} onClick={() => ed.set({ tool: t.id })} className="justify-start">
              <span className="w-4 text-center">{t.icon}</span>
              {t.label}
              <span className="mono ml-auto text-[9px] text-slate-500">{t.key}</span>
            </Btn>
          ))}
        </div>
      </Section>
      {(ed.tool === "room" || ed.tool === "polygon" || ed.tool === "rectangle") && (
        <Section title="Room type">
          <Select value={ed.drawRoomType} options={typeOptions} onChange={(v) => ed.set({ drawRoomType: v as RoomType })} />
          <p className="text-[10px] text-slate-500">{ed.tool === "rectangle" ? "Rectangle draws four free walls (no room)." : "A room generates walls, floor and ceiling and can be moved as one object."}</p>
        </Section>
      )}
      {ed.tool === "door" && (
        <Section title="Door type">
          <Select value={ed.doorType} options={[{ value: "single", label: "Single" }, { value: "double", label: "Double" }, { value: "sliding", label: "Sliding" }]} onChange={(v) => ed.set({ doorType: v })} />
        </Section>
      )}
      {ed.tool === "window" && (
        <Section title="Window type">
          <Select value={ed.windowType} options={[{ value: "sliding", label: "Sliding" }, { value: "casement", label: "Casement" }, { value: "fixed", label: "Fixed" }]} onChange={(v) => ed.set({ windowType: v })} />
        </Section>
      )}
      {ed.tool === "stair" && (
        <Section title="Staircase type">
          <Select value={ed.stairType} options={[{ value: "straight", label: "Straight" }, { value: "L", label: "L-shaped" }, { value: "U", label: "U-shaped" }, { value: "spiral", label: "Spiral" }]} onChange={(v) => ed.set({ stairType: v })} />
        </Section>
      )}
      <Section title="Precision & snapping">
        <Toggle label="Snap to grid" checked={ed.snapGrid} onChange={(v) => ed.set({ snapGrid: v })} />
        <Toggle label="Endpoint & alignment snap" checked={ed.snapEndpoints} onChange={(v) => ed.set({ snapEndpoints: v })} />
        <Toggle label="Angle snap (15°, Shift inverts)" checked={ed.snapAngle} onChange={(v) => ed.set({ snapAngle: v })} />
        <Field label="Grid size">
          <LengthInput unit={unit} value={plan.metadata.gridSize} min={0.05} max={2} onCommit={(v) => useHouseStore.getState().mutate((d) => { d.metadata.gridSize = v; })} />
        </Field>
      </Section>
      <Section title="Display">
        <Toggle label="Grid" checked={ed.showGrid} onChange={(v) => ed.set({ showGrid: v })} />
        <Toggle label="Dimension annotations" checked={ed.showDimensions} onChange={(v) => ed.set({ showDimensions: v })} />
        <Toggle label="Room labels" checked={ed.showLabels} onChange={(v) => ed.set({ showLabels: v })} />
        <Toggle label="Show floor below (ghost)" checked={ed.ghostLower} onChange={(v) => ed.set({ ghostLower: v })} />
      </Section>
    </>
  );
}

function RoomsTab() {
  const plan = useHouseStore((s) => s.plan);
  const activeFloorId = useEditorStore((s) => s.activeFloorId);
  const selection = useEditorStore((s) => s.selection);
  const [type, setType] = useState<RoomType>("bedroom");
  const [w, setW] = useState(3.6);
  const [l, setL] = useState(3.6);
  const [name, setName] = useState("");
  if (!plan) return null;
  const unit = plan.metadata.measurementUnit;
  const floor = plan.floors.find((f) => f.id === activeFloorId) ?? plan.floors[0];
  return (
    <>
      <Section title="Add room by exact size">
        <Field label="Type">
          <Select value={type} options={typeOptions} onChange={(v) => { setType(v); const m = roomMeta(v); setW(m.width); setL(m.length); }} />
        </Field>
        <Field label="Name"><input className="hc-input" placeholder={roomMeta(type).label} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></Field>
        <Field label="Width"><LengthInput unit={unit} value={w} min={0.5} max={60} onCommit={setW} /></Field>
        <Field label="Length"><LengthInput unit={unit} value={l} min={0.5} max={60} onCommit={setL} /></Field>
        <Btn variant="primary" className="w-full" onClick={() => {
          let id = "";
          useHouseStore.getState().mutate((d) => { id = addRoomBySize(d, floor.id, type, w, l, name.trim() || undefined); });
          if (id) useEditorStore.getState().select([{ kind: "room", id }]);
          useEditorStore.getState().set({ tool: "select" });
        }}>Add room to {floor.name}</Btn>
        <p className="text-[10px] text-slate-500">New rooms are selected so you can drag them anywhere in the 2D plan (or move them in 3D with the gizmo).</p>
      </Section>
      <Section title={`Rooms on ${floor.name} (${floor.rooms.length})`}>
        {floor.rooms.length === 0 && <p className="text-xs text-slate-500">No rooms yet. Draw one or add by size.</p>}
        {floor.rooms.map((r) => {
          const sel = selection.some((s) => s.id === r.id);
          return (
            <div key={r.id} className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${sel ? "border-cyan-400/60 bg-cyan-500/10" : "border-slate-800 bg-slate-900/40"}`}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: roomMeta(r.type).color }} />
              <button className="min-w-0 flex-1 truncate text-left text-slate-200" onClick={() => useEditorStore.getState().select([{ kind: "room", id: r.id }])}>{r.name}</button>
              <span className="mono text-[10px] text-slate-500">{r.area.toFixed(1)}m²</span>
              <button title="Toggle visibility" className={r.visible ? "text-slate-300" : "text-slate-600"} onClick={() => useHouseStore.getState().mutate((d) => updateEntity(d, { kind: "room", id: r.id }, { visible: !r.visible }))}>👁</button>
              <button title="Lock / unlock" className={r.locked ? "text-amber-300" : "text-slate-600"} onClick={() => useHouseStore.getState().mutate((d) => updateEntity(d, { kind: "room", id: r.id }, { locked: !r.locked }))}>🔒</button>
            </div>
          );
        })}
      </Section>
    </>
  );
}

function FurnitureTab() {
  const plan = useHouseStore((s) => s.plan);
  const ed = useEditorStore();
  if (!plan) return null;
  const floor = plan.floors.find((f) => f.id === ed.activeFloorId) ?? plan.floors[0];
  const selRoomId = ed.selection.find((s) => s.kind === "room")?.id ?? ed.selection.map((s) => plan.furnitureItems.find((f) => f.id === s.id)?.roomId).find(Boolean);
  const room = floor.rooms.find((r) => r.id === selRoomId);
  const suggested = room ? ROOM_SUGGESTIONS[room.type] : undefined;
  const items = FURNITURE.filter((f) => f.category === ed.furnitureCategory);
  const add = (type: string) => {
    const r = room ?? floor.rooms[0];
    const c = r ? centroid(r.polygon2D) : { x: plan.metadata.plotWidth / 2, y: plan.metadata.plotLength / 2 };
    let id = "";
    useHouseStore.getState().mutate((d) => { id = addFurniture(d, floor.id, type, c); });
    useEditorStore.getState().select([{ kind: "furniture", id }]);
    useEditorStore.getState().set({ tool: "select" });
  };
  return (
    <>
      <Section title="Furniture library">
        <div className="flex flex-wrap gap-1">
          {FURNITURE_CATEGORIES.map((c) => (
            <Btn key={c} active={ed.furnitureCategory === c} onClick={() => ed.set({ furnitureCategory: c })} className={suggested?.includes(c) ? "ring-1 ring-emerald-400/40" : ""}>{c}</Btn>
          ))}
        </div>
        {room && <p className="text-[10px] text-emerald-300/80">Adding to “{room.name}” (suggested categories outlined).</p>}
        <div className="grid grid-cols-2 gap-1.5">
          {items.map((f) => (
            <button key={f.type} onClick={() => add(f.type)} className="rounded-md border border-slate-700 bg-slate-900/60 p-2 text-left hover:border-cyan-400/60">
              <div className="mb-1 h-6 rounded" style={{ background: `linear-gradient(135deg, ${f.color}, #0b1220)` }} />
              <div className="truncate text-[11px] font-medium text-slate-200">{f.name}</div>
              <div className="mono text-[9px] text-slate-500">{f.width.toFixed(2)}×{f.depth.toFixed(2)}×{f.height.toFixed(2)} m</div>
            </button>
          ))}
        </div>
        <p className="text-[10px] text-slate-500">All models are procedural with exact dimensions — editable in the inspector. GLB upload is planned (see docs).</p>
      </Section>
    </>
  );
}

function ExteriorTab() {
  const plan = useHouseStore((s) => s.plan);
  const scene = useSceneStore();
  if (!plan) return null;
  const e = plan.exterior;
  const unit = plan.metadata.measurementUnit;
  const set = (fn: (x: typeof e) => void) => useHouseStore.getState().mutate((d) => fn(d.exterior));
  const matOpts = (cat: "exterior" | "roof" | "wall") => materialsFor(cat).map((m) => ({ value: m.id, label: m.name }));
  return (
    <>
      <Section title="Exterior studio">
        <Btn variant="primary" className="w-full" onClick={() => { useEditorStore.getState().set({ view: "3d" }); scene.set({ showRoof: true, showExterior: true, floorMode: "all", showCeilings: true }); scene.goCamera("front"); }}>Open exterior view</Btn>
        <div className="grid grid-cols-3 gap-1">
          {(["front", "rear", "left", "right", "top", "iso"] as const).map((p) => (
            <Btn key={p} onClick={() => { useEditorStore.getState().set({ view: "3d" }); scene.set({ showRoof: true, showExterior: true }); scene.goCamera(p); }}>{p === "iso" ? "Isometric" : p[0].toUpperCase() + p.slice(1)}</Btn>
          ))}
        </div>
      </Section>
      <Section title="Facade">
        <Field label="Wall finish"><Select value={e.wallMaterialId} options={matOpts("exterior")} onChange={(v) => set((x) => { x.wallMaterialId = v; })} /></Field>
        <Field label="Tint"><ColorInput value={e.wallColor ?? "#ffffff"} onChange={(v) => set((x) => { x.wallColor = v; })} /></Field>
        {e.wallColor && <Btn onClick={() => set((x) => { x.wallColor = undefined; })}>Clear tint</Btn>}
        <Field label="Balcony rail"><Select value={e.balconyRailing} options={[{ value: "glass", label: "Glass" }, { value: "metal", label: "Metal bars" }, { value: "wood", label: "Wood" }, { value: "none", label: "Solid parapet" }]} onChange={(v) => set((x) => { x.balconyRailing = v; })} /></Field>
      </Section>
      <Section title="Roof & terrace">
        <Field label="Roof type"><Select value={e.roofType} options={[{ value: "flat", label: "Flat / terrace" }, { value: "gable", label: "Sloped (gable)" }, { value: "none", label: "None" }]} onChange={(v) => { set((x) => { x.roofType = v; }); scene.set({ showRoof: v !== "none" }); }} /></Field>
        <Field label="Roof material"><Select value={e.roofMaterialId} options={matOpts("roof")} onChange={(v) => set((x) => { x.roofMaterialId = v; })} /></Field>
        {e.roofType === "gable" && <Slider label="Pitch" min={10} max={50} step={1} value={e.roofPitch} onChange={(v) => set((x) => { x.roofPitch = v; })} format={(v) => `${v}°`} />}
        {e.roofType === "gable" && <Field label="Overhang"><LengthInput unit={unit} value={e.roofOverhang} min={0} max={2} onCommit={(v) => set((x) => { x.roofOverhang = v; })} /></Field>}
        {e.roofType === "flat" && <Field label="Parapet"><LengthInput unit={unit} value={e.parapetHeight} min={0} max={1.5} onCommit={(v) => set((x) => { x.parapetHeight = v; })} /></Field>}
        <Toggle label="Rainwater drainage" checked={e.drainage} onChange={(v) => set((x) => { x.drainage = v; })} />
      </Section>
      <Section title="Site">
        <Toggle label="Compound wall" checked={e.compoundWall.enabled} onChange={(v) => set((x) => { x.compoundWall.enabled = v; })} />
        {e.compoundWall.enabled && (
          <>
            <Field label="Wall height"><LengthInput unit={unit} value={e.compoundWall.height} min={0.5} max={4} onCommit={(v) => set((x) => { x.compoundWall.height = v; })} /></Field>
            <Field label="Wall finish"><Select value={e.compoundWall.materialId} options={matOpts("exterior")} onChange={(v) => set((x) => { x.compoundWall.materialId = v; })} /></Field>
          </>
        )}
        <Toggle label="Main entrance gate" checked={e.gate.enabled} onChange={(v) => set((x) => { x.gate.enabled = v; })} />
        {e.gate.enabled && <Field label="Gate width"><LengthInput unit={unit} value={e.gate.width} min={1} max={8} onCommit={(v) => set((x) => { x.gate.width = v; })} /></Field>}
        <Toggle label="Driveway" checked={e.driveway.enabled} onChange={(v) => set((x) => { x.driveway.enabled = v; })} />
        {e.driveway.enabled && (
          <>
            <Field label="Drive width"><LengthInput unit={unit} value={e.driveway.width} min={1.5} max={10} onCommit={(v) => set((x) => { x.driveway.width = v; })} /></Field>
            <Toggle label="Parking bay" checked={e.driveway.parking} onChange={(v) => set((x) => { x.driveway.parking = v; })} />
          </>
        )}
        <Toggle label="Lawn (off = paving)" checked={e.garden.lawn} onChange={(v) => set((x) => { x.garden.lawn = v; })} />
        <Field label="Trees"><NumInput value={e.garden.trees} min={0} max={60} step={1} decimals={0} onCommit={(v) => set((x) => { x.garden.trees = Math.round(v); })} /></Field>
        <Btn onClick={() => set((x) => { x.garden.seed = Math.floor(Math.random() * 99999); })}>Reshuffle landscaping</Btn>
        <Toggle label="Exterior lighting" checked={e.lighting} onChange={(v) => set((x) => { x.lighting = v; })} />
        <Slider label="Time of day" min={0} max={24} step={0.5} value={e.timeOfDay} onChange={(v) => set((x) => { x.timeOfDay = v; })} format={(v) => `${Math.floor(v)}:${v % 1 ? "30" : "00"}`} />
      </Section>
    </>
  );
}

export function LeftSidebar() {
  const tab = useEditorStore((s) => s.leftTab);
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-[var(--line)] bg-[var(--panel)]">
      <div className="grid grid-cols-4 border-b border-[var(--line)]">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => useEditorStore.getState().set({ leftTab: t.id })} className={`py-2 text-[11px] font-medium ${tab === t.id ? "border-b-2 border-cyan-400 text-cyan-200" : "text-slate-400 hover:text-slate-200"}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "draw" && <DrawTab />}
        {tab === "rooms" && <RoomsTab />}
        {tab === "furniture" && <FurnitureTab />}
        {tab === "exterior" && <ExteriorTab />}
      </div>
    </aside>
  );
}
