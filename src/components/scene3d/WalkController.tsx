"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { HousePlan } from "@/types/house";
import { buildWalkWorld, floorIndexAt, groundAt, resolveCollisions } from "@/features/geometry-engine/walkSurface";
import { centroid } from "@/lib/geometry/polygon";

export interface WalkSettings {
  speed: number;
  runMultiplier: number;
  fov: number;
  eyeHeight: number;
  collisions: boolean;
  sensitivity: number;
  invertY: boolean;
  headBob: boolean;
}

export interface WalkSpawn {
  x: number;
  y: number;
  floorId: string;
  yaw?: number;
  nonce: number;
}

/** Virtual input (on-screen controls write here, keyboard also feeds it). */
export const walkInput = { f: 0, b: 0, l: 0, r: 0, tl: 0, tr: 0, run: false };
/** Live state for the minimap (read by UI at low frequency). */
export const walkState = { x: 0, z: 0, yaw: 0, ground: 0, floorIdx: 0 };

export function defaultSpawn(plan: HousePlan): { x: number; y: number; floorId: string } {
  const floor = plan.floors.find((f) => f.rooms.length > 0) ?? plan.floors[0];
  const room = floor.rooms.find((r) => r.type === "living") ?? floor.rooms[0];
  if (!room) return { x: plan.metadata.plotWidth / 2, y: plan.metadata.plotLength / 2, floorId: floor.id };
  const c = centroid(room.polygon2D);
  return { x: c.x, y: c.y, floorId: floor.id };
}

/**
 * First-person walkthrough: WASD / arrows to move, mouse (drag or pointer-lock) to look,
 * Shift to run, Q/E to turn. Follows floors and stair treads and collides with walls/columns;
 * doors are walkable openings.
 */
export function WalkController({ plan, settings, spawn }: { plan: HousePlan; settings: WalkSettings; spawn: WalkSpawn | null }) {
  const { camera, gl } = useThree();
  const world = useMemo(() => buildWalkWorld(plan), [plan]);
  const planRef = useRef(plan);
  planRef.current = plan;
  const st = useRef({ x: 0, z: 0, yaw: 0, pitch: 0, eye: 1.65, ground: 0, t: 0, init: false });
  const keys = useRef(new Set<string>());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const worldRef = useRef(world);
  worldRef.current = world;

  // place the player
  useEffect(() => {
    const p = planRef.current;
    const sp = spawn ?? { ...defaultSpawn(p), nonce: 0 };
    const floor = p.floors.find((f) => f.id === sp.floorId) ?? p.floors[0];
    const g = groundAt(worldRef.current, sp.x, sp.y, floor.elevation + 0.1);
    const s = st.current;
    s.x = sp.x;
    s.z = sp.y;
    s.ground = Math.max(g, floor.elevation);
    s.eye = s.ground + settingsRef.current.eyeHeight;
    if (sp.yaw !== undefined) s.yaw = sp.yaw;
    s.pitch = 0;
    s.init = true;
  }, [spawn?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.fov = settings.fov;
    cam.near = 0.05;
    cam.updateProjectionMatrix();
  }, [camera, settings.fov]);

  useEffect(() => {
    const dom = gl.domElement;
    let dragging = false;
    const kd = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      keys.current.add(e.code);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    };
    const ku = (e: KeyboardEvent) => keys.current.delete(e.code);
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragging = true;
      try {
        const r = dom.requestPointerLock?.() as unknown as Promise<void> | undefined;
        r?.catch?.(() => undefined);
      } catch {
        /* pointer lock unavailable – drag-to-look still works */
      }
    };
    const up = () => {
      dragging = false;
    };
    const move = (e: PointerEvent) => {
      if (!dragging && document.pointerLockElement !== dom) return;
      const s = st.current;
      const set = settingsRef.current;
      s.yaw -= e.movementX * 0.0022 * set.sensitivity;
      s.pitch -= e.movementY * 0.0022 * set.sensitivity * (set.invertY ? -1 : 1);
      s.pitch = Math.max(-1.35, Math.min(1.35, s.pitch));
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    dom.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointermove", move);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      dom.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointermove", move);
      if (document.pointerLockElement === dom) document.exitPointerLock();
    };
  }, [gl]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = st.current;
    const set = settingsRef.current;
    const w = worldRef.current;
    const k = keys.current;
    const inp = walkInput;
    const fwd = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0) + inp.f - inp.b;
    const str = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0) + inp.r - inp.l;
    const turn = (k.has("ArrowLeft") || k.has("KeyQ") ? 1 : 0) - (k.has("ArrowRight") || k.has("KeyE") ? 1 : 0) + inp.tl - inp.tr;
    if (turn) s.yaw += turn * dt * 1.9 * set.sensitivity;
    const run = k.has("ShiftLeft") || k.has("ShiftRight") || inp.run;
    const speed = set.speed * (run ? set.runMultiplier : 1);
    const sinY = Math.sin(s.yaw);
    const cosY = Math.cos(s.yaw);
    let vx = -sinY * fwd + cosY * str;
    let vz = -cosY * fwd - sinY * str;
    const mag = Math.hypot(vx, vz);
    let moving = false;
    if (mag > 0.001) {
      vx = (vx / Math.max(1, mag)) * speed * dt;
      vz = (vz / Math.max(1, mag)) * speed * dt;
      moving = true;
      const steps = Math.max(1, Math.ceil(Math.hypot(vx, vz) / 0.12));
      const floorIdx = floorIndexAt(planRef.current, s.ground);
      const floorId = planRef.current.floors[floorIdx]?.id ?? "";
      for (let i = 0; i < steps; i++) {
        let nx = s.x + vx / steps;
        let nz = s.z + vz / steps;
        if (set.collisions) {
          const r = resolveCollisions(w, floorId, { x: nx, y: nz }, 0.22);
          nx = r.x;
          nz = r.y;
        }
        const g = groundAt(w, nx, nz, s.ground);
        if (set.collisions && s.ground > 0.5 && g < s.ground - 0.45) break; // do not step off an upper-floor edge
        s.x = nx;
        s.z = nz;
        s.ground = g;
      }
    }
    s.t += dt * (moving ? (run ? 11 : 7.5) : 0);
    const bob = set.headBob && moving ? Math.sin(s.t) * 0.022 : 0;
    const targetEye = s.ground + set.eyeHeight + bob;
    s.eye += (targetEye - s.eye) * Math.min(1, dt * 12);
    camera.position.set(s.x, s.eye, s.z);
    camera.rotation.order = "YXZ";
    camera.rotation.set(s.pitch, s.yaw, 0);
    walkState.x = s.x;
    walkState.z = s.z;
    walkState.yaw = s.yaw;
    walkState.ground = s.ground;
    walkState.floorIdx = floorIndexAt(planRef.current, s.ground);
  });

  return null;
}
