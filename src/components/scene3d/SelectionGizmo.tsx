"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { TransformControls } from "@react-three/drei";
import type { EntityRef, HousePlan } from "@/types/house";
import { useHouseStore } from "@/store/houseStore";
import { useSceneStore } from "@/store/sceneStore";
import { rotateSelection, translateSelection, findRoom, wallLength } from "@/features/building-system/operations";
import { stairFootprint } from "@/features/staircase/stairs";
import { centroid } from "@/lib/geometry/polygon";
import { deg2rad } from "@/lib/utilities/units";

const lineMat = new THREE.LineBasicMaterial({ color: "#00d2ff", depthTest: false, transparent: true, opacity: 0.95 });
const edgeCache = new Map<string, THREE.EdgesGeometry>();
function boxEdges(w: number, h: number, d: number) {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  let g = edgeCache.get(key);
  if (!g) {
    g = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d));
    edgeCache.set(key, g);
    if (edgeCache.size > 200) {
      const first = edgeCache.keys().next().value;
      if (first) edgeCache.delete(first);
    }
  }
  return g;
}

function Box({ w, h, d, pos, rotY = 0 }: { w: number; h: number; d: number; pos: [number, number, number]; rotY?: number }) {
  return <lineSegments geometry={boxEdges(w, h, d)} material={lineMat} position={pos} rotation={[0, rotY, 0]} renderOrder={999} />;
}

/** Cyan selection outlines for selected entities of one floor (rendered inside the floor group). */
export function SelectionOutlines({ plan, floorId, selected }: { plan: HousePlan; floorId: string; selected: Set<string> }) {
  if (selected.size === 0) return null;
  const out: React.ReactNode[] = [];
  const floor = plan.floors.find((f) => f.id === floorId);
  if (floor)
    for (const r of floor.rooms) {
      if (!selected.has(r.id)) continue;
      const pts = r.polygon2D.map((p) => new THREE.Vector3(p.x, 0.04, p.y));
      const top = r.polygon2D.map((p) => new THREE.Vector3(p.x, r.wallHeight, p.y));
      out.push(<RoomLoop key={r.id} pts={pts} top={top} />);
    }
  for (const w of plan.walls) {
    if (w.floorId !== floorId || !selected.has(w.id)) continue;
    const L = wallLength(w);
    const ang = -Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x);
    const mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
    out.push(<Box key={w.id} w={L + w.thickness} h={w.height} d={w.thickness + 0.04} pos={[mid.x, w.height / 2, mid.y]} rotY={ang} />);
  }
  const wallById = new Map(plan.walls.map((w) => [w.id, w]));
  for (const o of [...plan.doors, ...plan.windows]) {
    if (o.floorId !== floorId || !selected.has(o.id)) continue;
    const w = wallById.get(o.wallId);
    if (!w) continue;
    const L = wallLength(w) || 1;
    const ux = (w.end.x - w.start.x) / L;
    const uy = (w.end.y - w.start.y) / L;
    const sill = "sill" in o ? o.sill : 0;
    out.push(<Box key={o.id} w={o.width + 0.06} h={o.height + 0.06} d={w.thickness + 0.1} pos={[w.start.x + ux * o.offset, sill + o.height / 2, w.start.y + uy * o.offset]} rotY={-Math.atan2(uy, ux)} />);
  }
  for (const f of plan.furnitureItems) {
    if (f.floorId !== floorId || !selected.has(f.id)) continue;
    out.push(<Box key={f.id} w={f.width + 0.04} h={f.height + 0.04} d={f.depth + 0.04} pos={[f.x, f.elevation + f.height / 2, f.y]} rotY={-deg2rad(f.rotation)} />);
  }
  for (const c of plan.columns) {
    if (c.floorId !== floorId || !selected.has(c.id)) continue;
    out.push(<Box key={c.id} w={c.size + 0.04} h={floor ? 2.8 : 2.8} d={c.size + 0.04} pos={[c.x, 1.4, c.y]} />);
  }
  for (const s of plan.staircases) {
    if (s.floorId !== floorId || !selected.has(s.id)) continue;
    const fp = stairFootprint(s);
    if (fp.length !== 4) continue;
    const pts = fp.map((p) => new THREE.Vector3(p.x, 0.05, p.y));
    const top = fp.map((p) => new THREE.Vector3(p.x, s.totalRise + s.handrailHeight, p.y));
    out.push(<RoomLoop key={s.id} pts={pts} top={top} />);
  }
  return <group>{out}</group>;
}

