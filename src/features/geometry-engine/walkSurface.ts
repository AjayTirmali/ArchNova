import type { HousePlan, Point2D } from "@/types/house";
import { pointInPolygon, projectOnSegment, dist } from "@/lib/geometry/polygon";
import { generateSteps, stairFootprint, type StairStep } from "@/features/staircase/stairs";
import { buildOpeningIndex, type OpeningCut } from "./wallGeometry";

/** Pre-computed walking surfaces (floors + stair treads) and collision data for first-person navigation. */
export interface WalkWorld {
  floors: { id: string; elevation: number; polys: Point2D[][] }[];
  stairs: { x: number; y: number; cos: number; sin: number; elevation: number; toFloorId?: string; steps: StairStep[]; footprint: Point2D[] }[];
  walls: { id: string; floorId: string; a: Point2D; b: Point2D; r: number }[];
  cuts: Map<string, OpeningCut[]>;
  columns: { floorId: string; x: number; y: number; r: number }[];
}

export function buildWalkWorld(plan: HousePlan): WalkWorld {
  return {
    floors: plan.floors.map((f) => ({ id: f.id, elevation: f.elevation, polys: f.rooms.map((r) => r.polygon2D) })),
    stairs: plan.staircases.map((s) => {
      const f = plan.floors.find((x) => x.id === s.floorId);
      const a = (-s.rotation * Math.PI) / 180;
      return { x: s.x, y: s.y, cos: Math.cos(a), sin: Math.sin(a), elevation: f?.elevation ?? 0, toFloorId: s.toFloorId, steps: generateSteps(s), footprint: stairFootprint(s) };
    }),
    walls: plan.walls.map((w) => ({ id: w.id, floorId: w.floorId, a: w.start, b: w.end, r: w.thickness / 2 })),
    cuts: buildOpeningIndex(plan),
    columns: plan.columns.map((c) => ({ floorId: c.floorId, x: c.x, y: c.y, r: c.size / 2 })),
  };
}

/** Walkable surface height at a plan position, given the current ground height (step-up limit 0.55 m). */
export function groundAt(w: WalkWorld, x: number, y: number, current: number): number {
  const p = { x, y };
  let best = 0;
  const consider = (h: number) => {
    if (h <= current + 0.55 && h > best) best = h;
  };
  for (const f of w.floors) {
    if (!f.polys.some((poly) => pointInPolygon(p, poly))) continue;
    const inHole = w.stairs.some((s) => s.toFloorId === f.id && pointInPolygon(p, s.footprint));
    if (!inHole) consider(f.elevation);
  }
  for (const s of w.stairs) {
    if (s.footprint.length && !pointInPolygon(p, s.footprint)) continue;
    // world → stair local
    const dx = x - s.x;
    const dy = y - s.y;
    const lx = dx * s.cos - dy * s.sin;
    const ly = dx * s.sin + dy * s.cos;
    for (const st of s.steps) {
      const ex = lx - st.cx;
      const ey = ly - st.cy;
      const c = Math.cos(-st.angle);
      const si = Math.sin(-st.angle);
      const rx = ex * c - ey * si;
      const ry = ex * si + ey * c;
      if (Math.abs(rx) <= st.sx / 2 && Math.abs(ry) <= st.sy / 2) consider(s.elevation + st.top);
    }
  }
  return best;
}

export function floorIndexAt(plan: HousePlan, ground: number): number {
  let idx = 0;
  plan.floors.forEach((f, i) => {
    if (f.elevation <= ground + 0.3) idx = i;
  });
  return idx;
}

/** Push a circle (radius r) out of walls and columns on the given floor. Doors are walkable. */
export function resolveCollisions(w: WalkWorld, floorId: string, pos: Point2D, radius: number): Point2D {
  let { x, y } = pos;
  for (let iter = 0; iter < 2; iter++) {
    for (const wall of w.walls) {
      if (wall.floorId !== floorId) continue;
      const pr = projectOnSegment({ x, y }, wall.a, wall.b);
      const minD = wall.r + radius;
      if (pr.distance >= minD) continue;
      const cuts = w.cuts.get(wall.id);
      if (cuts?.some((c) => c.kind === "door" && pr.along > c.offset - c.width / 2 + 0.03 && pr.along < c.offset + c.width / 2 - 0.03)) continue;
      let nx = x - pr.point.x;
      let ny = y - pr.point.y;
      let d = Math.hypot(nx, ny);
      if (d < 1e-6) {
        // exactly on the centreline: push along the wall normal
        const len = dist(wall.a, wall.b) || 1;
        nx = -(wall.b.y - wall.a.y) / len;
        ny = (wall.b.x - wall.a.x) / len;
        d = 1;
      }
      x += (nx / d) * (minD - pr.distance);
      y += (ny / d) * (minD - pr.distance);
    }
    for (const c of w.columns) {
      if (c.floorId !== floorId) continue;
      const d = Math.hypot(x - c.x, y - c.y);
      const minD = c.r + radius;
      if (d < minD && d > 1e-6) {
        x += ((x - c.x) / d) * (minD - d);
        y += ((y - c.y) / d) * (minD - d);
      }
    }
  }
  return { x, y };
}
