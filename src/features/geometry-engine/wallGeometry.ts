import * as THREE from "three";
import type { HousePlan, Point2D, Room, Wall } from "@/types/house";
import { dist, pointInPolygon, projectOnSegment } from "@/lib/geometry/polygon";
import { ceilingHolesForRoom, slabHolesForRoom } from "@/features/staircase/stairs";

export interface OpeningCut {
  kind: "door" | "window";
  id: string;
  /** distance of centre from this wall's start */
  offset: number;
  width: number;
  bottom: number;
  top: number;
  /** true when the opening belongs to this wall (renders frame + leaf); false when merely cut through a coincident wall */
  owner: boolean;
}

/** Index of openings per wall, including openings that pierce coincident walls of neighbouring rooms. */
export function buildOpeningIndex(plan: HousePlan): Map<string, OpeningCut[]> {
  const index = new Map<string, OpeningCut[]>();
  const wallById = new Map(plan.walls.map((w) => [w.id, w]));
  const wallsByFloor = new Map<string, Wall[]>();
  for (const w of plan.walls) {
    const arr = wallsByFloor.get(w.floorId) ?? [];
    arr.push(w);
    wallsByFloor.set(w.floorId, arr);
  }
  const push = (wallId: string, cut: OpeningCut) => {
    const arr = index.get(wallId) ?? [];
    arr.push(cut);
    index.set(wallId, arr);
  };
  const handle = (o: { id: string; wallId: string; floorId: string; offset: number; width: number }, kind: "door" | "window", bottom: number, top: number) => {
    const owner = wallById.get(o.wallId);
    if (!owner) return;
    push(owner.id, { kind, id: o.id, offset: o.offset, width: o.width, bottom, top, owner: true });
    const len = dist(owner.start, owner.end) || 1;
    const ux = (owner.end.x - owner.start.x) / len;
    const uy = (owner.end.y - owner.start.y) / len;
    const c = { x: owner.start.x + ux * o.offset, y: owner.start.y + uy * o.offset };
    for (const w of wallsByFloor.get(o.floorId) ?? []) {
      if (w.id === owner.id) continue;
      const l2 = dist(w.start, w.end) || 1;
      const vx = (w.end.x - w.start.x) / l2;
      const vy = (w.end.y - w.start.y) / l2;
      if (Math.abs(ux * vy - uy * vx) > 0.03) continue;
      const pr = projectOnSegment(c, w.start, w.end);
      if (pr.distance < (w.thickness + owner.thickness) / 2 + 0.03) push(w.id, { kind, id: o.id, offset: pr.along, width: o.width, bottom, top, owner: false });
    }
  };
  for (const d of plan.doors) handle(d, "door", 0, d.height);
  for (const w of plan.windows) handle(w, "window", w.sill, w.sill + w.height);
  return index;
}

/**
 * Builds a wall as an extruded profile (length × height) with real openings:
 *  - doors notch the bottom edge, windows are holes;
 *  - ends extend by half a thickness so adjoining walls close their corners without gaps;
 *  - geometry groups: 0 = back face (−normal), 1 = top/ends, 2 = front face (+normal).
 */
export function buildWallGeometry(wall: Wall, cuts: OpeningCut[]): THREE.BufferGeometry {
  const L = Math.max(0.05, dist(wall.start, wall.end));
  const H = Math.max(0.2, wall.height);
  const ext = wall.thickness / 2;
  const sorted = [...cuts]
    .map((c) => ({ ...c, x0: c.offset - c.width / 2, x1: c.offset + c.width / 2 }))
    .filter((c) => c.x1 > -ext + 0.02 && c.x0 < L + ext - 0.02 && c.width > 0.1)
    .sort((a, b) => a.x0 - b.x0);
  const valid: typeof sorted = [];
  let lastEnd = -ext;
  for (const c of sorted) {
    const x0 = Math.max(c.x0, -ext + 0.02);
    const x1 = Math.min(c.x1, L + ext - 0.02);
    if (x0 < lastEnd + 0.03) continue;
    const bottom = Math.max(c.kind === "door" ? 0 : 0.05, c.bottom);
    const top = Math.min(H - 0.05, c.top);
    if (top - bottom < 0.1) continue;
    valid.push({ ...c, x0, x1, bottom, top });
    lastEnd = x1;
  }

  const shape = new THREE.Shape();
  shape.moveTo(-ext, 0);
  for (const c of valid.filter((v) => v.kind === "door")) {
    shape.lineTo(c.x0, 0);
    shape.lineTo(c.x0, c.top);
    shape.lineTo(c.x1, c.top);
    shape.lineTo(c.x1, 0);
  }
  shape.lineTo(L + ext, 0);
  shape.lineTo(L + ext, H);
  shape.lineTo(-ext, H);
  shape.closePath();
  for (const c of valid.filter((v) => v.kind === "window")) {
    const h = new THREE.Path();
    h.moveTo(c.x0, c.bottom);
    h.lineTo(c.x0, c.top);
    h.lineTo(c.x1, c.top);
    h.lineTo(c.x1, c.bottom);
    h.closePath();
    shape.holes.push(h);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: wall.thickness, bevelEnabled: false, curveSegments: 1 });
  geo.translate(0, 0, -wall.thickness / 2);
  const g0 = geo.groups[0];
  if (g0) {
    const half = g0.count / 2;
    const sideStart = g0.start + g0.count;
    const sideCount = geo.groups[1]?.count ?? 0;
    geo.clearGroups();
    geo.addGroup(g0.start, half, 0);
    geo.addGroup(g0.start + half, half, 2);
    geo.addGroup(sideStart, sideCount, 1);
  }
  return geo;
}

