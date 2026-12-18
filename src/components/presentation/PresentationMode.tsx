"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { HousePlan } from "@/types/house";
import { toPresentationData } from "@/features/presentation-engine/adapter";
import { PresentationTimeline, buildTimeline } from "./PresentationTimeline";
import { PresentationHUD } from "./PresentationHUD";
import { usePresentationStore } from "@/store/presentationStore";
import { captureScene, downloadDataUrl } from "@/components/scene3d/sceneBridge";
import { ErrorBoundary } from "@/components/shared/ErrorBoundary";
import type { Clock } from "./CameraRig";

const HouseScene3D = dynamic(() => import("./HouseScene3D"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-xs text-cyan-300/70">Initialising 3D scene…</div> });

/**
 * "From Plan to Home" — independent presentation module. Consumes a single HousePlan JSON
 * (the canonical editor model) through the adapter; owns no second copy of the house.
 */
export default function PresentationMode({ housePlan, projectName, onExit }: { housePlan: HousePlan; projectName?: string; onExit: () => void }) {
  const data = useMemo(() => toPresentationData(housePlan), [housePlan]);
  const steps = useMemo(() => buildTimeline(data.rooms), [data]);
  const timeline = useMemo(() => new PresentationTimeline(steps), [steps]);
  const clock = useRef<Clock>({ step: 0, t: 0 });
  const quality = usePresentationStore((s) => s.quality);
  const manual = usePresentationStore((s) => s.manual);
  const playing = usePresentationStore((s) => s.playing);
  const step = usePresentationStore((s) => s.step);
  const t = usePresentationStore((s) => s.t);
  const [awake, setAwake] = useState(true);
  const sleepTimer = useRef<number | undefined>(undefined);
  const manualRef = useRef(manual);
  manualRef.current = manual;

  const poke = useCallback(() => {
    setAwake(true);
    window.clearTimeout(sleepTimer.current);
    sleepTimer.current = window.setTimeout(() => {
      if (!timeline.playing) setAwake(false);
    }, 3500);
  }, [timeline]);

  const syncHud = useCallback(() => {
    usePresentationStore.getState().sync(timeline.snapshot());
  }, [timeline]);

  // playback loop (single rAF; capped dt so a background tab cannot skip the show)
  useEffect(() => {
    usePresentationStore.setState({ manual: false });
    timeline.restart();
    clock.current = { step: 0, t: 0 };
    syncHud();
    let raf = 0;
    let last = performance.now();
    let lastSync = 0;
    let lastStep = 0;
    let lastPlaying = true;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!manualRef.current) timeline.tick(dt);
      clock.current.step = timeline.step;
      clock.current.t = timeline.t;
      if (now - lastSync > 100 || timeline.step !== lastStep || timeline.playing !== lastPlaying) {
        lastSync = now;
        lastStep = timeline.step;
        lastPlaying = timeline.playing;
        syncHud();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [timeline, syncHud]);

  useEffect(() => {
    if (playing) setAwake(true);
    else poke();
  }, [playing, poke]);
  useEffect(() => () => window.clearTimeout(sleepTimer.current), []);

  const actions = useMemo(
    () => ({
      onToggle: () => { poke(); if (manualRef.current) return; timeline.toggle(); syncHud(); },
      onNext: () => { poke(); usePresentationStore.setState({ manual: false }); timeline.next(); syncHud(); },
      onPrev: () => { poke(); usePresentationStore.setState({ manual: false }); timeline.prev(); syncHud(); },
      onRestart: () => { poke(); usePresentationStore.setState({ manual: false }); timeline.restart(); syncHud(); },
      onSkip: (i: number) => { poke(); usePresentationStore.setState({ manual: false }); timeline.goto(i); syncHud(); },
      onExit,
      onTakeControl: () => {
        poke();
        const m = !manualRef.current;
        usePresentationStore.setState({ manual: m });
        if (m) timeline.pause();
        else timeline.play();
        syncHud();
      },
      onQuality: (q: "low" | "balanced" | "high") => usePresentationStore.setState({ quality: q }),
    }),
    [timeline, poke, syncHud, onExit],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") { e.preventDefault(); if (!manualRef.current) actions.onToggle(); }
      else if (e.key === "ArrowRight" && !manualRef.current) actions.onNext();
      else if (e.key === "ArrowLeft" && !manualRef.current) actions.onPrev();
      else if (e.key.toLowerCase() === "r" && !manualRef.current) actions.onRestart();
      else if (e.key === "Escape") { if (manualRef.current) actions.onTakeControl(); else onExit(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions, onExit]);

  const labelsOn = step === 0 && t < steps[0].duration * 0.62;
  const name = projectName ?? housePlan.name;

  return (
    <div className="scanlines relative h-screen w-screen overflow-hidden bg-[#040812]">
      <ErrorBoundary label="presentation">
        <HouseScene3D data={data} steps={steps} clock={clock} manual={manual} awake={awake} quality={quality} labelsOn={labelsOn} />
      </ErrorBoundary>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(4,8,18,0.75)_100%)]" />
      <PresentationHUD data={data} steps={steps} projectName={name} actions={actions} />
      <button
        className="absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded border border-cyan-400/30 bg-[#040812]/60 px-3 py-1 text-[11px] text-cyan-200 backdrop-blur hover:bg-cyan-400/10"
        onClick={() => {
          const url = captureScene();
          if (url) downloadDataUrl(url, `${name.replace(/[^\w-]+/g, "_")}-presentation.png`);
        }}
      >
        📷 Screenshot
      </button>
    </div>
  );
}
