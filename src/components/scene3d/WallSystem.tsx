"use client";

import { memo, useEffect, useMemo } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { Column, Door, ExteriorConfiguration, HousePlan, Wall, WindowItem } from "@/types/house";
import { buildOpeningIndex, buildWallGeometry, wallFaces, wallTransform, type OpeningCut } from "@/features/geometry-engine/wallGeometry";
import { getMaterial, getPlainMaterial } from "@/features/materials/textures";
import { dist } from "@/lib/geometry/polygon";
import { deg2rad } from "@/lib/utilities/units";
import { pickHandler, type ModelOptions } from "./modelTypes";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
const WALL_TOP = getPlainMaterial("#e7e5e0", 0.9);

export function useOpeningIndex(plan: HousePlan) {
  return useMemo(() => buildOpeningIndex(plan), [plan.walls, plan.doors, plan.windows]); // eslint-disable-line react-hooks/exhaustive-deps
}

const cutsKey = (c: OpeningCut[]) => c.map((x) => `${x.kind}${x.offset.toFixed(3)}:${x.width.toFixed(3)}:${x.bottom.toFixed(3)}:${x.top.toFixed(3)}`).join("|");

interface WallMeshProps {
  wall: Wall;
  cuts: OpeningCut[];
  back: THREE.Material;
  front: THREE.Material;
  shadows: boolean;
  onPick?: (e: ThreeEvent<MouseEvent>) => void;
}

