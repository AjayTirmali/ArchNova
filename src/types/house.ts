/**
 * HomeCraft canonical data model.
 *
 * COORDINATE SYSTEM (single source of truth):
 *  - All architectural dimensions are stored in METRES (SI). Display units (ft/m) are a view concern.
 *  - 2D plan: x → right, y → down (screen space). Plot origin (0,0) is the top-left corner. Plan "up" is North.
 *  - 3D world: 1 Three.js unit = 1 metre. plan (x, y) → world (x, elevation, z = y).
 *  - Rotations are stored in DEGREES, clockwise in plan view. 3D rotation.y = -degrees * PI / 180.
 */

export interface Point2D {
  x: number;
  y: number;
}

export type MeasurementUnit = "ft" | "m";

export type RoomType =
  | "living"
  | "bedroom"
  | "master"
  | "kitchen"
  | "dining"
  | "bathroom"
  | "toilet"
  | "balcony"
  | "hallway"
  | "utility"
  | "staircase"
  | "storage"
  | "custom";

export type BuildingType = "villa" | "apartment" | "duplex" | "bungalow" | "townhouse";

export type LightTemp = "warm" | "neutral" | "cool";

export interface Room {
  id: string;
  floorId: string;
  name: string;
  type: RoomType;
  polygon2D: Point2D[];
  /** m² — derived */
  area: number;
  wallHeight: number;
  /** bounding dimensions in metres — derived */
  dimensions: { width: number; length: number };
  /** compass label — derived */
  orientation: string;
  floorMaterialId: string;
  ceilingMaterialId: string;
  wallMaterialId: string;
  wallColor?: string;
  skirting: boolean;
  wallPanels: boolean;
  ceilingStyle: "flat" | "false";
  recessedLights: boolean;
  ceilingFan: boolean;
  lightIntensity: number; // 0..1
  lightTemp: LightTemp;
  locked: boolean;
  visible: boolean;
}

export interface Floor {
  id: string;
  name: string;
  /** metres above ground datum (top of finished slab) */
  elevation: number;
  floorThickness: number;
  /** floor-to-floor height */
  height: number;
  visible: boolean;
  locked: boolean;
  rooms: Room[];
}

export interface Wall {
  id: string;
  floorId: string;
  /** when set the wall is generated from a room edge and kept in sync with the room polygon */
  roomId?: string;
  edgeIndex?: number;
  start: Point2D;
  end: Point2D;
  thickness: number;
  height: number;
  materialId: string;
  locked: boolean;
  visible: boolean;
}

export type DoorType = "single" | "double" | "sliding";

export interface Door {
  id: string;
  floorId: string;
  wallId: string;
  /** distance of the door centre from wall start (m) */
  offset: number;
  width: number;
  height: number;
  type: DoorType;
  swing: "left" | "right";
  /** 0..100 degrees */
  openAngle: number;
  color: string;
  frameThickness: number;
  locked: boolean;
}

export type WindowType = "fixed" | "sliding" | "casement";

export interface WindowItem {
  id: string;
  floorId: string;
  wallId: string;
  offset: number;
  width: number;
  height: number;
  sill: number;
  type: WindowType;
  glassOpacity: number;
  frameColor: string;
  frameThickness: number;
  locked: boolean;
}

export interface Column {
  id: string;
  floorId: string;
  x: number;
  y: number;
  size: number;
  shape: "square" | "round";
  materialId: string;
  locked: boolean;
}

export type StairType = "straight" | "L" | "U" | "spiral";
export type RailingType = "none" | "glass" | "metal" | "wood";

export interface Staircase {
  id: string;
  floorId: string;
  toFloorId?: string;
  /** plan position of the start (centre of first riser edge) */
  x: number;
  y: number;
  rotation: number;
  type: StairType;
  width: number;
  totalRise: number;
  steps: number; // number of risers
  treadDepth: number;
  landingLength: number;
  landingWidth: number;
  turn: "left" | "right";
  style: "solid" | "open";
  materialId: string;
  railing: RailingType;
  handrailHeight: number;
  locked: boolean;
}

export type FurnitureType = string;

export interface FurnitureItem {
  id: string;
  floorId: string;
  roomId?: string;
  type: FurnitureType;
  name: string;
  x: number;
  y: number;
  /** vertical offset above the floor (m) */
  elevation: number;
  rotation: number;
  width: number;
  depth: number;
  height: number;
  color: string;
  materialId?: string;
  locked: boolean;
  visible: boolean;
}

export interface ExteriorConfiguration {
  wallMaterialId: string;
  wallColor?: string;
  roofType: "flat" | "gable" | "none";
  roofMaterialId: string;
  roofPitch: number; // degrees (gable)
  roofOverhang: number;
  parapetHeight: number;
  drainage: boolean;
  compoundWall: { enabled: boolean; height: number; materialId: string };
  gate: { enabled: boolean; width: number };
  driveway: { enabled: boolean; width: number; parking: boolean };
  garden: { lawn: boolean; trees: number; seed: number };
  lighting: boolean;
  balconyRailing: RailingType;
  timeOfDay: number; // 0..24
}

export interface PlanMetadata {
  plotWidth: number;
  plotLength: number;
  /** built-up area (sum of room areas) — derived */
  totalArea: number;
  ceilingHeight: number;
  totalFloors: number;
  measurementUnit: MeasurementUnit;
  buildingType: BuildingType;
  gridSize: number;
}

export interface HousePlan {
  schemaVersion: 1;
  id: string;
  name: string;
  metadata: PlanMetadata;
  floors: Floor[];
  walls: Wall[];
  doors: Door[];
  windows: WindowItem[];
  columns: Column[];
  staircases: Staircase[];
  furnitureItems: FurnitureItem[];
  exterior: ExteriorConfiguration;
}

export type EntityKind = "room" | "wall" | "door" | "window" | "column" | "stair" | "furniture";

export interface EntityRef {
  kind: EntityKind;
  id: string;
}

export interface ValidationIssue {
  id: string;
  severity: "error" | "warning" | "info";
  category: string;
  message: string;
  entity?: EntityRef;
  floorId?: string;
}