export function wallTransform(wall: Wall, elevation: number) {
  return {
    position: [wall.start.x, elevation, wall.start.y] as [number, number, number],
    rotationY: -Math.atan2(wall.end.y - wall.start.y, wall.end.x - wall.start.x),
  };
}

export interface WallFaces {
  /** room whose interior the +normal face looks into (if any) */
  front?: Room;
  back?: Room;
}

/** Which rooms each wall face looks into — used to choose interior vs exterior materials. */
export function wallFaces(plan: HousePlan, wall: Wall): WallFaces {
  const len = dist(wall.start, wall.end) || 1;
  const nx = -(wall.end.y - wall.start.y) / len;
  const ny = (wall.end.x - wall.start.x) / len;
  const m = { x: (wall.start.x + wall.end.x) / 2, y: (wall.start.y + wall.end.y) / 2 };
  const off = wall.thickness / 2 + 0.06;
  const rooms = plan.floors.find((f) => f.id === wall.floorId)?.rooms ?? [];
  const fp = { x: m.x + nx * off, y: m.y + ny * off };
  const bp = { x: m.x - nx * off, y: m.y - ny * off };
  return {
    front: rooms.find((r) => pointInPolygon(fp, r.polygon2D)),
    back: rooms.find((r) => pointInPolygon(bp, r.polygon2D)),
  };
}

function polyShape(poly: Point2D[], holes: Point2D[][] = []): THREE.Shape {
  const s = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.x, p.y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x, p.y))));
  return s;
}

/** Floor slab: top face at y = 0, extends downward by thickness. Planar UVs in metres. */
export function buildSlabGeometry(plan: HousePlan, room: Room, thickness: number): THREE.BufferGeometry {
  const holes = slabHolesForRoom(plan, room.floorId, room.polygon2D);
  const geo = new THREE.ExtrudeGeometry(polyShape(room.polygon2D, holes), { depth: thickness, bevelEnabled: false, curveSegments: 1 });
  geo.rotateX(Math.PI / 2);
  return geo;
}

/** Ceiling surface (visible from below only). */
export function buildCeilingGeometry(plan: HousePlan, room: Room): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(polyShape(room.polygon2D, ceilingHolesForRoom(plan, room.floorId, room.polygon2D)));
  geo.rotateX(Math.PI / 2);
  return geo;
}

/** Gable roof prism over an axis-aligned footprint. Ridge runs along the longer axis. */
export function buildGableGeometry(minX: number, minY: number, maxX: number, maxY: number, overhang: number, pitchDeg: number): THREE.BufferGeometry {
  const x0 = minX - overhang;
  const x1 = maxX + overhang;
  const y0 = minY - overhang;
  const y1 = maxY + overhang;
  const w = x1 - x0;
  const l = y1 - y0;
  const alongX = w >= l;
  const span = alongX ? l : w;
  const rise = Math.max(0.2, (span / 2) * Math.tan((pitchDeg * Math.PI) / 180));
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const v: number[] = [];
  const uv: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => {
    for (const p of [a, b, c]) {
      v.push(p[0], p[1], p[2]);
      uv.push(p[0], p[2]);
    }
  };
  if (alongX) {
    const R0 = [x0, rise, cy];
    const R1 = [x1, rise, cy];
    // north slope, south slope
    tri([x0, 0, y0], [x1, 0, y0], R1);
    tri([x0, 0, y0], R1, R0);
    tri([x1, 0, y1], [x0, 0, y1], R0);
    tri([x1, 0, y1], R0, R1);
    // gable ends
    tri([x0, 0, y1], [x0, 0, y0], R0);
    tri([x1, 0, y0], [x1, 0, y1], R1);
  } else {
    const R0 = [cx, rise, y0];
    const R1 = [cx, rise, y1];
    tri([x0, 0, y1], [x0, 0, y0], R0);
    tri([x0, 0, y1], R0, R1);
    tri([x1, 0, y0], [x1, 0, y1], R1);
    tri([x1, 0, y0], R1, R0);
    tri([x0, 0, y0], [x1, 0, y0], R0);
    tri([x1, 0, y1], [x0, 0, y1], R1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
