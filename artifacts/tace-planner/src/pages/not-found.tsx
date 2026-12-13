import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex-1 flex items-center justify-center px-6 py-24 bg-[#FAFAFA]">
      <div className="w-full max-w-md rounded-none border border-[#E2E8F0] bg-white p-8 space-y-4">
        <div className="font-mono text-xs text-[#64748B] tabular-nums">
          404
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
          Session not found
        </h1>
        <div className="pt-2">
          <Button variant="outline" asChild>
            <Link href="/">
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
              Return to Sessions
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
