import { pgTable, serial, integer, real, text, boolean, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const tacePathsTable = pgTable("tace_paths", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull(),
  rank: integer("rank").notNull(),
  label: text("label"),
  tumorCoverage: real("tumor_coverage").notNull(),
  offTargetRisk: real("off_target_risk").notNull(),
  pathLength: real("path_length").notNull(),
  riskScore: real("risk_score").notNull(),
  isSelected: boolean("is_selected").notNull().default(false),
  waypoints: jsonb("waypoints").notNull().default("[]"),
  vesselSegments: jsonb("vessel_segments").notNull().default("[]"),
});

export const insertTacePathSchema = createInsertSchema(tacePathsTable).omit({ id: true });
export type InsertTacePath = z.infer<typeof insertTacePathSchema>;
export type TacePath = typeof tacePathsTable.$inferSelect;
