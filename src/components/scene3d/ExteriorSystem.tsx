"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Floor, HousePlan, Room } from "@/types/house";
import { buildGableGeometry, wallFaces } from "@/features/geometry-engine/wallGeometry";
import { getMaterial, getPlainMaterial } from "@/features/materials/textures";
import { bbox, dist } from "@/lib/geometry/polygon";
import { wallTransform } from "@/features/geometry-engine/wallGeometry";
import type { ModelOptions } from "./modelTypes";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
const CONE = new THREE.ConeGeometry(0.5, 1, 10);
const SPHERE = new THREE.IcosahedronGeometry(1, 1);

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function flatSlab(room: Room, t: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(room.polygon2D.map((p) => new THREE.Vector2(p.x, p.y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(Math.PI / 2);
  g.translate(0, t, 0);
  return g;
}

/** Roof of the top floor (rendered inside that floor's group; y = 0 is the floor level). */
export function RoofSystem({ plan, floor, opts }: { plan: HousePlan; floor: Floor; opts: ModelOptions }) {
  const ext = plan.exterior;
  const rooms = floor.rooms.filter((r) => r.type !== "balcony");
  const roofY = Math.max(2.4, ...rooms.map((r) => r.wallHeight));
  const mat = getMaterial(ext.roofMaterialId, undefined, opts.texSize, ext.roofType === "gable" ? THREE.DoubleSide : THREE.FrontSide);
  const slabT = 0.18;
  const slabs = useMemo(() => (ext.roofType === "flat" ? rooms.map((r) => ({ id: r.id, geo: flatSlab(r, slabT), y: r.wallHeight })) : []), [floor.rooms, ext.roofType]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => slabs.forEach((s) => s.geo.dispose()), [slabs]);
  const b = useMemo(() => bbox(rooms.flatMap((r) => r.polygon2D)), [floor.rooms]); // eslint-disable-line react-hooks/exhaustive-deps
  const gable = useMemo(() => (ext.roofType === "gable" && rooms.length ? buildGableGeometry(b.minX, b.minY, b.maxX, b.maxY, ext.roofOverhang, ext.roofPitch) : null), [ext.roofType, ext.roofOverhang, ext.roofPitch, b, rooms.length]);
  useEffect(() => () => gable?.dispose(), [gable]);
  const parapetMat = getMaterial(ext.wallMaterialId, ext.wallColor, opts.texSize);
  const parapets = useMemo(() => {
    if (ext.roofType !== "flat" || ext.parapetHeight <= 0) return [];
    return plan.walls
      .filter((w) => w.floorId === floor.id && w.roomId && rooms.some((r) => r.id === w.roomId))
      .filter((w) => {
        const f = wallFaces(plan, w);
        return !!f.front !== !!f.back;
      });
  }, [plan, floor.id, ext.roofType, ext.parapetHeight]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rooms.length) return null;
  const ground = -floor.elevation;
  const corners = [
    { x: b.minX - 0.12, y: b.maxY + 0.12 },
    { x: b.maxX + 0.12, y: b.maxY + 0.12 },
  ];
  return (
    <group>
      {slabs.map((s) => (
        <mesh key={s.id} geometry={s.geo} material={mat} position={[0, s.y, 0]} castShadow={opts.shadows} receiveShadow={opts.shadows} />
      ))}
      {parapets.map((w) => {
        const L = dist(w.start, w.end);
        const t = wallTransform(w, 0);
        return (
          <group key={w.id} position={[w.start.x, roofY + slabT + ext.parapetHeight / 2, w.start.y]} rotation={[0, t.rotationY, 0]}>
            <mesh geometry={BOX} material={parapetMat} position={[L / 2, 0, 0]} scale={[L + w.thickness, ext.parapetHeight, w.thickness * 0.8]} castShadow={opts.shadows} />
          </group>
        );
      })}
      {gable && <mesh geometry={gable} material={mat} position={[0, roofY, 0]} castShadow={opts.shadows} receiveShadow={opts.shadows} />}
      {ext.drainage && (
        <group>
          {corners.map((c, i) => {
            const top = roofY + 0.05;
            const h = top - ground;
            return (
              <group key={i}>
                <mesh geometry={CYL} material={getPlainMaterial("#59636f", 0.5, 0.5)} position={[c.x, ground + h / 2, c.y]} scale={[0.09, h, 0.09]} />
                {[0.25, 0.5, 0.75].map((f) => (
                  <mesh key={f} geometry={CONE} material={getPlainMaterial("#38bdf8", 0.3, 0, 0.9)} position={[c.x + 0.09, ground + h * f, c.y]} rotation={[Math.PI, 0, 0]} scale={[0.1, 0.22, 0.1]} />
                ))}
              </group>
            );
          })}
          {ext.roofType === "flat" && <mesh geometry={BOX} material={getPlainMaterial("#59636f", 0.5, 0.5)} position={[(b.minX + b.maxX) / 2, roofY + slabT + 0.02, b.maxY + 0.05]} scale={[b.width + 0.2, 0.06, 0.1]} />}
        </group>
      )}
    </group>
  );
}

/** Plot ground, driveway, compound wall, gate, trees and exterior lighting. */
export function SiteSystem({ plan, opts }: { plan: HousePlan; opts: ModelOptions }) {
  const { plotWidth: W, plotLength: L } = plan.metadata;
  const ext = plan.exterior;
  const ground = plan.floors[0];
  const rooms = ground?.rooms ?? [];
  const bb = useMemo(() => bbox(plan.floors.flatMap((f) => f.rooms.flatMap((r) => r.polygon2D))), [plan.floors]);
  const hasB = rooms.length > 0;
  const frontY = hasB ? bb.maxY : L * 0.5;

  const gateX = useMemo(() => {
    const walls = new Map(plan.walls.map((w) => [w.id, w]));
    let best: { x: number; y: number } | null = null;
    for (const d of plan.doors) {
      if (d.floorId !== ground?.id) continue;
      const w = walls.get(d.wallId);
      if (!w) continue;
      const len = dist(w.start, w.end) || 1;
      const p = { x: w.start.x + ((w.end.x - w.start.x) / len) * d.offset, y: w.start.y + ((w.end.y - w.start.y) / len) * d.offset };
      if (!best || p.y > best.y) best = p;
    }
    const raw = best ? best.x : hasB ? (bb.minX + bb.maxX) / 2 : W / 2;
    const half = Math.max(ext.gate.width, ext.driveway.width) / 2 + 0.6;
    return Math.min(W - half, Math.max(half, raw));
  }, [plan.doors, plan.walls, ground?.id, hasB, bb, W, ext.gate.width, ext.driveway.width]);

  const lawn = getPlainMaterial(ext.garden.lawn ? "#4c7a3b" : "#8f918c", 0.95);
  const terrain = getPlainMaterial(ext.garden.lawn ? "#2f4a2a" : "#4a4d4a", 1);
  const concrete = getMaterial("concrete", undefined, opts.texSize);
  const wallMat = getMaterial(ext.compoundWall.materialId, undefined, opts.texSize);
  const metal = getPlainMaterial("#2d333b", 0.4, 0.8);
  const ch = ext.compoundWall.height;
  const t = 0.22;
  const gw = ext.gate.enabled ? ext.gate.width : 0;
  const lampOn = ext.lighting && opts.night;

  // trees
  const trees = useMemo(() => {
    const r = rng(ext.garden.seed * 9973 + 17);
    const out: { x: number; y: number; s: number }[] = [];
    let guard = 0;
    while (out.length < ext.garden.trees && guard++ < 600) {
      const x = 1 + r() * (W - 2);
      const y = 1 + r() * (L - 2);
      if (hasB && x > bb.minX - 2.2 && x < bb.maxX + 2.2 && y > bb.minY - 2.2 && y < bb.maxY + 2.2) continue;
      if (ext.driveway.enabled && Math.abs(x - gateX) < ext.driveway.width / 2 + 3.2 && y > frontY - 1) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 2.4)) continue;
      out.push({ x, y, s: 0.8 + r() * 0.8 });
    }
    return out;
  }, [ext.garden.trees, ext.garden.seed, ext.driveway.enabled, ext.driveway.width, W, L, bb, hasB, gateX, frontY]);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    trees.forEach((tr, i) => {
      m.compose(new THREE.Vector3(tr.x, 0.8 * tr.s, tr.y), q, new THREE.Vector3(0.28 * tr.s, 1.6 * tr.s, 0.28 * tr.s));
      trunks.current?.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(tr.x, 2.4 * tr.s, tr.y), q, new THREE.Vector3(1.15 * tr.s, 1.05 * tr.s, 1.15 * tr.s));
      crowns.current?.setMatrixAt(i, m);
    });
    for (const im of [trunks.current, crowns.current]) {
      if (im) {
        im.count = trees.length;
        im.instanceMatrix.needsUpdate = true;
      }
    }
  }, [trees]);

  const driveY0 = Math.min(frontY + 0.4, L - 2);
  const leftX = Math.max(0, gateX - gw / 2);
  const rightX = Math.min(W, gateX + gw / 2);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, -0.04, L / 2]} material={terrain}>
        <planeGeometry args={[400, 400]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, -0.01, L / 2]} material={lawn} receiveShadow={opts.shadows}>
        <planeGeometry args={[W, L]} />
      </mesh>

      {ext.driveway.enabled && (
        <group>
          <mesh geometry={BOX} material={concrete} position={[gateX, 0.01, (driveY0 + L) / 2]} scale={[ext.driveway.width, 0.04, L - driveY0]} receiveShadow={opts.shadows} />
          {ext.driveway.parking && (
            <>
              <mesh geometry={BOX} material={concrete} position={[Math.min(W - 1.5, gateX + ext.driveway.width / 2 + 1.4), 0.01, Math.max(driveY0 + 3, L - 4)]} scale={[2.8, 0.04, 5.2]} receiveShadow={opts.shadows} />
              {[-1.4, 1.4].map((dx) => (
                <mesh key={dx} geometry={BOX} material={getPlainMaterial("#f5f5f0")} position={[Math.min(W - 1.5, gateX + ext.driveway.width / 2 + 1.4) + dx, 0.035, Math.max(driveY0 + 3, L - 4)]} scale={[0.07, 0.01, 5]} />
              ))}
            </>
          )}
        </group>
      )}

      {ext.compoundWall.enabled && (
        <group>
          <mesh geometry={BOX} material={wallMat} position={[W / 2, ch / 2, 0]} scale={[W, ch, t]} castShadow={opts.shadows} />
          <mesh geometry={BOX} material={wallMat} position={[0, ch / 2, L / 2]} scale={[t, ch, L]} castShadow={opts.shadows} />
          <mesh geometry={BOX} material={wallMat} position={[W, ch / 2, L / 2]} scale={[t, ch, L]} castShadow={opts.shadows} />
          {gw > 0 ? (
            <>
              {leftX > 0.1 && <mesh geometry={BOX} material={wallMat} position={[leftX / 2, ch / 2, L]} scale={[leftX, ch, t]} castShadow={opts.shadows} />}
              {rightX < W - 0.1 && <mesh geometry={BOX} material={wallMat} position={[(rightX + W) / 2, ch / 2, L]} scale={[W - rightX, ch, t]} castShadow={opts.shadows} />}
              {[leftX, rightX].map((x, i) => (
                <group key={i}>
                  <mesh geometry={BOX} material={wallMat} position={[x, (ch + 0.3) / 2, L]} scale={[0.5, ch + 0.3, 0.5]} castShadow={opts.shadows} />
                  <mesh geometry={SPHERE} position={[x, ch + 0.45, L]} scale={[0.14, 0.14, 0.14]}>
                    <meshStandardMaterial color="#fff3d6" emissive="#ffd28a" emissiveIntensity={lampOn ? 3 : 0.1} />
                  </mesh>
                  <group position={[x + (i === 0 ? 0.25 : -0.25), 0, L]} rotation={[0, (i === 0 ? -1 : 1) * 0.9, 0]}>
                    <mesh geometry={BOX} material={metal} position={[(i === 0 ? 1 : -1) * (gw / 4), ch * 0.4, 0]} scale={[gw / 2 - 0.1, ch * 0.8, 0.05]} />
                  </group>
                </group>
              ))}
            </>
          ) : (
            <mesh geometry={BOX} material={wallMat} position={[W / 2, ch / 2, L]} scale={[W, ch, t]} castShadow={opts.shadows} />
          )}
        </group>
      )}

      {ext.garden.trees > 0 && (
        <>
          <instancedMesh ref={trunks} args={[CYL, getPlainMaterial("#6b4a2e", 0.9), Math.max(1, trees.length)]} castShadow={opts.shadows} frustumCulled={false} />
          <instancedMesh ref={crowns} args={[SPHERE, getPlainMaterial("#3c7a3a", 0.9), Math.max(1, trees.length)]} castShadow={opts.shadows} frustumCulled={false} />
        </>
      )}

      {ext.lighting &&
        [-1, 1].map((s) => (
          <group key={s} position={[gateX + s * (ext.driveway.width / 2 + 0.4), 0, Math.max(driveY0 + 1, L - 6)]}>
            <mesh geometry={CYL} material={metal} position={[0, 0.8, 0]} scale={[0.06, 1.6, 0.06]} />
            <mesh geometry={SPHERE} position={[0, 1.7, 0]} scale={[0.14, 0.14, 0.14]}>
              <meshStandardMaterial color="#fff3d6" emissive="#ffd28a" emissiveIntensity={lampOn ? 3 : 0.1} />
            </mesh>
            {lampOn && <pointLight position={[0, 1.8, 0]} intensity={6} distance={9} color="#ffd9a0" />}
          </group>
        ))}
    </group>
  );
}
