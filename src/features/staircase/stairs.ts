import type { HousePlan, Point2D, Staircase, ValidationIssue } from "@/types/house";
import { deg2rad } from "@/lib/utilities/units";
import { pointInPolygon, polygonArea, rotatePoint, segmentsCross } from "@/lib/geometry/polygon";

/** Configurable residential design constraints (advisory only — NOT building-code approval). */
export const STAIR_RULES = {
  maxRiser: 0.19,
  minRiser: 0.1,
  minTread: 0.25,
  minWidth: 0.9,
  minHeadroom: 2.0,
};

export interface StairStep {
  cx: number;
  cy: number;
  /** extent along the step's own x axis (rotated by angle) */
  sx: number;
  sy: number;
  angle: number; // radians (local frame)
  /** top surface elevation above the stair's start elevation */
  top: number;
  landing: boolean;
  /** travel direction (local) and total across width, used for railings */
  dx: number;
  dy: number;
  across: number;
}

export function stairMetrics(s: Staircase) {
  const n = Math.max(2, Math.round(s.steps));
  const riser = s.totalRise / n;
  const treads = n - 1;
  const lw = Math.max(s.landingWidth, s.width);
  const ll = Math.max(s.landingLength, s.width);
  let totalRun = 0;
  if (s.type === "straight") totalRun = treads * s.treadDepth;
  else if (s.type === "spiral") totalRun = s.width * 2;
  else {
    const n1 = Math.ceil((treads - 1) / 2);
    const n2 = treads - 1 - n1;
    totalRun = s.type === "L" ? Math.max(n1 * s.treadDepth + ll, lw + n2 * s.treadDepth) : n1 * s.treadDepth + ll;
  }
  return {
    risers: n,
    riser,
    treads,
    run: totalRun,
    recommendedRisers: Math.max(2, Math.ceil(s.totalRise / 0.178)),
    slope: (Math.atan2(riser, s.treadDepth) * 180) / Math.PI,
  };
}

export function generateSteps(s: Staircase): StairStep[] {
  const n = Math.max(2, Math.round(s.steps));
  const riser = s.totalRise / n;
  const T = Math.max(0.05, s.treadDepth);
  const w = s.width;
  const treads = n - 1;
  const dir = s.turn === "left" ? -1 : 1;
  const out: StairStep[] = [];
  const lw = Math.max(s.landingWidth, w);
  const ll = Math.max(s.landingLength, w);

  if (s.type === "spiral") {
    const R = Math.max(0.5, w);
    const r0 = 0.12;
    const da = (Math.PI * 2) / Math.max(1, treads);
    const rm = (r0 + R) / 2;
    for (let i = 0; i < treads; i++) {
      const a = dir * (i * da - Math.PI / 2);
      out.push({
        cx: Math.cos(a) * rm,
        cy: Math.sin(a) * rm,
        sx: R - r0,
        sy: Math.max(0.12, 2 * R * Math.sin(da / 2)),
        angle: a,
        top: (i + 1) * riser,
        landing: false,
        dx: -Math.sin(a) * dir,
        dy: Math.cos(a) * dir,
        across: R - r0,
      });
    }
    return out;
  }

  if (s.type === "straight" || treads < 3) {
    for (let i = 0; i < treads; i++)
      out.push({ cx: 0, cy: (i + 0.5) * T, sx: w, sy: T, angle: 0, top: (i + 1) * riser, landing: false, dx: 0, dy: 1, across: w });
    return out;
  }

  const n1 = Math.ceil((treads - 1) / 2);
  const n2 = treads - 1 - n1;
  for (let i = 0; i < n1; i++)
    out.push({ cx: 0, cy: (i + 0.5) * T, sx: w, sy: T, angle: 0, top: (i + 1) * riser, landing: false, dx: 0, dy: 1, across: w });

  if (s.type === "L") {
    // landing spans x ∈ [-w/2, -w/2 + lw]; second run continues along +x
    out.push({ cx: -w / 2 + lw / 2, cy: n1 * T + ll / 2, sx: lw, sy: ll, angle: 0, top: (n1 + 1) * riser, landing: true, dx: 1, dy: 0, across: ll });
    for (let j = 0; j < n2; j++)
      out.push({ cx: -w / 2 + lw + (j + 0.5) * T, cy: n1 * T + ll / 2, sx: T, sy: ll, angle: 0, top: (n1 + 2 + j) * riser, landing: false, dx: 1, dy: 0, across: ll });
  } else {
    const ulw = Math.max(lw, 2 * w + 0.05);
    out.push({ cx: -w / 2 + ulw / 2, cy: n1 * T + ll / 2, sx: ulw, sy: ll, angle: 0, top: (n1 + 1) * riser, landing: true, dx: 0, dy: -1, across: ulw });
    for (let j = 0; j < n2; j++)
      out.push({ cx: -w / 2 + ulw - w / 2, cy: n1 * T - (j + 0.5) * T, sx: w, sy: T, angle: 0, top: (n1 + 2 + j) * riser, landing: false, dx: 0, dy: -1, across: w });
  }

  if (dir === -1) return out.map((st) => ({ ...st, cx: -st.cx, dx: -st.dx, angle: st.angle === 0 ? 0 : Math.PI - st.angle }));
  return out;
}

