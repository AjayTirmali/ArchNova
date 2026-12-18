# HomeCraft — development log

## Architecture
- **Single source of truth:** `HousePlan` (`src/types/house.ts`), stored in **metres**, plan y-down, 3D = (x, elevation, z = plan y). Rotations in degrees (clockwise in plan; 3D `rotation.y = -deg`).
- `features/building-system` — factory, templates, canonical operations (add / move / resize / rotate / delete / duplicate rooms, walls, openings, floors) and `finalizePlan` (derived data: areas, dimensions, orientation, room-edge walls, opening clamping, stair ↔ floor linking).
- `features/geometry-engine` — wall extrusion with real door/window openings, corner extension, interior/exterior face groups, slabs with stair openings, gable roofs, walking surfaces/collision.
- `features/staircase`, `features/measurements` (stats + validation), `features/furniture` (procedural catalogue), `features/materials` (procedural PBR-ish library, 3 render profiles), `features/presentation-engine` (adapter), `features/floor-planning` (snapping).
- `components/editor` (2D SVG editor, panels), `components/scene3d` (R3F systems), `components/presentation` ("From Plan to Home").
- `store/` Zustand: `houseStore` (immer snapshots → undo/redo, structural sharing so only changed walls/rooms rebuild geometry), `editorStore`, `sceneStore`, `presentationStore`.
- Persistence: PostgreSQL JSONB (`projects`, `project_versions`) via Drizzle; IndexedDB autosave/recovery; Zod validation on every API write and import. **No sign-up / sign-in** (by request) — the workspace is open, so there is no users table or ownership check.

## Implemented
- Dashboard: create (templates: blank / studio / 2-floor villa), open, duplicate, rename, delete (confirm), import JSON, thumbnails (generated from plan data), modified date, dimensions, floors.
- 2D editor: wall / line / room / rectangle / polygon / door / window / staircase / column / measure / select (multi-select, marquee). Grid, endpoint, alignment and 15° angle snapping, typed exact wall lengths (`12'6"`, `3.5m`), live dimensions, vertex/endpoint handles, rotate handle, opening sliding, undo/redo, copy (duplicate), delete, lock, hide. **Rooms are movable objects**: moving a room moves its walls, openings, furniture, columns and stairs; resizing by exact width/length.
- 3D: separate tab, split mode (live sync) and independent modes; presets (iso/front/rear/left/right/top/room focus), floor isolate/“up to”, exploded floors, horizontal cutaway, X/Z sections, isolate room, show/hide layers, labels/dimensions, move/rotate gizmo (rooms, furniture, stairs, columns) writing back to the plan, screenshots, Low/Balanced/High profiles with auto-adapt.
- **Walkthrough (live walking preview):** WASD/arrows, Shift run, Q/E turn, mouse look (pointer lock or drag), on-screen pad, speed/run/FOV/eye-height/sensitivity/invert/head-bob/collision controls, live minimap, teleport to room/floor, follows floors and stair treads, collides with walls/columns, walks through doors, edge guard on upper floors.
- Multi-floor: add/remove/duplicate, elevation & floor-to-floor height (re-stacks), slab thickness, visibility/lock, align to floor below, ghost floor reference.
- Staircases: straight / L / U / spiral, calculated riser/run/slope, recommended risers, rails (metal/glass/wood), warnings (riser, tread, width, landing, space, wall collision, connection, headroom), slab + ceiling openings.
- Interior: per-room floor/wall/ceiling materials, wall colour, skirting, wall panels, false ceiling, recessed lights, fans, light intensity/temperature; 35-item furniture library with exact W/D/H, scale, position, elevation, rotation, colour/material, lock.
- Exterior: facade finish & tint, flat/gable/none roof, parapet, drainage pipes, balcony rails, compound wall, gate, driveway & parking, lawn/paving, instanced trees, exterior lighting, time of day, elevation cameras.
- Presentation (`/presentation/[id]`, `/presentation/sample`): adapter → timeline state machine (steps derived from room count), blueprint → extrusion, room-by-room hologram clip transition with scan rings, discriminated-union metric cards (daylight, acoustic, airflow, work-triangle, ventilation, custom), final cutaway + radar, interior walkthrough presets, manual control hand-off, skip/prev/next/restart/pause, demand-based rendering when idle.
- Validation engine: overlaps, invalid polygons, openings outside/overlapping, disconnected walls, furniture outside/collisions, stairs, floor elevations, plot bounds. Advisory only.
- Export: JSON, PNG & PDF floor plans, 3D / presentation PNG screenshots. Import: JSON (Zod-validated).

## Testing
- `npx tsx scripts/selftest.ts` — headless engine tests (generation, openings, stair hole, move/resize/duplicate/delete, walking up stairs, collisions, schema, timeline).
- Verified in headless Chromium: editor loads, drag-moving a room autosaves to PostgreSQL, 2D/3D/split/walk views, presentation steps; API CRUD/version/restore/duplicate/validation via HTTP.

## Known limitations
- No authentication/ownership by design; anyone with the URL can open a project.
- Planned, **not implemented**: GLB/GLTF/OBJ/DXF export, high-res renders, user GLB upload + asset validation pipeline (furniture is procedural so there are no broken external URLs), Web-Worker geometry, LOD.
- Gable roof uses the top-floor bounding box (L-shaped plans over-hang); no hip roofs.
- Shared walls between adjacent rooms are two coincident walls (openings cut both); wall length statistics count them twice.
- Presentation uses a narrow-FOV perspective camera (not true orthographic) for the top-down shot; room metrics/radar are heuristic design indicators, not simulations.
- Toggling drei `<Html>` labels in the editor 3D view can log a DOM `removeChild` error (React 19 / drei); labels are off by default and the app keeps working.
- Collaboration, true CSG for arbitrary openings in curved walls, and structural/code compliance are out of scope.
