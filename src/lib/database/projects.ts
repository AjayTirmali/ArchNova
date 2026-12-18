import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { projects, projectVersions } from "@/db/schema";
import type { HousePlan } from "@/types/house";
import { planToSvg } from "@/lib/geometry/planSvg";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function columnsFor(plan: HousePlan) {
  let thumbnail: string | null = null;
  try {
    thumbnail = planToSvg(plan, { width: 480, labels: false }).svg;
  } catch (e) {
    console.error("[homecraft] thumbnail generation failed", e);
  }
  return {
    name: plan.name,
    data: plan,
    thumbnail,
    floorCount: plan.floors.length,
    totalArea: plan.metadata.totalArea,
    plotWidth: plan.metadata.plotWidth,
    plotLength: plan.metadata.plotLength,
    unit: plan.metadata.measurementUnit,
  };
}

export async function listProjects() {
  return db
    .select({
      id: projects.id,
      name: projects.name,
      thumbnail: projects.thumbnail,
      floorCount: projects.floorCount,
      totalArea: projects.totalArea,
      plotWidth: projects.plotWidth,
      plotLength: projects.plotLength,
      unit: projects.unit,
      createdAt: projects.createdAt,
      updatedAt: projects.updatedAt,
    })
    .from(projects)
    .orderBy(desc(projects.updatedAt));
}

export async function getProject(id: string) {
  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function createProject(plan: HousePlan) {
  const id = crypto.randomUUID();
  const withId: HousePlan = { ...plan, id };
  const [row] = await db.insert(projects).values({ id, ...columnsFor(withId) }).returning();
  await db.insert(projectVersions).values({ projectId: id, label: "Created", data: withId });
  return row;
}

export async function updateProject(id: string, plan: HousePlan, version?: { label: string }) {
  const withId: HousePlan = { ...plan, id };
  const [row] = await db.update(projects).set({ ...columnsFor(withId), updatedAt: new Date() }).where(eq(projects.id, id)).returning();
  if (row && version) await db.insert(projectVersions).values({ projectId: id, label: version.label, data: withId });
  return row ?? null;
}

export async function deleteProject(id: string) {
  const rows = await db.delete(projects).where(eq(projects.id, id)).returning({ id: projects.id });
  return rows.length > 0;
}

export async function duplicateProject(id: string) {
  const src = await getProject(id);
  if (!src) return null;
  const copy: HousePlan = { ...src.data, name: `${src.name} (copy)`.slice(0, 80) };
  return createProject(copy);
}

export async function listVersions(projectId: string) {
  return db
    .select({ id: projectVersions.id, label: projectVersions.label, createdAt: projectVersions.createdAt })
    .from(projectVersions)
    .where(eq(projectVersions.projectId, projectId))
    .orderBy(desc(projectVersions.createdAt))
    .limit(50);
}

export async function getVersion(versionId: string) {
  const rows = await db.select().from(projectVersions).where(eq(projectVersions.id, versionId)).limit(1);
  return rows[0] ?? null;
}