/** Handrail polylines in local coordinates: [lx, ly, elevation] */
export function stairRails(s: Staircase, steps: StairStep[]): [number, number, number][][] {
  if (s.railing === "none" || steps.length === 0) return [];
  const h = s.handrailHeight;
  if (s.type === "spiral") {
    const R = Math.max(0.5, s.width);
    const line = steps.map((st) => [Math.cos(st.angle) * R, Math.sin(st.angle) * R, st.top + h] as [number, number, number]);
    return [line];
  }
  const left: [number, number, number][] = [];
  const right: [number, number, number][] = [];
  for (const st of steps) {
    const px = -st.dy;
    const py = st.dx;
    left.push([st.cx + (px * st.across) / 2, st.cy + (py * st.across) / 2, st.top + h]);
    right.push([st.cx - (px * st.across) / 2, st.cy - (py * st.across) / 2, st.top + h]);
  }
  return [left, right];
}

export function localToPlan(s: Staircase, lx: number, ly: number): Point2D {
  return rotatePoint({ x: s.x + lx, y: s.y + ly }, { x: s.x, y: s.y }, s.rotation);
}

export function stairFootprint(s: Staircase): Point2D[] {
  const steps = generateSteps(s);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const st of steps) {
    const c = Math.cos(st.angle);
    const si = Math.sin(st.angle);
    for (const [ax, ay] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const ex = (ax * st.sx) / 2;
      const ey = (ay * st.sy) / 2;
      const x = st.cx + ex * c - ey * si;
      const y = st.cy + ex * si + ey * c;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  if (!steps.length) return [];
  return [
    localToPlan(s, minX, minY),
    localToPlan(s, maxX, minY),
    localToPlan(s, maxX, maxY),
    localToPlan(s, minX, maxY),
  ];
}

export function stairFootprintCentre(s: Staircase): Point2D {
  const fp = stairFootprint(s);
  if (!fp.length) return { x: s.x, y: s.y };
  return { x: (fp[0].x + fp[2].x) / 2, y: (fp[0].y + fp[2].y) / 2 };
}

/** Shrink a convex quad toward its centre by a margin (metres). */
function shrinkQuad(q: Point2D[], m: number): Point2D[] {
  if (q.length < 4) return q;
  const c = { x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[2].y) / 2 };
  return q.map((p) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y) || 1;
    const k = Math.max(0, d - m) / d;
    return { x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k };
  });
}

