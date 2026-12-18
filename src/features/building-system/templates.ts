import { produce } from "immer";
import type { Door, FurnitureItem, HousePlan, RoomType, WindowItem } from "@/types/house";
import { createBlankPlan, type NewProjectOptions } from "./factory";
import {
  addColumn,
  addDoorAt,
  addFurniture,
  addRoom,
  addStair,
  addWindowAt,
  finalizePlan,
} from "./operations";
import { rectPolygon } from "@/lib/geometry/polygon";

export interface TemplateDef {
  id: string;
  name: string;
  description: string;
  floors: number;
  minPlot: { w: number; l: number };
  build: (o: NewProjectOptions) => HousePlan;
}

type Draft = HousePlan;

function kit(d: Draft, ox: number, oy: number) {
  const fid = (i: number) => d.floors[i].id;
  return {
    room: (i: number, x: number, y: number, w: number, l: number, type: RoomType, name?: string) =>
      addRoom(d, fid(i), rectPolygon(ox + x, oy + y, w, l), type, name),
    door: (i: number, x: number, y: number, width = 0.9, extra: Partial<Door> = {}) =>
      addDoorAt(d, fid(i), { x: ox + x, y: oy + y }, { width, ...extra }),
    win: (i: number, x: number, y: number, width = 1.2, extra: Partial<WindowItem> = {}) =>
      addWindowAt(d, fid(i), { x: ox + x, y: oy + y }, { width, ...extra }),
    fur: (i: number, type: string, x: number, y: number, rot = 0, extra: Partial<FurnitureItem> = {}) =>
      addFurniture(d, fid(i), type, { x: ox + x, y: oy + y }, { rotation: rot, ...extra }),
  };
}

