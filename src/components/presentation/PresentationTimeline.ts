import type { PresentationRoom, TimelineStep } from "./presentation.types";

const pad = (n: number) => String(n).padStart(2, "0");

export const DURATIONS = { blueprint: 8, room: 7, overview: 9, walkthrough: 6 };

const WALK_ORDER: string[] = ["living", "kitchen", "master", "bedroom", "bathroom", "balcony", "dining", "hallway"];

/** Step list derived from the actual rooms — nothing is hard-coded to eight. */
export function buildTimeline(rooms: PresentationRoom[]): TimelineStep[] {
  const steps: TimelineStep[] = [];
  const total = rooms.length + 1; // steps 01..N (rooms) + final overview
  steps.push({ index: 0, kind: "blueprint", duration: DURATIONS.blueprint, label: "2D Blueprint → 3D", counter: `STEP 00 / ${pad(total)}` });
  rooms.forEach((r, i) => steps.push({ index: steps.length, kind: "room", roomId: r.id, duration: DURATIONS.room, label: r.name, counter: `STEP ${pad(i + 1)} / ${pad(total)}` }));
  steps.push({ index: steps.length, kind: "overview", duration: DURATIONS.overview, label: "From Plan to Home", counter: `STEP ${pad(total)} / ${pad(total)}` });

  // interior walkthrough presets: one per room type (first match), then remaining rooms
  const picked: PresentationRoom[] = [];
  for (const t of WALK_ORDER) {
    const r = rooms.find((x) => x.type === t && !picked.includes(x));
    if (r) picked.push(r);
  }
  for (const r of rooms) if (picked.length < 10 && !picked.includes(r)) picked.push(r);
  picked.forEach((r, i) =>
    steps.push({ index: steps.length, kind: "walkthrough", roomId: r.id, duration: DURATIONS.walkthrough, label: `Walkthrough · ${r.name}`, counter: `WALK ${pad(i + 1)} / ${pad(picked.length)}` }),
  );
  return steps;
}

export interface TimelineSnapshot {
  step: number;
  t: number;
  playing: boolean;
  ended: boolean;
}

/**
 * Deterministic playback state machine. All visuals are pure functions of (step, t),
 * so pausing, skipping and rewinding can never desynchronise the scene from the timeline.
 */
export class PresentationTimeline {
  readonly steps: TimelineStep[];
  step = 0;
  t = 0;
  playing = true;
  ended = false;

  constructor(steps: TimelineStep[]) {
    this.steps = steps;
  }

  get current() {
    return this.steps[this.step];
  }
  get total() {
    return this.steps.reduce((s, x) => s + x.duration, 0);
  }
  get elapsed() {
    let e = 0;
    for (let i = 0; i < this.step; i++) e += this.steps[i].duration;
    return e + this.t;
  }
  get progress() {
    return this.total ? this.elapsed / this.total : 0;
  }
  get stepProgress() {
    return this.current.duration ? this.t / this.current.duration : 0;
  }

  tick(dt: number) {
    if (!this.playing) return;
    this.t += dt;
    while (this.t >= this.current.duration) {
      if (this.step < this.steps.length - 1) {
        this.t -= this.current.duration;
        this.step++;
      } else {
        this.t = this.current.duration;
        this.playing = false;
        this.ended = true;
        break;
      }
    }
  }

  play() {
    if (this.ended) this.restart();
    this.playing = true;
  }
  pause() {
    this.playing = false;
  }
  resume() {
    this.play();
  }
  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }
  goto(i: number) {
    this.step = Math.max(0, Math.min(this.steps.length - 1, i));
    this.t = 0;
    this.ended = false;
  }
  next() {
    this.goto(this.step + 1);
  }
  prev() {
    if (this.t > 1.5) this.goto(this.step);
    else this.goto(this.step - 1);
  }
  restart() {
    this.goto(0);
    this.playing = true;
  }
  snapshot(): TimelineSnapshot {
    return { step: this.step, t: this.t, playing: this.playing, ended: this.ended };
  }
}
