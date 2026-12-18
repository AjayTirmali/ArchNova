import type { Point2D } from "@/types/house";
import { deg2rad } from "@/lib/utilities/units";

export const dist = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y);

export function signedArea(poly: Point2D[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export const polygonArea = (poly: Point2D[]) => Math.abs(signedArea(poly));

export function centroid(poly: Point2D[]): Point2D {
  if (poly.length === 0) return { x: 0, y: 0 };
  const a = signedArea(poly);
  if (Math.abs(a) < 1e-9) {
    const sx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
    const sy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
    return { x: sx, y: sy };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function bbox(poly: Point2D[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  if (!poly.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function rectPolygon(x: number, y: number, w: number, l: number): Point2D[] {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + l },
    { x, y: y + l },
  ];
}

export function pointInPolygon(p: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function rotatePoint(p: Point2D, origin: Point2D, deg: number): Point2D {
  const r = deg2rad(deg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  return { x: origin.x + dx * c - dy * s, y: origin.y + dx * s + dy * c };
}

export function projectOnSegment(p: Point2D, a: Point2D, b: Point2D) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const point = { x: a.x + dx * t, y: a.y + dy * t };
  return { t, point, distance: dist(p, point), along: t * Math.sqrt(len2) };
}

export function distToSegment(p: Point2D, a: Point2D, b: Point2D) {
  return projectOnSegment(p, a, b).distance;
}

/** Proper intersection (touching endpoints are NOT counted). */
export function segmentsCross(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const o = (p: Point2D, q: Point2D, r: Point2D) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const eps = 1e-9;
  const o1 = o(a, b, c);
  const o2 = o(a, b, d);
  const o3 = o(c, d, a);
  const o4 = o(c, d, b);
  return ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) && ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps));
}

export function isSimplePolygon(poly: Point2D[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(i - j) === 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsCross(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return false;
    }
  }
  return true;
}

function shrunkPoint(p: Point2D, c: Point2D, amt: number): Point2D {
  const d = dist(p, c) || 1;
  return { x: p.x + ((c.x - p.x) / d) * amt, y: p.y + ((c.y - p.y) / d) * amt };
}

/** True overlap of areas (shared edges do not count). */
export function polygonsOverlap(a: Point2D[], b: Point2D[]): boolean {
  const ca = centroid(a);
  const cb = centroid(b);
  if (pointInPolygon(ca, b) || pointInPolygon(cb, a)) return true;
  for (const p of a) if (pointInPolygon(shrunkPoint(p, ca, 0.05), b)) return true;
  for (const p of b) if (pointInPolygon(shrunkPoint(p, cb, 0.05), a)) return true;
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      if (segmentsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
  return false;
}

/** Corners of a rotated rectangle centred at (cx, cy). Rotation in degrees, clockwise in plan. */
export function orientedRect(cx: number, cy: number, w: number, d: number, rotation: number): Point2D[] {
  const c = { x: cx, y: cy };
  return [
    { x: cx - w / 2, y: cy - d / 2 },
    { x: cx + w / 2, y: cy - d / 2 },
    { x: cx + w / 2, y: cy + d / 2 },
    { x: cx - w / 2, y: cy + d / 2 },
  ].map((p) => rotatePoint(p, c, rotation));
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const COMPASS_LONG: Record<string, string> = {
  N: "North",
  NE: "North-East",
  E: "East",
  SE: "South-East",
  S: "South",
  SW: "South-West",
  W: "West",
  NW: "North-West",
};

/** Plan up (−y) is North. */
export function compassFromVector(dx: number, dy: number): string {
  const ang = (Math.atan2(dx, -dy) * 180) / Math.PI; // 0 = north, clockwise
  const idx = Math.round(((ang + 360) % 360) / 45) % 8;
  return COMPASS_LONG[COMPASS[idx]];
}
