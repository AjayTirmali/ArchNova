import type {
  Column,
  Door,
  EntityKind,
  EntityRef,
  Floor,
  FurnitureItem,
  HousePlan,
  Point2D,
  Room,
  RoomType,
  Staircase,
  Wall,
  WindowItem,
} from "@/types/house";
import { clamp, newId, round } from "@/lib/utilities/units";
import { bbox, centroid, compassFromVector, dist, pointInPolygon, polygonArea, projectOnSegment, rotatePoint } from "@/lib/geometry/polygon";
import { createFloor, createRoomObject, defaultStair, roomMeta } from "./factory";
import { getFurnitureDef } from "@/features/furniture/catalog";

/* ------------------------------------------------------------------ lookups */

export const wallLength = (w: Wall) => dist(w.start, w.end);

export function findRoom(plan: HousePlan, id: string): Room | undefined {
  for (const f of plan.floors) {
    const r = f.rooms.find((x) => x.id === id);
    if (r) return r;
  }
  return undefined;
}

export function findFloor(plan: HousePlan, id: string): Floor | undefined {
  return plan.floors.find((f) => f.id === id);
}

export function roomsOnFloor(plan: HousePlan, floorId: string): Room[] {
  return findFloor(plan, floorId)?.rooms ?? [];
}

export function roomAt(plan: HousePlan, floorId: string, p: Point2D): Room | undefined {
  return roomsOnFloor(plan, floorId).find((r) => pointInPolygon(p, r.polygon2D));
}

export function getEntity(plan: HousePlan, ref: EntityRef) {
  switch (ref.kind) {
    case "room":
      return findRoom(plan, ref.id);
    case "wall":
      return plan.walls.find((x) => x.id === ref.id);
    case "door":
      return plan.doors.find((x) => x.id === ref.id);
    case "window":
      return plan.windows.find((x) => x.id === ref.id);
    case "column":
      return plan.columns.find((x) => x.id === ref.id);
    case "stair":
      return plan.staircases.find((x) => x.id === ref.id);
    case "furniture":
      return plan.furnitureItems.find((x) => x.id === ref.id);
  }
}

/* ------------------------------------------------------------------ finalize / derived data */

