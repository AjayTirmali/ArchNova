import { create } from "zustand";
import { produce } from "immer";
import type { HousePlan } from "@/types/house";
import { finalizePlan } from "@/features/building-system/operations";

const HISTORY_LIMIT = 120;

interface MutateOptions {
  /** do not push an undo entry (use together with checkpoint() for drags) */
  skipHistory?: boolean;
}

interface HouseState {
  plan: HousePlan | null;
  past: HousePlan[];
  future: HousePlan[];
  /** increments on every canonical change (drives autosave) */
  revision: number;
  load: (plan: HousePlan) => void;
  clear: () => void;
  mutate: (fn: (draft: HousePlan) => void, opts?: MutateOptions) => void;
  /** push the current plan on the undo stack (call once at drag start) */
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
}

/**
 * The canonical plan store. Plans are immutable snapshots (structural sharing via immer), so
 * history is cheap and unchanged walls/rooms keep their identity — the 3D layer relies on that
 * to rebuild only the geometry that actually changed.
 */
export const useHouseStore = create<HouseState>((set, get) => ({
  plan: null,
  past: [],
  future: [],
  revision: 0,
  load: (plan) => set({ plan: produce(plan, (d) => finalizePlan(d)), past: [], future: [], revision: 0 }),
  clear: () => set({ plan: null, past: [], future: [], revision: 0 }),
  mutate: (fn, opts) => {
    const { plan, past } = get();
    if (!plan) return;
    const next = produce(plan, (d) => {
      fn(d);
      finalizePlan(d);
    });
    if (next === plan) return;
    if (opts?.skipHistory) set((s) => ({ plan: next, revision: s.revision + 1 }));
    else set((s) => ({ plan: next, past: [...past.slice(-HISTORY_LIMIT + 1), plan], future: [], revision: s.revision + 1 }));
  },
  checkpoint: () => {
    const { plan, past } = get();
    if (!plan) return;
    set({ past: [...past.slice(-HISTORY_LIMIT + 1), plan], future: [] });
  },
  undo: () => {
    const { plan, past, future } = get();
    if (!plan || past.length === 0) return;
    const prev = past[past.length - 1];
    set((s) => ({ plan: prev, past: past.slice(0, -1), future: [plan, ...future].slice(0, HISTORY_LIMIT), revision: s.revision + 1 }));
  },
  redo: () => {
    const { plan, past, future } = get();
    if (!plan || future.length === 0) return;
    const [next, ...rest] = future;
    set((s) => ({ plan: next, past: [...past, plan], future: rest, revision: s.revision + 1 }));
  },
}));
