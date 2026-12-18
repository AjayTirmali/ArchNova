import type { EntityRef, HousePlan, Point2D } from "@/types/house";
import { dist } from "@/lib/geometry/polygon";

export interface SnapContext {
  plan: HousePlan;
  floorId: string;
  scale: number;
  gridSize: number;
  useGrid: boolean;
  useEndpoints: boolean;
  useAngle: boolean;
  anchor?: Point2D;
  excludeRooms?: Set<string>;
  excludeWalls?: Set<string>;
}

export interface SnapResult {
  p: Point2D;
  kind: "endpoint" | "angle" | "grid" | "align" | "none";
  guides: { x?: number; y?: number };
}

const ANGLE_STEP = 15;

/** Snaps a raw plan point: endpoint → alignment guides → angle (from anchor) → grid. */
export function snapPoint(raw: Point2D, c: SnapContext): SnapResult {
  const tol = 12 / c.scale;
  const cands: Point2D[] = [];
  const floor = c.plan.floors.find((f) => f.id === c.floorId);
  if (c.useEndpoints) {
    for (const r of floor?.rooms ?? []) {
      if (c.excludeRooms?.has(r.id)) continue;
      cands.push(...r.polygon2D);
    }
    for (const w of c.plan.walls) {
      if (w.floorId !== c.floorId || w.roomId || c.excludeWalls?.has(w.id)) continue;
      cands.push(w.start, w.end);
    }
  }
  let best: Point2D | null = null;
  let bd = tol;
  for (const p of cands) {
    const d = dist(p, raw);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  if (best) return { p: { x: best.x, y: best.y }, kind: "endpoint", guides: {} };

  let p = { ...raw };
  let kind: SnapResult["kind"] = "none";
  const guides: SnapResult["guides"] = {};

  if (c.anchor && c.useAngle) {
    const dx = raw.x - c.anchor.x;
    const dy = raw.y - c.anchor.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) {
      const ang = Math.atan2(dy, dx);
      const step = (ANGLE_STEP * Math.PI) / 180;
      const snapped = Math.round(ang / step) * step;
      let l = len;
      if (c.useGrid) l = Math.max(c.gridSize, Math.round(len / c.gridSize) * c.gridSize);
      p = { x: c.anchor.x + Math.cos(snapped) * l, y: c.anchor.y + Math.sin(snapped) * l };
      kind = "angle";
      return { p: { x: round4(p.x), y: round4(p.y) }, kind, guides };
    }
  }

  // alignment with existing vertices
  if (c.useEndpoints) {
    for (const q of cands) {
      if (guides.x === undefined && Math.abs(raw.x - q.x) < tol * 0.6) {
        p.x = q.x;
        guides.x = q.x;
        kind = "align";
      }
      if (guides.y === undefined && Math.abs(raw.y - q.y) < tol * 0.6) {
        p.y = q.y;
        guides.y = q.y;
        kind = "align";
      }
    }
  }
  if (c.useGrid) {
    if (guides.x === undefined) p.x = Math.round(p.x / c.gridSize) * c.gridSize;
    if (guides.y === undefined) p.y = Math.round(p.y / c.gridSize) * c.gridSize;
    if (kind === "none") kind = "grid";
  }
  return { p: { x: round4(p.x), y: round4(p.y) }, kind, guides };
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;

export function entitiesInRect(plan: HousePlan, floorId: string, a: Point2D, b: Point2D): EntityRef[] {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  const inside = (p: Point2D) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  const out: EntityRef[] = [];
  const floor = plan.floors.find((f) => f.id === floorId);
  for (const r of floor?.rooms ?? []) {
    const cx = r.polygon2D.reduce((s, p) => s + p.x, 0) / r.polygon2D.length;
    const cy = r.polygon2D.reduce((s, p) => s + p.y, 0) / r.polygon2D.length;
    if (inside({ x: cx, y: cy })) out.push({ kind: "room", id: r.id });
  }
  for (const f of plan.furnitureItems) if (f.floorId === floorId && inside(f)) out.push({ kind: "furniture", id: f.id });
  for (const s of plan.staircases) if (s.floorId === floorId && inside(s)) out.push({ kind: "stair", id: s.id });
  for (const c of plan.columns) if (c.floorId === floorId && inside(c)) out.push({ kind: "column", id: c.id });
  for (const w of plan.walls)
    if (w.floorId === floorId && !w.roomId && inside({ x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 })) out.push({ kind: "wall", id: w.id });
  return out;
}
