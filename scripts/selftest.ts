/* Headless self-test of the HomeCraft engine: `npx tsx scripts/selftest.ts` */
import { produce } from "immer";
import { buildFromTemplate } from "@/features/building-system/templates";
import { validatePlan } from "@/features/measurements/engine";
import { buildOpeningIndex, buildWallGeometry, buildSlabGeometry } from "@/features/geometry-engine/wallGeometry";
import { buildWalkWorld, groundAt, resolveCollisions } from "@/features/geometry-engine/walkSurface";
import { deleteEntities, duplicateEntities, finalizePlan, moveRoom, setRoomSize, wallLength } from "@/features/building-system/operations";
import { parsePlan } from "@/lib/validation/schema";
import { toPresentationData } from "@/features/presentation-engine/adapter";
import { buildTimeline, PresentationTimeline } from "@/components/presentation/PresentationTimeline";
import { stairMetrics } from "@/features/staircase/stairs";
import { parseLength, formatLength } from "@/lib/utilities/units";
import { planToSvg } from "@/lib/geometry/planSvg";

let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log("FAIL", m); } else console.log("ok  ", m); };

const plan = buildFromTemplate("family", { name: "T", plotWidth: 18, plotLength: 22, unit: "m", floors: 2, buildingType: "villa", ceilingHeight: 2.8 });
ok(plan.floors.length === 2, "2 floors");
const rooms = plan.floors.flatMap((f) => f.rooms);
ok(rooms.length === 12, `12 rooms (${rooms.length})`);
ok(plan.walls.length === rooms.reduce((s, r) => s + r.polygon2D.length, 0), "walls generated per room edge");
ok(plan.doors.length > 10 && plan.windows.length > 10, `doors ${plan.doors.length} windows ${plan.windows.length}`);
ok(plan.staircases.length === 1 && plan.staircases[0].toFloorId === plan.floors[1].id, "stair linked to first floor");
ok(Math.abs(plan.staircases[0].totalRise - plan.floors[1].elevation) < 1e-6, `stair rise follows floor height (${plan.staircases[0].totalRise})`);
const m = stairMetrics(plan.staircases[0]);
ok(Math.abs(m.riser * m.risers - plan.staircases[0].totalRise) < 1e-9, `riser = rise/steps (${(m.riser * 1000).toFixed(0)} mm, ${m.risers} risers)`);
ok(Math.abs(plan.metadata.totalArea - rooms.reduce((s, r) => s + r.area, 0)) < 0.01, `total area ${plan.metadata.totalArea}`);
const issues = validatePlan(plan);
console.log(issues.map((i) => `   [${i.severity}] ${i.message}`).join("\n"));
ok(issues.filter((i) => i.severity === "error").length === 0, "no validation errors on template");

const idx = buildOpeningIndex(plan);
let cutTotal = 0; idx.forEach((v) => (cutTotal += v.length));
ok(cutTotal >= plan.doors.length + plan.windows.length, `opening cuts (${cutTotal}) cover all openings`);
let bad = 0, withHoles = 0;
for (const w of plan.walls) {
  const g = buildWallGeometry(w, idx.get(w.id) ?? []);
  const pos = g.getAttribute("position");
  if (!pos || pos.count < 12 || Number.isNaN(pos.array[0])) bad++;
  const plain = buildWallGeometry(w, []);
  if (pos.count > plain.getAttribute("position").count) withHoles++;
  // wall height check
  g.computeBoundingBox();
  if (Math.abs((g.boundingBox?.max.y ?? 0) - w.height) > 1e-6) bad++;
}
ok(bad === 0, "all wall geometries valid with exact height");
ok(withHoles > 10, `${withHoles} walls have door/window openings cut`);
const slab = buildSlabGeometry(plan, plan.floors[1].rooms[0], 0.2);
ok(slab.getAttribute("position").count > 0, "slab geometry (upper hall with stair opening)");
const hall1 = plan.floors[1].rooms[0];
const slabNoHole = buildSlabGeometry({ ...plan, staircases: [] }, hall1, 0.2);
ok(slab.getAttribute("position").count > slabNoHole.getAttribute("position").count, "upper hall slab has stair hole");

