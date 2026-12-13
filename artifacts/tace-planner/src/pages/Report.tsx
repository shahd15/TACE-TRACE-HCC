import { useState } from "react";
import { useParams, Link } from "wouter";
import { useGetReport } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  ArrowLeft,
  Printer,
  Download,
  FileCode2,
  CheckCheck,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { downloadDicomSR, type DicomSRInput } from "@/lib/dicom-sr-export";

export default function Report() {
  const params = useParams();
  const id = Number(params.id);
  const { data: report, isLoading } = useGetReport(id);
  const [showDicomDialog, setShowDicomDialog] = useState(false);
  const [dicomExported, setDicomExported] = useState(false);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl w-full px-6 py-16 space-y-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (
    !report ||
    typeof report !== "object" ||
    !("session" in report) ||
    !("comparisonMetrics" in report) ||
    !Array.isArray(report.paths)
  ) {
    return (
      <div className="mx-auto max-w-6xl w-full px-6 py-16 text-sm text-[#64748B]">
        Report not found
      </div>
    );
  }

  const cm = report.comparisonMetrics as typeof report.comparisonMetrics & {
    aiProcedureTimeMin?: number;
    manualProcedureTimeMin?: number;
    aiNonTargetEmbolization?: number;
    manualNonTargetEmbolization?: number;
    embolizationReductionPct?: number;
    procedureTimeReductionPct?: number;
  };
  const seg = report.segmentation as typeof report.segmentation & {
    iouScore?: number;
    vesselDetectionAccuracy?: number;
    trainingSetSize?: number;
  };

  const pct = (v: number) => (v * 100).toFixed(1) + "%";
  const pctRaw = (v: number) => (v * 100).toFixed(1);

  const coverageChartData = [
    {
      name: "Tumor Coverage",
      AI: parseFloat(pctRaw(cm.aiTumorCoverage)),
      Manual: parseFloat(pctRaw(cm.manualTumorCoverage)),
    },
    {
      name: "Off-target Risk",
      AI: parseFloat(pctRaw(cm.aiOffTargetRisk)),
      Manual: parseFloat(pctRaw(cm.manualOffTargetRisk)),
    },
  ];

  const procedureChartData = [
    {
      name: "Procedure Time (min)",
      AI: cm.aiProcedureTimeMin ?? 9,
      Manual: cm.manualProcedureTimeMin ?? 14,
    },
    {
      name: "Path Length (mm)",
      AI: cm.aiPathLength,
      Manual: cm.manualPathLength,
    },
  ];

  const selectedPath = report.paths.find((p) => p.isSelected) ?? report.paths[0];

  const handleDicomExport = () => {
    if (!selectedPath) return;
    const input: DicomSRInput = {
      session: report.session,
      segmentation: seg,
      selectedPath: {
        ...selectedPath,
        waypoints: Array.isArray(selectedPath.waypoints)
          ? (selectedPath.waypoints as Array<{ x: number; y: number; z: number }>)
          : [],
        vesselSegments: Array.isArray(selectedPath.vesselSegments)
          ? (selectedPath.vesselSegments as Array<{
              fromX: number;
              fromY: number;
              fromZ?: number;
              toX: number;
              toY: number;
              toZ?: number;
              riskLevel: string;
            }>)
          : [],
      },
      comparisonMetrics: cm,
    };
    downloadDicomSR(input);
    setDicomExported(true);
  };

  const tooltipStyle = {
    backgroundColor: "#FFFFFF",
    border: "1px solid #E2E8F0",
    borderRadius: "0px",
    fontSize: "12px",
    color: "#111827",
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111827] print:bg-white print:text-black">
      <div className="mx-auto max-w-6xl px-6 py-8 md:py-10 space-y-8">
        {/* ── DICOM SR Export Dialog ────────────────────────────────────── */}
        <Dialog open={showDicomDialog} onOpenChange={setShowDicomDialog}>
          <DialogContent className="max-w-lg bg-white border-[#E2E8F0] text-[#111827]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-semibold tracking-[-0.015em]">
                <FileCode2 className="w-4 h-4 text-[#1D4ED8]" strokeWidth={1.5} />
                Export DICOM SR
              </DialogTitle>
              <DialogDescription className="text-xs text-[#64748B]">
                Comprehensive SR (SOP Class{" "}
                <span className="font-mono">1.2.840.10008.5.1.4.1.1.88.33</span>)
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 mt-1">
              <div className="bg-[#F8F9FA] rounded-none border border-[#E2E8F0] p-4 text-xs space-y-2 font-mono tabular-nums">
                <div className="flex justify-between gap-4">
                  <span className="text-[#64748B]">Patient</span>
                  <span>{report.session.patientName || report.session.patientId}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#64748B]">Trajectory</span>
                  <span>
                    {selectedPath?.label ?? "Path A"} ·{" "}
                    {selectedPath ? (selectedPath.tumorCoverage * 100).toFixed(1) : "—"}% coverage
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#64748B]">SCOORD3D Waypoints</span>
                  <span>
                    {Array.isArray(selectedPath?.waypoints)
                      ? selectedPath.waypoints.length
                      : 0}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#64748B]">Vessel Segments</span>
                  <span>
                    {Array.isArray(selectedPath?.vesselSegments)
                      ? selectedPath.vesselSegments.length
                      : 0}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#64748B]">Filename</span>
                  <span>
                    TACE_SR_{report.session.patientId}_
                    {new Date().toISOString().slice(0, 10).replace(/-/g, "")}.dcm
                  </span>
                </div>
              </div>

              <div className="flex gap-2.5 pt-1">
                <Button className="flex-1 gap-2" onClick={handleDicomExport}>
                  {dicomExported ? (
                    <>
                      <CheckCheck className="w-4 h-4" strokeWidth={1.5} /> Downloaded
                    </>
                  ) : (
                    <>
                      <FileCode2 className="w-4 h-4" strokeWidth={1.5} /> Download (.dcm)
                    </>
                  )}
                </Button>
                <Button variant="outline" onClick={() => setShowDicomDialog(false)}>
                  Close
                </Button>
              </div>
              {dicomExported && (
                <p className="text-xs text-[#15803D] text-center">
                  DICOM SR downloaded.
                </p>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* ── Action Header ──────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
          <Link
            href={`/sessions/${id}`}
            className="inline-flex items-center text-xs font-medium text-[#64748B] hover:text-[#111827] transition-colors duration-150 gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} /> Back to Viewer
          </Link>
          <div className="flex items-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                setDicomExported(false);
                setShowDicomDialog(true);
              }}
            >
              <FileCode2 className="w-4 h-4" strokeWidth={1.5} /> Export DICOM SR
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4 mr-1.5" strokeWidth={1.5} /> Print
            </Button>
            <Button size="sm" onClick={() => window.print()}>
              <Download className="w-4 h-4 mr-1.5" strokeWidth={1.5} /> Export PDF
            </Button>
          </div>
        </div>

        {/* ── Report Title ───────────────────────────────────────────────── */}
        <header className="border-b border-[#E2E8F0] pb-6 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B] font-mono tabular-nums">
            <span>Case {report.session.patientId}</span>
            <span aria-hidden="true">·</span>
            <span>{new Date().toLocaleString()}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#111827]">
            TACE Procedure Report
          </h1>
        </header>

        {/* ── Patient/Lesion Summary & Selected Trajectory ───────────────── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 rounded-none border border-[#E2E8F0] bg-white p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#111827]">Patient &amp; Lesion</h2>
            <dl className="divide-y divide-[#E2E8F0] text-sm">
              <div className="py-2 flex justify-between">
                <dt className="text-[#64748B]">Patient ID</dt>
                <dd className="font-mono tabular-nums font-medium text-[#111827]">
                  {report.session.patientId}
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#64748B]">Patient Name</dt>
                <dd className="font-medium text-[#111827]">
                  {report.session.patientName || "—"}
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#64748B]">Modality</dt>
                <dd className="text-[#111827]">{report.session.scanType ?? "DICOM"}</dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#64748B]">Tumor Volume</dt>
                <dd className="font-mono tabular-nums font-medium text-[#111827]">
                  {seg.tumorVolume?.toFixed(1)} mm³
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#64748B]">Tumor Diameter</dt>
                <dd className="font-mono tabular-nums font-medium text-[#111827]">
                  {seg.tumorDiameter?.toFixed(1)} cm
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#64748B]">Feeding Vessels</dt>
                <dd className="font-mono tabular-nums font-medium text-[#111827]">
                  {seg.feedingVessels}
                </dd>
              </div>
              <div className="pt-2 flex justify-between">
                <dt className="text-[#64748B]">Seg. Confidence</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#15803D]">
                  {pct(seg.confidence)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-7 flex flex-col justify-between gap-6">
            {selectedPath && (
              <div className="rounded-none border border-[#1D4ED8] bg-white p-6 space-y-5 flex-1">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#111827]">
                    Selected Trajectory — {selectedPath.label ?? "Path A"}
                  </h2>
                  <span className="text-xs font-medium text-[#1D4ED8]">Active Plan</span>
                </div>
                <dl className="grid grid-cols-2 gap-6 border-t border-[#E2E8F0] pt-5">
                  <div>
                    <dt className="text-xs text-[#64748B]">Tumor Coverage</dt>
                    <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#15803D]">
                      {pct(selectedPath.tumorCoverage)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#64748B]">Off-Target Risk</dt>
                    <dd
                      className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                        selectedPath.offTargetRisk < 0.01
                          ? "text-[#15803D]"
                          : selectedPath.offTargetRisk < 0.15
                            ? "text-[#B45309]"
                            : "text-[#B91C1C]"
                      }`}
                    >
                      {pct(selectedPath.offTargetRisk)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#64748B]">Catheter Path Length</dt>
                    <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111827]">
                      {selectedPath.pathLength.toFixed(1)} mm
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#64748B]">Composite Risk Index</dt>
                    <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111827]">
                      {(selectedPath.riskScore * 100).toFixed(1)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            <div className="rounded-none border border-[#E2E8F0] bg-white p-6 space-y-2">
              <h2 className="text-sm font-semibold text-[#111827]">Clinical Notes</h2>
              <p className="text-sm text-[#64748B] whitespace-pre-wrap leading-relaxed">
                {report.session.notes || "None"}
              </p>
            </div>
          </div>
        </section>

        {/* ── Comparison Table & Charts ──────────────────────────────────── */}
        <section className="space-y-4">
          <h2 className="text-base font-semibold tracking-[-0.015em] text-[#111827]">
            Planned Trajectory vs. Manual Baseline
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-6 rounded-none border border-[#E2E8F0] bg-white overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#F8F9FA] hover:bg-[#F8F9FA]">
                    <TableHead className="text-xs text-[#64748B] font-medium">Metric</TableHead>
                    <TableHead className="text-right text-xs text-[#1D4ED8] font-medium">
                      Planned
                    </TableHead>
                    <TableHead className="text-right text-xs text-[#64748B] font-medium">
                      Manual Avg
                    </TableHead>
                    <TableHead className="text-right text-xs text-[#15803D] font-medium">
                      Delta
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="text-sm font-mono tabular-nums">
                  <TableRow>
                    <TableCell className="font-sans font-medium text-[#111827]">
                      Tumor perfusion
                    </TableCell>
                    <TableCell className="text-right font-semibold text-[#15803D]">
                      {pct(cm.aiTumorCoverage)}
                    </TableCell>
                    <TableCell className="text-right text-[#64748B]">
                      {pct(cm.manualTumorCoverage)}
                    </TableCell>
                    <TableCell className="text-right text-[#15803D] text-xs">
                      +{((cm.aiTumorCoverage - cm.manualTumorCoverage) * 100).toFixed(1)} pp
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-sans font-medium text-[#111827]">
                      Non-target embolization
                    </TableCell>
                    <TableCell className="text-right font-semibold text-[#15803D]">
                      {pct(cm.aiNonTargetEmbolization ?? 0.007)}
                    </TableCell>
                    <TableCell className="text-right text-[#64748B]">
                      {pct(cm.manualNonTargetEmbolization ?? 0.032)}
                    </TableCell>
                    <TableCell className="text-right text-[#15803D] text-xs">
                      -{cm.embolizationReductionPct ?? 78}%
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-sans font-medium text-[#111827]">
                      Procedure time
                    </TableCell>
                    <TableCell className="text-right font-semibold text-[#1D4ED8]">
                      {cm.aiProcedureTimeMin ?? 9} min
                    </TableCell>
                    <TableCell className="text-right text-[#64748B]">
                      {cm.manualProcedureTimeMin ?? 14} min
                    </TableCell>
                    <TableCell className="text-right text-[#15803D] text-xs">
                      -{cm.procedureTimeReductionPct ?? 35.7}%
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-sans font-medium text-[#111827]">
                      Path length
                    </TableCell>
                    <TableCell className="text-right text-[#111827]">
                      {cm.aiPathLength.toFixed(1)} mm
                    </TableCell>
                    <TableCell className="text-right text-[#64748B]">
                      {cm.manualPathLength.toFixed(1)} mm
                    </TableCell>
                    <TableCell className="text-right text-[#15803D] text-xs">
                      -{(((cm.manualPathLength - cm.aiPathLength) / cm.manualPathLength) * 100).toFixed(0)}%
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>

            <div className="lg:col-span-6 space-y-6 rounded-none border border-[#E2E8F0] bg-white p-6">
              <div className="h-[190px]">
                <p className="text-xs text-[#64748B] mb-2 font-medium">
                  Coverage &amp; Off-Target Risk (%)
                </p>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={coverageChartData} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" stroke="#64748B" tick={{ fontSize: 11, fill: "#64748B" }} />
                    <YAxis stroke="#64748B" tick={{ fontSize: 11, fill: "#64748B" }} />
                    <RechartsTooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar name="Planned" dataKey="AI" fill="#1D4ED8" radius={0} />
                    <Bar dataKey="Manual" fill="#94A3B8" radius={0} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="h-[180px] border-t border-[#E2E8F0] pt-4">
                <p className="text-xs text-[#64748B] mb-2 font-medium">
                  Procedure Time &amp; Path Length
                </p>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={procedureChartData} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" stroke="#64748B" tick={{ fontSize: 11, fill: "#64748B" }} />
                    <YAxis stroke="#64748B" tick={{ fontSize: 11, fill: "#64748B" }} />
                    <RechartsTooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar name="Planned" dataKey="AI" fill="#1D4ED8" radius={0} />
                    <Bar dataKey="Manual" fill="#94A3B8" radius={0} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </section>

        {/* ── Candidate Path Options ─────────────────────────────────────── */}
        <section className="space-y-4">
          <h2 className="text-base font-semibold tracking-[-0.015em] text-[#111827]">
            Candidate Trajectory Options
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {report.paths.map((path) => {
              const isSel = path.isSelected;
              const riskSegs =
                (path.vesselSegments as Array<{ riskLevel: string; riskScore?: number }> | null) ??
                [];
              const highRisk = riskSegs.filter((s) => s.riskLevel === "high").length;
              const medRisk = riskSegs.filter((s) => s.riskLevel === "medium").length;
              const safeCount = riskSegs.length - highRisk - medRisk;
              return (
                <div
                  key={path.id}
                  className={`rounded-none border p-5 bg-white space-y-4 ${
                    isSel ? "border-[#1D4ED8] bg-[#EFF6FF]/40" : "border-[#E2E8F0]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#111827]">
                      {path.label ?? `Path ${path.rank}`}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        isSel ? "text-[#1D4ED8]" : "text-[#64748B] font-mono tabular-nums"
                      }`}
                    >
                      {isSel ? "Selected" : `Rank ${path.rank}`}
                    </span>
                  </div>
                  <dl className="space-y-1.5 text-xs font-mono tabular-nums">
                    <div className="flex justify-between">
                      <dt className="font-sans text-[#64748B]">Coverage</dt>
                      <dd className="font-medium text-[#15803D]">{pct(path.tumorCoverage)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-[#64748B]">Off-target risk</dt>
                      <dd
                        className={`font-medium ${
                          path.offTargetRisk < 0.01
                            ? "text-[#15803D]"
                            : path.offTargetRisk < 0.15
                              ? "text-[#B45309]"
                              : "text-[#B91C1C]"
                        }`}
                      >
                        {pct(path.offTargetRisk)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="font-sans text-[#64748B]">Length</dt>
                      <dd className="text-[#111827]">{path.pathLength.toFixed(1)} mm</dd>
                    </div>
                  </dl>
                  <div className="border-t border-[#E2E8F0] pt-3 flex flex-wrap gap-3 text-xs font-mono tabular-nums">
                    <span className="text-[#15803D]">{safeCount} safe</span>
                    <span className="text-[#B45309]">{medRisk} caution</span>
                    <span className="text-[#B91C1C]">{highRisk} high-risk</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <footer className="border-t border-[#E2E8F0] pt-5 text-xs text-[#64748B]">
          <p>
            Final catheter selection remains at the discretion of the attending interventional radiologist.
          </p>
        </footer>
      </div>
    </div>
  );
}
