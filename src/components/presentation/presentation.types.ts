import type { FurnitureItem, HousePlan, Point2D, RoomType } from "@/types/house";

/** Radar dimensions (0–100). Heuristic design indicators, not a physical simulation. */
export interface RadarMetrics {
  daylight: number;
  airflow: number;
  acoustics: number;
  privacy: number;
  circulation: number;
  comfort: number;
}

export interface PresentationMetadata {
  totalArea: number;
  ceilingHeight: number;
  totalRooms: number;
  overallScore: number;
  radarMetrics: RadarMetrics;
}

/** Discriminated union: the `kind` tag selects the visualisation automatically. */
export type RoomMetric =
  | { kind: "daylight"; hours: number; peakLux: number; series: number[] }
  | { kind: "acoustic"; avgDb: number; series: number[] }
  | { kind: "airflow"; bars: { label: string; value: number }[]; unit: "m³/h" }
  | { kind: "workTriangle"; points: { sink: Point2D; stove: Point2D; fridge: Point2D }; legs: { from: string; to: string; length: number }[]; total: number }
  | { kind: "ventilation"; ach: number[]; target: number }
  | { kind: "custom"; label: string; unit: string; value: number; max: number; note?: string };

export interface PresentationRoom {
  id: string;
  /** zero-padded display index, "01" … */
  index: string;
  name: string;
  type: RoomType;
  floorId: string;
  floorName: string;
  floorElevation: number;
  polygon2D: Point2D[];
  wallHeight: number;
  area: number;
  dimensions: { width: number; length: number };
  orientation: string;
  furnitureItems: FurnitureItem[];
  cameraTarget: [number, number, number];
  metric: RoomMetric;
  summary: string;
}

export interface PresentationData {
  housePlan: HousePlan;
  metadata: PresentationMetadata;
  rooms: PresentationRoom[];
}

export type StepKind = "blueprint" | "room" | "overview" | "walkthrough";

export interface TimelineStep {
  index: number;
  kind: StepKind;
  roomId?: string;
  /** seconds */
  duration: number;
  label: string;
  /** "STEP 03 / 08" style counters */
  counter: string;
}
