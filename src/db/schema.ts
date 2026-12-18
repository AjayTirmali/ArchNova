import { doublePrecision, integer, jsonb, pgTable, text, timestamp, uuid, varchar, index } from "drizzle-orm/pg-core";
import type { HousePlan } from "@/types/house";

/**
 * The canonical HousePlan is stored as JSONB (single source of truth) next to a few denormalised
 * columns used for the dashboard (name, floors, area, thumbnail).
 * HomeCraft is an open workspace (no sign-up / sign-in), so there is no users table.
 */
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 120 }).notNull(),
    data: jsonb("data").$type<HousePlan>().notNull(),
    thumbnail: text("thumbnail"),
    floorCount: integer("floor_count").notNull().default(1),
    totalArea: doublePrecision("total_area").notNull().default(0),
    plotWidth: doublePrecision("plot_width").notNull().default(0),
    plotLength: doublePrecision("plot_length").notNull().default(0),
    unit: varchar("unit", { length: 4 }).notNull().default("m"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("projects_updated_idx").on(t.updatedAt)],
);

export const projectVersions = pgTable(
  "project_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 120 }).notNull().default(""),
    data: jsonb("data").$type<HousePlan>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("project_versions_project_idx").on(t.projectId, t.createdAt)],
);

export type ProjectRow = typeof projects.$inferSelect;