export function finalizePlan(d: HousePlan) {
  // drop entities whose floor vanished
  const floorIds = new Set(d.floors.map((f) => f.id));
  d.walls = d.walls.filter((w) => floorIds.has(w.floorId)) as Wall[];
  const roomIds = new Set<string>();
  for (const f of d.floors) for (const r of f.rooms) roomIds.add(r.id);
  // orphan room walls
  if (d.walls.some((w) => w.roomId && !roomIds.has(w.roomId))) d.walls = d.walls.filter((w) => !w.roomId || roomIds.has(w.roomId));

  // building centre for orientation
  const all = d.floors.flatMap((f) => f.rooms.flatMap((r) => r.polygon2D));
  const bb = bbox(all);
  const bc = { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };

  const wallIndex = new Map<string, Wall>();
  for (const w of d.walls) wallIndex.set(w.id, w);
  let total = 0;
  for (const f of d.floors) {
    for (const r of f.rooms) {
      r.floorId = f.id;
      const a = round(polygonArea(r.polygon2D), 3);
      if (r.area !== a) r.area = a;
      total += a;
      const b = bbox(r.polygon2D);
      const w = round(b.width, 3);
      const l = round(b.height, 3);
      if (r.dimensions.width !== w) r.dimensions.width = w;
      if (r.dimensions.length !== l) r.dimensions.length = l;
      const c = centroid(r.polygon2D);
      const dd = Math.hypot(c.x - bc.x, c.y - bc.y);
      const orient = dd < 0.75 ? "Central" : compassFromVector(c.x - bc.x, c.y - bc.y);
      if (r.orientation !== orient) r.orientation = orient;

      // sync room walls with polygon edges
      const n = r.polygon2D.length;
      for (let i = 0; i < n; i++) {
        const id = `${r.id}_w${i}`;
        const s = r.polygon2D[i];
        const e = r.polygon2D[(i + 1) % n];
        let w0 = wallIndex.get(id);
        if (!w0) {
          w0 = {
            id,
            floorId: f.id,
            roomId: r.id,
            edgeIndex: i,
            start: { x: s.x, y: s.y },
            end: { x: e.x, y: e.y },
            thickness: 0.2,
            height: r.wallHeight,
            materialId: "paint-white",
            locked: false,
            visible: true,
          };
          d.walls.push(w0);
          wallIndex.set(id, d.walls[d.walls.length - 1]);
        } else {
          if (w0.start.x !== s.x || w0.start.y !== s.y) w0.start = { x: s.x, y: s.y };
          if (w0.end.x !== e.x || w0.end.y !== e.y) w0.end = { x: e.x, y: e.y };
          if (w0.height !== r.wallHeight) w0.height = r.wallHeight;
          if (w0.floorId !== f.id) w0.floorId = f.id;
          if (w0.edgeIndex !== i) w0.edgeIndex = i;
        }
      }
    }
  }
  // remove stale edge walls (polygon lost vertices)
  const valid = new Set<string>();
  for (const f of d.floors) for (const r of f.rooms) r.polygon2D.forEach((_, i) => valid.add(`${r.id}_w${i}`));
  if (d.walls.some((w) => w.roomId && !valid.has(w.id))) d.walls = d.walls.filter((w) => !w.roomId || valid.has(w.id));

  // openings: remove orphans, clamp into their wall
  const wallMap = new Map(d.walls.map((w) => [w.id, w]));
  d.doors = d.doors.filter((o) => wallMap.has(o.wallId));
  d.windows = d.windows.filter((o) => wallMap.has(o.wallId));
  for (const o of [...d.doors, ...d.windows]) {
    const w = wallMap.get(o.wallId);
    if (!w) continue;
    const len = wallLength(w);
    if (len >= o.width + 0.1) {
      const off = clamp(o.offset, o.width / 2 + 0.05, len - o.width / 2 - 0.05);
      if (off !== o.offset) o.offset = off;
    }
    o.floorId = w.floorId;
  }

  // furniture room association
  for (const it of d.furnitureItems) {
    if (!floorIds.has(it.floorId)) continue;
    const fl = d.floors.find((f) => f.id === it.floorId);
    const r = fl?.rooms.find((rm) => pointInPolygon({ x: it.x, y: it.y }, rm.polygon2D));
    if (it.roomId !== r?.id) it.roomId = r?.id;
  }
  d.furnitureItems = d.furnitureItems.filter((x) => floorIds.has(x.floorId));
  d.columns = d.columns.filter((x) => floorIds.has(x.floorId));
  d.staircases = d.staircases.filter((x) => floorIds.has(x.floorId));

  // stairs: link to the floor above and follow floor-to-floor height
  d.floors.forEach((f, idx) => {
    for (const s of d.staircases) {
      if (s.floorId !== f.id) continue;
      const above = d.floors[idx + 1];
      if (!above) {
        if (s.toFloorId) s.toFloorId = undefined;
        continue;
      }
      if (s.toFloorId !== above.id) s.toFloorId = above.id;
      const rise = round(above.elevation - f.elevation, 3);
      if (rise > 0.3 && s.totalRise !== rise) s.totalRise = rise;
    }
  });

  const ta = round(total, 2);
  if (d.metadata.totalArea !== ta) d.metadata.totalArea = ta;
  if (d.metadata.totalFloors !== d.floors.length) d.metadata.totalFloors = d.floors.length;
}

/* ------------------------------------------------------------------ creation */

export function addRoom(d: HousePlan, floorId: string, polygon: Point2D[], type: RoomType, name?: string): string {
  const floor = d.floors.find((f) => f.id === floorId);
  if (!floor) return "";
  const room = createRoomObject(floorId, polygon.map((p) => ({ x: round(p.x, 4), y: round(p.y, 4) })), type, d.metadata.ceilingHeight, name);
  floor.rooms.push(room);
  return room.id;
}

export function addWall(d: HousePlan, floorId: string, start: Point2D, end: Point2D, thickness = 0.15): string {
  const w: Wall = {
    id: newId("wall"),
    floorId,
    start: { ...start },
    end: { ...end },
    thickness,
    height: d.metadata.ceilingHeight,
    materialId: "paint-white",
    locked: false,
    visible: true,
  };
  d.walls.push(w);
  return w.id;
}

