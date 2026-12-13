import type {
  DashboardStats,
  ReportData,
  SegmentationResult,
  Session,
  TacePath,
} from "@workspace/api-zod";
import { simulatePlanning, simulateSegmentation } from "./tace-simulation";

type DemoCase = {
  session: Session;
  segmentation: SegmentationResult;
  paths: TacePath[];
  report: ReportData;
};

const DEMO_CASES: DemoCase[] = [1, 2, 3].map((sequence) => {
  const sessionId = 900_000 + sequence;
  const segmentation = simulateSegmentation(sessionId);
  const planning = simulatePlanning(sessionId);
  const paths: TacePath[] = planning.paths.map((path) => ({
    ...path,
    id: sessionId * 10 + path.rank,
    isSelected: path.rank === 1,
  }));
  const selectedPath = paths.find((path) => path.rank === 1);

  if (!selectedPath) {
    throw new Error("Demo trajectory simulator did not return a recommended path");
  }

  const createdAt = new Date(Date.UTC(2026, 9, 20 - sequence + 1, 12)).toISOString();
  const session: Session = {
    id: sessionId,
    patientId: `DEMO-HCC-${String(sequence).padStart(3, "0")}`,
    patientName: `Synthetic Demo Case ${String(sequence).padStart(2, "0")}`,
    scanType: "synthetic",
    status: "completed",
    tumorSize: segmentation.tumorDiameter,
    selectedPathId: selectedPath.id,
    notes: "Synthetic demo data only. Fabricated values; not a real patient or clinical result.",
    createdAt,
    updatedAt: createdAt,
  };

  const report: ReportData = {
    session,
    segmentation,
    paths,
    comparisonMetrics: {
      aiTumorCoverage: selectedPath.tumorCoverage,
      manualTumorCoverage: 0.71,
      aiOffTargetRisk: selectedPath.offTargetRisk,
      manualOffTargetRisk: 0.032,
      aiPathLength: selectedPath.pathLength,
      manualPathLength: Math.round(selectedPath.pathLength * 1.32 * 10) / 10,
      aiProcedureTimeMin: 9,
      manualProcedureTimeMin: 14,
      aiNonTargetEmbolization: 0.007,
      manualNonTargetEmbolization: 0.032,
      embolizationReductionPct: 78.1,
      procedureTimeReductionPct: 35.7,
    },
  };

  return { session, segmentation, paths, report };
});

export function getDemoSessions(): Session[] {
  return DEMO_CASES.map(({ session }) => session);
}

export function getDemoSession(sessionId: number): Session | undefined {
  return DEMO_CASES.find(({ session }) => session.id === sessionId)?.session;
}

export function getDemoPaths(sessionId: number): TacePath[] | undefined {
  return DEMO_CASES.find(({ session }) => session.id === sessionId)?.paths;
}

export function getDemoReport(sessionId: number): ReportData | undefined {
  return DEMO_CASES.find(({ session }) => session.id === sessionId)?.report;
}

export function getDemoStats(): DashboardStats {
  const selectedPaths = DEMO_CASES
    .map(({ paths }) => paths.find((path) => path.rank === 1))
    .filter((path): path is TacePath => path !== undefined);

  const average = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1);

  return {
    totalSessions: DEMO_CASES.length,
    completedSessions: DEMO_CASES.length,
    avgTumorCoverage: Math.round(average(selectedPaths.map((path) => path.tumorCoverage)) * 1000) / 1000,
    avgOffTargetRisk: Math.round(average(selectedPaths.map((path) => path.offTargetRisk)) * 1000) / 1000,
    recentSessions: getDemoSessions(),
  };
}
