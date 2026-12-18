"use client";

import { useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { PresentationData, TimelineStep } from "./presentation.types";
import { bbox, centroid } from "@/lib/geometry/polygon";

export interface Clock {
  step: number;
  t: number;
}

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export function buildingMetrics(data: PresentationData) {
  const pts = data.rooms.flatMap((r) => r.polygon2D);
  const b = bbox(pts.length ? pts : [{ x: 0, y: 0 }, { x: 10, y: 10 }]);
  const top = data.housePlan.floors[data.housePlan.floors.length - 1];
  const height = (top?.elevation ?? 0) + 3;
  return { cx: (b.minX + b.maxX) / 2, cz: (b.minY + b.maxY) / 2, w: b.width, l: b.height, height, R: Math.max(b.width, b.height, height) };
}

export interface Pose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

/** Pure function of (step, t): the camera pose never depends on playback history. */
export function poseFor(data: PresentationData, steps: TimelineStep[], stepIndex: number, t: number): Pose {
  const s = steps[stepIndex];
  const m = buildingMetrics(data);
  const room = s.roomId ? data.rooms.find((r) => r.id === s.roomId) : undefined;
  switch (s.kind) {
    case "blueprint": {
      const x = t / s.duration;
      const k = smooth(0.32, 0.82, x);
      const top = new THREE.Vector3(m.cx, m.R * 2.9 + 8, m.cz + 0.001);
      const iso = new THREE.Vector3(m.cx + m.R * 1.1, m.R * 0.95 + 3.5, m.cz + m.R * 1.3);
      return {
        pos: top.lerp(iso, k),
        target: new THREE.Vector3(m.cx, 0, m.cz).lerp(new THREE.Vector3(m.cx, m.height * 0.25, m.cz), k),
        fov: 24 + 16 * k,
      };
    }
    case "room": {
      if (!room) break;
      const ang = 0.75 + t * 0.075;
      const dist = Math.max(room.dimensions.width, room.dimensions.length) * 0.9 + 3.4;
      const tg = new THREE.Vector3(...room.cameraTarget);
      return { pos: new THREE.Vector3(tg.x + Math.cos(ang) * dist, tg.y + dist * 0.95, tg.z + Math.sin(ang) * dist), target: tg.clone().setY(tg.y - 0.3), fov: 42 };
    }
    case "overview": {
      const x = t / s.duration;
      const ang = 0.9 + t * 0.045;
      const dist = m.R * 1.85 + 8 - smooth(0, 0.3, x) * 0;
      return { pos: new THREE.Vector3(m.cx + Math.cos(ang) * dist, m.height * 0.9 + dist * 0.42, m.cz + Math.sin(ang) * dist), target: new THREE.Vector3(m.cx, m.height * 0.32, m.cz), fov: 40 };
    }
    case "walkthrough": {
      if (!room) break;
      const x = t / s.duration;
      const c = centroid(room.polygon2D);
      const v = room.polygon2D[0];
      const dx = c.x - v.x;
      const dy = c.y - v.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const start = { x: v.x + ux * Math.min(0.9, len * 0.28), y: v.y + uy * Math.min(0.9, len * 0.28) };
      const eye = room.floorElevation + 1.55;
      const move = smooth(0, 1, x) * Math.min(1.1, len * 0.3);
      const pos = new THREE.Vector3(start.x + ux * move, eye, start.y + uy * move);
      const pan = Math.sin(x * Math.PI) * 1.2;
      const target = new THREE.Vector3(c.x + ux * len * 0.35 - uy * pan, eye - 0.15, c.y + uy * len * 0.35 + ux * pan);
      return { pos, target, fov: 68 };
    }
  }
  return { pos: new THREE.Vector3(m.cx + 20, 20, m.cz + 20), target: new THREE.Vector3(m.cx, 0, m.cz), fov: 40 };
}

/** Drives the camera toward the pose of the current (step, t) with critically-damped smoothing. */
export function CameraRig({ data, steps, clock, enabled }: { data: PresentationData; steps: TimelineStep[]; clock: React.MutableRefObject<Clock>; enabled: boolean }) {
  const { camera, invalidate } = useThree();
  const tgt = useRef(new THREE.Vector3());
  const init = useRef(false);
  const lastStep = useRef(-1);
  const boost = useRef(0);
  useFrame((_, dtRaw) => {
    if (!enabled) {
      init.current = false;
      return;
    }
    const dt = Math.min(dtRaw, 0.12);
    const { step, t } = clock.current;
    const pose = poseFor(data, steps, step, t);
    const cam = camera as THREE.PerspectiveCamera;
    if (!init.current) {
      init.current = true;
      camera.position.copy(pose.pos);
      tgt.current.copy(pose.target);
      cam.fov = pose.fov;
      cam.updateProjectionMatrix();
    }
    if (lastStep.current !== step) {
      lastStep.current = step;
      boost.current = 1.6; // seconds of slower, cinematic travel after a step change / skip
    }
    boost.current = Math.max(0, boost.current - dt);
    const lambda = boost.current > 0 ? 2.6 : 7;
    const a = 1 - Math.exp(-lambda * dt);
    camera.position.lerp(pose.pos, a);
    tgt.current.lerp(pose.target, a);
    cam.fov += (pose.fov - cam.fov) * a;
    cam.near = 0.05;
    cam.updateProjectionMatrix();
    camera.lookAt(tgt.current);
    if (camera.position.distanceTo(pose.pos) > 0.01) invalidate();
  });
  return null;
}
