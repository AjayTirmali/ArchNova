import type { MeasurementUnit } from "@/types/house";

export const FT = 0.3048;
export const IN = 0.0254;

export function newId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

export const round = (v: number, p = 3) => {
  const f = 10 ** p;
  return Math.round(v * f) / f;
};

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function toDisplay(m: number, unit: MeasurementUnit): number {
  return unit === "ft" ? m / FT : m;
}

export function fromDisplay(v: number, unit: MeasurementUnit): number {
  return unit === "ft" ? v * FT : v;
}

export function unitLabel(unit: MeasurementUnit): string {
  return unit === "ft" ? "ft" : "m";
}

/** Human formatted length: 12'-6" or 3.80 m */
export function formatLength(m: number, unit: MeasurementUnit): string {
  if (unit === "m") return `${m.toFixed(2)} m`;
  const totalIn = Math.round(Math.abs(m) / IN);
  const ft = Math.floor(totalIn / 12);
  const inch = totalIn % 12;
  const sign = m < 0 ? "-" : "";
  return inch === 0 ? `${sign}${ft}'` : `${sign}${ft}'-${inch}"`;
}

export function formatArea(m2: number, unit: MeasurementUnit): string {
  return unit === "ft" ? `${(m2 / (FT * FT)).toFixed(0)} sq ft` : `${m2.toFixed(1)} m²`;
}

/**
 * Parse user numeric input into metres.
 * Accepts: 12, 12.5, 12ft, 12', 12'6", 6in, 6", 3.2m, 120cm, 1200mm. Bare numbers use the display unit.
 */
export function parseLength(input: string, unit: MeasurementUnit): number | null {
  const s = input.trim().toLowerCase().replace(/,/g, ".");
  if (!s) return null;
  const feetInches = s.match(/^(-?\d+(?:\.\d+)?)\s*(?:'|ft|feet)\s*(?:-|\s)?\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?)?$/);
  if (feetInches) {
    const ft = parseFloat(feetInches[1]);
    const inch = feetInches[2] ? parseFloat(feetInches[2]) : 0;
    return Math.sign(ft || 1) * (Math.abs(ft) * FT + inch * IN);
  }
  const m = s.match(/^(-?\d+(?:\.\d+)?|-?\.\d+)\s*(mm|cm|m|in|"|ft|')?$/);
  if (!m) return null;
  const v = parseFloat(m[1]);
  if (!Number.isFinite(v)) return null;
  switch (m[2]) {
    case "mm":
      return v / 1000;
    case "cm":
      return v / 100;
    case "m":
      return v;
    case "in":
    case '"':
      return v * IN;
    case "ft":
    case "'":
      return v * FT;
    default:
      return fromDisplay(v, unit);
  }
}

export const deg2rad = (d: number) => (d * Math.PI) / 180;
export const rad2deg = (r: number) => (r * 180) / Math.PI;
