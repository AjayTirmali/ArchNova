import type {
  BuildingType,
  ExteriorConfiguration,
  Floor,
  HousePlan,
  MeasurementUnit,
  Room,
  RoomType,
  Staircase,
  Point2D,
} from "@/types/house";
import { newId } from "@/lib/utilities/units";

export interface RoomTypeMeta {
  type: RoomType;
  label: string;
  color: string;
  width: number;
  length: number;
  floor: string;
  wall: string;
}

export const ROOM_TYPES: RoomTypeMeta[] = [
  { type: "living", label: "Living room", color: "#3b82f6", width: 5, length: 4.5, floor: "oak", wall: "paint-warm" },
  { type: "bedroom", label: "Bedroom", color: "#8b5cf6", width: 3.6, length: 3.6, floor: "oak", wall: "paint-blue" },
  { type: "master", label: "Master bedroom", color: "#a855f7", width: 4.5, length: 4.2, floor: "walnut", wall: "paint-sage" },
  { type: "kitchen", label: "Kitchen", color: "#f59e0b", width: 3.6, length: 3.2, floor: "tile-grey", wall: "paint-white" },
  { type: "dining", label: "Dining room", color: "#ef4444", width: 3.6, length: 3.4, floor: "oak", wall: "paint-terracotta" },
  { type: "bathroom", label: "Bathroom", color: "#06b6d4", width: 2.4, length: 2.6, floor: "tile-white", wall: "paint-white" },
  { type: "toilet", label: "Toilet", color: "#14b8a6", width: 1.5, length: 1.8, floor: "tile-white", wall: "paint-white" },
  { type: "balcony", label: "Balcony", color: "#84cc16", width: 3.6, length: 1.6, floor: "tile-terracotta", wall: "paint-white" },
  { type: "hallway", label: "Hallway", color: "#64748b", width: 3, length: 4, floor: "marble", wall: "paint-white" },
  { type: "utility", label: "Utility room", color: "#78716c", width: 2, length: 2, floor: "tile-grey", wall: "paint-white" },
  { type: "staircase", label: "Staircase area", color: "#0ea5e9", width: 2.4, length: 4.4, floor: "marble", wall: "paint-white" },
  { type: "storage", label: "Storage", color: "#a3a3a3", width: 2, length: 2, floor: "concrete", wall: "paint-grey" },
  { type: "custom", label: "Custom room", color: "#22c55e", width: 4, length: 4, floor: "oak", wall: "paint-white" },
];

export const ROOM_META = new Map(ROOM_TYPES.map((r) => [r.type, r]));
export const roomMeta = (t: RoomType) => ROOM_META.get(t) ?? ROOM_TYPES[ROOM_TYPES.length - 1];

export function defaultExterior(): ExteriorConfiguration {
  return {
    wallMaterialId: "paint-white",
    roofType: "flat",
    roofMaterialId: "roof-concrete",
    roofPitch: 25,
    roofOverhang: 0.5,
    parapetHeight: 0.6,
    drainage: true,
    compoundWall: { enabled: true, height: 1.8, materialId: "brick-white" },
    gate: { enabled: true, width: 3.2 },
    driveway: { enabled: true, width: 3, parking: true },
    garden: { lawn: true, trees: 8, seed: 7 },
    lighting: true,
    balconyRailing: "glass",
    timeOfDay: 14,
  };
}

export function floorName(index: number): string {
  return ["Ground Floor", "First Floor", "Second Floor", "Third Floor"][index] ?? `Floor ${index}`;
}

export function createFloor(index: number, elevation: number, ceilingHeight: number, thickness = 0.2): Floor {
  return {
    id: newId("floor"),
    name: floorName(index),
    elevation,
    floorThickness: thickness,
    height: ceilingHeight + thickness,
    visible: true,
    locked: false,
    rooms: [],
  };
}

export function createRoomObject(floorId: string, polygon: Point2D[], type: RoomType, wallHeight: number, name?: string): Room {
  const meta = roomMeta(type);
  return {
    id: newId("room"),
    floorId,
    name: name ?? meta.label,
    type,
    polygon2D: polygon,
    area: 0,
    wallHeight: type === "balcony" ? 1.05 : wallHeight,
    dimensions: { width: 0, length: 0 },
    orientation: "Central",
    floorMaterialId: meta.floor,
    ceilingMaterialId: "ceiling-white",
    wallMaterialId: meta.wall,
    skirting: type !== "balcony",
    wallPanels: false,
    ceilingStyle: "flat",
    recessedLights: type !== "balcony",
    ceilingFan: type === "bedroom" || type === "master" || type === "living",
    lightIntensity: 0.8,
    lightTemp: "warm",
    locked: false,
    visible: true,
  };
}

export interface NewProjectOptions {
  name: string;
  plotWidth: number;
  plotLength: number;
  unit: MeasurementUnit;
  floors: number;
  buildingType: BuildingType;
  ceilingHeight: number;
}

export function createBlankPlan(o: NewProjectOptions): HousePlan {
  const floors: Floor[] = [];
  let elev = 0;
  for (let i = 0; i < o.floors; i++) {
    const f = createFloor(i, elev, o.ceilingHeight);
    floors.push(f);
    elev += f.height;
  }
  return {
    schemaVersion: 1,
    id: newId("plan"),
    name: o.name,
    metadata: {
      plotWidth: o.plotWidth,
      plotLength: o.plotLength,
      totalArea: 0,
      ceilingHeight: o.ceilingHeight,
      totalFloors: floors.length,
      measurementUnit: o.unit,
      buildingType: o.buildingType,
      gridSize: o.unit === "ft" ? 0.3048 : 0.25,
    },
    floors,
    walls: [],
    doors: [],
    windows: [],
    columns: [],
    staircases: [],
    furnitureItems: [],
    exterior: defaultExterior(),
  };
}

export function defaultStair(floorId: string, x: number, y: number, totalRise: number, toFloorId?: string): Staircase {
  const steps = Math.max(2, Math.ceil(totalRise / 0.18));
  return {
    id: newId("stair"),
    floorId,
    toFloorId,
    x,
    y,
    rotation: 0,
    type: "straight",
    width: 1,
    totalRise,
    steps,
    treadDepth: 0.27,
    landingLength: 1,
    landingWidth: 1,
    turn: "right",
    style: "solid",
    materialId: "concrete",
    railing: "metal",
    handrailHeight: 0.9,
    locked: false,
  };
}
