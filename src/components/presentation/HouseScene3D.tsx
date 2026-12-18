"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Grid, Html, OrbitControls } from "@react-three/drei";
import type { PresentationData, TimelineStep } from "./presentation.types";
import { usePresentationStore } from "@/store/presentationStore";
import { RENDER_PROFILES } from "@/features/materials/library";
import { disposeMaterialCaches } from "@/features/materials/textures";
import { HouseModel } from "@/components/scene3d/HouseModel";
import { WalkController } from "@/components/scene3d/WalkController";
import { registerCapture } from "@/components/scene3d/sceneBridge";
import type { ModelOptions } from "@/components/scene3d/modelTypes";
import { buildOpeningIndex, buildWallGeometry, wallTransform } from "@/features/geometry-engine/wallGeometry";
import { CameraRig, buildingMetrics, type Clock } from "./CameraRig";
import { HOLO_SECONDS, ScanRings, setClip, useClipSubtree, useHoloPlanes } from "./HologramTransition";
import { formatLength } from "@/lib/utilities/units";
import { dist } from "@/lib/geometry/polygon";
import type { WalkSettings } from "@/components/scene3d/WalkController";

const CYAN = "#00D2FF";
const BLUE = "#3B82F6";
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

interface RoomWire {
  id: string | "free";
  elevation: number;
  geo: THREE.BufferGeometry;
}

/** Edge-only (glowing wireframe) geometry per room, baked in world space from the same wall geometry the solid model uses. */
function useRoomWires(data: PresentationData): RoomWire[] {
  const wires = useMemo(() => {
    const plan = data.housePlan;
    const cuts = buildOpeningIndex(plan);
    const groups = new Map<string, { elevation: number; pos: number[] }>();
    const add = (key: string, elevation: number, arr: ArrayLike<number>) => {
      const g = groups.get(key) ?? { elevation, pos: [] };
      for (let i = 0; i < arr.length; i++) g.pos.push(arr[i]);
      groups.set(key, g);
    };
    const m = new THREE.Matrix4();
    for (const w of plan.walls) {
      const floor = plan.floors.find((f) => f.id === w.floorId);
      if (!floor) continue;
      const geo = buildWallGeometry(w, cuts.get(w.id) ?? []);
      const edges = new THREE.EdgesGeometry(geo, 25);
      const t = wallTransform(w, floor.elevation);
      m.compose(new THREE.Vector3(...t.position), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rotationY), new THREE.Vector3(1, 1, 1));
      edges.applyMatrix4(m);
      add(w.roomId ?? "free", floor.elevation, edges.getAttribute("position").array);
      geo.dispose();
      edges.dispose();
    }
    for (const f of plan.floors)
      for (const r of f.rooms) {
        const p = r.polygon2D;
        const seg: number[] = [];
        for (let i = 0; i < p.length; i++) {
          const q = p[(i + 1) % p.length];
          seg.push(p[i].x, f.elevation + 0.02, p[i].y, q.x, f.elevation + 0.02, q.y);
        }
        add(r.id, f.elevation, seg);
      }
    return [...groups.entries()].map(([id, g]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(g.pos, 3));
      return { id, elevation: g.elevation, geo } as RoomWire;
    });
  }, [data]);
  useEffect(() => () => wires.forEach((w) => w.geo.dispose()), [wires]);
  return wires;
}

function Bridge() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    registerCapture(() => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL("image/png");
    });
    return () => registerCapture(null);
  }, [gl, scene, camera]);
  return null;
}