export function nearestWall(d: HousePlan, floorId: string, p: Point2D, maxDist = 0.7) {
  let best: { wall: Wall; along: number; distance: number } | null = null;
  for (const w of d.walls) {
    if (w.floorId !== floorId) continue;
    const pr = projectOnSegment(p, w.start, w.end);
    if (pr.distance <= maxDist && (!best || pr.distance < best.distance)) best = { wall: w, along: pr.along, distance: pr.distance };
  }
  return best;
}

export function addDoorAt(d: HousePlan, floorId: string, p: Point2D, opts: Partial<Door> = {}): string | null {
  const hit = nearestWall(d, floorId, p);
  if (!hit) return null;
  const width = opts.width ?? 0.9;
  const len = wallLength(hit.wall);
  const door: Door = {
    id: newId("door"),
    floorId,
    wallId: hit.wall.id,
    offset: clamp(hit.along, width / 2 + 0.05, Math.max(width / 2 + 0.05, len - width / 2 - 0.05)),
    width,
    height: opts.height ?? 2.1,
    type: opts.type ?? "single",
    swing: opts.swing ?? "left",
    openAngle: opts.openAngle ?? 0,
    color: opts.color ?? "#8b6a47",
    frameThickness: 0.06,
    locked: false,
  };
  d.doors.push(door);
  return door.id;
}

export function addWindowAt(d: HousePlan, floorId: string, p: Point2D, opts: Partial<WindowItem> = {}): string | null {
  const hit = nearestWall(d, floorId, p);
  if (!hit) return null;
  const width = opts.width ?? 1.2;
  const len = wallLength(hit.wall);
  const win: WindowItem = {
    id: newId("win"),
    floorId,
    wallId: hit.wall.id,
    offset: clamp(hit.along, width / 2 + 0.05, Math.max(width / 2 + 0.05, len - width / 2 - 0.05)),
    width,
    height: opts.height ?? 1.2,
    sill: opts.sill ?? 0.9,
    type: opts.type ?? "sliding",
    glassOpacity: opts.glassOpacity ?? 0.3,
    frameColor: opts.frameColor ?? "#e9ecef",
    frameThickness: 0.05,
    locked: false,
  };
  d.windows.push(win);
  return win.id;
}

export function addColumn(d: HousePlan, floorId: string, p: Point2D, size = 0.3, shape: "square" | "round" = "square"): string {
  const c: Column = { id: newId("col"), floorId, x: p.x, y: p.y, size, shape, materialId: "concrete", locked: false };
  d.columns.push(c);
  return c.id;
}

export function addStair(d: HousePlan, floorId: string, p: Point2D, patch: Partial<Staircase> = {}): string {
  const idx = d.floors.findIndex((f) => f.id === floorId);
  const floor = d.floors[idx];
  const above = d.floors[idx + 1];
  const rise = above && floor ? above.elevation - floor.elevation : (floor?.height ?? 3);
  const s = { ...defaultStair(floorId, p.x, p.y, rise, above?.id), ...patch };
  d.staircases.push(s);
  return s.id;
}

export function addFurniture(d: HousePlan, floorId: string, type: string, p: Point2D, patch: Partial<FurnitureItem> = {}): string {
  const def = getFurnitureDef(type);
  const it: FurnitureItem = {
    id: newId("fur"),
    floorId,
    type: def.type,
    name: def.name,
    x: p.x,
    y: p.y,
    elevation: def.elevation ?? 0,
    rotation: 0,
    width: def.width,
    depth: def.depth,
    height: def.height,
    color: def.color,
    locked: false,
    visible: true,
    ...patch,
  };
  d.furnitureItems.push(it);
  return it.id;
}

