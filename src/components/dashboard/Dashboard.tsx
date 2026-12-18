"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { api, type ProjectSummary } from "@/lib/database/client";
import { parsePlan } from "@/lib/validation/schema";
import { formatArea, formatLength } from "@/lib/utilities/units";
import { Btn } from "@/components/shared/ui";
import { NewProjectDialog } from "./NewProjectDialog";

function Thumb({ svg }: { svg: string | null }) {
  if (!svg) return <div className="grid h-full place-items-center text-xs text-slate-600">No preview</div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt="Floor plan preview" className="h-full w-full object-contain" src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} />;
}

export function Dashboard() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ProjectSummary | null>(null);
  const [renaming, setRenaming] = useState<ProjectSummary | null>(null);
  const [renameText, setRenameText] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setProjects(await api.list());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load projects");
      setProjects([]);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusyId(id);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operation failed");
    } finally {
      setBusyId(null);
    }
  };

  const importFile = async (file: File) => {
    try {
      if (file.size > 6_000_000) throw new Error("File is larger than 6 MB.");
      const json = JSON.parse(await file.text()) as unknown;
      const res = parsePlan(json);
      if (!res.ok) throw new Error(`Invalid HomeCraft project — ${res.error}`);
      const { id } = await api.create(res.plan);
      router.push(`/editor/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    }
  };

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--line)] bg-[#070b14]/90 px-6 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-gradient-to-br from-cyan-400 to-blue-600 text-sm font-bold text-slate-950">H</div>
          <div>
            <div className="text-sm font-semibold tracking-wide text-white">HomeCraft</div>
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">2D → 3D architectural studio</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/presentation/sample" className="rounded-md border border-cyan-400/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20">
            ▶ Presentation demo
          </Link>
          <Btn onClick={() => fileRef.current?.click()}>Import JSON</Btn>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
          <Btn variant="primary" onClick={() => setCreating(true)}>+ New project</Btn>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-white">Your projects</h1>
          <p className="mt-1 text-sm text-slate-400">Draw a plan, watch it become a 3D building, furnish it, walk through it, then present it.</p>
        </div>

        {error && (
          <div className="mb-4 flex items-center justify-between rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
            {error}
            <button onClick={() => setError(null)} className="text-xs underline">dismiss</button>
          </div>
        )}

        {projects === null ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-64 animate-pulse rounded-xl bg-slate-900/70" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="grid place-items-center rounded-xl border border-dashed border-slate-700 py-24 text-center">
            <div className="text-lg font-medium text-white">No projects yet</div>
            <p className="mt-1 max-w-sm text-sm text-slate-400">Start with a blank plot or a furnished starter template.</p>
            <Btn variant="primary" className="mt-4" onClick={() => setCreating(true)}>Create your first house</Btn>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <AnimatePresence>
              {projects.map((p) => (
                <motion.div
                  key={p.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  className="group overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--panel)] transition hover:border-cyan-400/50"
                >
                  <Link href={`/editor/${p.id}`} className="block aspect-[16/10] bg-[#0b1220]">
                    <Thumb svg={p.thumbnail} />
                  </Link>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/editor/${p.id}`} className="truncate text-sm font-semibold text-white hover:text-cyan-300">{p.name}</Link>
                      <span className="mono shrink-0 text-[10px] text-slate-500">{p.floorCount} fl</span>
                    </div>
                    <div className="mono mt-1 text-[11px] text-slate-400">
                      Plot {formatLength(p.plotWidth, p.unit)} × {formatLength(p.plotLength, p.unit)} · Built {formatArea(p.totalArea, p.unit)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">Modified {new Date(p.updatedAt).toLocaleString()}</div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Btn variant="primary" onClick={() => router.push(`/editor/${p.id}`)}>Open</Btn>
                      <Btn onClick={() => router.push(`/presentation/${p.id}`)}>Present</Btn>
                      <Btn disabled={busyId === p.id} onClick={() => run(p.id, () => api.duplicate(p.id))}>Duplicate</Btn>
                      <Btn onClick={() => { setRenaming(p); setRenameText(p.name); }}>Rename</Btn>
                      <Btn variant="danger" onClick={() => setConfirmDelete(p)}>Delete</Btn>
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </main>

      {creating && <NewProjectDialog onClose={() => setCreating(false)} onCreated={(id) => router.push(`/editor/${id}`)} />}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onMouseDown={() => setConfirmDelete(null)}>
          <div className="w-full max-w-sm rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5" onMouseDown={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-white">Delete project?</h3>
            <p className="mt-2 text-sm text-slate-400">“{confirmDelete.name}” and its saved versions will be permanently deleted.</p>
            <div className="mt-5 flex justify-end gap-2">
              <Btn onClick={() => setConfirmDelete(null)}>Cancel</Btn>
              <Btn variant="danger" onClick={() => { const p = confirmDelete; setConfirmDelete(null); void run(p.id, () => api.remove(p.id)); }}>Delete permanently</Btn>
            </div>
          </div>
        </div>
      )}

      {renaming && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onMouseDown={() => setRenaming(null)}>
          <form
            className="w-full max-w-sm rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5"
            onMouseDown={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const p = renaming;
              const name = renameText.trim().replace(/[<>]/g, "").slice(0, 80);
              setRenaming(null);
              if (!name) return;
              void run(p.id, async () => {
                const full = await api.load(p.id);
                await api.save(p.id, { ...full.plan, name });
              });
            }}
          >
            <h3 className="text-base font-semibold text-white">Rename project</h3>
            <input autoFocus className="hc-input mt-3" value={renameText} maxLength={80} onChange={(e) => setRenameText(e.target.value)} />
            <div className="mt-4 flex justify-end gap-2">
              <Btn onClick={() => setRenaming(null)}>Cancel</Btn>
              <Btn variant="primary" type="submit">Save</Btn>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
