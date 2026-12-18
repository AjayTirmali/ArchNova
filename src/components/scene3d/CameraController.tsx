"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type { HousePlan } from "@/types/house";
import { useSceneStore } from "@/store/sceneStore";
import { bbox } from "@/lib/geometry/polygon";

export function planBounds(plan: HousePlan) {
  const pts = plan.floors.flatMap((f) => f.rooms.flatMap((r) => r.polygon2D));
  const b = pts.length ? bbox(pts) : { minX: 0, minY: 0, maxX: plan.metadata.plotWidth, maxY: plan.metadata.plotLength, width: plan.metadata.plotWidth, height: plan.metadata.plotLength };
  const top = plan.floors[plan.floors.length - 1];
  const height = top ? top.elevation + 3 : 3;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minY + b.maxY) / 2;
  const radius = Math.max(b.width, b.height, height) / 2 + 2;
  return { ...b, cx, cz, height, radius };
}

export function presetPose(plan: HousePlan, preset: string, roomTarget?: [number, number, number]) {
  const b = planBounds(plan);
  const dist = Math.max(14, b.radius * 2.6);
  const mid = b.height / 2;
  const target = new THREE.Vector3(b.cx, mid * 0.8, b.cz);
  let pos: THREE.Vector3;
  switch (preset) {
    case "front":
      pos = new THREE.Vector3(b.cx, mid + 0.5, b.maxY + dist);
      break;
    case "rear":
      pos = new THREE.Vector3(b.cx, mid + 0.5, b.minY - dist);
      break;
    case "left":
      pos = new THREE.Vector3(b.minX - dist, mid + 0.5, b.cz);
      break;
    case "right":
      pos = new THREE.Vector3(b.maxX + dist, mid + 0.5, b.cz);
      break;
    case "top":
      pos = new THREE.Vector3(b.cx, dist * 1.7, b.cz + 0.01);
      target.set(b.cx, 0, b.cz);
      break;
    case "room": {
      const t = roomTarget ?? [b.cx, 1, b.cz];
      target.set(t[0], t[1], t[2]);
      pos = new THREE.Vector3(t[0] + 4.2, t[1] + 4.6, t[2] + 4.2);
      break;
    }
    default:
      pos = new THREE.Vector3(b.cx + dist * 0.78, dist * 0.72, b.cz + dist * 0.85);
      target.set(b.cx, b.height * 0.3, b.cz);
  }
  return { pos, target };
}

export function CameraController({ plan }: { plan: HousePlan }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const cam = useSceneStore((s) => s.camera);
  const anim = useRef<{ t: number; fp: THREE.Vector3; tp: THREE.Vector3; ft: THREE.Vector3; tt: THREE.Vector3 } | null>(null);
  const planRef = useRef(plan);
  planRef.current = plan;
  const first = useRef(true);
  const bounds = useMemo(() => planBounds(plan), [plan]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const pose = presetPose(planRef.current, cam.preset === "reset" ? "iso" : cam.preset, cam.target);
    if (first.current) {
      first.current = false;
      camera.position.copy(pose.pos);
      c.target.copy(pose.target);
      c.update();
      invalidate();
      return;
    }
    anim.current = { t: 0, fp: camera.position.clone(), tp: pose.pos, ft: c.target.clone(), tt: pose.target };
    invalidate();
  }, [cam.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, dt) => {
    const a = anim.current;
    const c = controls.current;
    if (!a || !c) return;
    a.t = Math.min(1, a.t + dt / 0.85);
    const k = 1 - Math.pow(1 - a.t, 3);
    camera.position.lerpVectors(a.fp, a.tp, k);
    c.target.lerpVectors(a.ft, a.tt, k);
    c.update();
    if (a.t >= 1) anim.current = null;
    invalidate();
  });

  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.12} minDistance={1.5} maxDistance={bounds.radius * 8} maxPolarAngle={Math.PI * 0.495} onChange={() => invalidate()} />;
}
