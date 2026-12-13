import { Link, useLocation } from "wouter";
import { Plus } from "lucide-react";
import { useListSessions } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";

export function Navbar() {
  const [location] = useLocation();
  const { data: rawSessions } = useListSessions();
  const sessions = Array.isArray(rawSessions) ? rawSessions : [];

  const latestSession = sessions[0];
  const completedSession = sessions.find((s) => s.status === "completed");

  const navItems = [
    { href: "/", label: "Sessions", active: location === "/" },
    ...(latestSession
      ? [
          {
            href: `/sessions/${latestSession.id}`,
            label: "Viewer",
            active: location.startsWith("/sessions/") && !location.endsWith("/report") && location !== "/sessions/new",
          },
        ]
      : []),
    ...(completedSession
      ? [
          {
            href: `/sessions/${completedSession.id}/report`,
            label: "Report",
            active: location.endsWith("/report"),
          },
        ]
      : []),
  ];

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-[#E2E8F0] bg-white print:hidden">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-6">
        <Link
          href="/"
          className="text-base font-semibold tracking-[-0.02em] text-[#111827] whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded-none"
        >
          TACE-TRACE
        </Link>

        <nav className="hidden md:flex items-center gap-8 text-sm font-medium">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                item.active
                  ? "border-[#1D4ED8] text-[#111827]"
                  : "border-transparent text-[#64748B] hover:text-[#111827] hover:border-[#CBD5E1]"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          <Button asChild size="sm">
            <Link href="/sessions/new" className="whitespace-nowrap shrink-0">
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              New Session
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
