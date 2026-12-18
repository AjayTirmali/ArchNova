"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EntityRef, Point2D, RoomType } from "@/types/house";
import { useHouseStore } from "@/store/houseStore";
import { useEditorStore, type Tool } from "@/store/editorStore";
import { entitiesInRect, snapPoint, type SnapResult } from "@/features/floor-planning/snapping";
import {
  addColumn,
  addDoorAt,
  addRoom,
  addStair,
  addWall,
  addWindowAt,
  findRoom,
  moveOpeningTo,
  moveWallEndpoint,
  nearestWall,
  setRoomVertex,
  translateSelection,
  updateEntity,
  wallLength,
} from "@/features/building-system/operations";
import { bbox, dist, isSimplePolygon, polygonArea, rectPolygon, rotatePoint } from "@/lib/geometry/polygon";
import { formatLength, newId, parseLength } from "@/lib/utilities/units";
import { stairFootprint } from "@/features/staircase/stairs";
import { PlanLayers } from "./PlanLayers";

type Drag =
  | { t: "pan"; sx: number; sy: number; cx: number; cy: number }
  | { t: "move"; refs: EntityRef[]; clicked: EntityRef; shift: boolean; p0: Point2D; anchor0: Point2D; applied: Point2D; started: boolean; exRooms: Set<string>; exWalls: Set<string> }
  | { t: "vertex"; roomId: string; idx: number; started: boolean }
  | { t: "wallEnd"; wallId: string; which: "start" | "end"; started: boolean }
  | { t: "rotate"; ref: EntityRef; center: Point2D; started: boolean }
  | { t: "opening"; kind: "door" | "window"; id: string; started: boolean }
  | { t: "marquee"; a: Point2D; additive: boolean };

interface Draft {
  kind: "wall" | "line" | "rect" | "room" | "polygon" | "measure";
  pts: Point2D[];
  startedAt: number;
}

const SEL = "#00d2ff";
const TOOL_HINT: Record<Tool, string> = {
  select: "Click to select · Shift = multi-select · drag to move · drag empty space to box-select · Space/middle-drag to pan",
  wall: "Click to place wall points · type a length + Enter for exact walls · double-click / Esc to finish · Shift toggles angle snap",
  line: "Click two points to draw a single wall segment",
  room: "Drag (or click two corners) to draw a room with walls",
  rectangle: "Drag (or click two corners) to draw a rectangle of free walls",
  polygon: "Click room corners · click the first point / double-click / Enter to close · Esc cancels",
  door: "Click on a wall to place a door",
  window: "Click on a wall to place a window",
  stair: "Click to place a staircase (edit type, steps and rise in the inspector)",
  column: "Click to place a column",
  measure: "Click two points to measure a distance",
};

