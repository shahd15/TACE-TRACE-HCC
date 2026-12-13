import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc } from "drizzle-orm";
import path from "path";
import fs from "fs";
import multer from "multer";
import {
  db,
  isDatabaseConfigured,
  sessionsTable,
  tacePathsTable,
  segmentationResultsTable,
} from "@workspace/db";
import {
  CreateSessionBody,
  GetSessionParams,
  DeleteSessionParams,
  RunSegmentationParams,
  RunPlanningParams,
  RunPlanningBody,
  GetSessionPathsParams,
  SelectPathParams,
  GetReportParams,
} from "@workspace/api-zod";
import { simulateSegmentation, simulatePlanning } from "../lib/tace-simulation";
import {
  createMemorySession,
  deleteMemorySession,
  getMemoryPaths,
  getMemoryReport,
  getMemorySession,
  getMemoryStats,
  listMemorySessions,
  markMemorySessionUploaded,
  runMemoryPlanning,
  runMemorySegmentation,
  selectMemoryPath,
} from "../lib/memory-store";

const router: IRouter = Router();

const workspaceRoot = process.cwd().endsWith(path.join("artifacts", "api-server"))
  ? path.resolve(process.cwd(), "../..")
  : process.cwd();

const uploadsDir = path.join(
  process.env.VERCEL ? "/tmp" : path.resolve(workspaceRoot, "artifacts/api-server"),
  "uploads",
);
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const upload = multer({ dest: uploadsDir });

function parseId(raw: string | string[]): number {
  const s = Array.isArray(raw) ? raw[0] : raw;
  return parseInt(s, 10);
}

function markMemoryFallback(req: Request, res: Response, operation: string): void {
  req.log.warn({ operation }, "Database unavailable; using in-memory store");
  res.setHeader("X-Demo-Fallback", "true");
}

router.get("/sessions", async (req, res): Promise<void> => {
  if (!isDatabaseConfigured) {
    res.json(listMemorySessions());
    return;
  }
  try {
    const sessions = await db.select().from(sessionsTable).orderBy(desc(sessionsTable.createdAt));
    res.json(sessions);
  } catch {
    markMemoryFallback(req, res, "list-sessions");
    res.json(listMemorySessions());
  }
});

router.post("/sessions", async (req, res): Promise<void> => {
  const parsed = CreateSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (!isDatabaseConfigured) {
    const session = createMemorySession(parsed.data);
    res.status(201).json(session);
    return;
  }
  try {
    const [session] = await db.insert(sessionsTable).values({
      patientId: parsed.data.patientId,
      patientName: parsed.data.patientName ?? null,
      scanType: parsed.data.scanType ?? null,
      notes: parsed.data.notes ?? null,
      status: "pending",
    }).returning();
    res.status(201).json(session);
  } catch {
    markMemoryFallback(req, res, "create-session");
    const session = createMemorySession(parsed.data);
    res.status(201).json(session);
  }
});

