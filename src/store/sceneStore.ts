import { create } from "zustand";
import type { RenderProfile } from "@/features/materials/library";

export type CameraPresetName = "front" | "rear" | "left" | "right" | "top" | "iso" | "reset" | "room";
export type FloorMode = "all" | "below" | "isolate";
export type SectionAxis = "none" | "x" | "z";

interface SceneState {
  quality: RenderProfile;
  autoQuality: boolean;
  showGrid: boolean;
  showLabels: boolean;
  showMeasurements: boolean;
  showWalls: boolean;
  showCeilings: boolean;
  showRoof: boolean;
  showFurniture: boolean;
  showLighting: boolean;
  showExterior: boolean;
  showStairs: boolean;
  floorMode: FloorMode;
  exploded: boolean;
  explodeGap: number;
  cutaway: boolean;
  cutawayHeight: number;
  sectionAxis: SectionAxis;
  sectionPos: number;
  isolateRoom: boolean;
  gizmoMode: "translate" | "rotate";
  gizmoEnabled: boolean;
  camera: { preset: CameraPresetName; nonce: number; target?: [number, number, number] };
  walk: {
    speed: number;
    runMultiplier: number;
    fov: number;
    eyeHeight: number;
    collisions: boolean;
    sensitivity: number;
    invertY: boolean;
    headBob: boolean;
    spawn: { x: number; y: number; floorId: string; yaw?: number; nonce: number } | null;
  };
  set: (p: Partial<SceneState>) => void;
  setWalk: (p: Partial<SceneState["walk"]>) => void;
  goCamera: (preset: CameraPresetName, target?: [number, number, number]) => void;
}

export const useSceneStore = create<SceneState>((set) => ({
  quality: "balanced",
  autoQuality: true,
  showGrid: true,
  showLabels: false,
  showMeasurements: false,
  showWalls: true,
  showCeilings: true,
  showRoof: false,
  showFurniture: true,
  showLighting: true,
  showExterior: true,
  showStairs: true,
  floorMode: "all",
  exploded: false,
  explodeGap: 2.5,
  cutaway: false,
  cutawayHeight: 1.6,
  sectionAxis: "none",
  sectionPos: 8,
  isolateRoom: false,
  gizmoMode: "translate",
  gizmoEnabled: true,
  camera: { preset: "iso", nonce: 0 },
  walk: {
    speed: 2.2,
    runMultiplier: 2.2,
    fov: 70,
    eyeHeight: 1.65,
    collisions: true,
    sensitivity: 1,
    invertY: false,
    headBob: true,
    spawn: null,
  },
  set: (p) => set(p),
  setWalk: (p) => set((s) => ({ walk: { ...s.walk, ...p } })),
  goCamera: (preset, target) => set((s) => ({ camera: { preset, nonce: s.camera.nonce + 1, target } })),
}));