export const WallMesh = memo(function WallMesh({ wall, cuts, back, front, shadows, onPick }: WallMeshProps) {
  const key = cutsKey(cuts);
  const geo = useMemo(() => buildWallGeometry(wall, cuts), [wall, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geo.dispose(), [geo]);
  const t = wallTransform(wall, 0);
  return <mesh geometry={geo} material={[back, WALL_TOP, front]} position={t.position} rotation={[0, t.rotationY, 0]} castShadow={shadows} receiveShadow={shadows} onClick={onPick} />;
});

function RailingSegment({ wall, type }: { wall: Wall; type: ExteriorConfiguration["balconyRailing"] }) {
  const L = dist(wall.start, wall.end);
  const t = wallTransform(wall, 0);
  const h = 1.0;
  const metal = getPlainMaterial("#3b4350", 0.4, 0.8);
  const wood = getPlainMaterial("#8a5a35", 0.7);
  const glass = getPlainMaterial("#bfe3f2", 0.05, 0.1, 0.3);
  const rail = type === "wood" ? wood : metal;
  const posts = Math.max(2, Math.round(L / 0.9) + 1);
  return (
    <group position={t.position} rotation={[0, t.rotationY, 0]}>
      <mesh geometry={BOX} material={rail} position={[L / 2, h, 0]} scale={[L + 0.05, 0.05, 0.06]} />
      <mesh geometry={BOX} material={rail} position={[L / 2, 0.08, 0]} scale={[L, 0.04, 0.05]} />
      {Array.from({ length: posts }, (_, i) => (
        <mesh key={i} geometry={BOX} material={rail} position={[(i * L) / (posts - 1), h / 2, 0]} scale={[0.04, h, 0.04]} />
      ))}
      {type === "glass" && <mesh geometry={BOX} material={glass} position={[L / 2, h / 2, 0]} scale={[L, h - 0.1, 0.015]} />}
      {type !== "glass" &&
        Array.from({ length: Math.max(1, Math.round(L / 0.12)) }, (_, i) => {
          const n = Math.max(1, Math.round(L / 0.12));
          return <mesh key={`b${i}`} geometry={BOX} material={rail} position={[((i + 0.5) * L) / n, h / 2, 0]} scale={[0.015, h - 0.1, 0.015]} />;
        })}
    </group>
  );
}

export function WallSystem({ plan, walls, opts, openingIndex, floorIndexBase }: { plan: HousePlan; walls: Wall[]; opts: ModelOptions; openingIndex: Map<string, OpeningCut[]>; floorIndexBase?: number }) {
  void floorIndexBase;
  const ext = plan.exterior;
  const items = useMemo(() => {
    return walls
      .filter((w) => w.visible)
      .map((w) => {
        const faces = wallFaces(plan, w);
        const room = w.roomId ? plan.floors.flatMap((f) => f.rooms).find((r) => r.id === w.roomId) : undefined;
        let balcony: "skip" | "rail" | null = null;
        if (room?.type === "balcony") {
          const shared = (faces.front && faces.front.id !== room.id) || (faces.back && faces.back.id !== room.id);
          balcony = shared ? "skip" : ext.balconyRailing === "none" ? null : "rail";
        }
        const spec = (r: typeof faces.front, other: typeof faces.front) =>
          r ? { id: r.wallMaterialId, tint: r.wallColor } : other ? { id: ext.wallMaterialId, tint: ext.wallColor } : { id: w.materialId, tint: undefined };
        return { w, balcony, back: spec(faces.back, faces.front), front: spec(faces.front, faces.back) };
      });
  }, [plan, walls, ext.wallMaterialId, ext.wallColor, ext.balconyRailing]);

  return (
    <group>
      {items.map(({ w, balcony, back, front }) => {
        if (balcony === "skip") return null;
        if (balcony === "rail") return <RailingSegment key={w.id} wall={w} type={ext.balconyRailing} />;
        return (
          <WallMesh
            key={w.id}
            wall={w}
            cuts={openingIndex.get(w.id) ?? EMPTY}
            back={getMaterial(back.id, back.tint, opts.texSize)}
            front={getMaterial(front.id, front.tint, opts.texSize)}
            shadows={opts.shadows}
            onPick={opts.onSelect ? pickHandler(opts.onSelect, { kind: "wall", id: w.id }) : undefined}
          />
        );
      })}
    </group>
  );
}
const EMPTY: OpeningCut[] = [];

/* ----------------------------------------------------------------- doors & windows */

export const DoorMesh = memo(function DoorMesh({ door, wall, onPick }: { door: Door; wall: Wall; onPick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const t = wallTransform(wall, 0);
  const th = wall.thickness;
  const ft = door.frameThickness;
  const H = Math.min(door.height, wall.height - 0.05);
  const frame = getPlainMaterial("#d8d3ca", 0.6);
  const leafMat = getPlainMaterial(door.color, 0.6);
  const handle = getPlainMaterial("#c9ced3", 0.3, 0.9);
  const x0 = door.offset - door.width / 2;
  const x1 = door.offset + door.width / 2;
  const open = deg2rad(door.openAngle);
  const leafW = door.type === "double" ? (door.width - 2 * ft) / 2 : door.width - 2 * ft;
  const leaves: { hinge: number; dir: 1 | -1; w: number }[] = [];
  if (door.type === "double") {
    leaves.push({ hinge: x0 + ft, dir: 1, w: leafW }, { hinge: x1 - ft, dir: -1, w: leafW });
  } else if (door.swing === "left") leaves.push({ hinge: x0 + ft, dir: 1, w: leafW });
  else leaves.push({ hinge: x1 - ft, dir: -1, w: leafW });
  return (
    <group position={t.position} rotation={[0, t.rotationY, 0]} onClick={onPick}>
      <mesh geometry={BOX} material={frame} position={[x0 + ft / 2, H / 2, 0]} scale={[ft, H, th + 0.02]} castShadow />
      <mesh geometry={BOX} material={frame} position={[x1 - ft / 2, H / 2, 0]} scale={[ft, H, th + 0.02]} castShadow />
      <mesh geometry={BOX} material={frame} position={[door.offset, H - ft / 2, 0]} scale={[door.width, ft, th + 0.02]} castShadow />
      {door.type === "sliding"
        ? [0, 1].map((i) => {
            const pw = (door.width - 2 * ft) / 2 + 0.03;
            const slide = (door.openAngle / 100) * (door.width - 2 * ft) * 0.48 * (i === 0 ? -1 : 0);
            const cx = door.offset - (door.width - 2 * ft) / 4 + i * (door.width - 2 * ft) / 2 + slide;
            return (
              <group key={i} position={[cx, 0, i === 0 ? 0.03 : -0.03]}>
                <mesh geometry={BOX} material={getPlainMaterial("#bfe3f2", 0.05, 0.1, 0.35)} position={[0, (H - ft) / 2, 0]} scale={[pw, H - ft, 0.015]} />
                <mesh geometry={BOX} material={getPlainMaterial("#2b2f36", 0.4, 0.6)} position={[0, (H - ft) / 2, 0]} scale={[pw, 0.04, 0.03]} />
                <mesh geometry={BOX} material={getPlainMaterial("#2b2f36", 0.4, 0.6)} position={[0, H - ft - 0.02, 0]} scale={[pw, 0.04, 0.03]} />
              </group>
            );
          })
        : leaves.map((lf, i) => (
            <group key={i} position={[lf.hinge, 0, 0]} rotation={[0, door.swing === "left" || (door.type === "double" && lf.dir === 1) ? -open : open, 0]}>
              <mesh geometry={BOX} material={leafMat} position={[(lf.dir * lf.w) / 2, (H - ft) / 2, 0]} scale={[lf.w, H - ft, 0.04]} castShadow />
              <mesh geometry={BOX} material={handle} position={[lf.dir * (lf.w - 0.08), H * 0.45, 0.04]} scale={[0.12, 0.025, 0.03]} />
            </group>
          ))}
    </group>
  );
});

export const WindowMesh = memo(function WindowMesh({ win, wall, onPick }: { win: WindowItem; wall: Wall; onPick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const t = wallTransform(wall, 0);
  const th = wall.thickness;
  const ft = win.frameThickness;
  const frame = getPlainMaterial(win.frameColor, 0.5);
  const glass = getPlainMaterial("#aee3ff", 0.04, 0.2, Math.max(0.08, Math.min(0.9, win.glassOpacity)));
  const x0 = win.offset - win.width / 2;
  const y0 = win.sill;
  const top = Math.min(win.sill + win.height, wall.height - 0.05);
  const hh = top - y0;
  const cy = y0 + hh / 2;
  return (
    <group position={t.position} rotation={[0, t.rotationY, 0]} onClick={onPick}>
      <mesh geometry={BOX} material={frame} position={[x0 + ft / 2, cy, 0]} scale={[ft, hh, th * 0.75]} />
      <mesh geometry={BOX} material={frame} position={[x0 + win.width - ft / 2, cy, 0]} scale={[ft, hh, th * 0.75]} />
      <mesh geometry={BOX} material={frame} position={[win.offset, y0 + ft / 2, 0]} scale={[win.width, ft, th * 0.75]} />
      <mesh geometry={BOX} material={frame} position={[win.offset, top - ft / 2, 0]} scale={[win.width, ft, th * 0.75]} />
      {win.type === "sliding" ? (
        <>
          <mesh geometry={BOX} material={glass} position={[win.offset - win.width / 4, cy, 0.012]} scale={[win.width / 2 - ft, hh - 2 * ft, 0.01]} />
          <mesh geometry={BOX} material={glass} position={[win.offset + win.width / 4, cy, -0.012]} scale={[win.width / 2 - ft, hh - 2 * ft, 0.01]} />
          <mesh geometry={BOX} material={frame} position={[win.offset, cy, 0]} scale={[ft * 0.8, hh - 2 * ft, th * 0.5]} />
        </>
      ) : win.type === "casement" ? (
        <>
          <mesh geometry={BOX} material={glass} position={[win.offset, cy, 0]} scale={[win.width - 2 * ft, hh - 2 * ft, 0.01]} />
          <mesh geometry={BOX} material={frame} position={[win.offset, cy, 0]} scale={[ft * 0.7, hh - 2 * ft, 0.05]} />
          <mesh geometry={BOX} material={frame} position={[win.offset, cy, 0]} scale={[win.width - 2 * ft, ft * 0.7, 0.05]} />
        </>
      ) : (
        <mesh geometry={BOX} material={glass} position={[win.offset, cy, 0]} scale={[win.width - 2 * ft, hh - 2 * ft, 0.01]} />
      )}
      <mesh geometry={BOX} material={frame} position={[win.offset, y0 - 0.015, th / 2 + 0.03]} scale={[win.width + 0.1, 0.03, 0.1]} />
    </group>
  );
});

export function OpeningSystem({ plan, floorId, opts }: { plan: HousePlan; floorId: string; opts: ModelOptions }) {
  const walls = useMemo(() => new Map(plan.walls.map((w) => [w.id, w])), [plan.walls]);
  return (
    <group>
      {plan.doors.filter((d) => d.floorId === floorId).map((d) => {
        const w = walls.get(d.wallId);
        if (!w || (opts.isolateRoomId && w.roomId !== opts.isolateRoomId)) return null;
        return <DoorMesh key={d.id} door={d} wall={w} onPick={opts.onSelect ? pickHandler(opts.onSelect, { kind: "door", id: d.id }) : undefined} />;
      })}
      {plan.windows.filter((d) => d.floorId === floorId).map((d) => {
        const w = walls.get(d.wallId);
        if (!w || (opts.isolateRoomId && w.roomId !== opts.isolateRoomId)) return null;
        return <WindowMesh key={d.id} win={d} wall={w} onPick={opts.onSelect ? pickHandler(opts.onSelect, { kind: "window", id: d.id }) : undefined} />;
      })}
    </group>
  );
}

export function ColumnSystem({ columns, opts, height }: { columns: Column[]; opts: ModelOptions; height: number }) {
  return (
    <group>
      {columns.map((c) => (
        <mesh
          key={c.id}
          geometry={c.shape === "round" ? CYL : BOX}
          material={getMaterial(c.materialId, undefined, opts.texSize)}
          position={[c.x, height / 2, c.y]}
          scale={[c.size, height, c.size]}
          castShadow={opts.shadows}
          onClick={opts.onSelect ? pickHandler(opts.onSelect, { kind: "column", id: c.id }) : undefined}
        />
      ))}
    </group>
  );
}
