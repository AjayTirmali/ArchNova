export type MaterialCategory = "wall" | "floor" | "ceiling" | "roof" | "exterior";
export type MaterialPattern = "none" | "wood" | "tile" | "brick" | "stone" | "concrete" | "plaster" | "checker" | "cladding" | "carpet" | "slate" | "metal" | "panel";

export interface MaterialDef {
  id: string;
  name: string;
  categories: MaterialCategory[];
  color: string;
  roughness: number;
  metalness: number;
  pattern: MaterialPattern;
  /** world size in metres covered by one texture tile */
  tileSize: number;
  /** secondary colour used by the procedural pattern */
  accent?: string;
}

const m = (
  id: string,
  name: string,
  categories: MaterialCategory[],
  color: string,
  pattern: MaterialPattern = "none",
  extra: Partial<MaterialDef> = {},
): MaterialDef => ({ id, name, categories, color, roughness: 0.85, metalness: 0, pattern, tileSize: 1, ...extra });

export const MATERIALS: MaterialDef[] = [
  // Paints & wall finishes
  m("paint-white", "Matte White", ["wall", "ceiling", "exterior"], "#f1efe9"),
  m("paint-warm", "Warm Beige", ["wall", "exterior"], "#dccdb4"),
  m("paint-sage", "Sage Green", ["wall", "exterior"], "#9fb39a"),
  m("paint-blue", "Dusty Blue", ["wall", "exterior"], "#8aa4bd"),
  m("paint-navy", "Deep Navy", ["wall"], "#2c3e5a"),
  m("paint-terracotta", "Terracotta", ["wall", "exterior"], "#c0775a"),
  m("paint-grey", "Concrete Grey", ["wall", "exterior"], "#9a9d9f"),
  m("paint-charcoal", "Charcoal", ["wall", "exterior"], "#3b3f45"),
  m("plaster", "Textured Plaster", ["wall", "exterior"], "#e4dccd", "plaster", { tileSize: 1.2, accent: "#cfc5b2" }),
  m("wall-panel-wood", "Wood Wall Panels", ["wall"], "#a67c52", "panel", { tileSize: 1.2, accent: "#7d5a39" }),
  m("brick", "Red Brick", ["wall", "exterior", "roof"], "#a3523a", "brick", { tileSize: 1.0, accent: "#d8cfc2" }),
  m("brick-white", "Whitewashed Brick", ["wall", "exterior"], "#d9d4cb", "brick", { tileSize: 1.0, accent: "#b8b0a3" }),
  m("stone", "Natural Stone", ["wall", "exterior", "floor"], "#a49b8c", "stone", { tileSize: 1.5, accent: "#7b7366" }),
  m("cladding", "Decorative Cladding", ["wall", "exterior"], "#6f7b86", "cladding", { tileSize: 1.0, accent: "#4f5963" }),
  m("wood-cladding", "Timber Cladding", ["wall", "exterior"], "#9b6f45", "wood", { tileSize: 1.0, accent: "#6e4a2b" }),
  m("concrete", "Exposed Concrete", ["wall", "exterior", "floor", "roof", "ceiling"], "#a9aaa8", "concrete", { tileSize: 2, accent: "#8e8f8d" }),
  // Floors
  m("oak", "Oak Parquet", ["floor"], "#c19a6b", "wood", { tileSize: 1.2, accent: "#9c7648", roughness: 0.6 }),
  m("walnut", "Dark Walnut", ["floor"], "#6d4a33", "wood", { tileSize: 1.2, accent: "#4a3022", roughness: 0.55 }),
  m("tile-white", "White Tile", ["floor", "wall"], "#e8e9ea", "tile", { tileSize: 0.6, accent: "#bfc2c5", roughness: 0.35 }),
  m("tile-grey", "Grey Porcelain", ["floor", "wall", "roof"], "#8d9094", "tile", { tileSize: 0.6, accent: "#6b6e72", roughness: 0.4 }),
  m("tile-checker", "Checker Tile", ["floor"], "#f0f0ee", "checker", { tileSize: 0.8, accent: "#24262a", roughness: 0.35 }),
  m("marble", "White Marble", ["floor", "wall"], "#ece9e4", "stone", { tileSize: 1.2, accent: "#b9b4ac", roughness: 0.25 }),
  m("tile-terracotta", "Terracotta Tile", ["floor", "roof", "exterior"], "#b3643f", "tile", { tileSize: 0.5, accent: "#8a4a2d" }),
  m("carpet", "Soft Carpet", ["floor"], "#8c8f9a", "carpet", { tileSize: 1.0, accent: "#7a7d88", roughness: 1 }),
  // Roofs
  m("roof-concrete", "Concrete Slab", ["roof"], "#8f9091", "concrete", { tileSize: 2, accent: "#777879" }),
  m("roof-clay", "Clay Roof Tiles", ["roof"], "#b5532f", "slate", { tileSize: 1.0, accent: "#8e3f22" }),
  m("roof-slate", "Slate", ["roof"], "#46505c", "slate", { tileSize: 1.0, accent: "#343c46" }),
  m("roof-metal", "Standing Seam Metal", ["roof", "exterior"], "#7f8a94", "metal", { tileSize: 1.0, accent: "#5f6a73", metalness: 0.6, roughness: 0.4 }),
  // Ceilings
  m("ceiling-white", "Smooth White", ["ceiling"], "#f7f6f2"),
  m("ceiling-warm", "Warm White", ["ceiling"], "#efe6d6"),
  m("ceiling-wood", "Timber Slats", ["ceiling"], "#b58a5c", "wood", { tileSize: 1.0, accent: "#8b6540" }),
  m("ceiling-grey", "Soft Grey", ["ceiling"], "#d4d6d8"),
];

const BY_ID = new Map(MATERIALS.map((x) => [x.id, x]));

export function getMaterialDef(id: string | undefined): MaterialDef {
  return (id && BY_ID.get(id)) || MATERIALS[0];
}

export function materialsFor(category: MaterialCategory): MaterialDef[] {
  return MATERIALS.filter((x) => x.categories.includes(category));
}

export const RENDER_PROFILES = {
  low: { label: "Low", dpr: 1, shadows: false, shadowMap: 512, texture: 128, lights: 2, antialias: false },
  balanced: { label: "Balanced", dpr: 1.25, shadows: true, shadowMap: 1024, texture: 256, lights: 5, antialias: true },
  high: { label: "High", dpr: 2, shadows: true, shadowMap: 2048, texture: 512, lights: 8, antialias: true },
} as const;

export type RenderProfile = keyof typeof RENDER_PROFILES;
