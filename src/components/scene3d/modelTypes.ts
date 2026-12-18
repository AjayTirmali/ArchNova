import type { ThreeEvent } from "@react-three/fiber";
import type { EntityRef } from "@/types/house";
import type { FloorMode } from "@/store/sceneStore";

export interface ModelOptions {
  floorMode: FloorMode;
  activeFloorId: string | null;
  showWalls: boolean;
  showCeilings: boolean;
  showRoof: boolean;
  showFurniture: boolean;
  showStairs: boolean;
  showExterior: boolean;
  showLights: boolean;
  showLabels: boolean;
  showMeasurements: boolean;
  exploded: boolean;
  explodeGap: number;
  isolateRoomId: string | null;
  texSize: number;
  shadows: boolean;
  lightsLimit: number;
  night: boolean;
  selected: Set<string>;
  onSelect?: (ref: EntityRef, additive: boolean) => void;
}

export const pickHandler =
  (onSelect: ModelOptions["onSelect"], ref: EntityRef) =>
  (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect?.(ref, e.nativeEvent.shiftKey);
  };
