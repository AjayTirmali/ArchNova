"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { PresentationRoom } from "./presentation.types";
import type { Clock } from "./CameraRig";
import { bbox, centroid } from "@/lib/geometry/polygon";

export const HOLO_SECONDS = 1.5;

/** Planes shared by the solid layer (keeps y ≤ c) and the hologram wire layer (keeps y ≥ c). */
export function useHoloPlanes() {
  return useMemo(() => ({ solid: new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e4), wire: new THREE.Plane(new THREE.Vector3(0, 1, 0), -1e4) }), []);
}

/** solid keeps y ≤ solidY; wire keeps y ≥ wireY (pass wireY = -Infinity-ish to keep everything). */
export function setClip(planes: ReturnType<typeof useHoloPlanes>, solidY: number, wireY: number = solidY) {
  planes.solid.constant = solidY;
  planes.wire.constant = -wireY;
}

/**
 * Applies a clipping plane to every material in a subtree, remembering what it touched so the
 * original (shared, cached) materials are restored on cleanup.
 */
export function useClipSubtree(group: React.RefObject<THREE.Group | null>, plane: THREE.Plane, deps: unknown[]) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.localClippingEnabled = true;
    const g = group.current;
    if (!g) return;
    const touched = new Set<THREE.Material>();
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (touched.has(m)) continue;
        touched.add(m);
        m.clippingPlanes = [plane];
        m.needsUpdate = true;
      }
    });
    return () => {
      touched.forEach((m) => {
        m.clippingPlanes = null;
        m.needsUpdate = true;
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, plane, ...deps]);
}

/** Radial floor-scan pulse rings under the active room. */
export function ScanRings({ room, clock, active }: { room: PresentationRoom | undefined; clock: React.MutableRefObject<Clock>; active: boolean }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const geo = useMemo(() => new THREE.RingGeometry(0.965, 1, 64), []);
  const mats = useMemo(() => [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: "#00D2FF", transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })), []);
  useEffect(() => () => { geo.dispose(); mats.forEach((m) => m.dispose()); }, [geo, mats]);
  const info = useMemo(() => {
    if (!room) return null;
    const c = centroid(room.polygon2D);
    const b = bbox(room.polygon2D);
    return { c, r: Math.hypot(b.width, b.height) * 0.55, y: room.floorElevation + 0.04 };
  }, [room]);
  useFrame(() => {
    if (!info) return;
    const t = clock.current.t;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const ph = (t * 0.42 + i / 3) % 1;
      m.scale.setScalar(Math.max(0.01, info.r * ph));
      mats[i].opacity = active ? (1 - ph) * 0.75 : 0;
    });
  });
  if (!info) return null;
  return (
    <group position={[info.c.x, info.y, info.c.y]} rotation={[-Math.PI / 2, 0, 0]}>
      {mats.map((m, i) => (
        <mesh key={i} ref={(el) => { refs.current[i] = el; }} geometry={geo} material={m} />
      ))}
    </group>
  );
}
