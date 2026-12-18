"use client";

import { memo, useMemo } from "react";
import type { EntityRef, Floor, HousePlan, Wall } from "@/types/house";
import { roomMeta } from "@/features/building-system/factory";
import { generateSteps, stairFootprint } from "@/features/staircase/stairs";
import { centroid, dist } from "@/lib/geometry/polygon";
import { formatArea, formatLength } from "@/lib/utilities/units";
import { getFurnitureDef } from "@/features/furniture/catalog";

const SEL = "#00d2ff";
const BG = "#0b1220";

export interface LayersProps {
  plan: HousePlan;
  floor: Floor;
  floorIndex: number;
  selected: Set<string>;
  scale: number;
  interactive: boolean;
  showDims: boolean;
  showLabels: boolean;
  ghostLower: boolean;
  onDown: (e: React.PointerEvent, ref: EntityRef) => void;
}

function wallAngleDeg(w: Wall) {
  return (Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x) * 180) / Math.PI;
}

function PlanLayersImpl({ plan, floor, floorIndex, selected, scale, interactive, showDims, showLabels, ghostLower, onDown }: LayersProps) {
  const unit = plan.metadata.measurementUnit;
  const fs = 11 / scale;
  const walls = useMemo(() => plan.walls.filter((w) => w.floorId === floor.id && w.visible), [plan.walls, floor.id]);
  const wallById = useMemo(() => new Map(plan.walls.map((w) => [w.id, w])), [plan.walls]);
  const lower = floorIndex > 0 ? plan.floors[floorIndex - 1] : null;
  const pe = interactive ? "auto" : "none";
  const hit = (ref: EntityRef) => (e: React.PointerEvent) => onDown(e, ref);

  return (
    <g>
      {/* lower floor reference layer */}
      {ghostLower && lower && (
        <g opacity={0.28} pointerEvents="none">
          {lower.rooms.map((r) => (
            <polygon key={r.id} points={r.polygon2D.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#64748b" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="4 3" />
          ))}
          {plan.walls.filter((w) => w.floorId === lower.id).map((w) => (
            <line key={w.id} x1={w.start.x} y1={w.start.y} x2={w.end.x} y2={w.end.y} stroke="#94a3b8" strokeWidth={w.thickness} />
          ))}
          {plan.staircases.filter((s) => s.floorId === lower.id).map((s) => {
            const fp = stairFootprint(s);
            return fp.length ? <polygon key={s.id} points={fp.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#38bdf8" strokeWidth={1} vectorEffect="non-scaling-stroke" /> : null;
          })}
        </g>
      )}

      {/* rooms */}
      {floor.rooms.filter((r) => r.visible).map((r) => {
        const meta = roomMeta(r.type);
        const sel = selected.has(r.id);
        return (
          <polygon
            key={r.id}
            points={r.polygon2D.map((p) => `${p.x},${p.y}`).join(" ")}
            fill={meta.color}
            fillOpacity={sel ? 0.34 : 0.17}
            stroke={sel ? SEL : "none"}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            style={{ cursor: interactive ? (r.locked ? "not-allowed" : "move") : undefined }}
            pointerEvents={pe}
            onPointerDown={hit({ kind: "room", id: r.id })}
          />
        );
      })}

      {/* stairs */}
      {plan.staircases.filter((s) => s.floorId === floor.id).map((s) => {
        const steps = generateSteps(s);
        const fp = stairFootprint(s);
        const sel = selected.has(s.id);
        return (
          <g key={s.id} onPointerDown={hit({ kind: "stair", id: s.id })} pointerEvents={pe} style={{ cursor: interactive ? "move" : undefined }}>
            {fp.length > 0 && <polygon points={fp.map((p) => `${p.x},${p.y}`).join(" ")} fill="#0ea5e9" fillOpacity={sel ? 0.22 : 0.08} stroke={sel ? SEL : "#38bdf8"} strokeWidth={sel ? 2 : 1} vectorEffect="non-scaling-stroke" />}
            <g transform={`translate(${s.x} ${s.y}) rotate(${s.rotation})`}>
              {steps.map((st, i) => (
                <rect key={i} x={-st.sx / 2} y={-st.sy / 2} width={st.sx} height={st.sy} transform={`translate(${st.cx} ${st.cy}) rotate(${(st.angle * 180) / Math.PI})`} fill={st.landing ? "#38bdf833" : "none"} stroke="#38bdf8" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
              ))}
              {steps.length > 1 && (() => {
                const a = steps[0];
                const b = steps[steps.length - 1];
                const ang = Math.atan2(b.cy - a.cy, b.cx - a.cx);
                const k = 0.22;
                const hx = (d: number) => b.cx + Math.cos(ang + d) * k;
                const hy = (d: number) => b.cy + Math.sin(ang + d) * k;
                return (
                  <g stroke="#7dd3fc" fill="none" opacity={0.8} strokeWidth={1.2} vectorEffect="non-scaling-stroke">
                    <line x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy} vectorEffect="non-scaling-stroke" />
                    <polyline points={`${hx(Math.PI - 0.5)},${hy(Math.PI - 0.5)} ${b.cx},${b.cy} ${hx(Math.PI + 0.5)},${hy(Math.PI + 0.5)}`} vectorEffect="non-scaling-stroke" />
                  </g>
                );
              })()}
            </g>
            <text x={fp.length ? (fp[0].x + fp[2].x) / 2 : s.x} y={fp.length ? (fp[0].y + fp[2].y) / 2 : s.y} fontSize={fs * 0.85} fill="#bae6fd" textAnchor="middle" pointerEvents="none" style={{ paintOrder: "stroke" }} stroke={BG} strokeWidth={fs * 0.25}>
              {s.type === "spiral" ? "SPIRAL" : "UP"}
            </text>
          </g>
        );
      })}

      {/* furniture */}
      {plan.furnitureItems.filter((f) => f.floorId === floor.id && f.visible).map((f) => {
        const sel = selected.has(f.id);
        const def = getFurnitureDef(f.type);
        return (
          <g key={f.id} transform={`translate(${f.x} ${f.y}) rotate(${f.rotation})`} onPointerDown={hit({ kind: "furniture", id: f.id })} pointerEvents={pe} style={{ cursor: interactive ? "move" : undefined }}>
            <rect x={-f.width / 2} y={-f.depth / 2} width={f.width} height={f.depth} rx={0.03} fill={f.color} fillOpacity={f.type === "rug" ? 0.25 : 0.55} stroke={sel ? SEL : "#cbd5e1"} strokeOpacity={sel ? 1 : 0.55} strokeWidth={sel ? 2 : 0.8} vectorEffect="non-scaling-stroke" strokeDasharray={f.locked ? "3 2" : undefined} />
            <line x1={-f.width / 2} y1={f.depth / 2} x2={f.width / 2} y2={f.depth / 2} stroke={SEL} strokeOpacity={0.7} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
            {scale * Math.min(f.width, f.depth) > 26 && (
              <text fontSize={fs * 0.72} textAnchor="middle" dominantBaseline="middle" fill="#e2e8f0" pointerEvents="none" transform={`rotate(${-f.rotation})`}>
                {def.name.length > 13 ? def.name.slice(0, 12) + "…" : def.name}
              </text>
            )}
          </g>
        );
      })}

      {/* columns */}
      {plan.columns.filter((c) => c.floorId === floor.id).map((c) => {
        const sel = selected.has(c.id);
        return c.shape === "round" ? (
          <circle key={c.id} cx={c.x} cy={c.y} r={c.size / 2} fill="#cbd5e1" stroke={sel ? SEL : "#0f172a"} strokeWidth={sel ? 2 : 1} vectorEffect="non-scaling-stroke" pointerEvents={pe} onPointerDown={hit({ kind: "column", id: c.id })} style={{ cursor: "move" }} />
        ) : (
          <rect key={c.id} x={c.x - c.size / 2} y={c.y - c.size / 2} width={c.size} height={c.size} fill="#cbd5e1" stroke={sel ? SEL : "#0f172a"} strokeWidth={sel ? 2 : 1} vectorEffect="non-scaling-stroke" pointerEvents={pe} onPointerDown={hit({ kind: "column", id: c.id })} style={{ cursor: "move" }} />
        );
      })}

      {/* walls */}
      {walls.map((w) => {
        const sel = selected.has(w.id);
        return (
          <g key={w.id}>
            <line x1={w.start.x} y1={w.start.y} x2={w.end.x} y2={w.end.y} stroke={sel ? SEL : w.locked ? "#94a3b8" : "#e2e8f0"} strokeWidth={w.thickness} strokeLinecap="square" pointerEvents="none" />
            {interactive && <line x1={w.start.x} y1={w.start.y} x2={w.end.x} y2={w.end.y} stroke="transparent" strokeWidth={Math.max(w.thickness, 9 / scale)} pointerEvents="stroke" onPointerDown={hit({ kind: "wall", id: w.id })} style={{ cursor: "pointer" }} />}
          </g>
        );
      })}

      {/* openings */}
      {plan.doors.filter((d) => d.floorId === floor.id).map((d) => {
        const w = wallById.get(d.wallId);
        if (!w) return null;
        const sel = selected.has(d.id);
        const hx = d.swing === "left" ? d.offset - d.width / 2 : d.offset + d.width / 2;
        const dir = d.swing === "left" ? 1 : -1;
        const leaf = d.type === "double" ? d.width / 2 : d.width;
        return (
          <g key={d.id} transform={`translate(${w.start.x} ${w.start.y}) rotate(${wallAngleDeg(w)})`} onPointerDown={hit({ kind: "door", id: d.id })} pointerEvents={pe} style={{ cursor: "ew-resize" }}>
            <rect x={d.offset - d.width / 2} y={-w.thickness * 0.55} width={d.width} height={w.thickness * 1.1} fill={BG} />
            {d.type === "sliding" ? (
              <>
                <line x1={d.offset - d.width / 2} y1={-w.thickness * 0.2} x2={d.offset + d.width * 0.1} y2={-w.thickness * 0.2} stroke={sel ? SEL : "#f59e0b"} strokeWidth={2} vectorEffect="non-scaling-stroke" />
                <line x1={d.offset - d.width * 0.1} y1={w.thickness * 0.2} x2={d.offset + d.width / 2} y2={w.thickness * 0.2} stroke={sel ? SEL : "#f59e0b"} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              </>
            ) : d.type === "double" ? (
              <>
                <line x1={d.offset - d.width / 2} y1={0} x2={d.offset - d.width / 2} y2={leaf} stroke={sel ? SEL : "#f59e0b"} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
                <path d={`M ${d.offset} 0 A ${leaf} ${leaf} 0 0 0 ${d.offset - d.width / 2} ${leaf}`} fill="none" stroke={sel ? SEL : "#f59e0b"} strokeWidth={0.9} vectorEffect="non-scaling-stroke" opacity={0.7} />
                <line x1={d.offset + d.width / 2} y1={0} x2={d.offset + d.width / 2} y2={leaf} stroke={sel ? SEL : "#f59e0b"} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
                <path d={`M ${d.offset} 0 A ${leaf} ${leaf} 0 0 1 ${d.offset + d.width / 2} ${leaf}`} fill="none" stroke={sel ? SEL : "#f59e0b"} strokeWidth={0.9} vectorEffect="non-scaling-stroke" opacity={0.7} />
              </>
            ) : (
              <>
                <line x1={hx} y1={0} x2={hx} y2={d.width} stroke={sel ? SEL : "#f59e0b"} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
                <path d={`M ${hx + dir * d.width} 0 A ${d.width} ${d.width} 0 0 ${dir === 1 ? 1 : 0} ${hx} ${d.width}`} fill="none" stroke={sel ? SEL : "#f59e0b"} strokeWidth={0.9} vectorEffect="non-scaling-stroke" opacity={0.7} />
              </>
            )}
            <rect x={d.offset - d.width / 2} y={-w.thickness} width={d.width} height={w.thickness * 2} fill="transparent" />
          </g>
        );
      })}
      {plan.windows.filter((d) => d.floorId === floor.id).map((d) => {
        const w = wallById.get(d.wallId);
        if (!w) return null;
        const sel = selected.has(d.id);
        const c = sel ? SEL : "#38bdf8";
        return (
          <g key={d.id} transform={`translate(${w.start.x} ${w.start.y}) rotate(${wallAngleDeg(w)})`} onPointerDown={hit({ kind: "window", id: d.id })} pointerEvents={pe} style={{ cursor: "ew-resize" }}>
            <rect x={d.offset - d.width / 2} y={-w.thickness * 0.55} width={d.width} height={w.thickness * 1.1} fill={BG} />
            <line x1={d.offset - d.width / 2} y1={-w.thickness / 2} x2={d.offset + d.width / 2} y2={-w.thickness / 2} stroke={c} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
            <line x1={d.offset - d.width / 2} y1={w.thickness / 2} x2={d.offset + d.width / 2} y2={w.thickness / 2} stroke={c} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
            <line x1={d.offset - d.width / 2} y1={0} x2={d.offset + d.width / 2} y2={0} stroke={c} strokeWidth={2} vectorEffect="non-scaling-stroke" />
            <rect x={d.offset - d.width / 2} y={-w.thickness} width={d.width} height={w.thickness * 2} fill="transparent" />
          </g>
        );
      })}

      {/* room labels + dimensions */}
      {floor.rooms.filter((r) => r.visible).map((r) => {
        const c = centroid(r.polygon2D);
        const sel = selected.has(r.id);
        return (
          <g key={r.id} pointerEvents="none" style={{ paintOrder: "stroke" }}>
            {showLabels && (
              <>
                <text x={c.x} y={c.y - fs * 0.2} fontSize={fs * 1.05} textAnchor="middle" fill="#e2e8f0" fontWeight={600} stroke={BG} strokeWidth={fs * 0.3} style={{ paintOrder: "stroke" }}>
                  {r.name}
                </text>
                <text x={c.x} y={c.y + fs * 1.1} fontSize={fs * 0.85} textAnchor="middle" fill="#94a3b8" className="mono" stroke={BG} strokeWidth={fs * 0.3} style={{ paintOrder: "stroke" }}>
                  {formatLength(r.dimensions.width, unit)} × {formatLength(r.dimensions.length, unit)} · {formatArea(r.area, unit)}
                </text>
              </>
            )}
            {(sel || (showDims && Math.min(r.dimensions.width, r.dimensions.length) * scale > 110)) &&
              r.polygon2D.map((p, i) => {
                const q = r.polygon2D[(i + 1) % r.polygon2D.length];
                const len = dist(p, q);
                if (len * scale < 36) return null;
                const mx = (p.x + q.x) / 2;
                const my = (p.y + q.y) / 2;
                const nx = (c.x - mx) / (dist(c, { x: mx, y: my }) || 1);
                const ny = (c.y - my) / (dist(c, { x: mx, y: my }) || 1);
                const off = 14 / scale;
                return (
                  <text key={i} x={mx + nx * off} y={my + ny * off} fontSize={fs * (sel ? 0.9 : 0.75)} textAnchor="middle" dominantBaseline="middle" fill={sel ? SEL : "#7c8aa5"} className="mono" stroke={BG} strokeWidth={fs * 0.3} style={{ paintOrder: "stroke" }}>
                    {formatLength(len, unit)}
                  </text>
                );
              })}
          </g>
        );
      })}
    </g>
  );
}

export const PlanLayers = memo(PlanLayersImpl);