/** Create a rectangle room at a free spot (to the right of existing rooms on that floor). */
export function addRoomBySize(d: HousePlan, floorId: string, type: RoomType, w: number, l: number, name?: string, at?: Point2D): string {
  const rooms = roomsOnFloor(d, floorId);
  let x = at?.x;
  let y = at?.y;
  if (x === undefined || y === undefined) {
    if (rooms.length === 0) {
      x = Math.max(1, d.metadata.plotWidth * 0.2);
      y = Math.max(1, d.metadata.plotLength * 0.3);
    } else {
      const bb = bbox(rooms.flatMap((r) => r.polygon2D));
      x = bb.maxX;
      y = bb.minY;
      if (x + w > d.metadata.plotWidth) {
        x = bb.minX;
        y = bb.maxY;
      }
    }
  }
  return addRoom(d, floorId, [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + l },
    { x, y: y + l },
  ], type, name);
}

/* ------------------------------------------------------------------ transforms */

const lockedEntity = (e: { locked?: boolean } | undefined) => !e || !!e.locked;

function translatePoly(poly: Point2D[], dx: number, dy: number) {
  for (const p of poly) {
    p.x = round(p.x + dx, 4);
    p.y = round(p.y + dy, 4);
  }
}

/** Entities that are carried with a room when it moves. */
function roomPassengers(d: HousePlan, room: Room) {
  const furniture = d.furnitureItems.filter((f) => f.floorId === room.floorId && pointInPolygon({ x: f.x, y: f.y }, room.polygon2D));
  const columns = d.columns.filter((c) => c.floorId === room.floorId && pointInPolygon({ x: c.x, y: c.y }, room.polygon2D));
  const stairs = d.staircases.filter((s) => s.floorId === room.floorId && pointInPolygon({ x: s.x, y: s.y }, room.polygon2D));
  return { furniture, columns, stairs };
}

export function moveRoom(d: HousePlan, roomId: string, dx: number, dy: number) {
  const room = findRoom(d, roomId);
  if (!room || room.locked) return;
  const pass = roomPassengers(d, room);
  translatePoly(room.polygon2D, dx, dy);
  for (const f of pass.furniture) if (!f.locked) { f.x = round(f.x + dx, 4); f.y = round(f.y + dy, 4); }
  for (const c of pass.columns) if (!c.locked) { c.x = round(c.x + dx, 4); c.y = round(c.y + dy, 4); }
  for (const s of pass.stairs) if (!s.locked) { s.x = round(s.x + dx, 4); s.y = round(s.y + dy, 4); }
}

export function translateSelection(d: HousePlan, sel: EntityRef[], dx: number, dy: number, dz = 0) {
  const roomSel = new Set(sel.filter((s) => s.kind === "room").map((s) => s.id));
  const moved = new Set<string>();
  for (const r of roomSel) {
    const room = findRoom(d, r);
    if (!room) continue;
    const pass = roomPassengers(d, room);
    pass.furniture.forEach((f) => moved.add(f.id));
    pass.columns.forEach((c) => moved.add(c.id));
    pass.stairs.forEach((s) => moved.add(s.id));
    moveRoom(d, r, dx, dy);
  }
  for (const s of sel) {
    if (moved.has(s.id)) continue;
    switch (s.kind) {
      case "furniture": {
        const f = d.furnitureItems.find((x) => x.id === s.id);
        if (f && !f.locked) {
          f.x = round(f.x + dx, 4);
          f.y = round(f.y + dy, 4);
          if (dz) f.elevation = Math.max(0, round(f.elevation + dz, 3));
        }
        break;
      }
      case "column": {
        const c = d.columns.find((x) => x.id === s.id);
        if (c && !c.locked) { c.x = round(c.x + dx, 4); c.y = round(c.y + dy, 4); }
        break;
      }
      case "stair": {
        const st = d.staircases.find((x) => x.id === s.id);
        if (st && !st.locked) { st.x = round(st.x + dx, 4); st.y = round(st.y + dy, 4); }
        break;
      }
      case "wall": {
        const w = d.walls.find((x) => x.id === s.id);
        if (!w || w.locked) break;
        if (w.roomId) {
          if (!roomSel.has(w.roomId)) moveWallBody(d, w.id, dx, dy);
        } else {
          translatePoly([w.start, w.end], dx, dy);
        }
        break;
      }
      default:
        break;
    }
  }
}

