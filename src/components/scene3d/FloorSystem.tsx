"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import type { HousePlan, Room } from "@/types/house";
import { buildCeilingGeometry, buildSlabGeometry, type OpeningCut } from "@/features/geometry-engine/wallGeometry";
import { getMaterial, getPlainMaterial } from "@/features/materials/textures";
import { bbox, centroid, dist, pointInPolygon, signedArea } from "@/lib/geometry/polygon";
import { formatLength } from "@/lib/utilities/units";
import { pickHandler, type ModelOptions } from "./modelTypes";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const LIGHT_COLORS = { warm: "#ffd9a8", neutral: "#fff6ea", cool: "#d3e6ff" } as const;

export const FloorMesh = memo(function FloorMesh({ plan, room, thickness, texSize, shadows, onPick }: { plan: HousePlan; room: Room; thickness: number; texSize: number; shadows: boolean; onPick?: (e: ThreeEvent<MouseEvent>) => void }) {
  // rebuild only when this room or a stair arriving on this floor changes
  const stairKey = plan.staircases.map((s) => `${s.toFloorId}${s.x}${s.y}${s.rotation}${s.type}${s.width}${s.steps}${s.treadDepth}`).join("|");
  const geo = useMemo(() => buildSlabGeometry(plan, room, thickness), [room.polygon2D, room.floorId, thickness, stairKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geo.dispose(), [geo]);
  const mat = getMaterial(room.floorMaterialId, undefined, texSize);
  return <mesh geometry={geo} material={mat} receiveShadow={shadows} onClick={onPick} />;
});

export const CeilingMesh = memo(function CeilingMesh({ plan, room, texSize }: { plan: HousePlan; room: Room; texSize: number }) {
  const stairKey = plan.staircases.map((s) => `${s.floorId}${s.x}${s.y}${s.rotation}${s.type}${s.width}${s.steps}${s.treadDepth}`).join("|");
  const geo = useMemo(() => buildCeilingGeometry(plan, room), [room.polygon2D, stairKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geo.dispose(), [geo]);
  const drop = room.ceilingStyle === "false" ? 0.18 : 0;
  const mat = room.ceilingStyle === "false" ? getPlainMaterial("#fbfaf7", 0.9) : getMaterial(room.ceilingMaterialId, undefined, texSize);
  return <mesh geometry={geo} material={mat} position={[0, room.wallHeight - drop - 0.005, 0]} />;
});

function Fan({ x, y, h, spin }: { x: number; y: number; h: number; spin: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (spin && ref.current) ref.current.rotation.y += dt * 4;
  });
  const m = getPlainMaterial("#7a5a3c", 0.7);
  const metal = getPlainMaterial("#b8bec4", 0.3, 0.8);
  return (
    <group position={[x, h, y]}>
      <mesh geometry={CYL} material={metal} position={[0, -0.12, 0]} scale={[0.03, 0.24, 0.03]} />
      <group ref={ref} position={[0, -0.26, 0]}>
        <mesh geometry={CYL} material={metal} scale={[0.14, 0.08, 0.14]} />
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} geometry={BOX} material={m} position={[Math.cos((i * Math.PI) / 2) * 0.42, 0, Math.sin((i * Math.PI) / 2) * 0.42]} rotation={[0, -(i * Math.PI) / 2, 0]} scale={[0.6, 0.015, 0.13]} />
        ))}
      </group>
    </group>
  );
}

/** Recessed ceiling lights as one InstancedMesh per room. */
function RecessedLights({ room, on }: { room: Room; on: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const pts = useMemo(() => {
    const b = bbox(room.polygon2D);
    const step = 1.5;
    const nx = Math.max(1, Math.floor(b.width / step));
    const ny = Math.max(1, Math.floor(b.height / step));
    const out: [number, number][] = [];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const x = b.minX + ((i + 0.5) * b.width) / nx;
        const y = b.minY + ((j + 0.5) * b.height) / ny;
        if (pointInPolygon({ x, y }, room.polygon2D)) out.push([x, y]);
      }
    return out.slice(0, 24);
  }, [room.polygon2D]);
  useLayoutEffect(() => {
    const im = ref.current;
    if (!im) return;
    const m = new THREE.Matrix4();
    const drop = room.ceilingStyle === "false" ? 0.18 : 0;
    pts.forEach((p, i) => {
      m.compose(new THREE.Vector3(p[0], room.wallHeight - drop - 0.012, p[1]), new THREE.Quaternion(), new THREE.Vector3(0.14, 0.02, 0.14));
      im.setMatrixAt(i, m);
    });
    im.count = pts.length;
    im.instanceMatrix.needsUpdate = true;
  }, [pts, room.wallHeight, room.ceilingStyle]);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: new THREE.Color(LIGHT_COLORS[room.lightTemp]), emissiveIntensity: on ? 1.6 * room.lightIntensity : 0 }),
    [room.lightTemp, room.lightIntensity, on],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  if (!pts.length) return null;
  return <instancedMesh ref={ref} args={[CYL, mat, pts.length]} frustumCulled={false} />;
}