function RoomLoop({ pts, top }: { pts: THREE.Vector3[]; top: THREE.Vector3[] }) {
  const g1 = useMemo(() => new THREE.BufferGeometry().setFromPoints(pts), [pts]);
  const g2 = useMemo(() => new THREE.BufferGeometry().setFromPoints(top), [top]);
  return (
    <group>
      <lineLoop geometry={g1} material={lineMat} renderOrder={999} />
      <lineLoop geometry={g2} material={lineMat} renderOrder={999} />
    </group>
  );
}

function anchorFor(plan: HousePlan, sel: EntityRef[]) {
  let x = 0;
  let z = 0;
  let y = 0;
  let n = 0;
  let rot = 0;
  for (const s of sel) {
    if (s.kind === "room") {
      const r = findRoom(plan, s.id);
      if (!r) continue;
      const c = centroid(r.polygon2D);
      const f = plan.floors.find((fl) => fl.id === r.floorId);
      x += c.x;
      z += c.y;
      y += (f?.elevation ?? 0) + 0.05;
      n++;
    } else if (s.kind === "furniture") {
      const f = plan.furnitureItems.find((i) => i.id === s.id);
      if (!f) continue;
      const fl = plan.floors.find((fl2) => fl2.id === f.floorId);
      x += f.x;
      z += f.y;
      y += (fl?.elevation ?? 0) + f.elevation + f.height / 2;
      rot = -deg2rad(f.rotation);
      n++;
    } else if (s.kind === "stair") {
      const st = plan.staircases.find((i) => i.id === s.id);
      if (!st) continue;
      const fl = plan.floors.find((fl2) => fl2.id === st.floorId);
      x += st.x;
      z += st.y;
      y += (fl?.elevation ?? 0) + 0.1;
      rot = -deg2rad(st.rotation);
      n++;
    } else if (s.kind === "column") {
      const c = plan.columns.find((i) => i.id === s.id);
      if (!c) continue;
      const fl = plan.floors.find((fl2) => fl2.id === c.floorId);
      x += c.x;
      z += c.y;
      y += (fl?.elevation ?? 0) + 1.4;
      n++;
    }
  }
  return n ? { x: x / n, y: y / n, z: z / n, rot, n } : null;
}

/** Drei TransformControls bound to a proxy at the selection centre; edits flow back into the canonical plan. */
export function SelectionGizmo({ selection }: { selection: EntityRef[] }) {
  const plan = useHouseStore((s) => s.plan);
  const mode = useSceneStore((s) => s.gizmoMode);
  const exploded = useSceneStore((s) => s.exploded);
  const enabled = useSceneStore((s) => s.gizmoEnabled);
  const proxy = useRef<THREE.Group>(null);
  const last = useRef({ x: 0, y: 0, z: 0, rot: 0 });
  const movable = selection.filter((s) => ["room", "furniture", "stair", "column"].includes(s.kind));
  const a = plan && movable.length ? anchorFor(plan, movable) : null;
  if (!plan || !a || exploded || !enabled) return null;
  const onlyFurniture = movable.every((s) => s.kind === "furniture");
  last.current = { x: a.x, y: a.y, z: a.z, rot: a.rot };
  return (
    <>
      <group ref={proxy} position={[a.x, a.y, a.z]} rotation={[0, a.rot, 0]} />
      <TransformControls
        object={proxy as React.RefObject<THREE.Object3D>}
        mode={mode}
        space={mode === "translate" ? "world" : "local"}
        size={0.8}
        showX={mode === "translate"}
        showY={mode === "rotate" || (mode === "translate" && onlyFurniture && movable.length === 1)}
        showZ={mode === "translate"}
        onMouseDown={() => useHouseStore.getState().checkpoint()}
        onObjectChange={() => {
          const g = proxy.current;
          if (!g) return;
          const l = last.current;
          if (mode === "translate") {
            const dx = g.position.x - l.x;
            const dz = g.position.z - l.z;
            const dy = onlyFurniture ? g.position.y - l.y : 0;
            if (Math.abs(dx) + Math.abs(dz) + Math.abs(dy) < 1e-5) return;
            useHouseStore.getState().mutate((d) => translateSelection(d, movable, dx, dz, dy), { skipHistory: true });
          } else {
            const dr = g.rotation.y - l.rot;
            const deg = (-dr * 180) / Math.PI;
            if (Math.abs(deg) < 0.01) return;
            useHouseStore.getState().mutate((d) => rotateSelection(d, movable, deg), { skipHistory: true });
          }
          last.current = { x: g.position.x, y: g.position.y, z: g.position.z, rot: g.rotation.y };
        }}
      />
    </>
  );
}
