/**
 * Furniture catalogue. Every item is described by default real-world dimensions (metres) and a
 * data-driven list of procedural parts, so models never depend on external URLs and always have a
 * valid fallback. Parts use normalised coordinates:
 *   px, pz ∈ [-0.5, 0.5] of width/depth (centre), py ∈ [0, 1] of height (centre), sx/sy/sz = fraction of size.
 * Colour tokens: "m" main colour, "d" darker, "l" lighter, "k" near-black, "w" white, "g" glass, "s" steel, or #hex.
 */

export type PartShape = "b" | "c";
export type Part = [shape: PartShape, px: number, py: number, pz: number, sx: number, sy: number, sz: number, color: string];

export type FurnitureCategory = "Living room" | "Bedroom" | "Kitchen" | "Bathroom" | "Dining" | "Decor";

export interface FurnitureDef {
  type: string;
  name: string;
  category: FurnitureCategory;
  width: number;
  depth: number;
  height: number;
  elevation?: number;
  color: string;
  parts: Part[];
}

const legs = (c: string, y = 0.45, inset = 0.45, sx = 0.06, sz = 0.06): Part[] => [
  ["b", -inset, y / 2, -inset, sx, y, sz, c],
  ["b", inset, y / 2, -inset, sx, y, sz, c],
  ["b", -inset, y / 2, inset, sx, y, sz, c],
  ["b", inset, y / 2, inset, sx, y, sz, c],
];

const tableTop = (c: string): Part[] => [["b", 0, 0.94, 0, 1, 0.12, 1, c]];

