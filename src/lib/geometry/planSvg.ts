import type { HousePlan } from "@/types/house";
import { bbox, orientedRect } from "@/lib/geometry/polygon";
import { roomMeta } from "@/features/building-system/factory";
import { stairFootprint } from "@/features/staircase/stairs";
import { formatLength } from "@/lib/utilities/units";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const n = (v: number) => Number(v.toFixed(3));

export interface PlanSvgOptions {
  floorId?: string;
  theme?: "dark" | "light";
  labels?: boolean;
  dimensions?: boolean;
  width?: number;
}

/**
 * Pure SVG renderer of the canonical plan (used for dashboard thumbnails on the server and for
 * PNG / PDF export on the client). Always generated from data — never a stored screenshot.
 */
export function planToSvg(plan: HousePlan, o: PlanSvgOptions = {}): { svg: string; width: number; height: number } {
  const theme = o.theme ?? "dark";
  const floor = plan.floors.find((f) => f.id === o.floorId) ?? plan.floors[0];
  const bg = theme === "dark" ? "#0b1220" : "#ffffff";
  const wallC = theme === "dark" ? "#e2e8f0" : "#111827";
  const text = theme === "dark" ? "#cbd5e1" : "#1f2937";
  const rooms = floor?.rooms ?? [];
  const pts = rooms.flatMap((r) => r.polygon2D);
  const bb = pts.length ? bbox(pts) : { minX: 0, minY: 0, maxX: plan.metadata.plotWidth, maxY: plan.metadata.plotLength, width: plan.metadata.plotWidth, height: plan.metadata.plotLength };
  const pad = 1.6;
  const minX = pts.length ? bb.minX - pad : 0;
  const minY = pts.length ? bb.minY - pad : 0;
  const w = (pts.length ? bb.width + pad * 2 : plan.metadata.plotWidth) || 10;
  const h = (pts.length ? bb.height + pad * 2 : plan.metadata.plotLength) || 10;
  const px = o.width ?? 800;
  const scale = px / w;
  const heightPx = Math.round(h * scale);
  const unit = plan.metadata.measurementUnit;
  const fs = Math.max(0.18, Math.min(0.35, w / 45));
  const parts: string[] = [];
  parts.push(`<rect x="${n(minX)}" y="${n(minY)}" width="${n(w)}" height="${n(h)}" fill="${bg}"/>`);
  if (!pts.length) parts.push(`<rect x="0" y="0" width="${plan.metadata.plotWidth}" height="${plan.metadata.plotLength}" fill="none" stroke="#334155" stroke-width="0.08" stroke-dasharray="0.4 0.3"/>`);
  for (const r of rooms) {
    const meta = roomMeta(r.type);
    parts.push(`<polygon points="${r.polygon2D.map((p) => `${n(p.x)},${n(p.y)}`).join(" ")}" fill="${meta.color}" fill-opacity="${theme === "dark" ? 0.22 : 0.18}"/>`);
  }
  for (const s of plan.staircases.filter((s) => s.floorId === floor?.id)) {
    const fp = stairFootprint(s);
    if (fp.length) parts.push(`<polygon points="${fp.map((p) => `${n(p.x)},${n(p.y)}`).join(" ")}" fill="none" stroke="#38bdf8" stroke-width="0.05"/>`);
  }
  for (const it of plan.furnitureItems.filter((f) => f.floorId === floor?.id && f.type !== "rug")) {
    const c = orientedRect(it.x, it.y, it.width, it.depth, it.rotation);
    parts.push(`<polygon points="${c.map((p) => `${n(p.x)},${n(p.y)}`).join(" ")}" fill="none" stroke="${theme === "dark" ? "#64748b" : "#6b7280"}" stroke-width="0.025"/>`);
  }
  for (const wl of plan.walls.filter((x) => x.floorId === floor?.id)) {
    parts.push(`<line x1="${n(wl.start.x)}" y1="${n(wl.start.y)}" x2="${n(wl.end.x)}" y2="${n(wl.end.y)}" stroke="${wallC}" stroke-width="${n(wl.thickness)}" stroke-linecap="square"/>`);
  }
  const wallById = new Map(plan.walls.map((x) => [x.id, x]));
  for (const o2 of [...plan.doors.filter((d) => d.floorId === floor?.id).map((d) => ({ ...d, k: "d" })), ...plan.windows.filter((d) => d.floorId === floor?.id).map((d) => ({ ...d, k: "w" }))]) {
    const wl = wallById.get(o2.wallId);
    if (!wl) continue;
    const len = Math.hypot(wl.end.x - wl.start.x, wl.end.y - wl.start.y) || 1;
    const ux = (wl.end.x - wl.start.x) / len;
    const uy = (wl.end.y - wl.start.y) / len;
    const a = { x: wl.start.x + ux * (o2.offset - o2.width / 2), y: wl.start.y + uy * (o2.offset - o2.width / 2) };
    const b = { x: wl.start.x + ux * (o2.offset + o2.width / 2), y: wl.start.y + uy * (o2.offset + o2.width / 2) };
    parts.push(`<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" stroke="${bg}" stroke-width="${n(wl.thickness * 0.92)}"/>`);
    parts.push(`<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" stroke="${o2.k === "w" ? "#38bdf8" : "#f59e0b"}" stroke-width="0.05"/>`);
  }
  if (o.labels !== false) {
    for (const r of rooms) {
      const c = bbox(r.polygon2D);
      parts.push(`<text x="${n((c.minX + c.maxX) / 2)}" y="${n((c.minY + c.maxY) / 2)}" font-family="Arial, sans-serif" font-size="${n(fs)}" text-anchor="middle" fill="${text}">${esc(r.name)}</text>`);
      if (o.dimensions)
        parts.push(`<text x="${n((c.minX + c.maxX) / 2)}" y="${n((c.minY + c.maxY) / 2 + fs * 1.3)}" font-family="monospace" font-size="${n(fs * 0.8)}" text-anchor="middle" fill="${text}" fill-opacity="0.7">${esc(formatLength(r.dimensions.width, unit))} × ${esc(formatLength(r.dimensions.length, unit))}</text>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(minX)} ${n(minY)} ${n(w)} ${n(h)}" width="${px}" height="${heightPx}">${parts.join("")}</svg>`;
  return { svg, width: px, height: heightPx };
}
