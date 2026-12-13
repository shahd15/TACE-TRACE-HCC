import { pgTable, serial, integer, real, text } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const segmentationResultsTable = pgTable("segmentation_results", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull().unique(),
  liverMaskUrl: text("liver_mask_url").notNull(),
  tumorMaskUrl: text("tumor_mask_url").notNull(),
  vesselMaskUrl: text("vessel_mask_url").notNull(),
  tumorVolume: real("tumor_volume").notNull(),
  tumorDiameter: real("tumor_diameter").notNull(),
  feedingVessels: integer("feeding_vessels").notNull(),
  confidence: real("confidence").notNull(),
  modelUsed: text("model_used").notNull(),
  processingTimeMs: integer("processing_time_ms").notNull(),
});

export const insertSegmentationResultSchema = createInsertSchema(segmentationResultsTable).omit({ id: true });
export type InsertSegmentationResult = z.infer<typeof insertSegmentationResultSchema>;
export type SegmentationResult = typeof segmentationResultsTable.$inferSelect;