export const FURNITURE: FurnitureDef[] = [
  // Living room
  {
    type: "sofa", name: "Sofa", category: "Living room", width: 2.1, depth: 0.95, height: 0.85, color: "#5b6b7c",
    parts: [
      ["b", 0, 0.2, 0, 1, 0.3, 1, "d"],
      ["b", 0, 0.5, -0.38, 1, 0.55, 0.24, "m"],
      ["b", -0.455, 0.45, 0.05, 0.09, 0.45, 0.86, "m"],
      ["b", 0.455, 0.45, 0.05, 0.09, 0.45, 0.86, "m"],
      ["b", -0.22, 0.46, 0.1, 0.42, 0.18, 0.66, "l"],
      ["b", 0.22, 0.46, 0.1, 0.42, 0.18, 0.66, "l"],
    ],
  },
  { type: "coffee-table", name: "Coffee Table", category: "Living room", width: 1.1, depth: 0.6, height: 0.42, color: "#8a6a4a", parts: [...tableTop("m"), ...legs("d", 0.88, 0.44, 0.07, 0.1)] },
  {
    type: "tv-unit", name: "TV Unit", category: "Living room", width: 1.8, depth: 0.42, height: 0.5, color: "#5a4636",
    parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"], ["b", 0, 0.5, 0.505, 0.96, 0.02, 0.01, "d"], ["b", 0, 0.5, 0.5, 0.005, 0.9, 0.02, "k"]],
  },
  {
    type: "television", name: "Television", category: "Living room", width: 1.25, depth: 0.08, height: 0.72, elevation: 0.55, color: "#14161a",
    parts: [["b", 0, 0.5, 0, 1, 1, 1, "k"], ["b", 0, 0.5, 0.52, 0.95, 0.92, 0.05, "#1d2c3f"]],
  },
  {
    type: "bookshelf", name: "Bookshelf", category: "Living room", width: 1.0, depth: 0.32, height: 2.0, color: "#7a5a3c",
    parts: [
      ["b", -0.5, 0.5, 0, 0.04, 1, 1, "m"], ["b", 0.5, 0.5, 0, 0.04, 1, 1, "m"], ["b", 0, 0.5, -0.48, 1, 1, 0.04, "d"],
      ...[0.02, 0.22, 0.42, 0.62, 0.82, 0.98].map((y): Part => ["b", 0, y, 0, 1, 0.025, 1, "m"]),
      ["b", -0.2, 0.32, 0, 0.5, 0.16, 0.7, "#a34a3a"], ["b", 0.25, 0.52, 0, 0.4, 0.16, 0.7, "#3f6a8a"], ["b", 0, 0.72, 0, 0.6, 0.16, 0.7, "#d1b45a"],
    ],
  },
  { type: "side-table", name: "Side Table", category: "Living room", width: 0.45, depth: 0.45, height: 0.55, color: "#8a6a4a", parts: [...tableTop("m"), ...legs("d", 0.85, 0.4, 0.08, 0.08)] },
  {
    type: "floor-lamp", name: "Floor Lamp", category: "Living room", width: 0.4, depth: 0.4, height: 1.6, color: "#e8d9a8",
    parts: [["c", 0, 0.015, 0, 0.6, 0.03, 0.6, "k"], ["c", 0, 0.5, 0, 0.04, 1, 0.04, "s"], ["c", 0, 0.88, 0, 1, 0.24, 1, "#f5e9bf"]],
  },
  {
    type: "armchair", name: "Armchair", category: "Living room", width: 0.85, depth: 0.85, height: 0.85, color: "#a0644a",
    parts: [["b", 0, 0.22, 0, 1, 0.35, 1, "d"], ["b", 0, 0.58, -0.38, 1, 0.65, 0.2, "m"], ["b", -0.44, 0.5, 0.05, 0.12, 0.45, 0.85, "m"], ["b", 0.44, 0.5, 0.05, 0.12, 0.45, 0.85, "m"], ["b", 0, 0.46, 0.08, 0.72, 0.16, 0.7, "l"]],
  },
  // Bedroom
  {
    type: "bed-single", name: "Single Bed", category: "Bedroom", width: 1.0, depth: 2.0, height: 0.9, color: "#9aa7b5",
    parts: [["b", 0, 0.2, 0, 1, 0.25, 1, "#6d5842"], ["b", 0, 0.38, 0.03, 0.94, 0.2, 0.94, "m"], ["b", 0, 0.6, -0.48, 1, 0.8, 0.04, "#6d5842"], ["b", 0, 0.52, -0.35, 0.7, 0.1, 0.22, "w"]],
  },
  {
    type: "bed-double", name: "Double Bed", category: "Bedroom", width: 1.55, depth: 2.05, height: 0.95, color: "#b5aca0",
    parts: [["b", 0, 0.19, 0, 1, 0.24, 1, "#5e4a38"], ["b", 0, 0.36, 0.03, 0.95, 0.2, 0.94, "m"], ["b", 0, 0.62, -0.48, 1, 0.76, 0.04, "#5e4a38"], ["b", -0.24, 0.5, -0.36, 0.4, 0.1, 0.2, "w"], ["b", 0.24, 0.5, -0.36, 0.4, 0.1, 0.2, "w"], ["b", 0, 0.46, 0.25, 0.95, 0.04, 0.45, "d"]],
  },
  {
    type: "bed-king", name: "King-size Bed", category: "Bedroom", width: 1.95, depth: 2.15, height: 1.05, color: "#c9bfae",
    parts: [["b", 0, 0.17, 0, 1, 0.22, 1, "#4e3d30"], ["b", 0, 0.33, 0.03, 0.95, 0.2, 0.94, "m"], ["b", 0, 0.62, -0.49, 1, 0.8, 0.04, "#4e3d30"], ["b", -0.25, 0.46, -0.37, 0.42, 0.1, 0.18, "w"], ["b", 0.25, 0.46, -0.37, 0.42, 0.1, 0.18, "w"], ["b", 0, 0.42, 0.26, 0.95, 0.04, 0.42, "#6f7f8e"]],
  },
  {
    type: "wardrobe", name: "Wardrobe", category: "Bedroom", width: 1.8, depth: 0.62, height: 2.2, color: "#d8d2c6",
    parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"], ["b", 0, 0.5, 0.503, 0.005, 0.96, 0.01, "d"], ["b", -0.25, 0.5, 0.503, 0.005, 0.96, 0.01, "d"], ["b", 0.25, 0.5, 0.503, 0.005, 0.96, 0.01, "d"], ["b", -0.03, 0.5, 0.52, 0.012, 0.15, 0.03, "s"], ["b", 0.03, 0.5, 0.52, 0.012, 0.15, 0.03, "s"]],
  },
  {
    type: "dressing-table", name: "Dressing Table", category: "Bedroom", width: 1.1, depth: 0.45, height: 1.5, color: "#e3ddd2",
    parts: [["b", 0, 0.25, 0, 1, 0.04, 1, "m"], ...legs("d", 0.23, 0.46, 0.05, 0.08), ["b", 0, 0.62, -0.46, 0.8, 0.5, 0.04, "#a9c4d4"], ["b", 0.3, 0.14, 0.1, 0.35, 0.18, 0.7, "d"]],
  },
  {
    type: "bedside-table", name: "Bedside Table", category: "Bedroom", width: 0.45, depth: 0.4, height: 0.5, color: "#8a6a4a",
    parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"], ["b", 0, 0.7, 0.505, 0.85, 0.35, 0.01, "d"], ["b", 0, 0.28, 0.505, 0.85, 0.35, 0.01, "d"]],
  },
  {
    type: "study-desk", name: "Study Desk", category: "Bedroom", width: 1.3, depth: 0.65, height: 0.75, color: "#9a7b57",
    parts: [["b", 0, 0.97, 0, 1, 0.06, 1, "m"], ["b", -0.46, 0.45, 0, 0.05, 0.9, 0.9, "d"], ["b", 0.46, 0.45, 0, 0.05, 0.9, 0.9, "d"], ["b", 0, 0.62, -0.45, 0.9, 0.5, 0.04, "d"]],
  },
  { type: "office-chair", name: "Office Chair", category: "Bedroom", width: 0.55, depth: 0.55, height: 0.95, color: "#2f3338", parts: [["c", 0, 0.03, 0, 0.9, 0.06, 0.9, "k"], ["c", 0, 0.25, 0, 0.1, 0.45, 0.1, "s"], ["b", 0, 0.5, 0, 0.9, 0.1, 0.9, "m"], ["b", 0, 0.78, -0.42, 0.85, 0.45, 0.1, "m"]] },
  // Kitchen
  {
    type: "base-cabinet", name: "Base Cabinet", category: "Kitchen", width: 0.9, depth: 0.6, height: 0.9, color: "#cfcac0",
    parts: [["b", 0, 0.46, 0, 1, 0.92, 1, "m"], ["b", 0, 0.96, 0, 1.02, 0.08, 1.02, "#3a3d42"], ["b", 0, 0.45, 0.505, 0.45, 0.8, 0.01, "d"], ["b", 0.0, 0.5, 0.52, 0.01, 0.2, 0.03, "s"]],
  },
  {
    type: "wall-cabinet", name: "Wall Cabinet", category: "Kitchen", width: 0.9, depth: 0.35, height: 0.7, elevation: 1.4, color: "#cfcac0",
    parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"], ["b", 0, 0.5, 0.505, 0.005, 0.95, 0.01, "d"], ["b", -0.05, 0.3, 0.52, 0.01, 0.2, 0.03, "s"]],
  },
  {
    type: "kitchen-island", name: "Kitchen Island", category: "Kitchen", width: 2.0, depth: 0.95, height: 0.92, color: "#3f5a6e",
    parts: [["b", 0, 0.45, 0, 0.96, 0.9, 0.96, "m"], ["b", 0, 0.96, 0, 1, 0.08, 1, "#e6e3dd"]],
  },
  {
    type: "refrigerator", name: "Refrigerator", category: "Kitchen", width: 0.75, depth: 0.7, height: 1.8, color: "#c7cdd2",
    parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"], ["b", 0, 0.34, 0.505, 0.98, 0.01, 0.01, "k"], ["b", 0.38, 0.55, 0.52, 0.04, 0.2, 0.04, "s"], ["b", 0.38, 0.2, 0.52, 0.04, 0.12, 0.04, "s"]],
  },
  {
    type: "stove", name: "Stove", category: "Kitchen", width: 0.75, depth: 0.62, height: 0.9, color: "#9aa0a6",
    parts: [["b", 0, 0.45, 0, 1, 0.9, 1, "m"], ["b", 0, 0.92, 0, 1, 0.04, 1, "k"], ["c", -0.22, 0.95, -0.2, 0.22, 0.02, 0.22, "#444"], ["c", 0.22, 0.95, -0.2, 0.22, 0.02, 0.22, "#444"], ["c", -0.22, 0.95, 0.2, 0.22, 0.02, 0.22, "#444"], ["c", 0.22, 0.95, 0.2, 0.22, 0.02, 0.22, "#444"], ["b", 0, 0.42, 0.505, 0.8, 0.45, 0.01, "k"]],
  },
  {
    type: "sink", name: "Kitchen Sink", category: "Kitchen", width: 1.2, depth: 0.6, height: 0.9, color: "#cfcac0",
    parts: [["b", 0, 0.46, 0, 1, 0.92, 1, "m"], ["b", 0, 0.96, 0, 1.02, 0.08, 1.02, "#3a3d42"], ["b", -0.15, 0.99, 0, 0.45, 0.04, 0.6, "s"], ["c", 0.25, 1.15, -0.3, 0.04, 0.3, 0.04, "s"]],
  },
  {
    type: "chimney", name: "Chimney Hood", category: "Kitchen", width: 0.75, depth: 0.5, height: 0.9, elevation: 1.6, color: "#8d949a",
    parts: [["b", 0, 0.15, 0, 1, 0.3, 1, "s"], ["b", 0, 0.65, -0.1, 0.35, 0.7, 0.35, "s"]],
  },
  {
    type: "countertop", name: "Countertop", category: "Kitchen", width: 1.8, depth: 0.62, height: 0.04, elevation: 0.9, color: "#3a3d42",
    parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"]],
  },
  // Bathroom
  {
    type: "washbasin", name: "Washbasin", category: "Bathroom", width: 0.6, depth: 0.45, height: 0.85, color: "#f4f5f6",
    parts: [["b", 0, 0.38, -0.1, 0.25, 0.76, 0.3, "m"], ["b", 0, 0.9, 0, 1, 0.16, 1, "m"], ["c", 0.0, 0.98, -0.42, 0.05, 0.25, 0.05, "s"]],
  },
  {
    type: "toilet", name: "Toilet", category: "Bathroom", width: 0.4, depth: 0.7, height: 0.8, color: "#f4f5f6",
    parts: [["b", 0, 0.5, -0.33, 0.95, 1, 0.3, "m"], ["c", 0, 0.28, 0.1, 0.9, 0.55, 0.65, "m"], ["c", 0, 0.58, 0.1, 0.95, 0.04, 0.7, "l"]],
  },
  {
    type: "shower", name: "Shower", category: "Bathroom", width: 0.95, depth: 0.95, height: 2.1, color: "#bfd7e3",
    parts: [["b", 0, 0.02, 0, 1, 0.04, 1, "#e8e9ea"], ["b", 0.5, 0.5, 0, 0.02, 1, 1, "g"], ["b", 0, 0.5, 0.5, 1, 1, 0.02, "g"], ["c", -0.4, 0.8, -0.4, 0.04, 0.4, 0.04, "s"], ["c", -0.4, 0.97, -0.3, 0.2, 0.02, 0.2, "s"]],
  },
  {
    type: "bathtub", name: "Bathtub", category: "Bathroom", width: 0.8, depth: 1.7, height: 0.55, color: "#f4f5f6",
    parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"], ["b", 0, 0.9, 0, 0.84, 0.14, 0.9, "#cfe5ee"], ["c", 0, 0.9, -0.46, 0.05, 0.3, 0.05, "s"]],
  },
  { type: "mirror", name: "Mirror", category: "Bathroom", width: 0.7, depth: 0.04, height: 0.9, elevation: 1.2, color: "#b9d4e0", parts: [["b", 0, 0.5, 0, 1, 1, 1, "#444"], ["b", 0, 0.5, 0.52, 0.92, 0.92, 0.1, "#b9d4e0"]] },
  { type: "storage-cabinet", name: "Storage Cabinet", category: "Bathroom", width: 0.6, depth: 0.35, height: 1.6, color: "#d6d0c4", parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"], ["b", 0, 0.5, 0.505, 0.005, 0.96, 0.01, "d"], ["b", 0.04, 0.5, 0.52, 0.01, 0.12, 0.03, "s"]] },
  // Dining
  {
    type: "dining-table", name: "Dining Table", category: "Dining", width: 1.8, depth: 0.95, height: 0.76, color: "#8b6a47",
    parts: [["b", 0, 0.96, 0, 1, 0.08, 1, "m"], ...legs("d", 0.9, 0.44, 0.05, 0.07)],
  },
  { type: "dining-chair", name: "Dining Chair", category: "Dining", width: 0.45, depth: 0.5, height: 0.9, color: "#a07a52", parts: [["b", 0, 0.5, 0.05, 1, 0.06, 0.9, "m"], ...legs("d", 0.48, 0.42, 0.08, 0.08), ["b", 0, 0.75, -0.46, 1, 0.5, 0.08, "m"]] },
  { type: "sideboard", name: "Sideboard", category: "Dining", width: 1.6, depth: 0.45, height: 0.85, color: "#7d6048", parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"], ["b", -0.25, 0.5, 0.505, 0.005, 0.9, 0.01, "d"], ["b", 0.25, 0.5, 0.505, 0.005, 0.9, 0.01, "d"]] },
  // Decor
  { type: "plant", name: "Potted Plant", category: "Decor", width: 0.45, depth: 0.45, height: 1.2, color: "#4d8a4f", parts: [["c", 0, 0.12, 0, 0.8, 0.24, 0.8, "#b0714f"], ["c", 0, 0.6, 0, 0.9, 0.7, 0.9, "m"]] },
  { type: "rug", name: "Rug", category: "Decor", width: 2.4, depth: 1.6, height: 0.02, color: "#8a7a9a", parts: [["b", 0, 0.5, 0, 1, 1, 1, "m"], ["b", 0, 0.9, 0, 0.9, 0.2, 0.86, "l"]] },
];

export const FURNITURE_BY_TYPE = new Map(FURNITURE.map((f) => [f.type, f]));

export const FURNITURE_CATEGORIES: FurnitureCategory[] = ["Living room", "Bedroom", "Kitchen", "Bathroom", "Dining", "Decor"];

export function getFurnitureDef(type: string): FurnitureDef {
  return FURNITURE_BY_TYPE.get(type) ?? FURNITURE[0];
}

/** Which rooms each type of furniture naturally belongs to (used for suggestions). */
export const ROOM_SUGGESTIONS: Record<string, FurnitureCategory[]> = {
  living: ["Living room", "Decor"],
  bedroom: ["Bedroom", "Decor"],
  master: ["Bedroom", "Decor"],
  kitchen: ["Kitchen", "Dining"],
  dining: ["Dining", "Decor"],
  bathroom: ["Bathroom"],
  toilet: ["Bathroom"],
};