export function rotateSelection(d: HousePlan, sel: EntityRef[], deg: number) {
  for (const s of sel) {
    switch (s.kind) {
      case "room": {
        const room = findRoom(d, s.id);
        if (!room || room.locked) break;
        const c = centroid(room.polygon2D);
        const pass = roomPassengers(d, room);
        room.polygon2D = room.polygon2D.map((p) => {
          const q = rotatePoint(p, c, deg);
          return { x: round(q.x, 4), y: round(q.y, 4) };
        });
        for (const f of pass.furniture) {
          const q = rotatePoint({ x: f.x, y: f.y }, c, deg);
          f.x = round(q.x, 4);
          f.y = round(q.y, 4);
          f.rotation = ((f.rotation + deg) % 360 + 360) % 360;
        }
        for (const st of pass.stairs) {
          const q = rotatePoint({ x: st.x, y: st.y }, c, deg);
          st.x = round(q.x, 4);
          st.y = round(q.y, 4);
          st.rotation = ((st.rotation + deg) % 360 + 360) % 360;
        }
        for (const co of pass.columns) {
          const q = rotatePoint({ x: co.x, y: co.y }, c, deg);
          co.x = round(q.x, 4);
          co.y = round(q.y, 4);
        }
        break;
      }
      case "furniture": {
        const f = d.furnitureItems.find((x) => x.id === s.id);
        if (f && !f.locked) f.rotation = ((f.rotation + deg) % 360 + 360) % 360;
        break;
      }
      case "stair": {
        const st = d.staircases.find((x) => x.id === s.id);
        if (st && !st.locked) st.rotation = ((st.rotation + deg) % 360 + 360) % 360;
        break;
      }
      case "wall": {
        const w = d.walls.find((x) => x.id === s.id);
        if (w && !w.locked && !w.roomId) {
          const c = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
          w.start = rotatePoint(w.start, c, deg);
          w.end = rotatePoint(w.end, c, deg);
        }
        break;
      }
      default:
        break;
    }
  }
}

export function setRoomSize(d: HousePlan, roomId: string, width?: number, length?: number) {
  const room = findRoom(d, roomId);
  if (!room) return;
  const b = bbox(room.polygon2D);
  const w = clamp(width ?? b.width, 0.5, 100);
  const l = clamp(length ?? b.height, 0.5, 100);
  const sx = b.width > 0 ? w / b.width : 1;
  const sy = b.height > 0 ? l / b.height : 1;
  room.polygon2D = room.polygon2D.map((p) => ({ x: round(b.minX + (p.x - b.minX) * sx, 4), y: round(b.minY + (p.y - b.minY) * sy, 4) }));
}

export function setRoomVertex(d: HousePlan, roomId: string, idx: number, p: Point2D) {
  const room = findRoom(d, roomId);
  if (!room || room.locked || !room.polygon2D[idx]) return;
  room.polygon2D[idx] = { x: round(p.x, 4), y: round(p.y, 4) };
}

export function moveWallEndpoint(d: HousePlan, wallId: string, which: "start" | "end", p: Point2D) {
  const w = d.walls.find((x) => x.id === wallId);
  if (!w || w.locked) return;
  if (w.roomId && w.edgeIndex !== undefined) {
    const room = findRoom(d, w.roomId);
    if (!room) return;
    const n = room.polygon2D.length;
    setRoomVertex(d, room.id, which === "start" ? w.edgeIndex : (w.edgeIndex + 1) % n, p);
  } else {
    w[which] = { x: round(p.x, 4), y: round(p.y, 4) };
  }
}

export function moveWallBody(d: HousePlan, wallId: string, dx: number, dy: number) {
  const w = d.walls.find((x) => x.id === wallId);
  if (!w || w.locked) return;
  if (w.roomId && w.edgeIndex !== undefined) {
    const room = findRoom(d, w.roomId);
    if (!room || room.locked) return;
    const len = wallLength(w) || 1;
    const nx = -(w.end.y - w.start.y) / len;
    const ny = (w.end.x - w.start.x) / len;
    const k = dx * nx + dy * ny;
    const n = room.polygon2D.length;
    for (const idx of [w.edgeIndex, (w.edgeIndex + 1) % n]) {
      const v = room.polygon2D[idx];
      room.polygon2D[idx] = { x: round(v.x + nx * k, 4), y: round(v.y + ny * k, 4) };
    }
  } else {
    translatePoly([w.start, w.end], dx, dy);
  }
}