/** Skirting boards and wall panels follow room edges and stop at door openings. */
function Trim({ room, cuts, height, thickness, material }: { room: Room; cuts: Map<string, OpeningCut[]>; height: number; thickness: number; material: THREE.Material }) {
  const segs = useMemo(() => {
    const out: { x: number; y: number; len: number; ang: number; nx: number; ny: number }[] = [];
    const sa = signedArea(room.polygon2D);
    const n = room.polygon2D.length;
    for (let i = 0; i < n; i++) {
      const a = room.polygon2D[i];
      const b = room.polygon2D[(i + 1) % n];
      const L = dist(a, b);
      if (L < 0.1) continue;
      const ux = (b.x - a.x) / L;
      const uy = (b.y - a.y) / L;
      const nx = sa > 0 ? -uy : uy;
      const ny = sa > 0 ? ux : -ux;
      const doorCuts = (cuts.get(`${room.id}_w${i}`) ?? [])
        .filter((c) => c.kind === "door" || (height > 0.5 && c.bottom < height))
        .sort((p, q) => p.offset - q.offset);
      let cursor = 0.1;
      const push = (s: number, e: number) => {
        if (e - s < 0.05) return;
        const mid = (s + e) / 2;
        out.push({ x: a.x + ux * mid, y: a.y + uy * mid, len: e - s, ang: Math.atan2(uy, ux), nx, ny });
      };
      for (const c of doorCuts) {
        push(cursor, c.offset - c.width / 2);
        cursor = Math.max(cursor, c.offset + c.width / 2);
      }
      push(cursor, L - 0.1);
    }
    return out;
  }, [room.polygon2D, room.id, cuts, height]);
  return (
    <group>
      {segs.map((s, i) => (
        <mesh key={i} geometry={BOX} material={material} position={[s.x + s.nx * (0.1 + thickness / 2), height / 2, s.y + s.ny * (0.1 + thickness / 2)]} rotation={[0, -s.ang, 0]} scale={[s.len, height, thickness]} />
      ))}
    </group>
  );
}

export function RoomDecor({ plan, room, opts, cuts, active }: { plan: HousePlan; room: Room; opts: ModelOptions; cuts: Map<string, OpeningCut[]>; active: boolean }) {
  const skirt = useMemo(() => getPlainMaterial("#f4f1ea", 0.5), []);
  const panel = getMaterial("wall-panel-wood", undefined, opts.texSize);
  const c = centroid(room.polygon2D);
  const isBalcony = room.type === "balcony";
  return (
    <group>
      {room.skirting && !isBalcony && <Trim room={room} cuts={cuts} height={0.1} thickness={0.018} material={skirt} />}
      {room.wallPanels && !isBalcony && <Trim room={room} cuts={cuts} height={1.0} thickness={0.025} material={panel} />}
      {opts.showCeilings && !isBalcony && (
        <>
          <CeilingMesh plan={plan} room={room} texSize={opts.texSize} />
          {room.recessedLights && <RecessedLights room={room} on={opts.showLights} />}
          {room.ceilingFan && <Fan x={c.x} y={c.y} h={room.wallHeight - (room.ceilingStyle === "false" ? 0.18 : 0)} spin={opts.showLights && active} />}
        </>
      )}
    </group>
  );
}

export function RoomLabels({ rooms, opts, unit }: { rooms: Room[]; opts: ModelOptions; unit: "ft" | "m" }) {
  if (!opts.showLabels && !opts.showMeasurements) return null;
  return (
    <group>
      {rooms.map((r) => {
        const c = centroid(r.polygon2D);
        return (
          <group key={r.id}>
            {opts.showLabels && (
              <Html position={[c.x, 0.05, c.y]} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
                <div className="whitespace-nowrap rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-cyan-100 backdrop-blur-sm">
                  {r.name}
                  <span className="mono ml-1 text-slate-300">{formatLength(r.dimensions.width, unit)}×{formatLength(r.dimensions.length, unit)}</span>
                </div>
              </Html>
            )}
            {opts.showMeasurements &&
              r.polygon2D.map((p, i) => {
                const q = r.polygon2D[(i + 1) % r.polygon2D.length];
                return (
                  <Html key={i} position={[(p.x + q.x) / 2, 0.08, (p.y + q.y) / 2]} center zIndexRange={[8, 0]} style={{ pointerEvents: "none" }}>
                    <div className="mono rounded bg-amber-400/90 px-1 text-[9px] font-semibold text-slate-900">{formatLength(dist(p, q), unit)}</div>
                  </Html>
                );
              })}
          </group>
        );
      })}
    </group>
  );
}

export function RoomPointLights({ rooms, opts }: { rooms: Room[]; opts: ModelOptions }) {
  if (!opts.showLights || opts.lightsLimit <= 0) return null;
  const list = [...rooms].filter((r) => r.type !== "balcony").sort((a, b) => b.area - a.area).slice(0, opts.lightsLimit);
  return (
    <group>
      {list.map((r) => {
        const c = centroid(r.polygon2D);
        return <pointLight key={r.id} position={[c.x, r.wallHeight - 0.35, c.y]} intensity={r.lightIntensity * 16} color={LIGHT_COLORS[r.lightTemp]} distance={9} decay={2} />;
      })}
    </group>
  );
}

export function FloorSystem({ plan, rooms, thickness, opts, active }: { plan: HousePlan; rooms: Room[]; thickness: number; opts: ModelOptions; active: boolean }) {
  void active;
  return (
    <group>
      {rooms.map((r) => (
        <FloorMesh key={r.id} plan={plan} room={r} thickness={thickness} texSize={opts.texSize} shadows={opts.shadows} onPick={opts.onSelect ? pickHandler(opts.onSelect, { kind: "room", id: r.id }) : undefined} />
      ))}
    </group>
  );
}
