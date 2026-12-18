"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useHouseStore } from "@/store/houseStore";
import { useEditorStore, type ViewTab } from "@/store/editorStore";
import { Btn } from "@/components/shared/ui";
import { exportJson, exportPlanPdf, exportPlanPng } from "@/lib/utilities/exporters";
import { captureScene, downloadDataUrl } from "@/components/scene3d/sceneBridge";
import { api } from "@/lib/database/client";
import { parsePlan } from "@/lib/validation/schema";
import { putLocal } from "@/lib/database/local";

const VIEWS: { id: ViewTab; label: string }[] = [
  { id: "2d", label: "2D Plan" },
  { id: "3d", label: "3D View" },
  { id: "split", label: "Split" },
  { id: "walk", label: "Walkthrough" },
];

function Menu({ label, children }: { label: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <Btn active={open} onClick={() => setOpen((v) => !v)}>{label} ▾</Btn>
      {open && <div className="absolute right-0 top-full z-40 mt-1 w-64 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-1.5 shadow-2xl">{children(() => setOpen(false))}</div>}
    </div>
  );
}

const Item = ({ children, onClick, disabled, hint }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; hint?: string }) => (
  <button disabled={disabled} onClick={onClick} className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45">
    <span>{children}</span>
    {hint && <span className="text-[10px] text-slate-500">{hint}</span>}
  </button>
);