export function validateStair(plan: HousePlan, s: Staircase): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const ref = { kind: "stair" as const, id: s.id };
  const add = (severity: ValidationIssue["severity"], category: string, message: string) =>
    issues.push({ id: `${s.id}:${category}:${issues.length}`, severity, category, message, entity: ref, floorId: s.floorId });
  const m = stairMetrics(s);
  if (m.riser > STAR_MAX()) add("warning", "stair-riser", `Riser height ${(m.riser * 1000).toFixed(0)} mm exceeds the typical residential maximum of ${(STAIR_RULES.maxRiser * 1000).toFixed(0)} mm.`);
  if (m.riser < STAIR_RULES.minRiser) add("warning", "stair-riser", `Riser height ${(m.riser * 1000).toFixed(0)} mm is unusually low.`);
  if (s.treadDepth < STAIR_RULES.minTread) add("warning", "stair-tread", `Tread depth ${(s.treadDepth * 1000).toFixed(0)} mm is below the typical minimum of ${(STAIR_RULES.minTread * 1000).toFixed(0)} mm.`);
  if (s.width < STAIR_RULES.minWidth && s.type !== "spiral") add("warning", "stair-width", `Staircase width ${(s.width * 1000).toFixed(0)} mm is narrow for a residential main stair.`);
  if ((s.type === "L" || s.type === "U") && s.landingLength < s.width) add("warning", "stair-landing", "Landing is shorter than the staircase width — insufficient landing.");

  const floor = plan.floors.find((f) => f.id === s.floorId);
  const to = plan.floors.find((f) => f.id === s.toFloorId);
  if (!to) add("warning", "stair-connect", "Staircase is not connected to an upper floor.");
  else if (floor && Math.abs(to.elevation - floor.elevation - s.totalRise) > 0.02)
    add("warning", "stair-connect", `Total rise ${s.totalRise.toFixed(2)} m does not match the floor-to-floor height ${(to.elevation - floor.elevation).toFixed(2)} m.`);

  const fp = stairFootprint(s);
  if (fp.length === 4 && floor) {
    const inner = shrinkQuad(fp, 0.04);
    const rooms = floor.rooms;
    const outside = inner.some((p) => !rooms.some((r) => pointInPolygon(p, r.polygon2D)));
    if (outside) add("warning", "stair-space", "Staircase extends beyond the available room space on its floor.");
    const walls = plan.walls.filter((w) => w.floorId === s.floorId);
    const hit = walls.some((w) => {
      if (pointInPolygon(w.start, inner) || pointInPolygon(w.end, inner)) return true;
      for (let i = 0; i < 4; i++) if (segmentsCross(w.start, w.end, inner[i], inner[(i + 1) % 4])) return true;
      return false;
    });
    if (hit) add("warning", "stair-collision", "Staircase collides with a wall.");
    if (to) {
      const upper = to.rooms;
      const partial = upper.some((r) => {
        const inside = inner.filter((p) => pointInPolygon(p, r.polygon2D)).length;
        return inside > 0 && inside < 4;
      });
      if (partial) add("warning", "stair-headroom", `Inadequate headroom: the stair opening overlaps the edge of the upper slab (needs ≥ ${STAIR_RULES.minHeadroom.toFixed(1)} m clearance).`);
      const covered = inner.every((p) => upper.some((r) => pointInPolygon(p, r.polygon2D)));
      if (!covered && upper.length > 0 && !partial) {
        // opening lies in a void (no upper slab) – acceptable (e.g. double-height), nothing to flag
      }
    }
  }
  if (floor && to && polygonArea(fp) < 0.2) add("info", "stair-size", "Staircase footprint is very small.");
  return issues;
}

function STAR_MAX() {
  return STAIR_RULES.maxRiser + 0.0005;
}

/** Plan-space slab openings for a floor: footprints of stairs arriving at that floor that lie fully inside a room. */
export function slabHolesForRoom(plan: HousePlan, floorId: string, roomPolygon: Point2D[]): Point2D[][] {
  const holes: Point2D[][] = [];
  for (const s of plan.staircases) {
    if (s.toFloorId !== floorId) continue;
    const fp = stairFootprint(s);
    if (fp.length !== 4) continue;
    const inner = shrinkQuad(fp, 0.02);
    if (inner.every((p) => pointInPolygon(p, roomPolygon))) holes.push(fp);
  }
  return holes;
}

/** Openings in the ceiling of a room for stairs that START on this floor and rise through it. */
export function ceilingHolesForRoom(plan: HousePlan, floorId: string, roomPolygon: Point2D[]): Point2D[][] {
  const holes: Point2D[][] = [];
  for (const s of plan.staircases) {
    if (s.floorId !== floorId || !s.toFloorId) continue;
    const fp = stairFootprint(s);
    if (fp.length !== 4) continue;
    if (shrinkQuad(fp, 0.02).every((p) => pointInPolygon(p, roomPolygon))) holes.push(fp);
  }
  return holes;
}

export { deg2rad };
