"use client";

import { Suspense, useEffect, useMemo } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { Grid, PerformanceMonitor, Sky } from "@react-three/drei";
import type { EntityRef, HousePlan } from "@/types/house";
import { useHouseStore } from "@/store/houseStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { RENDER_PROFILES } from "@/features/materials/library";
import { disposeMaterialCaches } from "@/features/materials/textures";
import { HouseModel } from "./HouseModel";
import { CameraController, planBounds } from "./CameraController";
import { WalkController } from "./WalkController";
import { SelectionGizmo } from "./SelectionGizmo";
import { registerCapture } from "./sceneBridge";
import type { ModelOptions } from "./modelTypes";

function Lighting({ plan, mode }: { plan: HousePlan; mode: "orbit" | "walk" }) {
  const scene = useSceneStore();
  const profile = RENDER_PROFILES[scene.quality];
  const b = useMemo(() => planBounds(plan), [plan]);
  const t = plan.exterior.timeOfDay;
  const ang = ((t - 6) / 12) * Math.PI;
  const sun = Math.sin(ang);
  const day = Math.max(0, sun);
  const sunPos = new THREE.Vector3(b.cx + Math.cos(ang) * 40, Math.max(6, sun * 45), b.cz + 22);
  const extent = Math.max(plan.metadata.plotWidth, plan.metadata.plotLength) * 0.75;
  return (
    <>
      <ambientLight intensity={mode === "walk" ? 0.55 + day * 0.35 : 0.65 + day * 0.35} color={day > 0.05 ? "#ffffff" : "#8aa4ff"} />
      <hemisphereLight args={["#cfe3ff", "#6b5a45", 0.35 + day * 0.4]} />
      <directionalLight
        position={sunPos}
        intensity={day > 0.02 ? 1.2 + day * 2.2 : 0.25}
        color={day > 0.02 ? "#fff2dc" : "#7f9bff"}
        castShadow={profile.shadows}
        shadow-mapSize={[profile.shadowMap, profile.shadowMap]}
        shadow-camera-left={-extent}
        shadow-camera-right={extent}
        shadow-camera-top={extent}
        shadow-camera-bottom={-extent}
        shadow-camera-near={1}
        shadow-camera-far={150}
        shadow-bias={-0.0004}
        target-position={[b.cx, 0, b.cz]}
      />
      {(mode === "walk" || scene.showExterior) && <Sky distance={4000} sunPosition={[sunPos.x, Math.max(-2, sun * 60), sunPos.z]} turbidity={6} rayleigh={day > 0.05 ? 1.4 : 0.3} mieCoefficient={0.006} />}
    </>
  );
}

function Clipping({ plan }: { plan: HousePlan }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const scene = useSceneStore();
  useEffect(() => {
    const planes: THREE.Plane[] = [];
    if (scene.cutaway) planes.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), scene.cutawayHeight));
    if (scene.sectionAxis === "x") planes.push(new THREE.Plane(new THREE.Vector3(-1, 0, 0), scene.sectionPos));
    if (scene.sectionAxis === "z") planes.push(new THREE.Plane(new THREE.Vector3(0, 0, -1), scene.sectionPos));
    gl.clippingPlanes = planes;
    invalidate();
    return () => {
      gl.clippingPlanes = [];
    };
  }, [gl, invalidate, scene.cutaway, scene.cutawayHeight, scene.sectionAxis, scene.sectionPos, plan.floors.length]);
  return null;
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

export default function HouseScene({ mode }: { mode: "orbit" | "walk" }) {
  const plan = useHouseStore((s) => s.plan);
  const selection = useEditorStore((s) => s.selection);
  const activeFloorId = useEditorStore((s) => s.activeFloorId);
  const scene = useSceneStore();
  const profile = RENDER_PROFILES[scene.quality];

  useEffect(() => () => disposeMaterialCaches(), []);

  const selected = useMemo(() => new Set(selection.map((s) => s.id)), [selection]);
  const selRoom = selection.find((s) => s.kind === "room");
  const walk = mode === "walk";
  const t = plan?.exterior.timeOfDay ?? 14;
  const opts: ModelOptions = {
    floorMode: scene.floorMode,
    activeFloorId,
    showWalls: scene.showWalls,
    showCeilings: scene.showCeilings || walk,
    showRoof: scene.showRoof && !walk,
    showFurniture: scene.showFurniture,
    showStairs: scene.showStairs,
    showExterior: scene.showExterior || walk,
    showLights: scene.showLighting,
    showLabels: scene.showLabels && !walk,
    showMeasurements: scene.showMeasurements && !walk,
    exploded: scene.exploded && !walk,
    explodeGap: scene.explodeGap,
    isolateRoomId: scene.isolateRoom && selRoom ? selRoom.id : null,
    texSize: profile.texture,
    shadows: profile.shadows,
    lightsLimit: walk ? profile.lights + 3 : profile.lights,
    night: t < 6 || t > 19,
    selected: walk ? new Set() : selected,
    onSelect: walk ? undefined : (ref: EntityRef, additive: boolean) => useEditorStore.getState().select([ref], additive),
  };

  if (!plan) return null;
  return (
    <Canvas
      shadows={profile.shadows}
      dpr={[1, profile.dpr]}
      frameloop={walk ? "always" : "demand"}
      gl={{ antialias: profile.antialias, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
      camera={{ fov: 45, near: 0.1, far: 1500, position: [24, 18, 30] }}
      onPointerMissed={() => !walk && useEditorStore.getState().clearSelection()}
    >
      <color attach="background" args={[scene.showExterior || walk ? "#9ec3e8" : "#0b1220"]} />
      <Suspense fallback={null}>
        <Lighting plan={plan} mode={mode} />
        <HouseModel plan={plan} opts={opts} />
        {!walk && !scene.showExterior && scene.showGrid && <Grid position={[plan.metadata.plotWidth / 2, -0.03, plan.metadata.plotLength / 2]} args={[200, 200]} cellSize={1} sectionSize={5} cellColor="#1c2943" sectionColor="#2d4a7a" fadeDistance={90} infiniteGrid />}
        {!walk && <SelectionGizmo selection={selection} />}
      </Suspense>
      {walk ? (
        <WalkController plan={plan} settings={scene.walk} spawn={scene.walk.spawn} />
      ) : (
        <CameraController plan={plan} />
      )}
      {scene.autoQuality && walk && (
        <PerformanceMonitor
          onDecline={() => {
            const s = useSceneStore.getState();
            if (s.quality === "high") s.set({ quality: "balanced" });
            else if (s.quality === "balanced") s.set({ quality: "low" });
          }}
        />
      )}
      <Clipping plan={plan} />
      <Bridge />
    </Canvas>
  );
}
