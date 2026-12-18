"use client";

import { useMemo } from "react";
import type { EntityRef, Room, Staircase } from "@/types/house";
import { useHouseStore } from "@/store/houseStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { Btn, ColorInput, Field, LengthInput, NumInput, Section, Select, Slider, Toggle } from "@/components/shared/ui";
import { ROOM_TYPES } from "@/features/building-system/factory";
import {
  deleteEntities,
  duplicateEntities,
  findRoom,
  moveWallEndpoint,
  rotateSelection,
  setFloorElevation,
  setFloorHeight,
  setRoomSize,
  translateSelection,
  updateEntity,
  wallLength,
} from "@/features/building-system/operations";
import { materialsFor } from "@/features/materials/library";
import { FURNITURE_BY_TYPE } from "@/features/furniture/catalog";
import { computeStats, validatePlan } from "@/features/measurements/engine";
import { stairMetrics, validateStair } from "@/features/staircase/stairs";
import { bbox, centroid } from "@/lib/geometry/polygon";
import { formatArea, formatLength } from "@/lib/utilities/units";

const H = () => useHouseStore.getState();
const upd = (ref: EntityRef, patch: Record<string, unknown>) => H().mutate((d) => updateEntity(d, ref, patch));
const matOpts = (cat: "wall" | "floor" | "ceiling" | "exterior") => materialsFor(cat).map((m) => ({ value: m.id, label: m.name }));

function Actions({ sel, locked }: { sel: EntityRef[]; locked?: boolean }) {
  return (
    <Section title="Actions">
      <div className="grid grid-cols-2 gap-1.5">
        <Btn onClick={() => { let out: EntityRef[] = []; H().mutate((d) => { out = duplicateEntities(d, sel); }); if (out.length) useEditorStore.getState().select(out); }}>Duplicate</Btn>
        <Btn variant="danger" onClick={() => {
          let skipped = 0;
          H().mutate((d) => { skipped = deleteEntities(d, sel); });
          if (skipped) useEditorStore.getState().notify(`${skipped} item(s) could not be deleted (locked, or a wall that belongs to a room).`, "warn");
          useEditorStore.getState().clearSelection();
        }}>Delete</Btn>
        <Btn onClick={() => H().mutate((d) => rotateSelection(d, sel, -15))}>⟲ 15°</Btn>
        <Btn onClick={() => H().mutate((d) => rotateSelection(d, sel, 15))}>⟳ 15°</Btn>
        <Btn onClick={() => H().mutate((d) => rotateSelection(d, sel, 90))}>⟳ 90°</Btn>
        {sel.length === 1 && "locked" in {} ? null : null}
        <Btn active={locked} onClick={() => { for (const s of sel) if (s.kind !== "door" || true) upd(s, { locked: !locked }); }}>{locked ? "🔒 Unlock" : "🔓 Lock"}</Btn>
      </div>
    </Section>
  );
}

