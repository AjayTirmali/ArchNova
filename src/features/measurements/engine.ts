import type { HousePlan, ValidationIssue } from "@/types/house";
import { bbox, dist, isSimplePolygon, orientedRect, pointInPolygon, polygonsOverlap, projectOnSegment } from "@/lib/geometry/polygon";
import { validateStair } from "@/features/staircase/stairs";

export interface FloorStats {
  floorId: string;
  name: string;
  roomCount: number;
  floorArea: number;
  ceilingArea: number;
  wallLength: number;
  wallSurfaceArea: number;
}

export interface PlanStats {
  plotArea: number;
  builtUpArea: number;
  footprintArea: number;
  buildingHeight: number;
  totalWallLength: number;
  totalWallSurface: number;
  doorCount: number;
  windowCount: number;
  roomCount: number;
  floors: FloorStats[];
}

/** Centralised calculation engine — single place for derived architectural quantities. */
export function computeStats(plan: HousePlan): PlanStats {
  const floors: FloorStats[] = plan.floors.map((f) => {
    const walls = plan.walls.filter((w) => w.floorId === f.id);
    const wallLength = walls.reduce((s, w) => s + dist(w.start, w.end), 0);
    const openings =
      plan.doors.filter((o) => o.floorId === f.id).reduce((s, o) => s + o.width * o.height, 0) +
      plan.windows.filter((o) => o.floorId === f.id).reduce((s, o) => s + o.width * o.height, 0);
    const surface = walls.reduce((s, w) => s + dist(w.start, w.end) * w.height * 2, 0) - openings * 2;
    const area = f.rooms.reduce((s, r) => s + r.area, 0);
    return { floorId: f.id, name: f.name, roomCount: f.rooms.length, floorArea: area, ceilingArea: area, wallLength, wallSurfaceArea: Math.max(0, surface) };
  });
  const top = plan.floors[plan.floors.length - 1];
  const topWall = top ? Math.max(0, ...top.rooms.map((r) => r.wallHeight), 2.4) : 0;
  return {
    plotArea: plan.metadata.plotWidth * plan.metadata.plotLength,
    builtUpArea: floors.reduce((s, f) => s + f.floorArea, 0),
    footprintArea: floors[0]?.floorArea ?? 0,
    buildingHeight: top ? top.elevation + topWall : 0,
    totalWallLength: floors.reduce((s, f) => s + f.wallLength, 0),
    totalWallSurface: floors.reduce((s, f) => s + f.wallSurfaceArea, 0),
    doorCount: plan.doors.length,
    windowCount: plan.windows.length,
    roomCount: plan.floors.reduce((s, f) => s + f.rooms.length, 0),
    floors,
  };
}

/**
 * Architectural design validation (advisory). This is NOT structural engineering and NOT a
 * building-code or legal approval.
 */