function family(o: NewProjectOptions): HousePlan {
  const base = createBlankPlan({ ...o, floors: 2, plotWidth: Math.max(o.plotWidth, 18), plotLength: Math.max(o.plotLength, 22) });
  const ox = Math.round((base.metadata.plotWidth - 10) / 2);
  const oy = Math.round(base.metadata.plotLength * 0.22);
  return produce(base, (d) => {
    const k = kit(d, ox, oy);
    // ---- ground floor
    k.room(0, 0, 0, 3, 9.5, "hallway", "Entrance Hall");
    k.room(0, 3, 0, 7, 5, "living", "Living Room");
    k.room(0, 3, 5, 3.5, 4.5, "dining", "Dining Room");
    k.room(0, 6.5, 5, 3.5, 3, "kitchen", "Kitchen");
    k.room(0, 6.5, 8, 3.5, 1.5, "toilet", "Powder Room");
    // ---- first floor
    k.room(1, 0, 0, 3, 9.5, "hallway", "Upper Hall");
    k.room(1, 3, 0, 5, 5, "master", "Master Bedroom");
    k.room(1, 8, 0, 2, 3, "bathroom", "Ensuite");
    k.room(1, 8, 3, 2, 2, "storage", "Walk-in Closet");
    k.room(1, 3, 5, 4, 4.5, "bedroom", "Bedroom 2");
    k.room(1, 7, 5, 3, 4.5, "custom", "Study");
    k.room(1, 3, 9.5, 4, 2, "balcony", "Balcony");
    finalizePlan(d);

    // stair (ground → first)
    addStair(d, d.floors[0].id, { x: ox + 1.5, y: oy + 9 }, { rotation: 180, railing: "metal" });

    // ground doors
    k.door(0, 1.5, 9.5, 1.1, { color: "#5b3a24" });
    k.door(0, 3, 2.5, 1);
    k.door(0, 3, 7.5);
    k.door(0, 4.75, 5, 1.6, { type: "double" });
    k.door(0, 6.5, 6.5);
    k.door(0, 6.5, 8.75, 0.8);
    // ground windows
    k.win(0, 0, 2, 1);
    k.win(0, 0, 7, 1);
    k.win(0, 5, 0, 1.8, { height: 1.4, sill: 0.8 });
    k.win(0, 8.2, 0, 1.4);
    k.win(0, 10, 2.5, 1.6, { type: "casement" });
    k.win(0, 10, 6.8, 1.0);
    k.win(0, 3.9, 9.5, 1.2);
    k.win(0, 8.25, 9.5, 0.6, { sill: 1.4, height: 0.6, type: "fixed" });
    // first-floor doors
    k.door(1, 3, 2.5);
    k.door(1, 3, 7.5);
    k.door(1, 8, 1.5, 0.8);
    k.door(1, 8, 4, 0.8);
    k.door(1, 7.5, 5, 0.9);
    k.door(1, 5, 9.5, 1.6, { type: "sliding", height: 2.2 });
    // first-floor windows
    k.win(1, 0, 2, 1);
    k.win(1, 0, 7, 1);
    k.win(1, 4.3, 0, 1.2);
    k.win(1, 6.7, 0, 1.2);
    k.win(1, 9, 0, 0.6, { sill: 1.4, height: 0.6, type: "fixed" });
    k.win(1, 10, 7.2, 1.2);
    k.win(1, 8.5, 9.5, 1.2);
    k.win(1, 6.4, 9.5, 0.8);

    // ---- furniture: living
    k.fur(0, "tv-unit", 6.5, 0.3);
    k.fur(0, "television", 6.5, 0.28);
    k.fur(0, "rug", 6.5, 2.5);
    k.fur(0, "sofa", 6.5, 4.0, 180);
    k.fur(0, "coffee-table", 6.5, 2.5);
    k.fur(0, "armchair", 4.6, 2.5, 270, { color: "#b8895a" });
    k.fur(0, "bookshelf", 9.8, 3.6, 90);
    k.fur(0, "floor-lamp", 9.3, 4.5);
    k.fur(0, "side-table", 8.3, 4.5);
    k.fur(0, "plant", 3.5, 0.6);
    // dining
    k.fur(0, "dining-table", 4.75, 7.2);
    for (const [cx, cy, r] of [[4.2, 6.45, 0], [5.3, 6.45, 0], [4.2, 7.95, 180], [5.3, 7.95, 180]] as const) k.fur(0, "dining-chair", cx, cy, r);
    k.fur(0, "sideboard", 5.6, 9.2, 180);
    // kitchen
    k.fur(0, "base-cabinet", 7.05, 7.65, 180);
    k.fur(0, "sink", 8.15, 7.65, 180);
    k.fur(0, "stove", 9.2, 7.65, 180);
    k.fur(0, "wall-cabinet", 7.05, 7.82, 180);
    k.fur(0, "chimney", 9.2, 7.75, 180);
    k.fur(0, "refrigerator", 9.55, 5.4, 0);
    k.fur(0, "kitchen-island", 8.25, 6.2, 0);
    // powder room
    k.fur(0, "toilet", 9.7, 8.75, 90);
    k.fur(0, "washbasin", 7.6, 8.3, 0);
    // ---- furniture: first floor
    k.fur(1, "bed-king", 5.5, 1.2, 0);
    k.fur(1, "bedside-table", 4.1, 0.3, 0);
    k.fur(1, "bedside-table", 6.9, 0.3, 0);
    k.fur(1, "wardrobe", 5.5, 4.65, 180);
    k.fur(1, "dressing-table", 7.75, 2.8, 90);
    k.fur(1, "rug", 5.5, 2.9, 0, { width: 2.8, depth: 1.8 });
    k.fur(1, "shower", 9.5, 0.5, 0);
    k.fur(1, "toilet", 9.7, 1.7, 90);
    k.fur(1, "washbasin", 9, 2.7, 180);
    k.fur(1, "mirror", 9, 2.93, 180);
    k.fur(1, "storage-cabinet", 9, 4.8, 180);
    k.fur(1, "bed-double", 4.5, 6.25, 0, { color: "#b9c6b4" });
    k.fur(1, "bedside-table", 5.6, 5.4, 0);
    k.fur(1, "wardrobe", 6.7, 7.4, 90, { width: 1.8 });
    k.fur(1, "plant", 3.5, 9.1);
    k.fur(1, "study-desk", 9.65, 7, 90);
    k.fur(1, "office-chair", 8.9, 7, 270);
    k.fur(1, "bookshelf", 7.2, 8.3, 270);
    k.fur(1, "plant", 3.5, 10.9);
    k.fur(1, "side-table", 6.5, 10.9);
    // structural column at the entrance porch line
    addColumn(d, d.floors[0].id, { x: ox + 0.2, y: oy + 9.7 }, 0.3, "round");

    d.exterior.wallMaterialId = "paint-white";
    d.exterior.roofType = "flat";
    d.exterior.compoundWall.materialId = "brick-white";
    finalizePlan(d);
  });
}

