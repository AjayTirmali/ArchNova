import type { FurnitureItem, HousePlan, Room } from "@/types/house";
import type { PresentationData, PresentationRoom, RadarMetrics, RoomMetric } from "@/components/presentation/presentation.types";
import { centroid, dist } from "@/lib/geometry/polygon";
import { roomMeta } from "@/features/building-system/factory";
import { clamp } from "@/lib/utilities/units";

const pad = (n: number) => String(n).padStart(2, "0");

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function windowArea(plan: HousePlan, room: Room) {
  const ids = new Set(plan.walls.filter((w) => w.roomId === room.id).map((w) => w.id));
  return plan.windows.filter((w) => ids.has(w.wallId)).reduce((s, w) => s + w.width * w.height, 0);
}
function windowCount(plan: HousePlan, room: Room) {
  const ids = new Set(plan.walls.filter((w) => w.roomId === room.id).map((w) => w.id));
  return plan.windows.filter((w) => ids.has(w.wallId)).length;
}
function doorCount(plan: HousePlan, room: Room) {
  const ids = new Set(plan.walls.filter((w) => w.roomId === room.id).map((w) => w.id));
  return plan.doors.filter((w) => ids.has(w.wallId)).length;
}

function buildMetric(plan: HousePlan, room: Room, furniture: FurnitureItem[]): RoomMetric {
  const r = rng(hash(room.id));
  const wa = windowArea(plan, room);
  const ratio = wa / Math.max(1, room.area);
  switch (room.type) {
    case "kitchen": {
      const sink = furniture.find((f) => f.type === "sink");
      const stove = furniture.find((f) => f.type === "stove");
      const fridge = furniture.find((f) => f.type === "refrigerator");
      if (sink && stove && fridge) {
        const a = { x: sink.x, y: sink.y };
        const b = { x: stove.x, y: stove.y };
        const c = { x: fridge.x, y: fridge.y };
        const legs = [
          { from: "Sink", to: "Stove", length: dist(a, b) },
          { from: "Stove", to: "Fridge", length: dist(b, c) },
          { from: "Fridge", to: "Sink", length: dist(c, a) },
        ];
        return { kind: "workTriangle", points: { sink: a, stove: b, fridge: c }, legs, total: legs.reduce((s, l) => s + l.length, 0) };
      }
      return { kind: "custom", label: "Counter run", unit: "m", value: furniture.filter((f) => f.type.includes("cabinet")).reduce((s, f) => s + f.width, 0), max: 8, note: "Add a sink, stove and fridge to see the work triangle." };
    }
    case "living":
    case "dining": {
      const targetHours = clamp(1.5 + (ratio / 0.18) * 7, 1.5, 11);
      const x0 = (12 - targetHours) / 2;
      const peak = 300 / Math.max(0.05, Math.sin((Math.PI * x0) / 12));
      const series = Array.from({ length: 13 }, (_, i) => Math.max(0, Math.round(peak * Math.sin((Math.PI * i) / 12))));
      return { kind: "daylight", hours: Number(targetHours.toFixed(1)), peakLux: Math.round(peak), series };
    }
    case "bedroom":
    case "master": {
      const t = plan.walls.filter((w) => w.roomId === room.id).reduce((s, w, _, a) => s + w.thickness / a.length, 0);
      const avg = Math.round(clamp(46 - t * 70 + r() * 4, 24, 48));
      const series = Array.from({ length: 64 }, (_, i) => avg + Math.sin(i * 0.45) * 3 + Math.sin(i * 1.3 + r()) * 2 + (r() - 0.5) * 3);
      return { kind: "acoustic", avgDb: avg, series };
    }
    case "bathroom":
    case "toilet": {
      const base = clamp(2.5 + (wa / Math.max(1, room.area)) * 14, 2, 14);
      return { kind: "ventilation", ach: Array.from({ length: 12 }, (_, i) => Number((base * (0.75 + 0.25 * Math.sin((i / 11) * Math.PI)) + (r() - 0.5) * 0.4).toFixed(1))), target: 6 };
    }
    case "hallway":
    case "staircase":
      return { kind: "custom", label: "Circulation width", unit: "m", value: Number(Math.min(room.dimensions.width, room.dimensions.length).toFixed(2)), max: 2.5, note: "Clear width of the narrowest side." };
    case "balcony":
      return { kind: "custom", label: "Open-air exposure", unit: "%", value: Math.round(clamp(70 + r() * 25, 0, 100)), max: 100, note: "Share of the perimeter open to the outside." };
    case "utility":
    case "storage":
    default: {
      if (room.type === "custom") return { kind: "custom", label: "Usable floor area", unit: "m²", value: Number(room.area.toFixed(1)), max: Math.max(20, room.area * 1.5) };
      const per = [0.7, 1, 1.1, 0.85, 0.5];
      const base = 60 + wa * 190;
      return { kind: "airflow", unit: "m³/h", bars: ["Morning", "Midday", "Afternoon", "Evening", "Night"].map((label, i) => ({ label, value: Math.round(base * per[i] * (0.92 + r() * 0.16)) })) };
    }
  }
}

