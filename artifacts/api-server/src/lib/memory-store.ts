import type {
  DashboardStats,
  ReportData,
  SegmentationResult,
  Session,
  TacePath,
} from "@workspace/api-zod";
import { simulatePlanning, simulateSegmentation } from "./tace-simulation";

// MOCKED — in-memory store seeded with synthetic demo cases; data lost on container sleep
const sessionsMap = new Map<number, Session>();
const segmentationsMap = new Map<number, SegmentationResult>();
const pathsMap = new Map<number, TacePath[]>();

let nextSessionId = 1;
let nextPathId = 1;

function seedDemoData() {
  for (const sequence of [1, 2, 3]) {
    const sessionId = 900_000 + sequence;
    const segmentation = simulateSegmentation(sessionId);
    const planning = simulatePlanning(sessionId);
    const paths: TacePath[] = planning.paths.map((p) => ({
      ...p,
      id: sessionId * 10 + p.rank,
      isSelected: p.rank === 1,
    }));
    const selectedPath = paths.find((p) => p.rank === 1);
    const createdAt = new Date(Date.UTC(2026, 9, 20 - sequence + 1, 12)).toISOString();
    const session: Session = {
      id: sessionId,
      patientId: `DEMO-HCC-${String(sequence).padStart(3, "0")}`,
      patientName: `Synthetic Demo Case ${String(sequence).padStart(2, "0")}`,
      scanType: "synthetic",
      status: "completed",
      tumorSize: segmentation.tumorDiameter,
      selectedPathId: selectedPath?.id ?? null,
      notes: "Synthetic demo data only. Fabricated values; not a real patient or clinical result.",
      createdAt,
      updatedAt: createdAt,
    };

    sessionsMap.set(sessionId, session);
    segmentationsMap.set(sessionId, segmentation);
    pathsMap.set(sessionId, paths);
  }
}

seedDemoData();

export function listMemorySessions(): Session[] {
  return Array.from(sessionsMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function createMemorySession(input: {
  patientId: string;
  patientName?: string | null;
  scanType?: string | null;
  notes?: string | null;
}): Session {
  const id = nextSessionId++;
  const now = new Date().toISOString();
  const session: Session = {
    id,
    patientId: input.patientId,
    patientName: input.patientName ?? null,
    scanType: input.scanType ?? null,
    status: "pending",
    tumorSize: null,
    selectedPathId: null,
    notes: input.notes ?? null,
    createdAt: now,
    updatedAt: now,
  };
  sessionsMap.set(id, session);
  return session;
}

export function getMemorySession(id: number): Session | undefined {
  return sessionsMap.get(id);
}

export function deleteMemorySession(id: number): boolean {
  if (!sessionsMap.has(id)) return false;
  sessionsMap.delete(id);
  segmentationsMap.delete(id);
  pathsMap.delete(id);
  return true;
}

export function markMemorySessionUploaded(id: number): Session | undefined {
  const session = sessionsMap.get(id);
  if (!session) return undefined;
  const updated: Session = {
    ...session,
    status: "uploaded",
    updatedAt: new Date().toISOString(),
  };
  sessionsMap.set(id, updated);
  return updated;
}

export function runMemorySegmentation(id: number): SegmentationResult | undefined {
  const session = sessionsMap.get(id);
  if (!session) return undefined;
  const result = simulateSegmentation(id);
  segmentationsMap.set(id, result);
  sessionsMap.set(id, {
    ...session,
    status: "segmented",
    tumorSize: result.tumorDiameter,
    updatedAt: new Date().toISOString(),
  });
  return result;
}

export function runMemoryPlanning(
  id: number,
  entryPointX?: number | null,
  entryPointY?: number | null,
): {
  sessionId: number;
  paths: TacePath[];
  algorithmUsed: string;
  processingTimeMs: number;
} | undefined {
  const session = sessionsMap.get(id);
  if (!session) return undefined;

  const { paths: rawPaths, algorithmUsed, processingTimeMs } = simulatePlanning(
    id,
    entryPointX,
    entryPointY,
  );

  const paths: TacePath[] = rawPaths.map((p) => ({
    ...p,
    id: nextPathId++,
  }));

  pathsMap.set(id, paths);
  sessionsMap.set(id, {
    ...session,
    status: "planned",
    updatedAt: new Date().toISOString(),
  });

  return {
    sessionId: id,
    paths,
    algorithmUsed,
    processingTimeMs,
  };
}

export function getMemoryPaths(id: number): TacePath[] | undefined {
  if (!sessionsMap.has(id)) return undefined;
  return [...(pathsMap.get(id) ?? [])].sort((a, b) => a.rank - b.rank);
}

export function selectMemoryPath(sessionId: number, pathId: number): TacePath | undefined {
  const session = sessionsMap.get(sessionId);
  const paths = pathsMap.get(sessionId);
  if (!session || !paths) return undefined;

  let selected: TacePath | undefined;
  const updatedPaths = paths.map((p) => {
    const isSelected = p.id === pathId;
    const next = { ...p, isSelected };
    if (isSelected) selected = next;
    return next;
  });

  if (!selected) return undefined;

  pathsMap.set(sessionId, updatedPaths);
  sessionsMap.set(sessionId, {
    ...session,
    selectedPathId: pathId,
    status: "completed",
    updatedAt: new Date().toISOString(),
  });

  return selected;
}

export function getMemoryReport(id: number): ReportData | undefined {
  const session = sessionsMap.get(id);
  if (!session) return undefined;

  const segmentation = segmentationsMap.get(id) ?? simulateSegmentation(id);
  const paths = [...(pathsMap.get(id) ?? [])].sort((a, b) => a.rank - b.rank);
  const selectedPath = paths.find((p) => p.isSelected) ?? paths[0];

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

  return {
    session,
    segmentation,
    paths,
    comparisonMetrics: {
      aiTumorCoverage: aiCoverage,
      manualTumorCoverage: manualCoverage,
      aiOffTargetRisk: aiRisk,
      manualOffTargetRisk: manualRisk,
      aiPathLength: aiLength,
      manualPathLength: Math.round(aiLength * 1.32 * 10) / 10,
      aiProcedureTimeMin: aiProcedureTime,
      manualProcedureTimeMin: manualProcedureTime,
      aiNonTargetEmbolization: aiEmbolization,
      manualNonTargetEmbolization: manualRisk,
      embolizationReductionPct: embolizationReduction,
      procedureTimeReductionPct: procedureTimeReduction,
    },
  };
}

export function getMemoryStats(): DashboardStats {
  const sessions = listMemorySessions();
  const completed = sessions.filter((s) => s.status === "completed");

  const selectedPaths = completed
    .map((s) => (pathsMap.get(s.id) ?? []).find((p) => p.isSelected))
    .filter((p): p is TacePath => p !== undefined);

  const avgCoverage =
    selectedPaths.length > 0
      ? selectedPaths.reduce((sum, p) => sum + p.tumorCoverage, 0) / selectedPaths.length
      : 0.91;

  const avgRisk =
    selectedPaths.length > 0
      ? selectedPaths.reduce((sum, p) => sum + p.offTargetRisk, 0) / selectedPaths.length
      : 0.07;

  return {
    totalSessions: sessions.length,
    completedSessions: completed.length,
    avgTumorCoverage: Math.round(avgCoverage * 1000) / 1000,
    avgOffTargetRisk: Math.round(avgRisk * 1000) / 1000,
    recentSessions: sessions.slice(0, 5),
  };
}
