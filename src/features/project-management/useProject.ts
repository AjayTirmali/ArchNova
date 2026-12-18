"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/database/client";
import { deleteLocal, getLocal, putLocal } from "@/lib/database/local";
import { parsePlan } from "@/lib/validation/schema";
import { useHouseStore } from "@/store/houseStore";
import { useEditorStore } from "@/store/editorStore";

export type LoadState = { status: "loading" } | { status: "ready" } | { status: "error"; message: string };

/** Loads a project (server copy vs. unsynced local recovery copy) into the canonical store. */
export function useProjectLoader(id: string): LoadState {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  useEffect(() => {
    let alive = true;
    useHouseStore.getState().clear();
    (async () => {
      try {
        const [server, local] = await Promise.all([api.load(id).catch((e: Error) => e), getLocal(id)]);
        if (!alive) return;
        let plan = server instanceof Error ? null : server.plan;
        let recovered = false;
        if (local && !local.synced) {
          const checked = parsePlan(local.plan);
          if (checked.ok) {
            plan = checked.plan;
            recovered = true;
          }
        }
        if (!plan) {
          const msg = server instanceof Error ? server.message : "Project not found";
          return setState({ status: "error", message: msg });
        }
        useHouseStore.getState().load(plan);
        const first = useHouseStore.getState().plan?.floors[0]?.id ?? null;
        useEditorStore.setState({ activeFloorId: first, selection: [], saveStatus: "idle", measurements: [] });
        if (recovered) {
          useHouseStore.setState({ revision: 1 });
          useEditorStore.getState().notify("Recovered unsaved changes from this browser.", "info");
        }
        setState({ status: "ready" });
      } catch (e) {
        if (alive) setState({ status: "error", message: e instanceof Error ? e.message : "Failed to load project" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);
  return state;
}

/** Debounced autosave: IndexedDB first (instant), server second. Never silently drops edits. */
export function useAutosave(id: string, enabled: boolean) {
  const revision = useHouseStore((s) => s.revision);
  const timers = useRef<{ local?: number; server?: number }>({});
  const inflight = useRef(false);
  const pending = useRef(false);

  const saveNow = useCallback(
    async (opts?: { createVersion?: boolean; label?: string }) => {
      const st = useHouseStore.getState();
      const plan = st.plan;
      if (!plan) return;
      if (inflight.current) {
        pending.current = true;
        return;
      }
      inflight.current = true;
      const rev = st.revision;
      useEditorStore.setState({ saveStatus: "saving", saveError: null });
      await putLocal({ id, plan, savedAt: Date.now(), synced: false });
      try {
        await api.save(id, plan, opts);
        await putLocal({ id, plan, savedAt: Date.now(), synced: useHouseStore.getState().revision === rev });
        useEditorStore.setState({ saveStatus: useHouseStore.getState().revision === rev ? "saved" : "dirty" });
        if (opts?.createVersion) useEditorStore.getState().notify("Version saved.");
      } catch (e) {
        useEditorStore.setState({ saveStatus: "error", saveError: e instanceof Error ? e.message : "Save failed" });
        useEditorStore.getState().notify("Save failed — your changes are kept in this browser and will retry.", "error");
      } finally {
        inflight.current = false;
        if (pending.current) {
          pending.current = false;
          void saveNow();
        }
      }
    },
    [id],
  );

  useEffect(() => {
    if (!enabled || revision === 0) return;
    useEditorStore.setState({ saveStatus: "dirty" });
    window.clearTimeout(timers.current.local);
    window.clearTimeout(timers.current.server);
    timers.current.local = window.setTimeout(() => {
      const plan = useHouseStore.getState().plan;
      if (plan) void putLocal({ id, plan, savedAt: Date.now(), synced: false });
    }, 250);
    timers.current.server = window.setTimeout(() => void saveNow(), 1500);
  }, [revision, enabled, id, saveNow]);

  // flush on unmount / page hide
  useEffect(() => {
    const flush = () => {
      const st = useHouseStore.getState();
      if (st.plan && st.revision > 0 && useEditorStore.getState().saveStatus !== "saved") {
        void putLocal({ id, plan: st.plan, savedAt: Date.now(), synced: false });
      }
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      const s = useEditorStore.getState().saveStatus;
      if (s === "dirty" || s === "saving" || s === "error") {
        flush();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("pagehide", flush);
    const t = timers.current;
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("pagehide", flush);
      window.clearTimeout(t.local);
      window.clearTimeout(t.server);
      const st = useHouseStore.getState();
      if (st.plan && st.revision > 0 && useEditorStore.getState().saveStatus !== "saved") {
        void putLocal({ id, plan: st.plan, savedAt: Date.now(), synced: false });
        void api.save(id, st.plan).then(() => putLocal({ id, plan: st.plan as NonNullable<typeof st.plan>, savedAt: Date.now(), synced: true })).catch(() => undefined);
      }
    };
  }, [id]);

  return { saveNow };
}

export { deleteLocal };
