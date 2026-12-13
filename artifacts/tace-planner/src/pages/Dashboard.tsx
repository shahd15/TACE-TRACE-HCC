import { useState, useMemo } from "react";
import { useGetStats, useListSessions } from "@workspace/api-client-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Link, useLocation } from "wouter";
import { Plus, ArrowRight, FileText } from "lucide-react";
import { format } from "date-fns";

type StatusFilter = "all" | "completed" | "in_progress";

const STATUS_LABELS: Record<string, { label: string; tone: string }> = {
  completed: { label: "Completed", tone: "text-[#15803D]" },
  planned: { label: "Planned", tone: "text-[#1D4ED8]" },
  segmented: { label: "Segmented", tone: "text-[#1D4ED8]" },
  uploaded: { label: "Uploaded", tone: "text-[#64748B]" },
  pending: { label: "Pending", tone: "text-[#64748B]" },
};

export default function Dashboard() {
  const { data: stats, isLoading: statsLoading } = useGetStats();
  const { data: sessions, isLoading: sessionsLoading } = useListSessions();
  const [, setLocation] = useLocation();
  const [filter, setFilter] = useState<StatusFilter>("all");

  const sessionList = useMemo(
    () => (Array.isArray(sessions) ? sessions : []),
    [sessions],
  );

  const filteredSessions = useMemo(() => {
    if (filter === "completed") {
      return sessionList.filter((s) => s.status === "completed");
    }
    if (filter === "in_progress") {
      return sessionList.filter((s) => s.status !== "completed");
    }
    return sessionList;
  }, [sessionList, filter]);

  const totalSessions = typeof stats?.totalSessions === "number" ? stats.totalSessions : 0;
  const completedSessions = typeof stats?.completedSessions === "number" ? stats.completedSessions : 0;
  const avgTumorCoverage = typeof stats?.avgTumorCoverage === "number" ? stats.avgTumorCoverage : 0;
  const avgOffTargetRisk = typeof stats?.avgOffTargetRisk === "number" ? stats.avgOffTargetRisk : 0;

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-8 md:py-10 space-y-8">
      {/* Compact workstation header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-6">
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
          Hepatic Arterial Trajectory Planning
        </h1>

        <div className="flex items-center gap-2.5">
          {sessionList.length > 0 && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/sessions/${sessionList[0].id}`}>
                Open Latest Session
              </Link>
            </Button>
          )}
          <Button size="sm" asChild>
            <Link href="/sessions/new">
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              New Session
            </Link>
          </Button>
        </div>
      </header>

      {/* Hairline 4-column summary strip */}
      <section aria-label="Session summary metrics">
        <div className="rounded-none border border-[#E2E8F0] bg-white overflow-hidden">
          <dl className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]">
            {[
              {
                label: "Sessions",
                value: String(totalSessions),
              },
              {
                label: "Completed Plans",
                value: String(completedSessions),
              },
              {
                label: "Mean Tumor Coverage",
                value: `${(avgTumorCoverage * 100).toFixed(1)}%`,
              },
              {
                label: "Mean Off-Target Risk",
                value: `${(avgOffTargetRisk * 100).toFixed(1)}%`,
              },
            ].map((item) => (
              <div key={item.label} className="px-5 py-4">
                <dt className="text-xs font-medium text-[#64748B]">{item.label}</dt>
                <dd className="mt-1.5 font-mono text-2xl font-semibold tracking-[-0.02em] tabular-nums text-[#111827]">
                  {statsLoading ? <Skeleton className="h-8 w-20" /> : item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Full-width clinical sessions table */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-sm font-semibold text-[#111827]">
              Sessions
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#64748B]">
              {filteredSessions.length}
            </span>
          </div>

          <div
            role="group"
            aria-label="Filter sessions by status"
            className="inline-flex items-center gap-1 rounded-none border border-[#E2E8F0] bg-[#F8F9FA] p-1"
          >
            {[
              { id: "all", label: "All" },
              { id: "completed", label: "Completed" },
              { id: "in_progress", label: "In Progress" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as StatusFilter)}
                className={`px-2.5 py-1 text-xs font-medium rounded-none transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                  filter === tab.id
                    ? "bg-white text-[#111827] border border-[#E2E8F0]"
                    : "text-[#64748B] hover:text-[#111827] border border-transparent"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {sessionsLoading ? (
          <div className="rounded-none border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0]">
            {[1, 2, 3].map((i) => (
              <div key={i} className="p-4 flex items-center justify-between gap-4">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-5 w-24" />
              </div>
            ))}
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="rounded-none border border-[#E2E8F0] bg-white px-6 py-12 text-center space-y-3">
            <FileText
              className="h-7 w-7 text-[#64748B] mx-auto"
              strokeWidth={1.5}
            />
            <h3 className="text-sm font-semibold text-[#111827]">
              No planning sessions
            </h3>
            <div className="pt-1">
              <Button variant="outline" size="sm" asChild>
                <Link href="/sessions/new">New Session</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="rounded-none border border-[#E2E8F0] bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8F9FA] text-xs font-medium text-[#64748B]">
                  <th className="py-2.5 px-4">Patient</th>
                  <th className="py-2.5 px-4">Modality</th>
                  <th className="py-2.5 px-4 text-right">Tumor Size</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Created</th>
                  <th className="py-2.5 px-4 w-10">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {filteredSessions.map((session) => {
                  const statusInfo = STATUS_LABELS[session.status] ?? {
                    label: session.status,
                    tone: "text-[#64748B]",
                  };
                  return (
                    <tr
                      key={session.id}
                      onClick={() => setLocation(`/sessions/${session.id}`)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setLocation(`/sessions/${session.id}`);
                        }
                      }}
                      tabIndex={0}
                      className="group cursor-pointer transition-colors duration-150 hover:bg-[#F8F9FA] focus-visible:outline-none focus-visible:bg-[#EFF6FF]"
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#111827]">
                          {session.patientName || session.patientId}
                        </div>
                        <div className="font-mono text-xs text-[#64748B] tabular-nums">
                          {session.patientId}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B]">
                        {session.scanType || "DICOM"}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#111827]">
                        {session.tumorSize != null
                          ? `${session.tumorSize.toFixed(1)} cm`
                          : "—"}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`text-xs font-medium ${statusInfo.tone}`}>
                          {statusInfo.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#64748B] whitespace-nowrap">
                        {format(new Date(session.createdAt), "MMM d, yyyy · HH:mm")}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <ArrowRight
                          className="h-4 w-4 text-[#64748B] group-hover:text-[#1D4ED8] transition-colors duration-150 inline-block"
                          strokeWidth={1.5}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
