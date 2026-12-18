"use client";

import * as THREE from "three";
import { getMaterialDef, type MaterialDef } from "./library";

/**
 * Client-only procedural material factory. Textures are generated on a canvas (no network assets,
 * nothing to break) and cached by (material, tint, resolution). Geometries use world-metre UVs, so
 * `tileSize` controls the real-world size of one texture tile.
 */

const textureCache = new Map<string, THREE.CanvasTexture>();
const materialCache = new Map<string, THREE.MeshStandardMaterial>();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawPattern(ctx: CanvasRenderingContext2D, size: number, def: MaterialDef, base: string) {
  const accent = def.accent ?? base;
  const r = rng(def.id.length * 977 + size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  ctx.lineWidth = Math.max(1, size / 128);
  switch (def.pattern) {
    case "wood": {
      const planks = 6;
      const h = size / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = r() > 0.5 ? base : accent;
        ctx.globalAlpha = 0.25 + r() * 0.35;
        ctx.fillRect(0, i * h, size, h);
        ctx.globalAlpha = 0.18;
        ctx.strokeStyle = accent;
        for (let g = 0; g < 8; g++) {
          const y = i * h + r() * h;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(size * 0.3, y + r() * 4, size * 0.6, y - r() * 4, size, y + r() * 3);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = "#00000055";
        ctx.beginPath();
        ctx.moveTo(0, i * h);
        ctx.lineTo(size, i * h);
        ctx.stroke();
        const jx = r() * size;
        ctx.beginPath();
        ctx.moveTo(jx, i * h);
        ctx.lineTo(jx, (i + 1) * h);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }
    case "tile":
    case "checker": {
      const n = def.pattern === "checker" ? 2 : 2;
      const t = size / n;
      for (let x = 0; x < n; x++)
        for (let y = 0; y < n; y++) {
          ctx.fillStyle = def.pattern === "checker" && (x + y) % 2 === 1 ? accent : base;
          ctx.fillRect(x * t, y * t, t, t);
        }
      ctx.strokeStyle = def.pattern === "checker" ? "#00000040" : accent;
      ctx.lineWidth = Math.max(2, size / 64);
      for (let i = 0; i <= n; i++) {
        ctx.beginPath();
        ctx.moveTo(i * t, 0);
        ctx.lineTo(i * t, size);
        ctx.moveTo(0, i * t);
        ctx.lineTo(size, i * t);
        ctx.stroke();
      }
      break;
    }
    case "brick": {
      const rows = 8;
      const bh = size / rows;
      const bw = size / 4;
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < rows; y++)
        for (let x = -1; x < 5; x++) {
          const ox = (y % 2) * (bw / 2);
          ctx.fillStyle = base;
          ctx.globalAlpha = 0.78 + r() * 0.22;
          ctx.fillRect(x * bw + ox + 2, y * bh + 2, bw - 4, bh - 4);
        }
      ctx.globalAlpha = 1;
      break;
    }
    case "stone":
    case "concrete":
    case "plaster": {
      const dots = def.pattern === "plaster" ? 2200 : 1400;
      for (let i = 0; i < dots; i++) {
        ctx.fillStyle = r() > 0.5 ? accent : "#ffffff";
        ctx.globalAlpha = 0.05 + r() * 0.1;
        const s = (def.pattern === "stone" ? 6 : 2.5) * r() * (size / 256);
        ctx.fillRect(r() * size, r() * size, s + 1, s + 1);
      }
      if (def.pattern === "stone") {
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = accent;
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.moveTo(r() * size, 0);
          ctx.bezierCurveTo(r() * size, size * 0.3, r() * size, size * 0.6, r() * size, size);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      break;
    }
    case "cladding":
    case "panel": {
      const n = def.pattern === "panel" ? 6 : 8;
      const w = size / n;
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = i % 2 ? base : accent;
        ctx.globalAlpha = 0.9;
        ctx.fillRect(i * w, 0, w, size);
      }
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = "#000";
      for (let i = 0; i < n; i++) ctx.fillRect(i * w, 0, 2, size);
      ctx.globalAlpha = 1;
      break;
    }
    case "slate": {
      const rows = 8;
      const h = size / rows;
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < 6; x++) {
          ctx.fillStyle = r() > 0.5 ? base : accent;
          ctx.globalAlpha = 0.8 + r() * 0.2;
          ctx.fillRect(x * (size / 6) + (y % 2) * (size / 12), y * h, size / 6 - 2, h - 2);
        }
      ctx.globalAlpha = 1;
      break;
    }
    case "metal": {
      const n = 8;
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = accent;
        ctx.fillRect((i * size) / n, 0, 3, size);
      }
      break;
    }
    case "carpet": {
      for (let i = 0; i < 2500; i++) {
        ctx.fillStyle = r() > 0.5 ? accent : "#ffffff";
        ctx.globalAlpha = 0.08;
        ctx.fillRect(r() * size, r() * size, 2, 2);
      }
      ctx.globalAlpha = 1;
      break;
    }
    default:
      break;
  }
}

export function getTexture(def: MaterialDef, size: number, tint?: string): THREE.CanvasTexture | null {
  if (def.pattern === "none") return null;
  const key = `${def.id}|${tint ?? ""}|${size}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawPattern(ctx, size, def, tint ?? def.color);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / def.tileSize, 1 / def.tileSize);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textureCache.set(key, tex);
  return tex;
}

/** Shared, cached standard material for a library material (optionally tinted). */
export function getMaterial(id: string | undefined, tint?: string, texSize = 256, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial {
  const def = getMaterialDef(id);
  const key = `${def.id}|${tint ?? ""}|${texSize}|${side}`;
  const cached = materialCache.get(key);
  if (cached) return cached;
  const color = tint ?? def.color;
  const tex = getTexture(def, texSize, tint);
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? "#ffffff" : color,
    roughness: def.roughness,
    metalness: def.metalness,
    side,
  });
  if (tex) mat.map = tex;
  materialCache.set(key, mat);
  return mat;
}

const plainCache = new Map<string, THREE.MeshStandardMaterial>();
export function getPlainMaterial(color: string, roughness = 0.7, metalness = 0, opacity = 1): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}|${opacity}`;
  let mat = plainCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness, metalness, transparent: opacity < 1, opacity });
    plainCache.set(key, mat);
  }
  return mat;
}

/** Release GPU memory for textures (e.g. when switching render profile). */
export function disposeMaterialCaches() {
  textureCache.forEach((t) => t.dispose());
  textureCache.clear();
  materialCache.forEach((m) => m.dispose());
  materialCache.clear();
}
