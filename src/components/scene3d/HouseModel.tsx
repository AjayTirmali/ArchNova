"use client";

import { useMemo } from "react";
import type { HousePlan } from "@/types/house";
import type { ModelOptions } from "./modelTypes";
import { ColumnSystem, OpeningSystem, WallSystem, useOpeningIndex } from "./WallSystem";
import { FloorSystem, RoomDecor, RoomLabels, RoomPointLights } from "./FloorSystem";
import { StaircaseSystem } from "./StaircaseSystem";
import { FurnitureSystem } from "./FurnitureSystem";
import { RoofSystem, SiteSystem } from "./ExteriorSystem";
import { SelectionOutlines } from "./SelectionGizmo";

/**
 * Pure projection of the canonical HousePlan into Three.js objects.
 * Nothing here owns state: every mesh is derived from plan data, and geometry is memoised
 * per wall / room so editing one element only rebuilds that element's geometry.
 */
export function HouseModel({ plan, opts }: { plan: HousePlan; opts: ModelOptions }) {
  const openingIndex = useOpeningIndex(plan);
  const activeIdx = Math.max(0, plan.floors.findIndex((f) => f.id === opts.activeFloorId));
  const hasActive = opts.activeFloorId !== null && plan.floors.some((f) => f.id === opts.activeFloorId);
  const iso = opts.isolateRoomId;

  const lightRooms = useMemo(() => {
    const vis = plan.floors.flatMap((f, i) => {
      if (!f.visible) return [];
      if (hasActive && opts.floorMode === "isolate" && i !== activeIdx) return [];
      if (hasActive && opts.floorMode === "below" && i > activeIdx) return [];
      return f.rooms.map((r) => ({ r, i }));
    });
    return vis
      .filter(({ r }) => (iso ? r.id === iso : true))
      .sort((a, b) => (b.i === activeIdx ? 1 : 0) - (a.i === activeIdx ? 1 : 0) || b.r.area - a.r.area)
      .slice(0, opts.lightsLimit)
      .map(({ r }) => r.id);
  }, [plan.floors, hasActive, activeIdx, opts.floorMode, opts.lightsLimit, iso]);

  const unit = plan.metadata.measurementUnit;
  return (
    <group>
      {plan.floors.map((floor, idx) => {
        if (!floor.visible) return null;
        if (hasActive && opts.floorMode === "isolate" && idx !== activeIdx) return null;
        if (hasActive && opts.floorMode === "below" && idx > activeIdx) return null;
        const rooms = floor.rooms.filter((r) => r.visible && (!iso || r.id === iso));
        const walls = plan.walls.filter((w) => w.floorId === floor.id && (!iso || w.roomId === iso));
        const y = floor.elevation + (opts.exploded ? idx * opts.explodeGap : 0);
        const colH = Math.max(2.4, ...floor.rooms.map((r) => r.wallHeight));
        const isTop = idx === plan.floors.length - 1;
        return (
          <group key={floor.id} position={[0, y, 0]}>
            <FloorSystem plan={plan} rooms={rooms} thickness={floor.floorThickness} opts={opts} active={idx === activeIdx || !hasActive} />
            {rooms.map((r) => (
              <RoomDecor key={r.id} plan={plan} room={r} opts={opts} cuts={openingIndex} active={idx === activeIdx || !hasActive} />
            ))}
            {opts.showWalls && <WallSystem plan={plan} walls={walls} opts={opts} openingIndex={openingIndex} />}
            {opts.showWalls && <OpeningSystem plan={plan} floorId={floor.id} opts={opts} />}
            {!iso && <ColumnSystem columns={plan.columns.filter((c) => c.floorId === floor.id)} opts={opts} height={colH} />}
            {!iso && opts.showStairs && <StaircaseSystem stairs={plan.staircases.filter((s) => s.floorId === floor.id)} opts={opts} />}
            {opts.showFurniture && <FurnitureSystem items={plan.furnitureItems.filter((f) => f.floorId === floor.id && f.visible && (!iso || f.roomId === iso))} opts={opts} />}
            <RoomPointLights rooms={rooms.filter((r) => lightRooms.includes(r.id))} opts={opts} />
            <RoomLabels rooms={rooms} opts={opts} unit={unit} />
            <SelectionOutlines plan={plan} floorId={floor.id} selected={opts.selected} />
            {isTop && opts.showRoof && !iso && plan.exterior.roofType !== "none" && <RoofSystem plan={plan} floor={floor} opts={opts} />}
          </group>
        );
      })}
      {opts.showExterior && !iso && <SiteSystem plan={plan} opts={opts} />}
    </group>
  );
}