function RoomPanel({ room }: { room: Room }) {
  const plan = useHouseStore((s) => s.plan);
  const scene = useSceneStore();
  if (!plan) return null;
  const unit = plan.metadata.measurementUnit;
  const ref: EntityRef = { kind: "room", id: room.id };
  const b = bbox(room.polygon2D);
  const walls = plan.walls.filter((w) => w.roomId === room.id);
  const wallArea = walls.reduce((s, w) => s + wallLength(w) * w.height, 0);
  const isRect = room.polygon2D.length === 4;
  return (
    <>
      <Section title="Room">
        <Field label="Name"><input className="hc-input" value={room.name} maxLength={40} onChange={(e) => upd(ref, { name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} /></Field>
        <Field label="Type"><Select value={room.type} options={ROOM_TYPES.map((r) => ({ value: r.type, label: r.label }))} onChange={(v) => upd(ref, { type: v })} /></Field>
        <div className="mono grid grid-cols-2 gap-x-3 text-[11px] text-slate-400">
          <span>Area</span><span className="text-slate-200">{formatArea(room.area, unit)}</span>
          <span>Orientation</span><span className="text-slate-200">{room.orientation}</span>
          <span>Wall surface</span><span className="text-slate-200">{formatArea(wallArea, unit)}</span>
          <span>ID</span><span className="truncate text-slate-500">{room.id}</span>
        </div>
      </Section>
      <Section title="Dimensions & position">
        <Field label="Width"><LengthInput unit={unit} value={b.width} min={0.5} max={100} onCommit={(v) => H().mutate((d) => setRoomSize(d, room.id, v, undefined))} /></Field>
        <Field label="Length"><LengthInput unit={unit} value={b.height} min={0.5} max={100} onCommit={(v) => H().mutate((d) => setRoomSize(d, room.id, undefined, v))} /></Field>
        {!isRect && <p className="text-[10px] text-slate-500">Polygon room: width/length scale the bounding box. Drag corner handles in 2D for exact shape.</p>}
        <Field label="Position X"><LengthInput unit={unit} value={b.minX} onCommit={(v) => H().mutate((d) => translateSelection(d, [ref], v - b.minX, 0))} /></Field>
        <Field label="Position Y"><LengthInput unit={unit} value={b.minY} onCommit={(v) => H().mutate((d) => translateSelection(d, [ref], 0, v - b.minY))} /></Field>
        <Field label="Wall height"><LengthInput unit={unit} value={room.wallHeight} min={0.6} max={8} onCommit={(v) => upd(ref, { wallHeight: v })} /></Field>
        <div className="flex gap-1.5">
          <Btn className="flex-1" onClick={() => { const c = centroid(room.polygon2D); const f = plan.floors.find((x) => x.id === room.floorId); useEditorStore.getState().set({ view: "3d" }); scene.goCamera("room", [c.x, (f?.elevation ?? 0) + 1, c.y]); }}>Focus in 3D</Btn>
          <Btn className="flex-1" onClick={() => { useEditorStore.getState().set({ view: "walk" }); useSceneStore.getState().setWalk({ spawn: { x: centroid(room.polygon2D).x, y: centroid(room.polygon2D).y, floorId: room.floorId, nonce: Date.now() } }); }}>Walk here</Btn>
        </div>
      </Section>
      <Section title="Finishes">
        <Field label="Floor"><Select value={room.floorMaterialId} options={matOpts("floor")} onChange={(v) => upd(ref, { floorMaterialId: v })} /></Field>
        <Field label="Walls"><Select value={room.wallMaterialId} options={matOpts("wall")} onChange={(v) => upd(ref, { wallMaterialId: v, wallColor: undefined })} /></Field>
        <Field label="Wall colour">
          <div className="flex items-center gap-2">
            <ColorInput value={room.wallColor ?? "#ffffff"} onChange={(v) => upd(ref, { wallColor: v })} />
            {room.wallColor && <button className="text-[10px] text-slate-400 underline" onClick={() => upd(ref, { wallColor: undefined })}>reset</button>}
          </div>
        </Field>
        <Field label="Ceiling"><Select value={room.ceilingMaterialId} options={matOpts("ceiling")} onChange={(v) => upd(ref, { ceilingMaterialId: v })} /></Field>
        <Field label="Ceiling style"><Select value={room.ceilingStyle} options={[{ value: "flat", label: "Flat" }, { value: "false", label: "False ceiling (−0.18 m)" }]} onChange={(v) => upd(ref, { ceilingStyle: v })} /></Field>
        <div className="grid grid-cols-2 gap-1.5">
          <Toggle label="Skirting" checked={room.skirting} onChange={(v) => upd(ref, { skirting: v })} />
          <Toggle label="Wall panels" checked={room.wallPanels} onChange={(v) => upd(ref, { wallPanels: v })} />
          <Toggle label="Recessed lights" checked={room.recessedLights} onChange={(v) => upd(ref, { recessedLights: v })} />
          <Toggle label="Ceiling fan" checked={room.ceilingFan} onChange={(v) => upd(ref, { ceilingFan: v })} />
        </div>
      </Section>
      <Section title="Lighting">
        <Slider label="Intensity" min={0} max={1} step={0.05} value={room.lightIntensity} onChange={(v) => upd(ref, { lightIntensity: v })} format={(v) => `${Math.round(v * 100)}%`} />
        <Field label="Colour temp"><Select value={room.lightTemp} options={[{ value: "warm", label: "Warm" }, { value: "neutral", label: "Neutral" }, { value: "cool", label: "Cool" }]} onChange={(v) => upd(ref, { lightTemp: v })} /></Field>
      </Section>
    </>
  );
}

function StairPanel({ s }: { s: Staircase }) {
  const plan = useHouseStore((st) => st.plan);
  if (!plan) return null;
  const unit = plan.metadata.measurementUnit;
  const ref: EntityRef = { kind: "stair", id: s.id };
  const m = stairMetrics(s);
  const issues = validateStair(plan, s);
  const from = plan.floors.find((f) => f.id === s.floorId);
  const to = plan.floors.find((f) => f.id === s.toFloorId);
  return (
    <>
      <Section title="Staircase">
        <Field label="Type"><Select value={s.type} options={[{ value: "straight", label: "Straight" }, { value: "L", label: "L-shaped" }, { value: "U", label: "U-shaped" }, { value: "spiral", label: "Spiral" }]} onChange={(v) => upd(ref, { type: v, landingWidth: v === "U" ? Math.max(s.landingWidth, 2 * s.width + 0.1) : s.landingWidth })} /></Field>
        <Field label={s.type === "spiral" ? "Radius" : "Width"}><LengthInput unit={unit} value={s.width} min={0.5} max={5} onCommit={(v) => upd(ref, { width: v })} /></Field>
        <Field label="Risers"><NumInput value={s.steps} min={2} max={60} step={1} decimals={0} onCommit={(v) => upd(ref, { steps: Math.round(v) })} /></Field>
        <Field label="Total rise" hint="Driven by floor-to-floor height when connected"><LengthInput unit={unit} value={s.totalRise} min={0.3} max={10} disabled={!!to} onCommit={(v) => upd(ref, { totalRise: v })} /></Field>
        <Field label="Tread depth"><LengthInput unit={unit} value={s.treadDepth} min={0.15} max={0.6} onCommit={(v) => upd(ref, { treadDepth: v })} /></Field>
        {(s.type === "L" || s.type === "U") && (
          <>
            <Field label="Landing length"><LengthInput unit={unit} value={s.landingLength} min={0.5} max={5} onCommit={(v) => upd(ref, { landingLength: v })} /></Field>
            <Field label="Landing width"><LengthInput unit={unit} value={s.landingWidth} min={0.5} max={8} onCommit={(v) => upd(ref, { landingWidth: v })} /></Field>
          </>
        )}
        {s.type !== "straight" && <Field label="Turn"><Select value={s.turn} options={[{ value: "right", label: "Right / clockwise" }, { value: "left", label: "Left / counter-cw" }]} onChange={(v) => upd(ref, { turn: v })} /></Field>}
        <Btn onClick={() => upd(ref, { steps: m.recommendedRisers })}>Use recommended risers ({m.recommendedRisers})</Btn>
      </Section>
      <Section title="Calculated">
        <div className="mono grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
          <span>Riser height</span><span className="text-slate-200">{(m.riser * 1000).toFixed(0)} mm</span>
          <span>Treads</span><span className="text-slate-200">{m.treads}</span>
          <span>Total run</span><span className="text-slate-200">{formatLength(m.run, unit)}</span>
          <span>Slope</span><span className="text-slate-200">{m.slope.toFixed(1)}°</span>
          <span>From</span><span className="text-slate-200">{from?.name}</span>
          <span>To</span><span className="text-slate-200">{to?.name ?? "— not connected"}</span>
          <span>Start / end elev.</span><span className="text-slate-200">{from ? from.elevation.toFixed(2) : "–"} → {from ? (from.elevation + s.totalRise).toFixed(2) : "–"} m</span>
        </div>
        {issues.length === 0 ? <p className="text-[11px] text-emerald-300">No design warnings.</p> : issues.map((i) => <p key={i.id} className={`rounded px-2 py-1 text-[11px] ${i.severity === "info" ? "bg-slate-800 text-slate-300" : "bg-amber-500/10 text-amber-200"}`}>⚠ {i.message}</p>)}
        <p className="text-[10px] text-slate-500">Advisory design checks only — not certified structural or building-code approval.</p>
      </Section>
      <Section title="Position & style">
        <Field label="Position X"><LengthInput unit={unit} value={s.x} onCommit={(v) => upd(ref, { x: v })} /></Field>
        <Field label="Position Y"><LengthInput unit={unit} value={s.y} onCommit={(v) => upd(ref, { y: v })} /></Field>
        <Field label="Rotation"><NumInput value={s.rotation} step={15} suffix="°" onCommit={(v) => upd(ref, { rotation: ((v % 360) + 360) % 360 })} /></Field>
        <Field label="Construction"><Select value={s.style} options={[{ value: "solid", label: "Solid (concrete)" }, { value: "open", label: "Open risers" }]} onChange={(v) => upd(ref, { style: v })} /></Field>
        <Field label="Material"><Select value={s.materialId} options={[...matOpts("floor"), ...matOpts("exterior")].filter((o, i, a) => a.findIndex((x) => x.value === o.value) === i)} onChange={(v) => upd(ref, { materialId: v })} /></Field>
        <Field label="Railing"><Select value={s.railing} options={[{ value: "none", label: "None" }, { value: "metal", label: "Metal" }, { value: "glass", label: "Glass" }, { value: "wood", label: "Wood" }]} onChange={(v) => upd(ref, { railing: v })} /></Field>
        <Field label="Handrail height"><LengthInput unit={unit} value={s.handrailHeight} min={0.6} max={1.2} onCommit={(v) => upd(ref, { handrailHeight: v })} /></Field>
      </Section>
    </>
  );
}

function FloorPanel() {
  const plan = useHouseStore((s) => s.plan);
  const activeFloorId = useEditorStore((s) => s.activeFloorId);
  const issues = useMemo(() => (plan ? validatePlan(plan) : []), [plan]);
  if (!plan) return null;
  const unit = plan.metadata.measurementUnit;
  const f = plan.floors.find((x) => x.id === activeFloorId) ?? plan.floors[0];
  const stats = computeStats(plan);
  const fs = stats.floors.find((x) => x.floorId === f.id);
  const setF = (patch: Partial<typeof f>) => H().mutate((d) => { const t = d.floors.find((x) => x.id === f.id); if (t) Object.assign(t, patch); });
  return (
    <>
      <Section title="Floor">
        <Field label="Name"><input className="hc-input" value={f.name} maxLength={30} onChange={(e) => setF({ name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} /></Field>
        <Field label="Elevation" hint="Top of finished slab above ground"><LengthInput unit={unit} value={f.elevation} min={0} max={100} onCommit={(v) => H().mutate((d) => setFloorElevation(d, f.id, v))} /></Field>
        <Field label="Floor-to-floor" hint="Re-stacks the floors above"><LengthInput unit={unit} value={f.height} min={2} max={8} onCommit={(v) => H().mutate((d) => setFloorHeight(d, f.id, v))} /></Field>
        <Field label="Slab thickness"><LengthInput unit={unit} value={f.floorThickness} min={0.05} max={0.6} onCommit={(v) => setF({ floorThickness: v })} /></Field>
        <div className="grid grid-cols-2 gap-1.5">
          <Toggle label="Visible" checked={f.visible} onChange={(v) => setF({ visible: v })} />
          <Toggle label="Locked" checked={f.locked} onChange={(v) => setF({ locked: v })} />
        </div>
      </Section>
      <Section title="Measurements">
        <div className="mono grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
          <span>Plot area</span><span className="text-slate-200">{formatArea(stats.plotArea, unit)}</span>
          <span>Built-up area</span><span className="text-slate-200">{formatArea(stats.builtUpArea, unit)}</span>
          <span>Footprint</span><span className="text-slate-200">{formatArea(stats.footprintArea, unit)}</span>
          <span>{f.name} area</span><span className="text-slate-200">{formatArea(fs?.floorArea ?? 0, unit)}</span>
          <span>Wall length</span><span className="text-slate-200">{formatLength(fs?.wallLength ?? 0, unit)}</span>
          <span>Wall surface</span><span className="text-slate-200">{formatArea(fs?.wallSurfaceArea ?? 0, unit)}</span>
          <span>Building height</span><span className="text-slate-200">{formatLength(stats.buildingHeight, unit)}</span>
          <span>Rooms / doors / windows</span><span className="text-slate-200">{stats.roomCount} / {stats.doorCount} / {stats.windowCount}</span>
        </div>
      </Section>
      <Section title={`Design checks (${issues.length})`}>
        {issues.length === 0 && <p className="text-[11px] text-emerald-300">No problems detected.</p>}
        <div className="max-h-72 space-y-1 overflow-auto">
          {issues.map((i) => (
            <button key={i.id} onClick={() => { if (i.floorId) useEditorStore.getState().set({ activeFloorId: i.floorId }); if (i.entity) useEditorStore.getState().select([i.entity]); }}
              className={`block w-full rounded px-2 py-1 text-left text-[11px] ${i.severity === "error" ? "bg-red-500/10 text-red-200" : i.severity === "warning" ? "bg-amber-500/10 text-amber-200" : "bg-slate-800/70 text-slate-300"}`}>
              {i.severity === "error" ? "⛔" : i.severity === "warning" ? "⚠" : "ℹ"} {i.message}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-slate-500">Design validation is advisory; it is not structural engineering or legal approval.</p>
      </Section>
    </>
  );
}

export function PropertiesPanel() {
  const plan = useHouseStore((s) => s.plan);
  const selection = useEditorStore((s) => s.selection);
  if (!plan) return null;
  const unit = plan.metadata.measurementUnit;
  const one = selection.length === 1 ? selection[0] : null;
  let body: React.ReactNode = <FloorPanel />;

  if (selection.length > 1) {
    body = (
      <>
        <Section title={`${selection.length} items selected`}>
          <p className="text-xs text-slate-400">Drag any selected item to move them together. Use the actions below for the whole selection.</p>
        </Section>
        <Actions sel={selection} />
      </>
    );
  } else if (one) {
    const room = one.kind === "room" ? findRoom(plan, one.id) : undefined;
    const wall = one.kind === "wall" ? plan.walls.find((w) => w.id === one.id) : undefined;
    const door = one.kind === "door" ? plan.doors.find((w) => w.id === one.id) : undefined;
    const win = one.kind === "window" ? plan.windows.find((w) => w.id === one.id) : undefined;
    const col = one.kind === "column" ? plan.columns.find((w) => w.id === one.id) : undefined;
    const stair = one.kind === "stair" ? plan.staircases.find((w) => w.id === one.id) : undefined;
    const fur = one.kind === "furniture" ? plan.furnitureItems.find((w) => w.id === one.id) : undefined;
    if (room) body = (<><RoomPanel room={room} /><Actions sel={[one]} locked={room.locked} /></>);
    else if (wall) {
      const len = wallLength(wall);
      body = (
        <>
          <Section title={wall.roomId ? "Wall (room edge)" : "Wall"}>
            <Field label="Length"><LengthInput unit={unit} value={len} min={0.2} max={100} onCommit={(v) => H().mutate((d) => {
              const w = d.walls.find((x) => x.id === wall.id);
              if (!w) return;
              const L = wallLength(w) || 1;
              moveWallEndpoint(d, w.id, "end", { x: w.start.x + ((w.end.x - w.start.x) / L) * v, y: w.start.y + ((w.end.y - w.start.y) / L) * v });
            })} /></Field>
            <Field label="Thickness"><LengthInput unit={unit} value={wall.thickness} min={0.05} max={1} onCommit={(v) => upd(one, { thickness: v })} /></Field>
            <Field label="Height"><LengthInput unit={unit} value={wall.height} min={0.5} max={10} disabled={!!wall.roomId} onCommit={(v) => upd(one, { height: v })} /></Field>
            {!wall.roomId && <Field label="Material"><Select value={wall.materialId} options={matOpts("wall")} onChange={(v) => upd(one, { materialId: v })} /></Field>}
            {!wall.roomId && (
              <>
                <Field label="Start X"><LengthInput unit={unit} value={wall.start.x} onCommit={(v) => H().mutate((d) => moveWallEndpoint(d, wall.id, "start", { x: v, y: wall.start.y }))} /></Field>
                <Field label="Start Y"><LengthInput unit={unit} value={wall.start.y} onCommit={(v) => H().mutate((d) => moveWallEndpoint(d, wall.id, "start", { x: wall.start.x, y: v }))} /></Field>
                <Field label="End X"><LengthInput unit={unit} value={wall.end.x} onCommit={(v) => H().mutate((d) => moveWallEndpoint(d, wall.id, "end", { x: v, y: wall.end.y }))} /></Field>
                <Field label="End Y"><LengthInput unit={unit} value={wall.end.y} onCommit={(v) => H().mutate((d) => moveWallEndpoint(d, wall.id, "end", { x: wall.end.x, y: v }))} /></Field>
              </>
            )}
            {wall.roomId && <p className="text-[10px] text-slate-500">This wall is generated from its room; wall height and finish follow the room. Drag it to push/pull the room edge.</p>}
          </Section>
          <Actions sel={[one]} locked={wall.locked} />
        </>
      );
    } else if (door || win) {
      const o = (door ?? win)!;
      const w = plan.walls.find((x) => x.id === o.wallId);
      const wl = w ? wallLength(w) : 0;
      body = (
        <>
          <Section title={door ? "Door" : "Window"}>
            <Field label="Width"><LengthInput unit={unit} value={o.width} min={0.3} max={6} onCommit={(v) => upd(one, { width: v })} /></Field>
            <Field label="Height"><LengthInput unit={unit} value={o.height} min={0.3} max={4} onCommit={(v) => upd(one, { height: v })} /></Field>
            <Field label="Along wall" hint="Distance of centre from wall start"><LengthInput unit={unit} value={o.offset} min={0} max={wl} onCommit={(v) => upd(one, { offset: v })} /></Field>
            {win && <Field label="Sill height"><LengthInput unit={unit} value={win.sill} min={0} max={3} onCommit={(v) => upd(one, { sill: v })} /></Field>}
            {door && (
              <>
                <Field label="Type"><Select value={door.type} options={[{ value: "single", label: "Single swing" }, { value: "double", label: "Double swing" }, { value: "sliding", label: "Sliding" }]} onChange={(v) => upd(one, { type: v })} /></Field>
                <Field label="Hinge"><Select value={door.swing} options={[{ value: "left", label: "Left" }, { value: "right", label: "Right" }]} onChange={(v) => upd(one, { swing: v })} /></Field>
                <Slider label="Open angle (3D)" min={0} max={100} step={5} value={door.openAngle} onChange={(v) => upd(one, { openAngle: v })} format={(v) => `${v}°`} />
                <Field label="Colour"><ColorInput value={door.color} onChange={(v) => upd(one, { color: v })} /></Field>
              </>
            )}
            {win && (
              <>
                <Field label="Type"><Select value={win.type} options={[{ value: "sliding", label: "Sliding" }, { value: "casement", label: "Casement" }, { value: "fixed", label: "Fixed" }]} onChange={(v) => upd(one, { type: v })} /></Field>
                <Slider label="Glass opacity" min={0.05} max={0.9} step={0.05} value={win.glassOpacity} onChange={(v) => upd(one, { glassOpacity: v })} format={(v) => `${Math.round(v * 100)}%`} />
                <Field label="Frame colour"><ColorInput value={win.frameColor} onChange={(v) => upd(one, { frameColor: v })} /></Field>
              </>
            )}
            <p className="text-[10px] text-slate-500">Openings are cut into the 3D wall geometry. Drag along a wall in 2D to reposition.</p>
          </Section>
          <Actions sel={[one]} locked={o.locked} />
        </>
      );
    } else if (col) {
      body = (
        <>
          <Section title="Column">
            <Field label="Size"><LengthInput unit={unit} value={col.size} min={0.1} max={2} onCommit={(v) => upd(one, { size: v })} /></Field>
            <Field label="Shape"><Select value={col.shape} options={[{ value: "square", label: "Square" }, { value: "round", label: "Round" }]} onChange={(v) => upd(one, { shape: v })} /></Field>
            <Field label="Position X"><LengthInput unit={unit} value={col.x} onCommit={(v) => upd(one, { x: v })} /></Field>
            <Field label="Position Y"><LengthInput unit={unit} value={col.y} onCommit={(v) => upd(one, { y: v })} /></Field>
            <Field label="Material"><Select value={col.materialId} options={matOpts("exterior")} onChange={(v) => upd(one, { materialId: v })} /></Field>
          </Section>
          <Actions sel={[one]} locked={col.locked} />
        </>
      );
    } else if (stair) body = (<><StairPanel s={stair} /><Actions sel={[one]} locked={stair.locked} /></>);
    else if (fur) {
      const def = FURNITURE_BY_TYPE.get(fur.type);
      body = (
        <>
          <Section title={def?.name ?? "Furniture"}>
            <Field label="Name"><input className="hc-input" value={fur.name} maxLength={40} onChange={(e) => upd(one, { name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} /></Field>
            <Field label="Width"><LengthInput unit={unit} value={fur.width} min={0.05} max={10} onCommit={(v) => upd(one, { width: v })} /></Field>
            <Field label="Depth"><LengthInput unit={unit} value={fur.depth} min={0.05} max={10} onCommit={(v) => upd(one, { depth: v })} /></Field>
            <Field label="Height"><LengthInput unit={unit} value={fur.height} min={0.02} max={5} onCommit={(v) => upd(one, { height: v })} /></Field>
            <Field label="Scale %" hint="Uniformly scales width, depth and height"><NumInput key={`${fur.width}-${fur.height}`} value={100} step={5} min={10} max={500} decimals={0} suffix="%" onCommit={(v) => H().mutate((d) => { const t = d.furnitureItems.find((x) => x.id === fur.id); if (t) { t.width *= v / 100; t.depth *= v / 100; t.height *= v / 100; } })} /></Field>
            <Field label="Position X"><LengthInput unit={unit} value={fur.x} onCommit={(v) => upd(one, { x: v })} /></Field>
            <Field label="Position Y"><LengthInput unit={unit} value={fur.y} onCommit={(v) => upd(one, { y: v })} /></Field>
            <Field label="Elevation"><LengthInput unit={unit} value={fur.elevation} min={0} max={5} onCommit={(v) => upd(one, { elevation: v })} /></Field>
            <Field label="Rotation"><NumInput value={fur.rotation} step={15} suffix="°" onCommit={(v) => upd(one, { rotation: ((v % 360) + 360) % 360 })} /></Field>
            <Field label="Colour"><ColorInput value={fur.color} onChange={(v) => upd(one, { color: v })} /></Field>
            <Field label="Material"><Select value={fur.materialId ?? ""} options={[{ value: "", label: "Painted (colour)" }, ...[...matOpts("floor"), ...matOpts("wall")].filter((o, i, a) => a.findIndex((x) => x.value === o.value) === i)]} onChange={(v) => upd(one, { materialId: v || undefined })} /></Field>
            <Toggle label="Visible" checked={fur.visible} onChange={(v) => upd(one, { visible: v })} />
            {def && <Btn onClick={() => upd(one, { width: def.width, depth: def.depth, height: def.height })}>Reset to default size</Btn>}
          </Section>
          <Actions sel={[one]} locked={fur.locked} />
        </>
      );
    }
  }

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-[var(--line)] bg-[var(--panel)]">
      <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{selection.length === 0 ? "Floor & project" : selection.length === 1 ? `Inspector · ${selection[0].kind}` : "Inspector"}</h2>
        {selection.length > 0 && <button className="text-[11px] text-slate-500 hover:text-slate-300" onClick={() => useEditorStore.getState().clearSelection()}>clear</button>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
    </aside>
  );
}