// move room
const room = plan.floors[0].rooms[1];
const w0 = plan.walls.find((w) => w.roomId === room.id)!;
const sofaBefore = plan.furnitureItems.find((f) => f.roomId === room.id && f.type === "sofa")!;
const moved = produce(plan, (d) => { moveRoom(d, room.id, 1.5, -0.5); finalizePlan(d); });
const w1 = moved.walls.find((w) => w.id === w0.id)!;
ok(Math.abs(w1.start.x - w0.start.x - 1.5) < 1e-6 && Math.abs(w1.start.y - w0.start.y + 0.5) < 1e-6, "moving a room moves its walls");
const sofaAfter = moved.furnitureItems.find((f) => f.id === sofaBefore.id)!;
ok(Math.abs(sofaAfter.x - sofaBefore.x - 1.5) < 1e-6, "moving a room carries its furniture");
ok(moved.doors.length === plan.doors.length, "openings stay attached");
// resize
const resized = produce(plan, (d) => { setRoomSize(d, room.id, 8, undefined); finalizePlan(d); });
const rr = resized.floors[0].rooms[1];
ok(Math.abs(rr.dimensions.width - 8) < 1e-6 && Math.abs(rr.area - 8 * rr.dimensions.length) < 1e-6, "resize room to exact width, area follows");
const lens = resized.walls.filter((w) => w.roomId === room.id).map(wallLength).sort((a, b) => a - b);
ok(Math.abs(lens[3] - 8) < 1e-6, "room walls follow the resize");
// delete + duplicate
const dup = produce(plan, (d) => { duplicateEntities(d, [{ kind: "room", id: room.id }]); finalizePlan(d); });
ok(dup.floors[0].rooms.length === 6 && dup.walls.length === plan.walls.length + 4, "duplicate room creates room + walls");
const del = produce(plan, (d) => { deleteEntities(d, [{ kind: "room", id: room.id }]); finalizePlan(d); });
ok(del.floors[0].rooms.length === 4 && !del.walls.some((w) => w.roomId === room.id), "delete room removes its walls");

// walking
const world = buildWalkWorld(plan);
const st = plan.staircases[0];
const mid = groundAt(world, st.x, st.y - 2, 1.4);
ok(mid > 0.3 && mid < 3, `mid-stair surface height ${mid.toFixed(2)}`);
let g = 0; const hx = st.x, steps = 60;
for (let i = 0; i <= steps; i++) g = groundAt(world, hx, st.y - (i / steps) * 4.5, g);
ok(Math.abs(g - plan.floors[1].elevation) < 1e-6, `walking up the stair reaches first floor (${g})`);
const living = plan.floors[0].rooms.find((r) => r.type === "living")!;
const lw = plan.walls.find((w) => w.roomId === living.id && w.edgeIndex === 3)!; // west wall with door at y=2.5
const hall = resolveCollisions(world, plan.floors[0].id, { x: lw.start.x + 0.05, y: lw.start.y - 3.5 }, 0.22);
ok(hall.x > lw.start.x + 0.1 - 0.001 || hall.x < lw.start.x - 0.1 + 0.001, "wall blocks the player");

// import/export + presentation
const parsed = parsePlan(JSON.parse(JSON.stringify(plan)));
ok(parsed.ok, "plan round-trips through zod schema" + (parsed.ok ? "" : ` (${parsed.error})`));
ok(!parsePlan({ ...plan, floors: [] }).ok, "invalid plan rejected");
const pd = toPresentationData(plan);
const kinds = new Set(pd.rooms.map((r) => r.metric.kind));
ok(pd.rooms.length === 12 && kinds.size >= 5, `presentation metrics kinds: ${[...kinds].join(", ")}`);
const steps2 = buildTimeline(pd.rooms);
ok(steps2.filter((s) => s.kind === "room").length === 12 && steps2[0].counter.endsWith("/ 13"), `timeline derives from rooms (${steps2.length} steps, ${steps2[1].counter})`);
const tl = new PresentationTimeline(steps2);
tl.tick(9); ok(tl.step === 1, "timeline advances past blueprint");
tl.pause(); tl.tick(100); ok(tl.step === 1, "pause freezes timeline");
tl.next(); ok(tl.step === 2, "next"); tl.prev(); ok(tl.step === 1, "prev (back to start of step)");
tl.goto(steps2.length - 1); tl.play(); tl.tick(1000); ok(tl.ended && !tl.playing, "ends cleanly");
tl.restart(); ok(tl.step === 0 && tl.playing, "restart");
ok(Math.abs((parseLength("12'6\"", "ft") ?? 0) - 3.81) < 1e-6 && parseLength("3.5m", "ft") === 3.5, "length parsing (12'6\", 3.5m)");
ok(formatLength(3.81, "ft") === "12'-6\"", "length formatting");
ok(planToSvg(plan).svg.includes("<polygon"), "plan SVG export");
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
