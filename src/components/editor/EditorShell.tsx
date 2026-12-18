"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useHouseStore } from "@/store/houseStore";
import { useEditorStore, type Tool } from "@/store/editorStore";
import { useAutosave, useProjectLoader } from "@/features/project-management/useProject";
import { Toolbar } from "./Toolbar/Toolbar";
import { LeftSidebar } from "./LeftSidebar/LeftSidebar";
import { PropertiesPanel } from "./PropertiesPanel/PropertiesPanel";
import { BottomBar } from "./BottomBar/BottomBar";
import { FloorPlan2D } from "./FloorPlan2D/FloorPlan2D";
import { Scene3DView } from "@/components/scene3d/Scene3DView";
import { WalkOverlay } from "@/components/scene3d/WalkOverlay";
import { ErrorBoundary } from "@/components/shared/ErrorBoundary";
import { deleteEntities, duplicateEntities, rotateSelection, translateSelection } from "@/features/building-system/operations";

const KEY_TOOLS: Record<string, Tool> = { v: "select", w: "wall", l: "line", r: "room", t: "rectangle", p: "polygon", d: "door", n: "window", s: "stair", c: "column", m: "measure" };

function Toast() {
  const toast = useEditorStore((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => useEditorStore.setState((s) => (s.toast?.id === toast.id ? { toast: null } : s)), 4200);
    return () => window.clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  const tone = toast.tone === "error" ? "border-red-400/50 bg-red-950/90 text-red-100" : toast.tone === "warn" ? "border-amber-400/50 bg-amber-950/90 text-amber-100" : "border-cyan-400/40 bg-slate-900/95 text-slate-100";
  return <div className={`pointer-events-none fixed bottom-14 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2 text-xs shadow-xl ${tone}`}>{toast.text}</div>;
}

export function EditorShell({ id }: { id: string }) {
  const load = useProjectLoader(id);
  const ready = load.status === "ready";
  const { saveNow } = useAutosave(id, ready);
  const view = useEditorStore((s) => s.view);

  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const H = useHouseStore.getState();
      const ed = useEditorStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) H.redo(); else H.undo(); return; }
      if (mod && k === "y") { e.preventDefault(); H.redo(); return; }
      if (mod && k === "s") { e.preventDefault(); void saveNow({ createVersion: true, label: `Version ${new Date().toLocaleString()}` }); return; }
      if (mod && k === "d") {
        e.preventDefault();
        let out: ReturnType<typeof duplicateEntities> = [];
        H.mutate((d) => { out = duplicateEntities(d, ed.selection); });
        if (out.length) ed.select(out);
        return;
      }
      if (mod && k === "a" && H.plan) {
        e.preventDefault();
        const fid = ed.activeFloorId ?? H.plan.floors[0].id;
        const fl = H.plan.floors.find((f) => f.id === fid);
        ed.select((fl?.rooms ?? []).map((r) => ({ kind: "room" as const, id: r.id })));
        return;
      }
      if (mod) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (ed.selection.length) {
          e.preventDefault();
          let skipped = 0;
          H.mutate((d) => { skipped = deleteEntities(d, ed.selection); });
          if (skipped) ed.notify("Some items could not be deleted (locked, or room walls — delete the room).", "warn");
          ed.clearSelection();
        }
        return;
      }
      if (e.key === "Escape") { ed.set({ tool: "select" }); ed.clearSelection(); return; }
      if (k === "q" || k === "e") {
        if (view === "walk" || !ed.selection.length) return;
        H.mutate((d) => rotateSelection(d, ed.selection, (k === "q" ? -1 : 1) * (e.shiftKey ? 90 : 15)));
        return;
      }
      if (e.key.startsWith("Arrow") && ed.selection.length && view !== "walk") {
        e.preventDefault();
        const g = (H.plan?.metadata.gridSize ?? 0.25) * (e.shiftKey ? 4 : 1);
        const dx = e.key === "ArrowLeft" ? -g : e.key === "ArrowRight" ? g : 0;
        const dy = e.key === "ArrowUp" ? -g : e.key === "ArrowDown" ? g : 0;
        H.mutate((d) => translateSelection(d, ed.selection, dx, dy));
        return;
      }
      if (view !== "walk" && KEY_TOOLS[k]) ed.set({ tool: KEY_TOOLS[k], view: ed.view === "3d" ? "split" : ed.view });
      if (k === "1") ed.set({ view: "2d" });
      if (k === "2") ed.set({ view: "3d" });
      if (k === "3") ed.set({ view: "split" });
      if (k === "4") ed.set({ view: "walk" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ready, view, saveNow]);

  if (load.status === "loading") return <div className="grid h-screen place-items-center text-sm text-slate-400">Loading project…</div>;
  if (load.status === "error")
    return (
      <div className="grid h-screen place-items-center text-center">
        <div>
          <div className="text-lg font-semibold text-white">Could not open this project</div>
          <p className="mt-1 text-sm text-slate-400">{load.message}</p>
          <Link href="/" className="mt-4 inline-block rounded bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950">Back to projects</Link>
        </div>
      </div>
    );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg)]">
      <Toolbar id={id} saveNow={saveNow} />
      <div className="flex min-h-0 flex-1">
        <LeftSidebar />
        <main className="relative min-w-0 flex-1">
          {view === "2d" && <ErrorBoundary label="2D editor"><FloorPlan2D /></ErrorBoundary>}
          {view === "3d" && <ErrorBoundary label="3D view"><Scene3DView /></ErrorBoundary>}
          {view === "split" && (
            <div className="grid h-full grid-cols-1 md:grid-cols-2">
              <div className="relative min-h-0 border-b border-[var(--line)] md:border-b-0 md:border-r"><ErrorBoundary label="2D editor"><FloorPlan2D /></ErrorBoundary></div>
              <div className="relative min-h-0"><ErrorBoundary label="3D preview"><Scene3DView compact /></ErrorBoundary></div>
            </div>
          )}
          {view === "walk" && (
            <ErrorBoundary label="walkthrough">
              <div className="relative h-full w-full">
                <Scene3DView mode="walk" />
                <WalkOverlay />
              </div>
            </ErrorBoundary>
          )}
        </main>
        <PropertiesPanel />
      </div>
      <BottomBar />
      <Toast />
    </div>
  );
}