export function FloorPlan2D() {
  const plan = useHouseStore((s) => s.plan);
  const tool = useEditorStore((s) => s.tool);
  const selection = useEditorStore((s) => s.selection);
  const activeFloorId = useEditorStore((s) => s.activeFloorId);
  const showGrid = useEditorStore((s) => s.showGrid);
  const showDims = useEditorStore((s) => s.showDimensions);
  const showLabels = useEditorStore((s) => s.showLabels);
  const ghostLower = useEditorStore((s) => s.ghostLower);
  const measurements = useEditorStore((s) => s.measurements);

  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState({ cx: 10, cy: 10, scale: 30 });
  const [cursor, setCursor] = useState<SnapResult | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [marquee, setMarquee] = useState<{ a: Point2D; b: Point2D } | null>(null);
  const [typed, setTyped] = useState("");
  const drag = useRef<Drag | null>(null);
  const spaceDown = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const fitted = useRef<string | null>(null);

  const floor = useMemo(() => plan?.floors.find((f) => f.id === activeFloorId) ?? plan?.floors[0], [plan, activeFloorId]);
  const floorIndex = plan && floor ? plan.floors.findIndex((f) => f.id === floor.id) : 0;
  const selectedIds = useMemo(() => new Set(selection.map((s) => s.id)), [selection]);

  /* ---------------------------------------------------------------- viewport */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const p = useHouseStore.getState().plan;
    if (!p) return;
    const pts: Point2D[] = [];
    for (const f of p.floors) for (const r of f.rooms) pts.push(...r.polygon2D);
    const b = pts.length ? bbox(pts) : { minX: 0, minY: 0, maxX: p.metadata.plotWidth, maxY: p.metadata.plotLength, width: p.metadata.plotWidth, height: p.metadata.plotLength };
    const w = Math.max(b.width, 6) + 6;
    const h = Math.max(b.height, 6) + 6;
    const el = wrapRef.current;
    const W = el?.clientWidth ?? 800;
    const H = el?.clientHeight ?? 600;
    setView({ cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, scale: Math.min(W / w, H / h) });
  }, []);

  useEffect(() => {
    if (plan && fitted.current !== plan.id && size.w > 10) {
      fitted.current = plan.id;
      fit();
    }
  }, [plan, size.w, fit]);

  const x0 = view.cx - size.w / (2 * view.scale);
  const y0 = view.cy - size.h / (2 * view.scale);
  const vbW = size.w / view.scale;
  const vbH = size.h / view.scale;

  const clientToPlan = useCallback((e: { clientX: number; clientY: number }): Point2D => {
    const r = svgRef.current?.getBoundingClientRect();
    const v = viewRef.current;
    if (!r) return { x: 0, y: 0 };
    return { x: v.cx + (e.clientX - r.left - r.width / 2) / v.scale, y: v.cy + (e.clientY - r.top - r.height / 2) / v.scale };
  }, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      const r = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * 0.0015);
      const ns = Math.min(400, Math.max(4, v.scale * factor));
      const px = v.cx + (e.clientX - r.left - r.width / 2) / v.scale;
      const py = v.cy + (e.clientY - r.top - r.height / 2) / v.scale;
      setView({ scale: ns, cx: px - (e.clientX - r.left - r.width / 2) / ns, cy: py - (e.clientY - r.top - r.height / 2) / ns });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  /* ---------------------------------------------------------------- helpers */
  const snap = useCallback(
    (raw: Point2D, opts: { anchor?: Point2D; angle?: boolean; shift?: boolean; excludeRooms?: Set<string>; excludeWalls?: Set<string> } = {}) => {
      const p = useHouseStore.getState().plan;
      const ed = useEditorStore.getState();
      if (!p) return { p: raw, kind: "none", guides: {} } as SnapResult;
      const fid = ed.activeFloorId ?? p.floors[0].id;
      return snapPoint(raw, {
        plan: p,
        floorId: fid,
        scale: viewRef.current.scale,
        gridSize: p.metadata.gridSize,
        useGrid: ed.snapGrid,
        useEndpoints: ed.snapEndpoints,
        useAngle: !!opts.angle && ed.snapAngle !== !!opts.shift,
        anchor: opts.anchor,
        excludeRooms: opts.excludeRooms,
        excludeWalls: opts.excludeWalls,
      });
    },
    [],
  );

  const cancelDraft = useCallback(() => {
    setDraft(null);
    setTyped("");
  }, []);

  useEffect(() => {
    cancelDraft();
    setCursor(null);
  }, [tool, activeFloorId, cancelDraft]);

  const activeFloorLocked = floor?.locked ?? false;

  /* ---------------------------------------------------------------- commit helpers */
  const finishRoom = useCallback(
    (poly: Point2D[], type: RoomType, free: boolean) => {
      const st = useHouseStore.getState();
      const ed = useEditorStore.getState();
      const fid = ed.activeFloorId ?? st.plan?.floors[0].id;
      if (!fid) return;
      if (polygonArea(poly) < 0.5 || !isSimplePolygon(poly)) {
        ed.notify("Shape is too small or self-intersecting.", "warn");
        return;
      }
      let id = "";
      st.mutate((d) => {
        if (free) {
          for (let i = 0; i < poly.length; i++) addWall(d, fid, poly[i], poly[(i + 1) % poly.length]);
        } else id = addRoom(d, fid, poly, type);
      });
      if (id) ed.select([{ kind: "room", id }]);
    },
    [],
  );

  const placeAt = useCallback((p: Point2D) => {
    const st = useHouseStore.getState();
    const ed = useEditorStore.getState();
    const fid = ed.activeFloorId ?? st.plan?.floors[0].id;
    if (!st.plan || !fid) return;
    if (st.plan.floors.find((f) => f.id === fid)?.locked) return ed.notify("This floor is locked.", "warn");
    let newRef: EntityRef | null = null;
    if (ed.tool === "door" || ed.tool === "window") {
      if (!nearestWall(st.plan, fid, p, 0.7)) return ed.notify("Click on a wall to place an opening.", "warn");
      st.mutate((d) => {
        if (ed.tool === "door") {
          const id = addDoorAt(d, fid, p, { type: ed.doorType, width: ed.doorType === "double" ? 1.5 : ed.doorType === "sliding" ? 1.6 : 0.9, height: ed.doorType === "sliding" ? 2.2 : 2.1 });
          if (id) newRef = { kind: "door", id };
        } else {
          const id = addWindowAt(d, fid, p, { type: ed.windowType, width: 1.2 });
          if (id) newRef = { kind: "window", id };
        }
      });
    } else if (ed.tool === "stair") {
      st.mutate((d) => {
        const t = ed.stairType;
        const id = addStair(d, fid, p, { type: t, width: t === "spiral" ? 0.9 : 1, landingWidth: t === "U" ? 2.05 : 1, landingLength: 1 });
        newRef = { kind: "stair", id };
      });
    } else if (ed.tool === "column") {
      st.mutate((d) => {
        newRef = { kind: "column", id: addColumn(d, fid, p) };
      });
    }
    if (newRef) ed.select([newRef]);
  }, []);

  /* ---------------------------------------------------------------- entity pointer down */
  const onEntityDown = useCallback(
    (e: React.PointerEvent, ref: EntityRef) => {
      if (e.button !== 0 || spaceDown.current) return;
      const ed = useEditorStore.getState();
      const st = useHouseStore.getState();
      if (ed.tool !== "select" || !st.plan) return;
      e.stopPropagation();
      let sel = ed.selection;
      const inSel = sel.some((s) => s.id === ref.id);
      if (e.shiftKey) {
        ed.select([ref], true);
        return;
      }
      if (!inSel) {
        ed.select([ref]);
        sel = [ref];
      }
      const entity = (st.plan && ref.kind === "room" ? findRoom(st.plan, ref.id) : null) ?? null;
      void entity;
      const p0 = clientToPlan(e);
      svgRef.current?.setPointerCapture(e.pointerId);
      if (ref.kind === "door" || ref.kind === "window") {
        drag.current = { t: "opening", kind: ref.kind, id: ref.id, started: false };
        return;
      }
      const first = sel[0];
      const anchor0 = anchorOf(st.plan, first);
      const exRooms = new Set(sel.filter((s) => s.kind === "room").map((s) => s.id));
      const exWalls = new Set(sel.filter((s) => s.kind === "wall").map((s) => s.id));
      drag.current = { t: "move", refs: sel, clicked: ref, shift: e.shiftKey, p0, anchor0, applied: { x: 0, y: 0 }, started: false, exRooms, exWalls };
    },
    [clientToPlan],
  );

  const handleDown = (e: React.PointerEvent, drg: Drag) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    drag.current = drg;
  };

  /* ---------------------------------------------------------------- canvas pointer events */
  const onPointerDown = (e: React.PointerEvent) => {
    const v = viewRef.current;
    if (e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown.current)) {
      e.preventDefault();
      svgRef.current?.setPointerCapture(e.pointerId);
      drag.current = { t: "pan", sx: e.clientX, sy: e.clientY, cx: v.cx, cy: v.cy };
      return;
    }
    if (e.button !== 0 || !plan || !floor) return;
    const ed = useEditorStore.getState();
    const raw = clientToPlan(e);
    if (ed.tool === "select") {
      svgRef.current?.setPointerCapture(e.pointerId);
      drag.current = { t: "marquee", a: raw, additive: e.shiftKey };
      setMarquee({ a: raw, b: raw });
      return;
    }
    if (floor.locked && ed.tool !== "measure") return ed.notify("This floor is locked.", "warn");
    const d = draftRef.current;
    const sn = snap(raw, { anchor: d?.pts[d.pts.length - 1], angle: ed.tool === "wall" || ed.tool === "line", shift: e.shiftKey });
    const p = sn.p;
    switch (ed.tool) {
      case "wall": {
        if (!d) return setDraft({ kind: "wall", pts: [p], startedAt: Date.now() });
        const last = d.pts[d.pts.length - 1];
        if (dist(last, p) < 0.05) return;
        useHouseStore.getState().mutate((dr) => {
          addWall(dr, floor.id, last, p);
        });
        const closed = d.pts.length > 1 && dist(d.pts[0], p) < 0.05;
        if (closed) return cancelDraft();
        setDraft({ ...d, pts: [...d.pts, p] });
        break;
      }
      case "line": {
        if (!d) return setDraft({ kind: "line", pts: [p], startedAt: Date.now() });
        if (dist(d.pts[0], p) >= 0.05)
          useHouseStore.getState().mutate((dr) => {
            addWall(dr, floor.id, d.pts[0], p);
          });
        cancelDraft();
        break;
      }
      case "room":
      case "rectangle": {
        if (!d) return setDraft({ kind: ed.tool === "room" ? "room" : "rect", pts: [p], startedAt: Date.now() });
        finishRect(d, p);
        break;
      }
      case "polygon": {
        if (!d) return setDraft({ kind: "polygon", pts: [p], startedAt: Date.now() });
        if (d.pts.length >= 3 && dist(d.pts[0], p) < 12 / v.scale) {
          finishRoom(d.pts, ed.drawRoomType, false);
          return cancelDraft();
        }
        if (dist(d.pts[d.pts.length - 1], p) > 0.05) setDraft({ ...d, pts: [...d.pts, p] });
        break;
      }
      case "measure": {
        if (!d) return setDraft({ kind: "measure", pts: [p], startedAt: Date.now() });
        useEditorStore.getState().set({ measurements: [...useEditorStore.getState().measurements, { id: newId("m"), a: d.pts[0], b: p, floorId: floor.id }] });
        cancelDraft();
        break;
      }
      default:
        placeAt(p);
    }
  };

  const finishRect = (d: Draft, p: Point2D) => {
    const a = d.pts[0];
    const w = Math.abs(p.x - a.x);
    const l = Math.abs(p.y - a.y);
    cancelDraft();
    if (w < 0.5 || l < 0.5) return useEditorStore.getState().notify("Rectangle too small (min 0.5 m).", "warn");
    finishRoom(rectPolygon(Math.min(a.x, p.x), Math.min(a.y, p.y), w, l), useEditorStore.getState().drawRoomType, d.kind === "rect");
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const v = viewRef.current;
    if (d?.t === "pan") {
      setView({ ...v, cx: d.cx - (e.clientX - d.sx) / v.scale, cy: d.cy - (e.clientY - d.sy) / v.scale });
      return;
    }
    const raw = clientToPlan(e);
    const ed = useEditorStore.getState();
    const dr = draftRef.current;
    if (ed.tool !== "select" && !d) {
      const anchor = dr?.pts[dr.pts.length - 1];
      setCursor(snap(raw, { anchor, angle: dr?.kind === "wall" || dr?.kind === "line", shift: e.shiftKey }));
    }
    if (!d) return;
    const H = useHouseStore.getState();
    switch (d.t) {
      case "marquee":
        setMarquee({ a: d.a, b: raw });
        break;
      case "move": {
        if (!d.started) {
          if (Math.hypot(raw.x - d.p0.x, raw.y - d.p0.y) * v.scale < 4) return;
          d.started = true;
          H.checkpoint();
        }
        const target = { x: d.anchor0.x + raw.x - d.p0.x, y: d.anchor0.y + raw.y - d.p0.y };
        const sn = snap(target, { excludeRooms: d.exRooms, excludeWalls: d.exWalls }).p;
        const total = { x: sn.x - d.anchor0.x, y: sn.y - d.anchor0.y };
        const inc = { x: total.x - d.applied.x, y: total.y - d.applied.y };
        if (Math.abs(inc.x) > 1e-6 || Math.abs(inc.y) > 1e-6) {
          H.mutate((pl) => translateSelection(pl, d.refs, inc.x, inc.y), { skipHistory: true });
          d.applied = total;
        }
        break;
      }
      case "vertex": {
        if (!d.started) {
          d.started = true;
          H.checkpoint();
        }
        const sn = snap(raw, { excludeRooms: new Set([d.roomId]) }).p;
        H.mutate((pl) => setRoomVertex(pl, d.roomId, d.idx, sn), { skipHistory: true });
        break;
      }
      case "wallEnd": {
        if (!d.started) {
          d.started = true;
          H.checkpoint();
        }
        const w = H.plan?.walls.find((x) => x.id === d.wallId);
        const other = w ? (d.which === "start" ? w.end : w.start) : undefined;
        const sn = snap(raw, { anchor: w?.roomId ? undefined : other, angle: !w?.roomId, shift: e.shiftKey, excludeRooms: w?.roomId ? new Set([w.roomId]) : undefined, excludeWalls: new Set([d.wallId]) }).p;
        H.mutate((pl) => moveWallEndpoint(pl, d.wallId, d.which, sn), { skipHistory: true });
        break;
      }
      case "rotate": {
        if (!d.started) {
          d.started = true;
          H.checkpoint();
        }
        let ang = (Math.atan2(raw.y - d.center.y, raw.x - d.center.x) * 180) / Math.PI + 90;
        if (!e.shiftKey) ang = Math.round(ang / 15) * 15;
        ang = ((ang % 360) + 360) % 360;
        H.mutate((pl) => updateEntity(pl, d.ref, { rotation: ang }), { skipHistory: true });
        break;
      }
      case "opening": {
        if (!d.started) {
          d.started = true;
          H.checkpoint();
        }
        H.mutate((pl) => moveOpeningTo(pl, d.kind, d.id, raw), { skipHistory: true });
        break;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    try {
      svgRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }
    if (d?.t === "marquee") {
      const raw = clientToPlan(e);
      setMarquee(null);
      const st = useHouseStore.getState();
      const fid = useEditorStore.getState().activeFloorId ?? st.plan?.floors[0].id;
      if (!st.plan || !fid) return;
      if (Math.hypot(raw.x - d.a.x, raw.y - d.a.y) * viewRef.current.scale < 4) {
        if (!d.additive) useEditorStore.getState().clearSelection();
        return;
      }
      useEditorStore.getState().select(entitiesInRect(st.plan, fid, d.a, raw), d.additive);
    }
    if (d?.t === "move" && !d.started && !d.shift) {
      const ed = useEditorStore.getState();
      if (ed.selection.length > 1) ed.select([d.clicked]);
    }
    const dr = draftRef.current;
    const tl = useEditorStore.getState().tool;
    if (dr && (tl === "room" || tl === "rectangle") && dr.pts.length === 1) {
      const p = snap(clientToPlan(e)).p;
      if (dist(dr.pts[0], p) > 0.4) finishRect(dr, p);
    }
  };

  const onDoubleClick = () => {
    const d = draftRef.current;
    if (!d) return;
    if (d.kind === "polygon" && d.pts.length >= 3) {
      finishRoom(d.pts, useEditorStore.getState().drawRoomType, false);
    }
    cancelDraft();
  };

  /* ---------------------------------------------------------------- keyboard (drawing helpers) */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.code === "Space") {
        spaceDown.current = true;
        e.preventDefault();
      }
      const d = draftRef.current;
      if (!d) return;
      if (e.key === "Escape") {
        cancelDraft();
        return;
      }
      if (e.key === "Enter") {
        if (d.kind === "polygon" && d.pts.length >= 3) {
          finishRoom(d.pts, useEditorStore.getState().drawRoomType, false);
          cancelDraft();
          return;
        }
        if ((d.kind === "wall" || d.kind === "line") && typed) {
          const pl = useHouseStore.getState().plan;
          const unit = pl?.metadata.measurementUnit ?? "m";
          const len = parseLength(typed, unit);
          const last = d.pts[d.pts.length - 1];
          const target = cursorRef.current?.p ?? { x: last.x + 1, y: last.y };
          if (len && len > 0.05 && floor) {
            const dd = dist(last, target) || 1;
            const np = { x: last.x + ((target.x - last.x) / dd) * len, y: last.y + ((target.y - last.y) / dd) * len };
            useHouseStore.getState().mutate((dr) => {
              addWall(dr, floor.id, last, np);
            });
            if (d.kind === "line") cancelDraft();
            else {
              setDraft({ ...d, pts: [...d.pts, np] });
              setTyped("");
            }
          } else useEditorStore.getState().notify("Could not read that length.", "warn");
        }
        return;
      }
      if ((d.kind === "wall" || d.kind === "line") && /^[0-9.'"a-z ]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && e.key.length === 1) {
        if (/^[0-9.'"]$/.test(e.key) || typed) {
          setTyped((s) => s + e.key);
          e.preventDefault();
          e.stopPropagation();
        }
      }
      if (e.key === "Backspace" && typed) {
        setTyped((s) => s.slice(0, -1));
        e.stopPropagation();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceDown.current = false;
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up);
    };
  }, [typed, cancelDraft, finishRoom, floor]);

  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;

  /* ---------------------------------------------------------------- render */
  if (!plan || !floor) return null;
  const unit = plan.metadata.measurementUnit;
  const grid = plan.metadata.gridSize;
  const fs = 11 / view.scale;
  const interactive = tool === "select";
  const singleSel = selection.length === 1 ? selection[0] : null;
  const cur = cursor?.p;
  const lastPt = draft?.pts[draft.pts.length - 1];

  // overlay handle data
  const handles: React.ReactNode[] = [];
  if (interactive && singleSel) {
    if (singleSel.kind === "room") {
      const r = findRoom(plan, singleSel.id);
      if (r && !r.locked)
        r.polygon2D.forEach((p, i) =>
          handles.push(
            <circle key={`v${i}`} cx={p.x} cy={p.y} r={6 / view.scale} fill="#0b1220" stroke={SEL} strokeWidth={2} vectorEffect="non-scaling-stroke" style={{ cursor: "crosshair" }}
              onPointerDown={(e) => { useHouseStore.getState().checkpoint(); handleDown(e, { t: "vertex", roomId: r.id, idx: i, started: true }); }} />,
          ),
        );
    } else if (singleSel.kind === "wall") {
      const w = plan.walls.find((x) => x.id === singleSel.id);
      if (w && !w.locked) {
        for (const which of ["start", "end"] as const) {
          const p = w[which];
          handles.push(
            <circle key={which} cx={p.x} cy={p.y} r={6 / view.scale} fill="#0b1220" stroke={SEL} strokeWidth={2} vectorEffect="non-scaling-stroke" style={{ cursor: "crosshair" }}
              onPointerDown={(e) => { useHouseStore.getState().checkpoint(); handleDown(e, { t: "wallEnd", wallId: w.id, which, started: true }); }} />,
          );
        }
        handles.push(
          <text key="wl" x={(w.start.x + w.end.x) / 2} y={(w.start.y + w.end.y) / 2 - 12 / view.scale} fontSize={fs} textAnchor="middle" fill={SEL} className="mono" stroke="#0b1220" strokeWidth={fs * 0.3} style={{ paintOrder: "stroke" }} pointerEvents="none">
            {formatLength(wallLength(w), unit)}
          </text>,
        );
      }
    } else if (singleSel.kind === "furniture" || singleSel.kind === "stair") {
      const it = singleSel.kind === "furniture" ? plan.furnitureItems.find((x) => x.id === singleSel.id) : plan.staircases.find((x) => x.id === singleSel.id);
      if (it && !it.locked) {
        let center: Point2D;
        let hp: Point2D;
        if (singleSel.kind === "furniture") {
          const f = it as (typeof plan.furnitureItems)[number];
          center = { x: f.x, y: f.y };
          hp = rotatePoint({ x: f.x, y: f.y - f.depth / 2 - 22 / view.scale }, center, f.rotation);
        } else {
          const s = it as (typeof plan.staircases)[number];
          const fp = stairFootprint(s);
          center = fp.length ? { x: (fp[0].x + fp[2].x) / 2, y: (fp[0].y + fp[2].y) / 2 } : { x: s.x, y: s.y };
          hp = rotatePoint({ x: s.x, y: s.y - 0.2 - 22 / view.scale }, { x: s.x, y: s.y }, s.rotation);
        }
        handles.push(
          <g key="rot">
            <line x1={center.x} y1={center.y} x2={hp.x} y2={hp.y} stroke={SEL} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="3 3" pointerEvents="none" />
            <circle cx={hp.x} cy={hp.y} r={6 / view.scale} fill={SEL} stroke="#0b1220" strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ cursor: "grab" }}
              onPointerDown={(e) => { handleDown(e, { t: "rotate", ref: singleSel, center: singleSel.kind === "stair" ? { x: (it as { x: number }).x, y: (it as { y: number }).y } : center, started: false }); }} />
          </g>,
        );
      }
    }
  }

  // placement preview for door/window
  let previewMarker: React.ReactNode = null;
  if ((tool === "door" || tool === "window") && cur) {
    const hit = nearestWall(plan, floor.id, cur, 0.7);
    if (hit) {
      const w = hit.wall;
      const len = wallLength(w) || 1;
      const ux = (w.end.x - w.start.x) / len;
      const uy = (w.end.y - w.start.y) / len;
      const pt = { x: w.start.x + ux * hit.along, y: w.start.y + uy * hit.along };
      previewMarker = <circle cx={pt.x} cy={pt.y} r={9 / view.scale} fill="#f59e0b" fillOpacity={0.5} stroke="#f59e0b" strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />;
    }
  }

  const draftLabel = (a: Point2D, b: Point2D) => (
    <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 12 / view.scale} fontSize={fs} textAnchor="middle" fill="#fde68a" className="mono" stroke="#0b1220" strokeWidth={fs * 0.3} style={{ paintOrder: "stroke" }} pointerEvents="none">
      {typed ? `${typed}▏` : formatLength(dist(a, b), unit)}
    </text>
  );

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden bg-[#0b1220]" style={{ cursor: tool === "select" ? "default" : "crosshair" }}>
      <svg
        ref={svgRef}
        className="absolute inset-0 h-full w-full select-none touch-none"
        viewBox={`${x0} ${y0} ${vbW} ${vbH}`}
        preserveAspectRatio="none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => tool !== "select" && !drag.current && setCursor(null)}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id="hc-grid" width={grid} height={grid} patternUnits="userSpaceOnUse">
            <path d={`M ${grid} 0 L 0 0 0 ${grid}`} fill="none" stroke="#1b2740" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          </pattern>
          <pattern id="hc-grid-major" width={grid * 5} height={grid * 5} patternUnits="userSpaceOnUse">
            <path d={`M ${grid * 5} 0 L 0 0 0 ${grid * 5}`} fill="none" stroke="#25365a" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          </pattern>
          <marker id="hc-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0,0 L8,4 L0,8 z" fill="#7dd3fc" />
          </marker>
        </defs>

        {showGrid && (
          <>
            {grid * view.scale > 7 && <rect x={x0} y={y0} width={vbW} height={vbH} fill="url(#hc-grid)" pointerEvents="none" />}
            {grid * 5 * view.scale > 12 && <rect x={x0} y={y0} width={vbW} height={vbH} fill="url(#hc-grid-major)" pointerEvents="none" />}
          </>
        )}

        {/* plot boundary */}
        <rect x={0} y={0} width={plan.metadata.plotWidth} height={plan.metadata.plotLength} fill="#0f1a30" fillOpacity={0.55} stroke="#3b82f6" strokeOpacity={0.6} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeDasharray="8 5" pointerEvents="none" />
        <text x={plan.metadata.plotWidth / 2} y={-8 / view.scale} fontSize={fs} textAnchor="middle" fill="#3b82f6" className="mono" pointerEvents="none">
          Plot {formatLength(plan.metadata.plotWidth, unit)} × {formatLength(plan.metadata.plotLength, unit)}
        </text>
        <g pointerEvents="none">
          <text x={plan.metadata.plotWidth + 10 / view.scale} y={14 / view.scale} fontSize={fs * 1.2} fill="#64748b" fontWeight={700}>N ↑</text>
        </g>

        <PlanLayers
          plan={plan}
          floor={floor}
          floorIndex={floorIndex}
          selected={selectedIds}
          scale={view.scale}
          interactive={interactive}
          showDims={showDims}
          showLabels={showLabels}
          ghostLower={ghostLower}
          onDown={onEntityDown}
        />

        {handles}

        {/* alignment guides + snap indicator */}
        {cursor && tool !== "select" && (
          <g pointerEvents="none">
            {cursor.guides.x !== undefined && <line x1={cursor.guides.x} y1={y0} x2={cursor.guides.x} y2={y0 + vbH} stroke="#f472b6" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="4 4" />}
            {cursor.guides.y !== undefined && <line x1={x0} y1={cursor.guides.y} x2={x0 + vbW} y2={cursor.guides.y} stroke="#f472b6" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="4 4" />}
            <circle cx={cursor.p.x} cy={cursor.p.y} r={(cursor.kind === "endpoint" ? 7 : 4) / view.scale} fill={cursor.kind === "endpoint" ? "#22c55e" : "none"} stroke={cursor.kind === "endpoint" ? "#22c55e" : SEL} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          </g>
        )}
        {previewMarker}

        {/* drafts */}
        {draft && cur && (
          <g pointerEvents="none">
            {(draft.kind === "wall" || draft.kind === "line") && lastPt && (
              <>
                {draft.pts.slice(0, -1).map((p, i) => (
                  <line key={i} x1={p.x} y1={p.y} x2={draft.pts[i + 1].x} y2={draft.pts[i + 1].y} stroke="#fde68a" strokeWidth={0.15} opacity={0.5} />
                ))}
                <line x1={lastPt.x} y1={lastPt.y} x2={cur.x} y2={cur.y} stroke="#fde68a" strokeWidth={0.15} opacity={0.85} strokeLinecap="square" />
                {draftLabel(lastPt, cur)}
              </>
            )}
            {(draft.kind === "rect" || draft.kind === "room") && (
              <>
                <rect x={Math.min(draft.pts[0].x, cur.x)} y={Math.min(draft.pts[0].y, cur.y)} width={Math.abs(cur.x - draft.pts[0].x)} height={Math.abs(cur.y - draft.pts[0].y)} fill={SEL} fillOpacity={0.12} stroke="#fde68a" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeDasharray="5 3" />
                <text x={(draft.pts[0].x + cur.x) / 2} y={(draft.pts[0].y + cur.y) / 2} fontSize={fs * 1.1} textAnchor="middle" fill="#fde68a" className="mono" stroke="#0b1220" strokeWidth={fs * 0.3} style={{ paintOrder: "stroke" }}>
                  {formatLength(Math.abs(cur.x - draft.pts[0].x), unit)} × {formatLength(Math.abs(cur.y - draft.pts[0].y), unit)}
                </text>
              </>
            )}
            {draft.kind === "polygon" && (
              <>
                <polyline points={[...draft.pts, cur].map((p) => `${p.x},${p.y}`).join(" ")} fill={SEL} fillOpacity={0.1} stroke="#fde68a" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeDasharray="5 3" />
                {draft.pts.map((p, i) => (
                  <circle key={i} cx={p.x} cy={p.y} r={4 / view.scale} fill={i === 0 ? "#22c55e" : "#fde68a"} />
                ))}
                {draftLabel(draft.pts[draft.pts.length - 1], cur)}
              </>
            )}
            {draft.kind === "measure" && (
              <>
                <line x1={draft.pts[0].x} y1={draft.pts[0].y} x2={cur.x} y2={cur.y} stroke="#f472b6" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                {draftLabel(draft.pts[0], cur)}
              </>
            )}
          </g>
        )}

        {/* measurements */}
        {measurements.filter((m) => m.floorId === floor.id).map((m) => (
          <g key={m.id} pointerEvents="none">
            <line x1={m.a.x} y1={m.a.y} x2={m.b.x} y2={m.b.y} stroke="#f472b6" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            <circle cx={m.a.x} cy={m.a.y} r={3 / view.scale} fill="#f472b6" />
            <circle cx={m.b.x} cy={m.b.y} r={3 / view.scale} fill="#f472b6" />
            <text x={(m.a.x + m.b.x) / 2} y={(m.a.y + m.b.y) / 2 - 8 / view.scale} fontSize={fs} textAnchor="middle" fill="#f9a8d4" className="mono" stroke="#0b1220" strokeWidth={fs * 0.3} style={{ paintOrder: "stroke" }}>
              {formatLength(dist(m.a, m.b), unit)}
            </text>
          </g>
        ))}

        {marquee && <rect x={Math.min(marquee.a.x, marquee.b.x)} y={Math.min(marquee.a.y, marquee.b.y)} width={Math.abs(marquee.b.x - marquee.a.x)} height={Math.abs(marquee.b.y - marquee.a.y)} fill={SEL} fillOpacity={0.08} stroke={SEL} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="4 3" pointerEvents="none" />}
      </svg>

      {/* overlay controls */}
      <div className="pointer-events-none absolute left-3 top-3 max-w-[70%] rounded-md bg-black/55 px-2.5 py-1.5 text-[11px] text-slate-300 backdrop-blur">
        <span className="font-semibold text-cyan-300">{floor.name}</span>
        {floor.locked && <span className="ml-1 text-amber-300">(locked)</span>} · {TOOL_HINT[tool]}
      </div>
      <div className="absolute bottom-3 right-3 flex items-center gap-1">
        <div className="mono mr-2 rounded bg-black/55 px-2 py-1 text-[10px] text-slate-400">
          {cursor ? `${formatLength(cursor.p.x, unit)}, ${formatLength(cursor.p.y, unit)}` : "—"} · {Math.round(view.scale * 10) / 10} px/m
        </div>
        {[
          { l: "+", f: () => setView((v) => ({ ...v, scale: Math.min(400, v.scale * 1.25) })) },
          { l: "−", f: () => setView((v) => ({ ...v, scale: Math.max(4, v.scale / 1.25) })) },
          { l: "Fit", f: fit },
        ].map((b) => (
          <button key={b.l} onClick={b.f} className="rounded bg-slate-800/90 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700">
            {b.l}
          </button>
        ))}
        {measurements.length > 0 && (
          <button onClick={() => useEditorStore.getState().set({ measurements: [] })} className="rounded bg-slate-800/90 px-2 py-1 text-xs text-pink-300 hover:bg-slate-700">
            Clear measures
          </button>
        )}
      </div>
      {activeFloorLocked && <div className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit rounded bg-amber-500/20 px-3 py-1 text-xs text-amber-200">Floor locked — unlock it in the floor bar to edit.</div>}
    </div>
  );
}

function anchorOf(plan: NonNullable<ReturnType<typeof useHouseStore.getState>["plan"]>, ref: EntityRef): Point2D {
  switch (ref.kind) {
    case "room": {
      const r = findRoom(plan, ref.id);
      if (!r) return { x: 0, y: 0 };
      const b = bbox(r.polygon2D);
      return { x: b.minX, y: b.minY };
    }
    case "wall": {
      const w = plan.walls.find((x) => x.id === ref.id);
      return w ? { x: w.start.x, y: w.start.y } : { x: 0, y: 0 };
    }
    case "furniture": {
      const f = plan.furnitureItems.find((x) => x.id === ref.id);
      return f ? { x: f.x, y: f.y } : { x: 0, y: 0 };
    }
    case "column": {
      const f = plan.columns.find((x) => x.id === ref.id);
      return f ? { x: f.x, y: f.y } : { x: 0, y: 0 };
    }
    case "stair": {
      const f = plan.staircases.find((x) => x.id === ref.id);
      return f ? { x: f.x, y: f.y } : { x: 0, y: 0 };
    }
    default:
      return { x: 0, y: 0 };
  }
}