router.get("/sessions/:id", async (req, res): Promise<void> => {
  const params = GetSessionParams.safeParse({ id: parseId(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!isDatabaseConfigured) {
    const session = getMemorySession(params.data.id);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(session);
    return;
  }
  try {
    const [session] = await db.select().from(sessionsTable).where(eq(sessionsTable.id, params.data.id));
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(session);
  } catch {
    markMemoryFallback(req, res, "get-session");
    const session = getMemorySession(params.data.id);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(session);
  }
});

router.delete("/sessions/:id", async (req, res): Promise<void> => {
  const params = DeleteSessionParams.safeParse({ id: parseId(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!isDatabaseConfigured) {
    const deleted = deleteMemorySession(params.data.id);
    if (!deleted) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.sendStatus(204);
    return;
  }
  try {
    await db.delete(tacePathsTable).where(eq(tacePathsTable.sessionId, params.data.id));
    await db.delete(segmentationResultsTable).where(eq(segmentationResultsTable.sessionId, params.data.id));
    const [deleted] = await db.delete(sessionsTable).where(eq(sessionsTable.id, params.data.id)).returning();
    if (!deleted) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.sendStatus(204);
  } catch {
    markMemoryFallback(req, res, "delete-session");
    const deleted = deleteMemorySession(params.data.id);
    if (!deleted) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.sendStatus(204);
  }
});

router.post("/sessions/:id/upload", upload.single("file"), async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  try {
    if (!isDatabaseConfigured) {
      const updated = markMemorySessionUploaded(id);
      if (!updated) {
        res.status(404).json({ error: "Session not found" });
        return;
      }
      res.json({ success: true, message: "File uploaded successfully" });
      return;
    }
    try {
      const [session] = await db.select().from(sessionsTable).where(eq(sessionsTable.id, id));
      if (!session) {
        res.status(404).json({ error: "Session not found" });
        return;
      }
      await db.update(sessionsTable).set({ status: "uploaded" }).where(eq(sessionsTable.id, id));
      res.json({ success: true, message: "File uploaded successfully" });
    } catch {
      markMemoryFallback(req, res, "upload-scan");
      const updated = markMemorySessionUploaded(id);
      if (!updated) {
        res.status(404).json({ error: "Session not found" });
        return;
      }
      res.json({ success: true, message: "File uploaded successfully" });
    }
  } finally {
    if (req.file?.path) {
      await fs.promises.unlink(req.file.path).catch(() => undefined);
    }
  }
});

router.post("/sessions/:id/segment", async (req, res): Promise<void> => {
  const params = RunSegmentationParams.safeParse({ id: parseId(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!isDatabaseConfigured) {
    const saved = runMemorySegmentation(params.data.id);
    if (!saved) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(saved);
    return;
  }
  try {
    const [session] = await db.select().from(sessionsTable).where(eq(sessionsTable.id, params.data.id));
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const result = simulateSegmentation(params.data.id);

    await db.delete(segmentationResultsTable).where(eq(segmentationResultsTable.sessionId, params.data.id));
    const [saved] = await db.insert(segmentationResultsTable).values(result).returning();

    await db.update(sessionsTable).set({
      status: "segmented",
      tumorSize: result.tumorDiameter,
    }).where(eq(sessionsTable.id, params.data.id));

    res.json(saved);
  } catch {
    markMemoryFallback(req, res, "run-segmentation");
    const saved = runMemorySegmentation(params.data.id);
    if (!saved) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(saved);
  }
});

router.post("/sessions/:id/plan", async (req, res): Promise<void> => {
  const params = RunPlanningParams.safeParse({ id: parseId(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const bodyParsed = RunPlanningBody.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.error.message });
    return;
  }
  if (!isDatabaseConfigured) {
    const result = runMemoryPlanning(
      params.data.id,
      bodyParsed.data.entryPointX,
      bodyParsed.data.entryPointY,
    );
    if (!result) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(result);
    return;
  }
  try {
    const [session] = await db.select().from(sessionsTable).where(eq(sessionsTable.id, params.data.id));
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const { paths, algorithmUsed, processingTimeMs } = simulatePlanning(
      params.data.id,
      bodyParsed.data.entryPointX,
      bodyParsed.data.entryPointY,
    );

    await db.delete(tacePathsTable).where(eq(tacePathsTable.sessionId, params.data.id));

    const insertedPaths = await db.insert(tacePathsTable).values(
      paths.map((p) => ({
        ...p,
        waypoints: JSON.stringify(p.waypoints),
        vesselSegments: JSON.stringify(p.vesselSegments),
      }))
    ).returning();

    await db.update(sessionsTable).set({ status: "planned" }).where(eq(sessionsTable.id, params.data.id));

    res.json({
      sessionId: params.data.id,
      paths: insertedPaths,
      algorithmUsed,
      processingTimeMs,
    });
  } catch {
    markMemoryFallback(req, res, "run-planning");
    const result = runMemoryPlanning(
      params.data.id,
      bodyParsed.data.entryPointX,
      bodyParsed.data.entryPointY,
    );
    if (!result) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(result);
  }
});

router.get("/sessions/:id/paths", async (req, res): Promise<void> => {
  const params = GetSessionPathsParams.safeParse({ id: parseId(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!isDatabaseConfigured) {
    const paths = getMemoryPaths(params.data.id);
    if (!paths) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(paths);
    return;
  }
  try {
    const [session] = await db.select().from(sessionsTable).where(eq(sessionsTable.id, params.data.id));
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    const paths = await db.select().from(tacePathsTable).where(eq(tacePathsTable.sessionId, params.data.id)).orderBy(tacePathsTable.rank);
    res.json(paths);
  } catch {
    markMemoryFallback(req, res, "get-session-paths");
    const paths = getMemoryPaths(params.data.id);
    if (!paths) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(paths);
  }
});

router.patch("/sessions/:id/paths/:pathId/select", async (req, res): Promise<void> => {
  const params = SelectPathParams.safeParse({
    id: parseId(req.params.id),
    pathId: parseId(req.params.pathId),
  });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  if (!isDatabaseConfigured) {
    const updated = selectMemoryPath(params.data.id, params.data.pathId);
    if (!updated) {
      res.status(404).json({ error: "Path not found" });
      return;
    }
    res.json(updated);
    return;
  }

  try {
    await db.update(tacePathsTable)
      .set({ isSelected: false })
      .where(eq(tacePathsTable.sessionId, params.data.id));

    const [updated] = await db.update(tacePathsTable)
      .set({ isSelected: true })
      .where(eq(tacePathsTable.id, params.data.pathId))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Path not found" });
      return;
    }

    await db.update(sessionsTable).set({
      selectedPathId: params.data.pathId,
      status: "completed",
    }).where(eq(sessionsTable.id, params.data.id));

    res.json(updated);
  } catch {
    markMemoryFallback(req, res, "select-path");
    const updated = selectMemoryPath(params.data.id, params.data.pathId);
    if (!updated) {
      res.status(404).json({ error: "Path not found" });
      return;
    }
    res.json(updated);
  }
});

router.get("/sessions/:id/report", async (req, res): Promise<void> => {
  const params = GetReportParams.safeParse({ id: parseId(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  if (!isDatabaseConfigured) {
    const report = getMemoryReport(params.data.id);
    if (!report) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(report);
    return;
  }

  try {
    const [session] = await db.select().from(sessionsTable).where(eq(sessionsTable.id, params.data.id));
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const [segmentation] = await db.select().from(segmentationResultsTable).where(eq(segmentationResultsTable.sessionId, params.data.id));
    const paths = await db.select().from(tacePathsTable).where(eq(tacePathsTable.sessionId, params.data.id)).orderBy(tacePathsTable.rank);

    const selectedPath = paths.find(p => p.isSelected) ?? paths[0];
    const aiCoverage = selectedPath?.tumorCoverage ?? 0.921;
    const aiRisk = selectedPath?.offTargetRisk ?? 0.007;
    const aiLength = selectedPath?.pathLength ?? 21.4;

    const manualCoverage = 0.71;
    const manualRisk = 0.032;
    const aiEmbolization = 0.007;
    const embolizationReduction = Math.round((1 - aiEmbolization / manualRisk) * 1000) / 10;
    const aiProcedureTime = 9;
    const manualProcedureTime = 14;
    const procedureTimeReduction = Math.round((1 - aiProcedureTime / manualProcedureTime) * 1000) / 10;

    res.json({
      session,
      segmentation: segmentation ?? simulateSegmentation(params.data.id),
      paths,
      comparisonMetrics: {
        aiTumorCoverage: aiCoverage,
        manualTumorCoverage: manualCoverage,
        aiOffTargetRisk: aiRisk,
        manualOffTargetRisk: manualRisk,
        aiPathLength: aiLength,
        manualPathLength: Math.round((aiLength * 1.32) * 10) / 10,
        aiProcedureTimeMin: aiProcedureTime,
        manualProcedureTimeMin: manualProcedureTime,
        aiNonTargetEmbolization: aiEmbolization,
        manualNonTargetEmbolization: manualRisk,
        embolizationReductionPct: embolizationReduction,
        procedureTimeReductionPct: procedureTimeReduction,
      },
    });
  } catch {
    markMemoryFallback(req, res, "get-report");
    const report = getMemoryReport(params.data.id);
    if (!report) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(report);
  }
});

router.get("/stats", async (req, res): Promise<void> => {
  if (!isDatabaseConfigured) {
    res.json(getMemoryStats());
    return;
  }
  try {
    const sessions = await db.select().from(sessionsTable).orderBy(desc(sessionsTable.createdAt));
    const completed = sessions.filter(s => s.status === "completed");

    const paths = completed.length > 0
      ? await db.select().from(tacePathsTable).where(eq(tacePathsTable.isSelected, true))
      : [];

    const avgCoverage = paths.length > 0
      ? paths.reduce((sum, p) => sum + p.tumorCoverage, 0) / paths.length
      : 0.91;

    const avgRisk = paths.length > 0
      ? paths.reduce((sum, p) => sum + p.offTargetRisk, 0) / paths.length
      : 0.07;

    res.json({
      totalSessions: sessions.length,
      completedSessions: completed.length,
      avgTumorCoverage: Math.round(avgCoverage * 1000) / 1000,
      avgOffTargetRisk: Math.round(avgRisk * 1000) / 1000,
      recentSessions: sessions.slice(0, 5),
    });
  } catch {
    markMemoryFallback(req, res, "get-stats");
    res.json(getMemoryStats());
  }
});

export default router;