export function Toolbar({ id, saveNow }: { id: string; saveNow: (o?: { createVersion?: boolean; label?: string }) => Promise<void> }) {
  const router = useRouter();
  const plan = useHouseStore((s) => s.plan);
  const canUndo = useHouseStore((s) => s.past.length > 0);
  const canRedo = useHouseStore((s) => s.future.length > 0);
  const view = useEditorStore((s) => s.view);
  const status = useEditorStore((s) => s.saveStatus);
  const activeFloorId = useEditorStore((s) => s.activeFloorId);
  const [name, setName] = useState(plan?.name ?? "");
  const [versions, setVersions] = useState<{ id: string; label: string; createdAt: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setName(plan?.name ?? ""), [plan?.name]);
  if (!plan) return null;
  const notify = useEditorStore.getState().notify;

  const statusLabel = { idle: "All changes saved", dirty: "Unsaved changes…", saving: "Saving…", saved: "Saved", error: "Save failed — retry" }[status];
  const statusColor = { idle: "text-slate-400", dirty: "text-amber-300", saving: "text-cyan-300", saved: "text-emerald-300", error: "text-red-300" }[status];

  const present = async () => {
    await saveNow();
    router.push(`/presentation/${id}`);
  };

  const importJson = async (file: File) => {
    try {
      if (file.size > 6_000_000) throw new Error("File is larger than 6 MB.");
      const res = parsePlan(JSON.parse(await file.text()));
      if (!res.ok) throw new Error(res.error);
      useHouseStore.getState().checkpoint();
      useHouseStore.getState().mutate((d) => {
        Object.assign(d, { ...res.plan, id: d.id });
      });
      useEditorStore.setState({ activeFloorId: res.plan.floors[0].id, selection: [] });
      notify("Project JSON imported (undo available).");
    } catch (e) {
      notify(`Import failed: ${e instanceof Error ? e.message : "invalid file"}`, "error");
    }
  };

  return (
    <div className="flex h-12 shrink-0 items-center gap-3 border-b border-[var(--line)] bg-[var(--panel)] px-3">
      <Link href="/" className="grid h-7 w-7 place-items-center rounded-md bg-gradient-to-br from-cyan-400 to-blue-600 text-xs font-bold text-slate-950" title="Back to projects">H</Link>
      <input
        className="w-52 rounded border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-white outline-none hover:border-slate-700 focus:border-cyan-400"
        value={name}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const n = name.replace(/[<>]/g, "").trim().slice(0, 80);
          if (n && n !== plan.name) useHouseStore.getState().mutate((d) => { d.name = n; });
          else setName(plan.name);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <button onClick={() => status === "error" && void saveNow()} className={`text-[11px] ${statusColor}`} title="Autosave is on. Changes are also kept in this browser.">● {statusLabel}</button>

      <div className="ml-2 flex gap-1">
        <Btn disabled={!canUndo} onClick={() => useHouseStore.getState().undo()} title="Undo (Ctrl+Z)">↶ Undo</Btn>
        <Btn disabled={!canRedo} onClick={() => useHouseStore.getState().redo()} title="Redo (Ctrl+Y)">↷ Redo</Btn>
      </div>

      <div className="mx-auto flex gap-1 rounded-lg bg-slate-900/70 p-1">
        {VIEWS.map((v) => (
          <Btn key={v.id} active={view === v.id} onClick={() => useEditorStore.getState().set({ view: v.id })}>{v.label}</Btn>
        ))}
      </div>

      <Menu label="Export">
        {(close) => (
          <>
            <div className="px-2 pb-1 pt-0.5 text-[10px] uppercase tracking-widest text-slate-500">Available</div>
            <Item hint="editable" onClick={() => { exportJson(plan); close(); }}>Project JSON</Item>
            <Item hint="image" onClick={() => { void exportPlanPng(plan, activeFloorId ?? plan.floors[0].id).catch((e) => notify(String(e), "error")); close(); }}>Floor plan PNG (active floor)</Item>
            <Item hint="drawing" onClick={() => { void exportPlanPdf(plan).catch((e) => notify(String(e), "error")); close(); }}>Floor plan PDF (all floors)</Item>
            <Item hint="screenshot" onClick={() => {
              const url = captureScene();
              if (url) downloadDataUrl(url, `${plan.name.replace(/[^\w-]+/g, "_")}-3d.png`);
              else notify("Switch to a 3D view first.", "warn");
              close();
            }}>3D view screenshot (PNG)</Item>
            <div className="px-2 pb-1 pt-2 text-[10px] uppercase tracking-widest text-slate-500">Planned (not implemented)</div>
            <Item disabled hint="planned">GLB / glTF model</Item>
            <Item disabled hint="planned">OBJ model</Item>
            <Item disabled hint="planned">DXF floor plan (CAD)</Item>
            <Item disabled hint="planned">High-res render</Item>
          </>
        )}
      </Menu>

      <Menu label="Project">
        {(close) => (
          <>
            <Item onClick={() => { void saveNow({ createVersion: true, label: `Version ${new Date().toLocaleString()}` }); close(); }}>Save a version snapshot</Item>
            <label className="block cursor-pointer rounded px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800">
              Import project JSON…
              <input type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); close(); }} />
            </label>
            <Item onClick={async () => {
              setBusy(true);
              try { setVersions(await api.versions(id)); } catch (e) { notify(String(e), "error"); }
              setBusy(false);
            }}>{busy ? "Loading…" : "Show version history"}</Item>
            {versions && (
              <div className="mt-1 max-h-56 space-y-0.5 overflow-auto border-t border-[var(--line)] pt-1">
                {versions.length === 0 && <div className="px-2 py-1 text-xs text-slate-500">No versions yet.</div>}
                {versions.map((v) => (
                  <button key={v.id} className="flex w-full flex-col rounded px-2.5 py-1 text-left text-xs hover:bg-slate-800" onClick={async () => {
                    if (!confirm(`Restore “${v.label}”? Current state is kept as a version first.`)) return;
                    try {
                      await saveNow();
                      const r = await api.restore(id, v.id);
                      useHouseStore.getState().load(r.plan);
                      await putLocal({ id, plan: r.plan, savedAt: Date.now(), synced: true });
                      useEditorStore.setState({ activeFloorId: r.plan.floors[0].id, selection: [], saveStatus: "saved" });
                      notify("Version restored.");
                      close();
                    } catch (e) { notify(`Restore failed: ${e instanceof Error ? e.message : e}`, "error"); }
                  }}>
                    <span className="text-slate-200">{v.label || "Version"}</span>
                    <span className="text-[10px] text-slate-500">{new Date(v.createdAt).toLocaleString()}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </Menu>
      <Btn variant="primary" onClick={present}>▶ Present</Btn>
    </div>
  );
}