export function moveOpeningTo(d: HousePlan, kind: "door" | "window", id: string, p: Point2D) {
  const o = kind === "door" ? d.doors.find((x) => x.id === id) : d.windows.find((x) => x.id === id);
  if (!o || o.locked) return;
  const hit = nearestWall(d, o.floorId, p, 1.2);
  if (!hit) return;
  const len = wallLength(hit.wall);
  o.wallId = hit.wall.id;
  o.offset = clamp(hit.along, o.width / 2 + 0.05, Math.max(o.width / 2 + 0.05, len - o.width / 2 - 0.05));
}

/* ------------------------------------------------------------------ generic update / delete / duplicate */

export function updateEntity(d: HousePlan, ref: EntityRef, patch: Record<string, unknown>) {
  const e = getEntity(d, ref) as Record<string, unknown> | undefined;
  if (!e) return;
  for (const [k, v] of Object.entries(patch)) {
    if (k === "id") continue;
    e[k] = v;
  }
  if (ref.kind === "room" && "wallMaterialId" in patch) {
    // keep freestanding wall data untouched; room faces read the room material
  }
  if (ref.kind === "room" && "wallHeight" in patch) {
    const r = e as unknown as Room;
    for (const w of d.walls) if (w.roomId === r.id) w.height = r.wallHeight;
  }
}