function studio(o: NewProjectOptions): HousePlan {
  const base = createBlankPlan({ ...o, floors: 1, plotWidth: Math.max(o.plotWidth, 14), plotLength: Math.max(o.plotLength, 16) });
  const ox = Math.round((base.metadata.plotWidth - 9) / 2);
  const oy = Math.round(base.metadata.plotLength * 0.25);
  return produce(base, (d) => {
    const k = kit(d, ox, oy);
    k.room(0, 0, 0, 5.5, 4.5, "living", "Living & Dining");
    k.room(0, 5.5, 0, 3.5, 4.5, "kitchen", "Kitchen");
    k.room(0, 0, 4.5, 4.5, 4, "bedroom", "Bedroom");
    k.room(0, 4.5, 4.5, 2.4, 2.6, "bathroom", "Bathroom");
    k.room(0, 6.9, 4.5, 2.1, 4, "balcony", "Balcony");
    finalizePlan(d);
    k.door(0, 3.4, 8.5, 1.0, { color: "#5b3a24" });
    k.door(0, 2.75, 4.5, 0.9);
    k.door(0, 4.5, 5.8, 0.8);
    k.door(0, 5.5, 2, 1.0);
    k.door(0, 7.2, 4.5, 0.9, { type: "sliding" });
    k.win(0, 2.7, 0, 1.8);
    k.win(0, 7.2, 0, 1.4);
    k.win(0, 0, 6.5, 1.2);
    k.win(0, 5.6, 7.1, 0.6, { sill: 1.4, height: 0.6, type: "fixed" });
    k.fur(0, "sofa", 2.75, 3.4, 180);
    k.fur(0, "coffee-table", 2.75, 2.2);
    k.fur(0, "tv-unit", 2.75, 0.3);
    k.fur(0, "dining-table", 4.4, 1.2, 90, { width: 1.4 });
    k.fur(0, "base-cabinet", 8.5, 0.35);
    k.fur(0, "stove", 7.6, 0.35);
    k.fur(0, "refrigerator", 6.0, 0.4);
    k.fur(0, "bed-double", 2.2, 6.4, 0);
    k.fur(0, "wardrobe", 0.4, 7.2, 270, { width: 1.5 });
    k.fur(0, "toilet", 6.5, 5.0, 0);
    k.fur(0, "shower", 5.0, 6.6, 180);
    d.exterior.roofType = "flat";
    finalizePlan(d);
  });
}

function blank(o: NewProjectOptions): HousePlan {
  return produce(createBlankPlan(o), (d) => finalizePlan(d));
}

export const TEMPLATES: TemplateDef[] = [
  { id: "blank", name: "Blank canvas", description: "Empty plot — draw everything yourself.", floors: 1, minPlot: { w: 8, l: 8 }, build: blank },
  { id: "studio", name: "Studio apartment", description: "1 floor · open living, bedroom, bath, balcony.", floors: 1, minPlot: { w: 14, l: 16 }, build: studio },
  { id: "family", name: "Family villa (2 floors)", description: "2 floors · 12 rooms, stairs, balcony, furnished.", floors: 2, minPlot: { w: 18, l: 22 }, build: family },
];

export function buildFromTemplate(id: string, o: NewProjectOptions): HousePlan {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
  return t.build(o);
}