function radarFor(plan: HousePlan): RadarMetrics {
  const rooms = plan.floors.flatMap((f) => f.rooms);
  const habitable = rooms.filter((r) => !["toilet", "storage", "utility", "hallway", "staircase", "balcony"].includes(r.type));
  const daylight = habitable.length ? habitable.reduce((s, r) => s + Math.min(100, (windowArea(plan, r) / Math.max(1, r.area) / 0.15) * 85), 0) / habitable.length : 50;
  const withWin = rooms.filter((r) => windowCount(plan, r) > 0).length;
  const cross = rooms.filter((r) => windowCount(plan, r) > 1).length;
  const airflow = rooms.length ? (withWin / rooms.length) * 70 + (cross / rooms.length) * 30 : 50;
  const th = plan.walls.length ? plan.walls.reduce((s, w) => s + w.thickness, 0) / plan.walls.length : 0.15;
  const acoustics = clamp(48 + th * 110, 0, 100);
  const bedrooms = rooms.filter((r) => r.type === "bedroom" || r.type === "master");
  const upper = bedrooms.filter((r) => plan.floors.findIndex((f) => f.id === r.floorId) > 0).length;
  const privacy = clamp(60 + 38 * (bedrooms.length ? upper / bedrooms.length : 0.5), 0, 100);
  const circulation = clamp(55 + (rooms.some((r) => r.type === "hallway") ? 20 : 0) + (plan.staircases.length ? 10 : 0) + Math.min(15, (plan.doors.length / Math.max(1, rooms.length)) * 10), 0, 100);
  const comfort = clamp(((daylight + airflow + acoustics) / 3) * 0.9 + 8, 0, 100);
  const rnd = (v: number) => Math.round(v);
  return { daylight: rnd(daylight), airflow: rnd(airflow), acoustics: rnd(acoustics), privacy: rnd(privacy), circulation: rnd(circulation), comfort: rnd(comfort) };
}

/** Maps the canonical editor model into presentation structures. No second house model is kept. */
export function toPresentationData(plan: HousePlan): PresentationData {
  const rooms: PresentationRoom[] = [];
  let i = 1;
  for (const floor of plan.floors) {
    for (const r of floor.rooms) {
      const furniture = plan.furnitureItems.filter((f) => f.roomId === r.id);
      const c = centroid(r.polygon2D);
      const wins = windowCount(plan, r);
      const doors = doorCount(plan, r);
      rooms.push({
        id: r.id,
        index: pad(i++),
        name: r.name,
        type: r.type,
        floorId: floor.id,
        floorName: floor.name,
        floorElevation: floor.elevation,
        polygon2D: r.polygon2D,
        wallHeight: r.wallHeight,
        area: r.area,
        dimensions: r.dimensions,
        orientation: r.orientation,
        furnitureItems: furniture,
        cameraTarget: [c.x, floor.elevation + r.wallHeight * 0.4, c.y],
        metric: buildMetric(plan, r, furniture),
        summary: `${roomMeta(r.type).label} on the ${floor.name.toLowerCase()} with ${wins} window${wins === 1 ? "" : "s"}, ${doors} door${doors === 1 ? "" : "s"} and ${furniture.length} furnishing item${furniture.length === 1 ? "" : "s"}.`,
      });
    }
  }
  const radar = radarFor(plan);
  const vals = Object.values(radar);
  return {
    housePlan: plan,
    rooms,
    metadata: {
      totalArea: plan.metadata.totalArea,
      ceilingHeight: plan.metadata.ceilingHeight,
      totalRooms: rooms.length,
      radarMetrics: radar,
      overallScore: Math.round(vals.reduce((s, v) => s + v, 0) / vals.length),
    },
  };
}