/** Returns the number of entities that could not be deleted. */
export function deleteEntities(d: HousePlan, sel: EntityRef[]): number {
  let skipped = 0;
  for (const s of sel) {
    switch (s.kind) {
      case "room": {
        const room = findRoom(d, s.id);
        if (!room || room.locked) { skipped++; break; }
        const pass = roomPassengers(d, room);
        const wallIds = new Set(d.walls.filter((w) => w.roomId === room.id).map((w) => w.id));
        d.walls = d.walls.filter((w) => !wallIds.has(w.id));
        d.doors = d.doors.filter((o) => !wallIds.has(o.wallId));
        d.windows = d.windows.filter((o) => !wallIds.has(o.wallId));
        const fid = new Set(pass.furniture.map((f) => f.id));
        d.furnitureItems = d.furnitureItems.filter((f) => !fid.has(f.id));
        const fl = d.floors.find((f) => f.id === room.floorId);
        if (fl) fl.rooms = fl.rooms.filter((r) => r.id !== room.id);
        break;
      }
      case "wall": {
        const w = d.walls.find((x) => x.id === s.id);
        if (!w || w.roomId || w.locked) { skipped++; break; }
        d.walls = d.walls.filter((x) => x.id !== w.id);
        d.doors = d.doors.filter((o) => o.wallId !== w.id);
        d.windows = d.windows.filter((o) => o.wallId !== w.id);
        break;
      }
      case "door":
        d.doors = d.doors.filter((x) => x.id !== s.id);
        break;
      case "window":
        d.windows = d.windows.filter((x) => x.id !== s.id);
        break;
      case "column": {
        const c = d.columns.find((x) => x.id === s.id);
        if (c?.locked) { skipped++; break; }
        d.columns = d.columns.filter((x) => x.id !== s.id);
        break;
      }
      case "stair": {
        const c = d.staircases.find((x) => x.id === s.id);
        if (c?.locked) { skipped++; break; }
        d.staircases = d.staircases.filter((x) => x.id !== s.id);
        break;
      }
      case "furniture": {
        const c = d.furnitureItems.find((x) => x.id === s.id);
        if (c?.locked) { skipped++; break; }
        d.furnitureItems = d.furnitureItems.filter((x) => x.id !== s.id);
        break;
      }
    }
  }
  return skipped;
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function duplicateEntities(d: HousePlan, sel: EntityRef[]): EntityRef[] {
  const out: EntityRef[] = [];
  const off = 0.6;
  for (const s of sel) {
    switch (s.kind) {
      case "room": {
        const room = findRoom(d, s.id);
        const fl = room && d.floors.find((f) => f.id === room.floorId);
        if (!room || !fl) break;
        const nr: Room = { ...clone(room), id: newId("room"), name: `${room.name} copy`, locked: false };
        nr.polygon2D.forEach((p) => { p.x = round(p.x + off, 4); p.y = round(p.y + off, 4); });
        fl.rooms.push(nr);
        // furniture + openings
        for (const f of roomPassengers(d, room).furniture) d.furnitureItems.push({ ...clone(f), id: newId("fur"), x: f.x + off, y: f.y + off });
        const wallMap = new Map<string, string>();
        room.polygon2D.forEach((_, i) => wallMap.set(`${room.id}_w${i}`, `${nr.id}_w${i}`));
        for (const o of d.doors.filter((x) => wallMap.has(x.wallId))) d.doors.push({ ...clone(o), id: newId("door"), wallId: wallMap.get(o.wallId) as string });
        for (const o of d.windows.filter((x) => wallMap.has(x.wallId))) d.windows.push({ ...clone(o), id: newId("win"), wallId: wallMap.get(o.wallId) as string });
        out.push({ kind: "room", id: nr.id });
        break;
      }
      case "furniture": {
        const f = d.furnitureItems.find((x) => x.id === s.id);
        if (!f) break;
        const n = { ...clone(f), id: newId("fur"), x: f.x + 0.4, y: f.y + 0.4, locked: false };
        d.furnitureItems.push(n);
        out.push({ kind: "furniture", id: n.id });
        break;
      }
      case "column": {
        const f = d.columns.find((x) => x.id === s.id);
        if (!f) break;
        const n = { ...clone(f), id: newId("col"), x: f.x + 0.5, y: f.y + 0.5, locked: false };
        d.columns.push(n);
        out.push({ kind: "column", id: n.id });
        break;
      }
      case "stair": {
        const f = d.staircases.find((x) => x.id === s.id);
        if (!f) break;
        const n = { ...clone(f), id: newId("stair"), x: f.x + 0.6, y: f.y + 0.6, locked: false };
        d.staircases.push(n);
        out.push({ kind: "stair", id: n.id });
        break;
      }
      case "wall": {
        const w = d.walls.find((x) => x.id === s.id);
        if (!w || w.roomId) break;
        const n: Wall = { ...clone(w), id: newId("wall"), locked: false };
        translatePoly([n.start, n.end], off, off);
        d.walls.push(n);
        out.push({ kind: "wall", id: n.id });
        break;
      }
      case "door":
      case "window": {
        const list = s.kind === "door" ? d.doors : d.windows;
        const o = (list as { id: string; offset: number; width: number }[]).find((x) => x.id === s.id);
        if (!o) break;
        const n = { ...clone(o), id: newId(s.kind === "door" ? "door" : "win"), offset: o.offset + o.width * 1.3 };
        (list as unknown[]).push(n);
        out.push({ kind: s.kind, id: n.id });
        break;
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ floors */

export function addFloor(d: HousePlan): string {
  const last = d.floors[d.floors.length - 1];
  const f = createFloor(d.floors.length, last ? last.elevation + last.height : 0, d.metadata.ceilingHeight);
  d.floors.push(f);
  return f.id;
}

function restack(d: HousePlan, fromIndex: number) {
  for (let i = Math.max(1, fromIndex); i < d.floors.length; i++) d.floors[i].elevation = round(d.floors[i - 1].elevation + d.floors[i - 1].height, 3);
}

export function setFloorHeight(d: HousePlan, floorId: string, height: number) {
  const i = d.floors.findIndex((f) => f.id === floorId);
  if (i < 0) return;
  d.floors[i].height = clamp(height, 2, 8);
  restack(d, i + 1);
}

export function setFloorElevation(d: HousePlan, floorId: string, elevation: number) {
  const f = d.floors.find((x) => x.id === floorId);
  if (f) f.elevation = round(elevation, 3);
}

export function removeFloor(d: HousePlan, floorId: string): boolean {
  if (d.floors.length <= 1) return false;
  const i = d.floors.findIndex((f) => f.id === floorId);
  if (i < 0) return false;
  d.floors.splice(i, 1);
  d.walls = d.walls.filter((w) => w.floorId !== floorId);
  d.doors = d.doors.filter((w) => w.floorId !== floorId);
  d.windows = d.windows.filter((w) => w.floorId !== floorId);
  d.columns = d.columns.filter((w) => w.floorId !== floorId);
  d.staircases = d.staircases.filter((w) => w.floorId !== floorId);
  d.furnitureItems = d.furnitureItems.filter((w) => w.floorId !== floorId);
  restack(d, i);
  return true;
}

export function duplicateFloor(d: HousePlan, floorId: string): string {
  const i = d.floors.findIndex((f) => f.id === floorId);
  const src = d.floors[i];
  if (!src) return "";
  const nf: Floor = { ...clone(src), id: newId("floor"), name: `${src.name} copy`, rooms: [] };
  const roomMap = new Map<string, string>();
  const wallMap = new Map<string, string>();
  for (const r of src.rooms) {
    const nr: Room = { ...clone(r), id: newId("room"), floorId: nf.id };
    roomMap.set(r.id, nr.id);
    r.polygon2D.forEach((_, k) => wallMap.set(`${r.id}_w${k}`, `${nr.id}_w${k}`));
    nf.rooms.push(nr);
  }
  for (const w of d.walls.filter((x) => x.floorId === floorId && !x.roomId)) {
    const nid = newId("wall");
    wallMap.set(w.id, nid);
    d.walls.push({ ...clone(w), id: nid, floorId: nf.id });
  }
  for (const o of d.doors.filter((x) => x.floorId === floorId)) {
    const wid = wallMap.get(o.wallId);
    if (wid) d.doors.push({ ...clone(o), id: newId("door"), floorId: nf.id, wallId: wid });
  }
  for (const o of d.windows.filter((x) => x.floorId === floorId)) {
    const wid = wallMap.get(o.wallId);
    if (wid) d.windows.push({ ...clone(o), id: newId("win"), floorId: nf.id, wallId: wid });
  }
  for (const c of d.columns.filter((x) => x.floorId === floorId)) d.columns.push({ ...clone(c), id: newId("col"), floorId: nf.id });
  for (const c of d.furnitureItems.filter((x) => x.floorId === floorId))
    d.furnitureItems.push({ ...clone(c), id: newId("fur"), floorId: nf.id, roomId: c.roomId ? roomMap.get(c.roomId) : undefined });
  for (const c of d.staircases.filter((x) => x.floorId === floorId)) d.staircases.push({ ...clone(c), id: newId("stair"), floorId: nf.id });
  nf.elevation = src.elevation + src.height;
  d.floors.splice(i + 1, 0, nf);
  restack(d, i + 1);
  return nf.id;
}

export function translateFloor(d: HousePlan, floorId: string, dx: number, dy: number) {
  const f = d.floors.find((x) => x.id === floorId);
  if (!f) return;
  for (const r of f.rooms) translatePoly(r.polygon2D, dx, dy);
  for (const w of d.walls) if (w.floorId === floorId && !w.roomId) translatePoly([w.start, w.end], dx, dy);
  for (const c of d.columns) if (c.floorId === floorId) { c.x += dx; c.y += dy; }
  for (const c of d.furnitureItems) if (c.floorId === floorId) { c.x += dx; c.y += dy; }
  for (const c of d.staircases) if (c.floorId === floorId) { c.x += dx; c.y += dy; }
}

export function alignFloorToBelow(d: HousePlan, floorId: string): boolean {
  const i = d.floors.findIndex((f) => f.id === floorId);
  if (i <= 0) return false;
  const a = bbox(d.floors[i].rooms.flatMap((r) => r.polygon2D));
  const b = bbox(d.floors[i - 1].rooms.flatMap((r) => r.polygon2D));
  if (!d.floors[i].rooms.length || !d.floors[i - 1].rooms.length) return false;
  translateFloor(d, floorId, round(b.minX - a.minX, 4), round(b.minY - a.minY, 4));
  return true;
}

export { roomMeta };
