import { create } from "zustand";
import type { RenderProfile } from "@/features/materials/library";

interface PresentationState {
  step: number;
  t: number;
  playing: boolean;
  ended: boolean;
  manual: boolean;
  quality: RenderProfile;
  sync: (p: { step: number; t: number; playing: boolean; ended: boolean }) => void;
  set: (p: Partial<PresentationState>) => void;
}

/** HUD-facing mirror of the timeline (updated ~10×/s). The 3D scene reads the clock ref directly. */
export const usePresentationStore = create<PresentationState>((set) => ({
  step: 0,
  t: 0,
  playing: true,
  ended: false,
  manual: false,
  quality: "balanced",
  sync: (p) => set(p),
  set: (p) => set(p),
}));
