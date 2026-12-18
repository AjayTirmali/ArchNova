import type { HousePlan } from "@/types/house";
import { buildFromTemplate } from "@/features/building-system/templates";
import { toPresentationData } from "@/features/presentation-engine/adapter";
import type { PresentationData } from "./presentation.types";

/**
 * Sample residential house (2 floors, 12 rooms, furnished, stairs, balcony).
 * Generated through the same operations the editor uses, so the presentation runs
 * immediately — without the editor or a database — and exercises every metric type
 * (work triangle, daylight, acoustic, ventilation, airflow, custom).
 */
export const sampleHousePlan: HousePlan = {
  ...buildFromTemplate("family", {
    name: "Sample Family Villa",
    plotWidth: 18,
    plotLength: 22,
    unit: "m",
    floors: 2,
    buildingType: "villa",
    ceilingHeight: 2.8,
  }),
  id: "sample",
};

export const samplePresentationData: PresentationData = toPresentationData(sampleHousePlan);