function SceneContents({ data, steps, clock, manual, quality, labelsOn, walkSettings }: { data: PresentationData; steps: TimelineStep[]; clock: React.MutableRefObject<Clock>; manual: boolean; quality: "low" | "balanced" | "high"; labelsOn: boolean; walkSettings: WalkSettings }) {
  const plan = data.housePlan;
  const stepIndex = usePresentationStore((s) => s.step);
  const cur = steps[Math.min(stepIndex, steps.length - 1)];
  const room = cur.roomId ? data.rooms.find((r) => r.id === cur.roomId) : undefined;
  const profile = RENDER_PROFILES[quality];
  const planes = useHoloPlanes();
  const wires = useRoomWires(data);
  const m = useMemo(() => buildingMetrics(data), [data]);
  const solidRef = useRef<THREE.Group>(null);
  const wireGroup = useRef<THREE.Group>(null);
  const fillRef = useRef<THREE.Group>(null);
  const { invalidate } = useThree();

  const activeMat = useMemo(() => new THREE.LineBasicMaterial({ color: CYAN, transparent: true, opacity: 1, clippingPlanes: [planes.wire], depthWrite: false }), [planes]);
  const ghostMat = useMemo(() => new THREE.LineBasicMaterial({ color: BLUE, transparent: true, opacity: 0.2, depthWrite: false }), []);
  const fillMat = useMemo(() => new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }), []);
  const roomFillMat = useMemo(() => new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }), []);
  useEffect(() => () => { activeMat.dispose(); ghostMat.dispose(); fillMat.dispose(); roomFillMat.dispose(); }, [activeMat, ghostMat, fillMat, roomFillMat]);

  // floor polygons (blueprint fills)
  const fills = useMemo(
    () =>
      plan.floors.flatMap((f, fi) =>
        f.rooms.map((r) => {
          const shape = new THREE.Shape(r.polygon2D.map((p) => new THREE.Vector2(p.x, p.y)));
          const g = new THREE.ShapeGeometry(shape);
          g.rotateX(Math.PI / 2);
          return { id: r.id, floorIndex: fi, elevation: f.elevation, geo: g };
        }),
      ),
    [plan],
  );
  useEffect(() => () => fills.forEach((f) => f.geo.dispose()), [fills]);
  useEffect(() => () => disposeMaterialCaches(), []);

  // solid layer options per step
  const opts: ModelOptions = useMemo(
    () => ({
      floorMode: "all",
      activeFloorId: null,
      showWalls: true,
      showCeilings: cur.kind === "walkthrough",
      showRoof: false,
      showFurniture: true,
      showStairs: true,
      showExterior: cur.kind === "overview" || cur.kind === "walkthrough",
      showLights: true,
      showLabels: false,
      showMeasurements: false,
      exploded: false,
      explodeGap: 0,
      isolateRoomId: cur.kind === "room" ? (room?.id ?? null) : null,
      texSize: profile.texture,
      shadows: profile.shadows,
      lightsLimit: cur.kind === "room" ? 2 : profile.lights,
      night: false,
      selected: new Set<string>(),
    }),
    [cur.kind, room?.id, profile],
  );
  const showSolid = cur.kind !== "blueprint";
  useClipSubtree(solidRef, planes.solid, [cur.index, quality, showSolid]);

  useFrame(() => {
    const { step, t } = clock.current;
    const s = steps[step];
    let clipY = 1e4;
    let extrude = 1;
    let activeOpacity = 0;
    let ghostOpacity = 0.16;
    let blueprintFill = 0;
    if (s.kind === "blueprint") {
      const x = t / s.duration;
      extrude = Math.max(0.001, smooth(0.38, 0.88, x));
      activeOpacity = 0.95;
      ghostOpacity = 0.95;
      blueprintFill = 0.26 * (1 - smooth(0.45, 0.95, x)) + 0.03;
    } else if (s.kind === "room") {
      const r = room;
      const p = ease(t / HOLO_SECONDS);
      const base = (r?.floorElevation ?? 0) - 0.05;
      clipY = base + p * ((r?.wallHeight ?? 2.8) + 0.9);
      if (p >= 1) clipY = 1e4;
      activeOpacity = 1 - p * 0.72;
      ghostOpacity = 0.14;
    } else if (s.kind === "overview") {
      const p = ease(t / 3.2);
      clipY = p * (m.height + 4);
      if (p >= 1) clipY = 1e4;
      activeOpacity = (1 - p) * 0.9;
      ghostOpacity = (1 - p) * 0.5;
    } else {
      activeOpacity = 0;
      ghostOpacity = 0;
    }
    setClip(planes, clipY, s.kind === "blueprint" ? -1e4 : clipY);
    activeMat.opacity = activeOpacity;
    ghostMat.opacity = ghostOpacity;
    fillMat.opacity = blueprintFill;
    roomFillMat.opacity = s.kind === "room" ? 0.1 + 0.08 * Math.sin(t * 2.2) : 0;
    if (wireGroup.current) wireGroup.current.scale.y = extrude;
    if (fillRef.current) fillRef.current.visible = s.kind === "blueprint";
    if (s.kind === "blueprint" || s.kind === "room" || s.kind === "overview") invalidate();
  });

  const night = false;
  // Labels stay mounted (fade only): unmounting drei <Html> nodes mid-session can throw a DOM removeChild error under React 19.
  const labelOpacity = labelsOn && cur.kind === "blueprint" ? 1 : 0;
  const warm = cur.kind === "room" || cur.kind === "walkthrough";
  return (
    <>
      <color attach="background" args={["#040812"]} />
      <fog attach="fog" args={["#040812", 40, 190]} />
      <ambientLight intensity={cur.kind === "blueprint" ? 0.35 : warm ? 0.38 : 0.75} color={warm ? "#ffe9cf" : "#cfe6ff"} />
      <hemisphereLight args={["#9cc9ff", "#1a1208", warm ? 0.25 : 0.5]} />
      <directionalLight
        position={[m.cx + 18, 30, m.cz + 14]}
        intensity={cur.kind === "room" ? 0.9 : 1.8}
        color={night ? "#8fa4ff" : warm ? "#ffd7a3" : "#ffffff"}
        castShadow={profile.shadows}
        shadow-mapSize={[profile.shadowMap, profile.shadowMap]}
        shadow-camera-left={-m.R * 1.2}
        shadow-camera-right={m.R * 1.2}
        shadow-camera-top={m.R * 1.2}
        shadow-camera-bottom={-m.R * 1.2}
        shadow-camera-far={140}
        shadow-bias={-0.0004}
        target-position={[m.cx, 0, m.cz]}
      />

      <Grid position={[m.cx, -0.05, m.cz]} args={[200, 200]} cellSize={1} sectionSize={5} cellColor="#0a3550" sectionColor="#0b7898" cellThickness={0.5} sectionThickness={1} fadeDistance={cur.kind === "walkthrough" ? 30 : 75} fadeStrength={1.6} infiniteGrid />

      {/* blueprint polygons */}
      <group ref={fillRef}>
        {fills.filter((f) => f.floorIndex === 0).map((f) => (
          <mesh key={f.id} geometry={f.geo} material={fillMat} position={[0, f.elevation + 0.015, 0]} />
        ))}
      </group>
      {cur.kind === "room" && fills.filter((f) => f.id === room?.id).map((f) => <mesh key={f.id} geometry={f.geo} material={roomFillMat} position={[0, f.elevation + 0.03, 0]} />)}

      {/* glowing wireframe building */}
      <group ref={wireGroup}>
        {wires.map((w) => (
          <lineSegments key={w.id} geometry={w.geo} material={cur.kind === "room" && w.id === room?.id ? activeMat : cur.kind === "blueprint" || cur.kind === "overview" ? activeMat : ghostMat} />
        ))}
      </group>

      <ScanRings room={cur.kind === "room" ? room : undefined} clock={clock} active={cur.kind === "room"} />

      {/* solid, furnished layer revealed through the hologram plane */}
      {showSolid && (
        <group ref={solidRef}>
          <HouseModel plan={plan} opts={opts} />
        </group>
      )}

      {plan.floors[0].rooms.map((r) => {
          const b = r.polygon2D;
          const cx = b.reduce((s, p) => s + p.x, 0) / b.length;
          const cy = b.reduce((s, p) => s + p.y, 0) / b.length;
          return (
            <group key={r.id}>
              <Html position={[cx, 0.05, cy]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
                <div className="whitespace-nowrap text-center transition-opacity duration-500" style={{ opacity: labelOpacity }}>
                  <div className="text-[11px] font-medium tracking-wide text-cyan-200">{r.name}</div>
                  <div className="mono text-[9px] text-cyan-400/80">{formatLength(r.dimensions.width, plan.metadata.measurementUnit)} × {formatLength(r.dimensions.length, plan.metadata.measurementUnit)}</div>
                </div>
              </Html>
              {b.map((p, i) => {
                const q = b[(i + 1) % b.length];
                const len = dist(p, q);
                if (len < 2) return null;
                return (
                  <Html key={i} position={[(p.x + q.x) / 2, 0.05, (p.y + q.y) / 2]} center zIndexRange={[4, 0]} style={{ pointerEvents: "none" }}>
                    <div className="mono rounded border border-cyan-400/30 bg-[#040812]/70 px-1 text-[8px] text-cyan-300 transition-opacity duration-500" style={{ opacity: labelOpacity }}>{formatLength(len, plan.metadata.measurementUnit)}</div>
                  </Html>
                );
              })}
            </group>
          );
        })}

      <CameraRig data={data} steps={steps} clock={clock} enabled={!manual} />
      {manual && cur.kind !== "walkthrough" && <OrbitControls makeDefault enableDamping target={[m.cx, m.height * 0.3, m.cz]} />}
      {manual && cur.kind === "walkthrough" && room && (
        <WalkController plan={plan} settings={walkSettings} spawn={{ x: room.polygon2D.reduce((s, p) => s + p.x, 0) / room.polygon2D.length, y: room.polygon2D.reduce((s, p) => s + p.y, 0) / room.polygon2D.length, floorId: room.floorId, nonce: stepIndex + 1 }} />
      )}
      <Bridge />
    </>
  );
}

export default function HouseScene3D(props: { data: PresentationData; steps: TimelineStep[]; clock: React.MutableRefObject<Clock>; manual: boolean; awake: boolean; quality: "low" | "balanced" | "high"; labelsOn: boolean }) {
  const profile = RENDER_PROFILES[props.quality];
  const walkSettings: WalkSettings = useMemo(() => ({ speed: 2.2, runMultiplier: 2.2, fov: 70, eyeHeight: 1.6, collisions: true, sensitivity: 1, invertY: false, headBob: true }), []);
  return (
    <Canvas
      shadows={profile.shadows}
      dpr={[1, profile.dpr]}
      frameloop={props.awake || props.manual ? "always" : "demand"}
      gl={{ antialias: profile.antialias, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
      camera={{ fov: 40, near: 0.05, far: 800, position: [20, 20, 20] }}
    >
      <Suspense fallback={null}>
        <SceneContents {...props} walkSettings={walkSettings} />
      </Suspense>
    </Canvas>
  );
}
