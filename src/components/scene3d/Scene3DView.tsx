"use client";

import dynamic from "next/dynamic";
import { useState, useEffect } from "react";
import { useHouseStore } from "@/store/houseStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore, type CameraPresetName } from "@/store/sceneStore";
import { Btn, Slider, Toggle } from "@/components/shared/ui";
import { RENDER_PROFILES, type RenderProfile } from "@/features/materials/library";
import { captureScene, downloadDataUrl } from "./sceneBridge";
import { centroid } from "@/lib/geometry/polygon";
import { findRoom } from "@/features/building-system/operations";
import { planBounds } from "./CameraController";

const HouseScene = dynamic(() => import("./HouseScene"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-xs text-slate-500">Loading 3D engine…</div>,
});

const PRESETS: { id: CameraPresetName; label: string }[] = [
  { id: "iso", label: "Isometric" },
  { id: "front", label: "Front" },
  { id: "rear", label: "Rear" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "top", label: "Top" },
];

export function Scene3DView({ mode = "orbit", compact = false }: { mode?: "orbit" | "walk"; compact?: boolean }) {
  const plan = useHouseStore((s) => s.plan);
  const scene = useSceneStore();
  const selection = useEditorStore((s) => s.selection);
  const [panel, setPanel] = useState(!compact);
  const [err, setErr] = useState(false);

  useEffect(() => setErr(false), [mode]);
  if (!plan) return null;
  const selRoom = selection.find((s) => s.kind === "room");
  const bounds = planBounds(plan);

  const focusRoom = () => {
    const r = selRoom ? findRoom(plan, selRoom.id) : undefined;
    if (!r) return useEditorStore.getState().notify("Select a room first.", "warn");
    const c = centroid(r.polygon2D);
    const f = plan.floors.find((x) => x.id === r.floorId);
    scene.goCamera("room", [c.x, (f?.elevation ?? 0) + 1, c.y]);
  };
  const shot = () => {
    const url = captureScene();
    if (url) downloadDataUrl(url, `${plan.name.replace(/[^\w-]+/g, "_")}-3d.png`);
    else useEditorStore.getState().notify("3D view is not ready yet.", "warn");
  };

  return (
    <div className="relative h-full w-full">
      {!err ? <HouseScene mode={mode} /> : <div className="grid h-full place-items-center text-sm text-red-300">3D rendering failed. Try the Low quality profile.</div>}
      {mode === "orbit" && (
        <>
          <div className="absolute left-3 top-3 flex max-w-[calc(100%-1.5rem)] flex-wrap gap-1 rounded-lg bg-black/55 p-1.5 backdrop-blur">
            {PRESETS.map((p) => (
              <Btn key={p.id} active={scene.camera.preset === p.id} onClick={() => scene.goCamera(p.id)}>{p.label}</Btn>
            ))}
            <Btn onClick={focusRoom} title="Fly to the selected room">Room focus</Btn>
            <Btn onClick={() => scene.goCamera("reset")}>Reset</Btn>
            <Btn onClick={() => { setPanel((v) => !v); }}>{panel ? "Hide" : "Scene"} options</Btn>
            <Btn onClick={shot} title="Download PNG screenshot of this view">📷 Screenshot</Btn>
          </div>
          {panel && (
            <div className="absolute right-3 top-3 max-h-[calc(100%-1.5rem)] w-60 space-y-3 overflow-auto rounded-lg border border-[var(--line)] bg-[var(--panel)]/92 p-3 text-xs backdrop-blur">
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">Show</div>
                <div className="grid grid-cols-2 gap-y-1.5">
                  <Toggle label="Grid" checked={scene.showGrid} onChange={(v) => scene.set({ showGrid: v })} />
                  <Toggle label="Labels" checked={scene.showLabels} onChange={(v) => scene.set({ showLabels: v })} />
                  <Toggle label="Dimensions" checked={scene.showMeasurements} onChange={(v) => scene.set({ showMeasurements: v })} />
                  <Toggle label="Walls" checked={scene.showWalls} onChange={(v) => scene.set({ showWalls: v })} />
                  <Toggle label="Ceilings" checked={scene.showCeilings} onChange={(v) => scene.set({ showCeilings: v })} />
                  <Toggle label="Roof" checked={scene.showRoof} onChange={(v) => scene.set({ showRoof: v })} />
                  <Toggle label="Furniture" checked={scene.showFurniture} onChange={(v) => scene.set({ showFurniture: v })} />
                  <Toggle label="Stairs" checked={scene.showStairs} onChange={(v) => scene.set({ showStairs: v })} />
                  <Toggle label="Lighting" checked={scene.showLighting} onChange={(v) => scene.set({ showLighting: v })} />
                  <Toggle label="Site & sky" checked={scene.showExterior} onChange={(v) => scene.set({ showExterior: v })} />
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">Floors</div>
                <div className="flex gap-1">
                  {(["all", "below", "isolate"] as const).map((m) => (
                    <Btn key={m} className="flex-1" active={scene.floorMode === m} onClick={() => scene.set({ floorMode: m })}>
                      {m === "all" ? "All" : m === "below" ? "Up to" : "Isolate"}
                    </Btn>
                  ))}
                </div>
                <div className="mt-2 space-y-1.5">
                  <Toggle label="Exploded floors" checked={scene.exploded} onChange={(v) => scene.set({ exploded: v })} />
                  {scene.exploded && <Slider label="Gap" min={0.5} max={6} step={0.1} value={scene.explodeGap} onChange={(v) => scene.set({ explodeGap: v })} format={(v) => `${v.toFixed(1)} m`} />}
                  <Toggle label="Isolate selected room" checked={scene.isolateRoom} onChange={(v) => scene.set({ isolateRoom: v })} />
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">Section & cutaway</div>
                <Toggle label="Horizontal cutaway" checked={scene.cutaway} onChange={(v) => scene.set({ cutaway: v })} />
                {scene.cutaway && <Slider label="Cut height" min={0.2} max={Math.max(4, bounds.height + 1)} step={0.05} value={scene.cutawayHeight} onChange={(v) => scene.set({ cutawayHeight: v })} format={(v) => `${v.toFixed(2)} m`} />}
                <div className="mt-2 flex gap-1">
                  {(["none", "x", "z"] as const).map((a) => (
                    <Btn key={a} className="flex-1" active={scene.sectionAxis === a} onClick={() => scene.set({ sectionAxis: a, sectionPos: a === "x" ? bounds.cx : bounds.cz })}>
                      {a === "none" ? "No section" : a === "x" ? "Section X" : "Section Z"}
                    </Btn>
                  ))}
                </div>
                {scene.sectionAxis !== "none" && (
                  <Slider label="Section position" min={0} max={scene.sectionAxis === "x" ? plan.metadata.plotWidth : plan.metadata.plotLength} step={0.1} value={scene.sectionPos} onChange={(v) => scene.set({ sectionPos: v })} format={(v) => `${v.toFixed(1)} m`} />
                )}
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">Transform gizmo</div>
                <div className="flex gap-1">
                  <Btn className="flex-1" active={scene.gizmoMode === "translate"} onClick={() => scene.set({ gizmoMode: "translate" })}>Move</Btn>
                  <Btn className="flex-1" active={scene.gizmoMode === "rotate"} onClick={() => scene.set({ gizmoMode: "rotate" })}>Rotate</Btn>
                </div>
                <p className="mt-1 text-[10px] text-slate-500">Click a room, furniture, stair or column to move it in 3D. Changes sync to the 2D plan.</p>
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">Render profile</div>
                <div className="flex gap-1">
                  {(Object.keys(RENDER_PROFILES) as RenderProfile[]).map((q) => (
                    <Btn key={q} className="flex-1" active={scene.quality === q} onClick={() => scene.set({ quality: q })}>{RENDER_PROFILES[q].label}</Btn>
                  ))}
                </div>
                <div className="mt-1.5"><Toggle label="Auto-adapt (walkthrough)" checked={scene.autoQuality} onChange={(v) => scene.set({ autoQuality: v })} /></div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
