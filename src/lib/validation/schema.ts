import { z } from "zod";
import type { HousePlan } from "@/types/house";

/** Strip control characters / angle brackets and clamp length: project metadata is untrusted input. */
export const cleanText = (max = 80) =>
  z
    .string()
    .transform((s) => s.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max))
    .pipe(z.string().min(1));

const num = z.number().finite().min(-100000).max(100000);
const pos = z.number().finite().min(0).max(100000);
const id = z.string().min(1).max(80);
const color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/);
const pt = z.object({ x: num, y: num });
const roomType = z.enum(["living", "bedroom", "master", "kitchen", "dining", "bathroom", "toilet", "balcony", "hallway", "utility", "staircase", "storage", "custom"]);
const railing = z.enum(["none", "glass", "metal", "wood"]);

const room = z.object({
  id,
  floorId: id,
  name: cleanText(60),
  type: roomType,
  polygon2D: z.array(pt).min(3).max(64),
  area: pos,
  wallHeight: z.number().min(0.6).max(12),
  dimensions: z.object({ width: pos, length: pos }),
  orientation: z.string().max(40),
  floorMaterialId: id,
  ceilingMaterialId: id,
  wallMaterialId: id,
  wallColor: color.optional(),
  skirting: z.boolean(),
  wallPanels: z.boolean(),
  ceilingStyle: z.enum(["flat", "false"]),
  recessedLights: z.boolean(),
  ceilingFan: z.boolean(),
  lightIntensity: z.number().min(0).max(1),
  lightTemp: z.enum(["warm", "neutral", "cool"]),
  locked: z.boolean(),
  visible: z.boolean(),
});

const floor = z.object({
  id,
  name: cleanText(40),
  elevation: z.number().min(-10).max(200),
  floorThickness: z.number().min(0.05).max(1),
  height: z.number().min(2).max(10),
  visible: z.boolean(),
  locked: z.boolean(),
  rooms: z.array(room).max(200),
});

const wall = z.object({
  id,
  floorId: id,
  roomId: id.optional(),
  edgeIndex: z.number().int().min(0).max(64).optional(),
  start: pt,
  end: pt,
  thickness: z.number().min(0.03).max(1.5),
  height: z.number().min(0.5).max(15),
  materialId: id,
  locked: z.boolean(),
  visible: z.boolean(),
});

const door = z.object({
  id, floorId: id, wallId: id,
  offset: num, width: z.number().min(0.3).max(6), height: z.number().min(1).max(4),
  type: z.enum(["single", "double", "sliding"]), swing: z.enum(["left", "right"]),
  openAngle: z.number().min(0).max(120), color, frameThickness: z.number().min(0).max(0.3), locked: z.boolean(),
});

const windowItem = z.object({
  id, floorId: id, wallId: id,
  offset: num, width: z.number().min(0.2).max(8), height: z.number().min(0.2).max(4), sill: z.number().min(0).max(3),
  type: z.enum(["fixed", "sliding", "casement"]), glassOpacity: z.number().min(0).max(1), frameColor: color,
  frameThickness: z.number().min(0).max(0.3), locked: z.boolean(),
});

const column = z.object({ id, floorId: id, x: num, y: num, size: z.number().min(0.1).max(2), shape: z.enum(["square", "round"]), materialId: id, locked: z.boolean() });

const stair = z.object({
  id, floorId: id, toFloorId: id.optional(), x: num, y: num, rotation: z.number().min(-720).max(720),
  type: z.enum(["straight", "L", "U", "spiral"]), width: z.number().min(0.4).max(5), totalRise: z.number().min(0.3).max(10),
  steps: z.number().int().min(2).max(60), treadDepth: z.number().min(0.1).max(0.6), landingLength: z.number().min(0).max(5), landingWidth: z.number().min(0).max(8),
  turn: z.enum(["left", "right"]), style: z.enum(["solid", "open"]), materialId: id, railing, handrailHeight: z.number().min(0.5).max(1.5), locked: z.boolean(),
});

const furniture = z.object({
  id, floorId: id, roomId: id.optional(), type: z.string().min(1).max(60), name: cleanText(60),
  x: num, y: num, elevation: z.number().min(0).max(10), rotation: z.number().min(-720).max(720),
  width: z.number().min(0.02).max(20), depth: z.number().min(0.02).max(20), height: z.number().min(0.01).max(10),
  color, materialId: id.optional(), locked: z.boolean(), visible: z.boolean(),
});

const exterior = z.object({
  wallMaterialId: id, wallColor: color.optional(), roofType: z.enum(["flat", "gable", "none"]), roofMaterialId: id,
  roofPitch: z.number().min(5).max(60), roofOverhang: z.number().min(0).max(3), parapetHeight: z.number().min(0).max(2), drainage: z.boolean(),
  compoundWall: z.object({ enabled: z.boolean(), height: z.number().min(0.5).max(4), materialId: id }),
  gate: z.object({ enabled: z.boolean(), width: z.number().min(1).max(8) }),
  driveway: z.object({ enabled: z.boolean(), width: z.number().min(1.5).max(10), parking: z.boolean() }),
  garden: z.object({ lawn: z.boolean(), trees: z.number().int().min(0).max(60), seed: z.number().int().min(0).max(100000) }),
  lighting: z.boolean(), balconyRailing: railing, timeOfDay: z.number().min(0).max(24),
});

export const housePlanSchema = z.object({
  schemaVersion: z.literal(1),
  id,
  name: cleanText(80),
  metadata: z.object({
    plotWidth: z.number().min(3).max(500), plotLength: z.number().min(3).max(500), totalArea: pos,
    ceilingHeight: z.number().min(2).max(6), totalFloors: z.number().int().min(1).max(20),
    measurementUnit: z.enum(["ft", "m"]), buildingType: z.enum(["villa", "apartment", "duplex", "bungalow", "townhouse"]),
    gridSize: z.number().min(0.05).max(2),
  }),
  floors: z.array(floor).min(1).max(20),
  walls: z.array(wall).max(3000),
  doors: z.array(door).max(1000),
  windows: z.array(windowItem).max(1000),
  columns: z.array(column).max(500),
  staircases: z.array(stair).max(60),
  furnitureItems: z.array(furniture).max(3000),
  exterior,
});

export type ParseResult = { ok: true; plan: HousePlan } | { ok: false; error: string };

export function parsePlan(input: unknown): ParseResult {
  const r = housePlanSchema.safeParse(input);
  if (!r.success) {
    const first = r.error.issues[0];
    return { ok: false, error: `${first.path.join(".") || "plan"}: ${first.message}` };
  }
  return { ok: true, plan: r.data as unknown as HousePlan };
}

export const projectCreateSchema = z.object({ plan: housePlanSchema });
export const projectUpdateSchema = z.object({ plan: housePlanSchema, label: z.string().max(80).optional(), createVersion: z.boolean().optional() });
