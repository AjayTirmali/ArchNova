import { create } from "zustand";
import type { EntityRef, RoomType, StairType, DoorType, WindowType } from "@/types/house";
import type { FurnitureCategory } from "@/features/furniture/catalog";
import type { Point2D } from "@/types/house";

export type Tool =
  | "select"
  | "wall"
  | "line"
  | "room"
  | "rectangle"
  | "polygon"
  | "door"
  | "window"
  | "stair"
  | "column"
  | "measure";

export type ViewTab = "2d" | "3d" | "split" | "walk";
export type LeftTab = "draw" | "rooms" | "furniture" | "exterior";
export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

export interface Measurement {
  id: string;
  a: Point2D;
  b: Point2D;
  floorId: string;
}

interface EditorState {
  tool: Tool;
  view: ViewTab;
  leftTab: LeftTab;
  selection: EntityRef[];
  activeFloorId: string | null;
  snapGrid: boolean;
  snapEndpoints: boolean;
  snapAngle: boolean;
  showGrid: boolean;
  showDimensions: boolean;
  showLabels: boolean;
  ghostLower: boolean;
  drawRoomType: RoomType;
  stairType: StairType;
  doorType: DoorType;
  windowType: WindowType;
  furnitureCategory: FurnitureCategory;
  measurements: Measurement[];
  saveStatus: SaveStatus;
  saveError: string | null;
  toast: { id: number; text: string; tone: "info" | "warn" | "error" } | null;
  set: (p: Partial<EditorState>) => void;
  select: (refs: EntityRef[], additive?: boolean) => void;
  clearSelection: () => void;
  notify: (text: string, tone?: "info" | "warn" | "error") => void;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  tool: "select",
  view: "split",
  leftTab: "draw",
  selection: [],
  activeFloorId: null,
  snapGrid: true,
  snapEndpoints: true,
  snapAngle: true,
  showGrid: true,
  showDimensions: true,
  showLabels: true,
  ghostLower: true,
  drawRoomType: "living",
  stairType: "straight",
  doorType: "single",
  windowType: "sliding",
  furnitureCategory: "Living room",
  measurements: [],
  saveStatus: "idle",
  saveError: null,
  toast: null,
  set: (p) => set(p),
  select: (refs, additive) => {
    if (!additive) return set({ selection: refs });
    const cur = get().selection;
    const next = [...cur];
    for (const r of refs) {
      const i = next.findIndex((x) => x.id === r.id);
      if (i >= 0) next.splice(i, 1);
      else next.push(r);
    }
    set({ selection: next });
  },
  clearSelection: () => set({ selection: [] }),
  notify: (text, tone = "info") => set({ toast: { id: Date.now(), text, tone } }),
}));