export function validatePlan(plan: HousePlan): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (i: Omit<ValidationIssue, "id"> & { key: string }) => issues.push({ ...i, id: i.key });
  const { plotWidth, plotLength } = plan.metadata;

  plan.floors.forEach((f, idx) => {
    if (idx > 0 && f.elevation <= plan.floors[idx - 1].elevation + 0.5)
      add({ key: `elev:${f.id}`, severity: "error", category: "floor-elevation", message: `${f.name}: elevation must be above the floor below.`, floorId: f.id });
    if (idx > 0) {
      const gap = f.elevation - plan.floors[idx - 1].elevation;
      const below = plan.floors[idx - 1];
      if (Math.abs(gap - below.height) > 0.02)
        add({ key: `gap:${f.id}`, severity: "warning", category: "floor-elevation", message: `${f.name}: elevation gap ${gap.toFixed(2)} m differs from the floor-to-floor height ${below.height.toFixed(2)} m of the floor below.`, floorId: f.id });
    }
    for (const r of f.rooms) {
      const ref = { kind: "room" as const, id: r.id };
      if (r.polygon2D.length < 3 || !isSimplePolygon(r.polygon2D))
        add({ key: `poly:${r.id}`, severity: "error", category: "invalid-polygon", message: `${r.name}: invalid or self-intersecting room polygon.`, entity: ref, floorId: f.id });
      else if (r.area < 1)
        add({ key: `small:${r.id}`, severity: "warning", category: "invalid-polygon", message: `${r.name}: room area is under 1 m².`, entity: ref, floorId: f.id });
      if (r.polygon2D.some((p) => p.x < -0.01 || p.y < -0.01 || p.x > plotWidth + 0.01 || p.y > plotLength + 0.01))
        add({ key: `plot:${r.id}`, severity: "warning", category: "plot", message: `${r.name}: extends beyond the plot boundary.`, entity: ref, floorId: f.id });
      const maxH = f.height - f.floorThickness + 0.01;
      if (r.wallHeight > maxH)
        add({ key: `wh:${r.id}`, severity: "warning", category: "inconsistent-dimensions", message: `${r.name}: wall height ${r.wallHeight.toFixed(2)} m exceeds the available storey height ${maxH.toFixed(2)} m.`, entity: ref, floorId: f.id });
    }
    for (let i = 0; i < f.rooms.length; i++)
      for (let j = i + 1; j < f.rooms.length; j++)
        if (polygonsOverlap(f.rooms[i].polygon2D, f.rooms[j].polygon2D))
          add({ key: `ovl:${f.rooms[i].id}:${f.rooms[j].id}`, severity: "warning", category: "overlapping-rooms", message: `${f.name}: "${f.rooms[i].name}" overlaps "${f.rooms[j].name}".`, entity: { kind: "room", id: f.rooms[i].id }, floorId: f.id });
  });

  // walls
  const wallById = new Map(plan.walls.map((w) => [w.id, w]));
  for (const w of plan.walls) {
    if (w.roomId) continue;
    const len = dist(w.start, w.end);
    if (len < 0.1) add({ key: `wz:${w.id}`, severity: "error", category: "invalid-wall", message: "A wall has near-zero length.", entity: { kind: "wall", id: w.id }, floorId: w.floorId });
    const connect = (p: { x: number; y: number }) =>
      plan.walls.some((o) => o.id !== w.id && o.floorId === w.floorId && projectOnSegment(p, o.start, o.end).distance < Math.max(0.08, o.thickness));
    if (!connect(w.start) || !connect(w.end))
      add({ key: `disc:${w.id}`, severity: "info", category: "disconnected-walls", message: "A freestanding wall has an unconnected end (possible gap).", entity: { kind: "wall", id: w.id }, floorId: w.floorId });
  }

  // openings
  const check = (kind: "door" | "window", list: { id: string; wallId: string; offset: number; width: number; floorId: string }[]) => {
    const byWall = new Map<string, typeof list>();
    for (const o of list) {
      const w = wallById.get(o.wallId);
      if (!w) {
        add({ key: `${kind}-nowall:${o.id}`, severity: "error", category: `${kind}-outside`, message: `A ${kind} is not attached to any wall.`, entity: { kind, id: o.id }, floorId: o.floorId });
        continue;
      }
      const len = dist(w.start, w.end);
      if (o.offset - o.width / 2 < -0.01 || o.offset + o.width / 2 > len + 0.01)
        add({ key: `${kind}-out:${o.id}`, severity: "error", category: `${kind}-outside`, message: `A ${kind} (${o.width.toFixed(2)} m wide) does not fit inside its ${len.toFixed(2)} m wall.`, entity: { kind, id: o.id }, floorId: o.floorId });
      const arr = byWall.get(w.id) ?? [];
      arr.push(o);
      byWall.set(w.id, arr);
    }
    return byWall;
  };
  const dm = check("door", plan.doors);
  const wm = check("window", plan.windows);
  for (const wid of new Set([...dm.keys(), ...wm.keys()])) {
    const all = [...(dm.get(wid) ?? []).map((o) => ({ o, kind: "door" as const })), ...(wm.get(wid) ?? []).map((o) => ({ o, kind: "window" as const }))];
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i].o;
        const b = all[j].o;
        if (Math.abs(a.offset - b.offset) < (a.width + b.width) / 2 - 0.02)
          add({ key: `oo:${a.id}:${b.id}`, severity: "warning", category: "overlapping-openings", message: "Two openings overlap on the same wall.", entity: { kind: all[i].kind, id: a.id }, floorId: a.floorId });
      }
  }

  // staircases
  for (const s of plan.staircases) issues.push(...validateStair(plan, s));

  // furniture
  const perFloor = new Map<string, typeof plan.furnitureItems>();
  for (const it of plan.furnitureItems) {
    const arr = perFloor.get(it.floorId) ?? [];
    arr.push(it);
    perFloor.set(it.floorId, arr);
    const floor = plan.floors.find((f) => f.id === it.floorId);
    if (!floor || floor.rooms.length === 0) continue;
    const room = floor.rooms.find((r) => r.id === it.roomId);
    const corners = orientedRect(it.x, it.y, it.width, it.depth, it.rotation);
    if (!room) add({ key: `fo:${it.id}`, severity: "info", category: "furniture-outside", message: `${it.name} is outside every room.`, entity: { kind: "furniture", id: it.id }, floorId: it.floorId });
    else if (corners.some((c) => !pointInPolygon(c, expandPoly(room.polygon2D, 0.15))))
      add({ key: `fo:${it.id}`, severity: "info", category: "furniture-outside", message: `${it.name} extends beyond the boundary of ${room.name}.`, entity: { kind: "furniture", id: it.id }, floorId: it.floorId });
  }
  let collisions = 0;
  for (const items of perFloor.values()) {
    const solid = items.filter((i) => i.type !== "rug");
    for (let i = 0; i < solid.length && collisions < 25; i++)
      for (let j = i + 1; j < solid.length && collisions < 25; j++) {
        const a = solid[i];
        const b = solid[j];
        if (a.elevation + a.height <= b.elevation + 0.01 || b.elevation + b.height <= a.elevation + 0.01) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) > Math.hypot(a.width, a.depth) / 2 + Math.hypot(b.width, b.depth) / 2) continue;
        if (polygonsOverlap(shrink(orientedRect(a.x, a.y, a.width, a.depth, a.rotation), a), shrink(orientedRect(b.x, b.y, b.width, b.depth, b.rotation), b))) {
          collisions++;
          add({ key: `fc:${a.id}:${b.id}`, severity: "info", category: "furniture-collision", message: `${a.name} collides with ${b.name}.`, entity: { kind: "furniture", id: a.id }, floorId: a.floorId });
        }
      }
  }
  return issues;
}

function shrink(poly: { x: number; y: number }[], it: { x: number; y: number }) {
  return poly.map((p) => ({ x: p.x + (it.x - p.x) * 0.06, y: p.y + (it.y - p.y) * 0.06 }));
}

function expandPoly(poly: { x: number; y: number }[], amt: number) {
  const b = bbox(poly);
  const c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  return poly.map((p) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y) || 1;
    return { x: p.x + ((p.x - c.x) / d) * amt, y: p.y + ((p.y - c.y) / d) * amt };
  });
}
