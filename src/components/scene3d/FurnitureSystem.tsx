"use client";

import { memo, useMemo } from "react";
import * as THREE from "three";
import type { FurnitureItem } from "@/types/house";
import { getFurnitureDef, type Part } from "@/features/furniture/catalog";
import { getMaterial, getPlainMaterial } from "@/features/materials/textures";
import { deg2rad } from "@/lib/utilities/units";
import { pickHandler, type ModelOptions } from "./modelTypes";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);

const shadeCache = new Map<string, string>();
function shade(base: string, token: string): string {
  const key = `${base}|${token}`;
  const hit = shadeCache.get(key);
  if (hit) return hit;
  const c = new THREE.Color(base);
  let out: string;
  switch (token) {
    case "m":
      out = base;
      break;
    case "d":
      out = `#${c.clone().multiplyScalar(0.68).getHexString()}`;
      break;
    case "l":
      out = `#${c.clone().lerp(new THREE.Color("#ffffff"), 0.28).getHexString()}`;
      break;
    case "k":
      out = "#1a1c20";
      break;
    case "w":
      out = "#f2f2f0";
      break;
    case "s":
      out = "#aeb6bd";
      break;
    default:
      out = token;
  }
  shadeCache.set(key, out);
  return out;
}

function partMaterial(token: string, item: FurnitureItem, texSize: number): THREE.Material {
  if (token === "g") return getPlainMaterial("#bfe3f2", 0.05, 0.1, 0.3);
  if (token === "s") return getPlainMaterial(shade(item.color, token), 0.35, 0.8);
  if (token === "m" && item.materialId) return getMaterial(item.materialId, undefined, texSize);
  const emissive = item.type === "television" && token.startsWith("#1d");
  const m = getPlainMaterial(shade(item.color, token), emissive ? 0.2 : 0.75, 0);
  return m;
}

/** Procedural furniture model, scaled to the item's exact width × depth × height. */
export const FurnitureModel = memo(function FurnitureModel({
  item,
  texSize,
  shadows,
  onPick,
}: {
  item: FurnitureItem;
  texSize: number;
  shadows: boolean;
  onPick?: (e: import("@react-three/fiber").ThreeEvent<MouseEvent>) => void;
}) {
  const def = getFurnitureDef(item.type);
  const parts: Part[] = def.parts;
  const w = item.width;
  const d = item.depth;
  const h = item.height;
  const mats = useMemo(() => parts.map((p) => partMaterial(p[7], item, texSize)), [parts, item, texSize]);
  return (
    <group position={[item.x, item.elevation, item.y]} rotation={[0, -deg2rad(item.rotation), 0]} onClick={onPick}>
      {parts.map((p, i) => (
        <mesh
          key={i}
          geometry={p[0] === "c" ? CYL : BOX}
          material={mats[i]}
          position={[p[1] * w, p[2] * h, p[3] * d]}
          scale={[p[4] * w, Math.max(0.004, p[5] * h), p[6] * d]}
          castShadow={shadows && p[7] !== "g"}
          receiveShadow={shadows}
        />
      ))}
    </group>
  );
});

export function FurnitureSystem({ items, opts }: { items: FurnitureItem[]; opts: ModelOptions }) {
  return (
    <group>
      {items.map((it) => (
        <FurnitureModel key={it.id} item={it} texSize={opts.texSize} shadows={opts.shadows} onPick={opts.onSelect ? pickHandler(opts.onSelect, { kind: "furniture", id: it.id }) : undefined} />
      ))}
    </group>
  );
}
