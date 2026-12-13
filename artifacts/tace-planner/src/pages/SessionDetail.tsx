import { useEffect, useRef, useState, useCallback } from "react";
import { useParams, Link } from "wouter";
import {
  useGetSession,
  getGetSessionQueryKey,
  useGetSessionPaths,
  getGetSessionPathsQueryKey,
  useRunSegmentation,
  useRunPlanning,
  useSelectPath,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  UploadCloud, BrainCircuit, Navigation, ArrowRight, Loader2,
  CheckCircle2, GraduationCap, MousePointer, Target, Award,
  ChevronRight, RotateCcw, Crosshair, Stethoscope,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

// ─── Training mode types ────────────────────────────────────────────────────

interface TrainingFeedback {
  message: string;
  grade: "excellent" | "good" | "acceptable" | "poor";
  points: number;
}

const TRAINING_STEPS = [
  {
    id: 1,
    icon: Stethoscope,
    title: "Anatomy Review",
    instruction:
      "Rotate the 3D view to confirm hepatic parenchyma, arterial supply, and HCC target.",
    action: "Confirm anatomy",
  },
  {
    id: 2,
    icon: Crosshair,
    title: "Entry Point",
    instruction:
      "Click the 2D CT angiogram to mark catheter entry on the common hepatic artery.",
    action: "Confirm entry point",
  },
  {
    id: 3,
    icon: Target,
    title: "Path Selection",
    instruction:
      "Compare tumor coverage, off-target risk, and catheter length to select a trajectory.",
    action: "Confirm selection",
  },
  {
    id: 4,
    icon: Award,
    title: "Summary",
    instruction: "Score summary.",
    action: "Finish",
  },
];

function gradeScore(score: number): { label: string; color: string } {
  if (score >= 90) return { label: "Expert", color: "text-[#15803D]" };
  if (score >= 75) return { label: "Proficient", color: "text-[#1D4ED8]" };
  if (score >= 55) return { label: "Developing", color: "text-[#B45309]" };
  return { label: "Needs Practice", color: "text-[#B91C1C]" };
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function SessionDetail() {
  const params = useParams();
  const id = Number(params.id);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: rawSession, isLoading: sessionLoading } = useGetSession(id);
  const session =
    rawSession && typeof rawSession === "object" && "id" in rawSession
      ? rawSession
      : undefined;
  const { data: rawPaths } = useGetSessionPaths(id, {
    query: {
      enabled: session?.status === "planned" || session?.status === "completed",
      queryKey: getGetSessionPathsQueryKey(id),
    },
  });
  const paths = Array.isArray(rawPaths) ? rawPaths : undefined;

  const runSegmentation = useRunSegmentation();
  const runPlanning = useRunPlanning();
  const selectPath = useSelectPath();

  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  // Training state
  const [trainingMode, setTrainingMode] = useState(false);
  const [trainingStep, setTrainingStep] = useState(1);
  const [trainingScore, setTrainingScore] = useState(0);
  const [feedbacks, setFeedbacks] = useState<TrainingFeedback[]>([]);
  const [entryPoint, setEntryPoint] = useState<{ x: number; y: number } | null>(null);
  const [trainingPathPick, setTrainingPathPick] = useState<number | null>(null);

  // Canvas refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<HTMLCanvasElement>(null);

  // 3D rotation state — refs so event handlers and render loop share the same value
  const rotAngle = useRef(0.3);
  const rotTiltAngle = useRef(0.2);
  const isDragging = useRef(false);
  const lastX = useRef(0);
  const lastY = useRef(0);
  const momentumX = useRef(0);
  const animFrameRef = useRef<number>(0);

  // ── Upload ──────────────────────────────────────────────────────────────
  const handleUpload = (e: React.ChangeEvent<HTMLInputElement> | React.DragEvent) => {
    e.preventDefault();
    setIsUploading(true);
    let prog = 0;
    const interval = setInterval(() => {
      prog += 10;
      setUploadProgress(prog);
      if (prog >= 100) {
        clearInterval(interval);
        setTimeout(() => {
          setIsUploading(false);
          setUploadProgress(0);
          queryClient.setQueryData(getGetSessionQueryKey(id), (old: any) => ({
            ...old,
            status: "uploaded",
          }));
          toast({ title: "Upload complete", description: "CT scan ready for segmentation." });
        }, 500);
      }
    }, 200);
  };

  const handleRunSegmentation = () => {
    runSegmentation.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(id) });
        toast({ title: "Segmentation complete", description: "Liver, tumour, and vessels identified." });
      },
    });
  };

  const handleRunPlanning = () => {
    runPlanning.mutate({ id, data: { algorithm: "astar" } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(id) });
        queryClient.invalidateQueries({ queryKey: getGetSessionPathsQueryKey(id) });
        toast({ title: "Planning complete", description: "Trajectory options generated." });
      },
    });
  };

  const handleSelectPath = (pathId: number) => {
    selectPath.mutate({ id, pathId }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(id) });
        queryClient.invalidateQueries({ queryKey: getGetSessionPathsQueryKey(id) });
      },
    });
  };

  // ── Training helpers ────────────────────────────────────────────────────
  const advanceTraining = useCallback(
    (extraPoints: number, feedback: TrainingFeedback) => {
      setFeedbacks((f) => [...f, feedback]);
      setTrainingScore((s) => Math.min(100, s + extraPoints));
      setTrainingStep((s) => s + 1);
    },
    [],
  );

  const handleTrainingStepAction = () => {
    if (trainingStep === 1) {
      advanceTraining(25, {
        message: "Good — you can identify the hepatic anatomy in 3D.",
        grade: "good",
        points: 25,
      });
    } else if (trainingStep === 2) {
      const ep = entryPoint;
      let pts = 15;
      let grade: TrainingFeedback["grade"] = "acceptable";
      let message = "Entry point recorded.";
      if (ep) {
        const canvas = canvasRef.current;
        if (canvas) {
          const normX = ep.x / canvas.width;
          const normY = ep.y / canvas.height;
          if (normX < 0.45 && normY > 0.45 && normY < 0.65) {
            pts = 30; grade = "excellent";
            message = "Excellent — you targeted the common hepatic artery trunk.";
          } else if (normX < 0.6) {
            pts = 22; grade = "good";
            message = "Good entry point — proximal hepatic artery.";
          } else {
            pts = 12; grade = "poor";
            message = "Entry point is distal. Prefer the hepatic trunk for better reach.";
          }
        }
      } else {
        message = "No entry point set — defaulted to standard position.";
      }
      advanceTraining(pts, { message, grade, points: pts });
    } else if (trainingStep === 3) {
      if (!trainingPathPick) {
        toast({ title: "Select a path first", description: "Click a trajectory option to evaluate it." });
        return;
      }
      const bestPathRank = paths ? Math.min(...paths.map((p) => p.rank)) : 1;
      const pickedPath = paths?.find((p) => p.id === trainingPathPick);
      let pts = 20;
      let grade: TrainingFeedback["grade"] = "good";
      let message = "Path selected.";
      if (pickedPath?.rank === bestPathRank) {
        pts = 35; grade = "excellent";
        message = `Optimal selection — Path ${pickedPath.label} gives the highest coverage at lowest risk.`;
      } else if (pickedPath && pickedPath.rank <= 2) {
        pts = 25; grade = "good";
        message = "Good choice — acceptable coverage, consider comparing with Path A next time.";
      } else {
        pts = 12; grade = "acceptable";
        message = "Path C has higher off-target risk. Path A is preferred in this anatomy.";
      }
      advanceTraining(pts, { message, grade, points: pts });
    } else if (trainingStep === 4) {
      setTrainingMode(false);
      setTrainingStep(1);
      setFeedbacks([]);
      setTrainingScore(0);
      setEntryPoint(null);
      setTrainingPathPick(null);
      toast({ title: "Training session ended", description: "Your results have been recorded." });
    }
  };

  const resetTraining = () => {
    setTrainingStep(1);
    setFeedbacks([]);
    setTrainingScore(0);
    setEntryPoint(null);
    setTrainingPathPick(null);
  };

  // ── 2D CT angiogram canvas ───────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    let time = 0;

    const render = () => {
      time += 0.008;
      const W = canvas.width;
      const H = canvas.height;
      ctx.fillStyle = "#060a10";
      ctx.fillRect(0, 0, W, H);

      const lx = W * 0.5, ly = H * 0.52;

      // Liver
      ctx.beginPath();
      for (let i = 0; i <= Math.PI * 2; i += 0.05) {
        const rx = 180 + Math.cos(i * 2) * 15;
        const ry = 130 + Math.sin(i * 3) * 10;
        const x = lx + Math.cos(i) * rx;
        const y = ly + Math.sin(i) * ry;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(37,99,235,0.12)";
      ctx.fill();
      ctx.strokeStyle = "rgba(59,130,246,0.55)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Liver segment lines
      ctx.strokeStyle = "rgba(59,130,246,0.18)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(lx, ly - 120); ctx.lineTo(lx, ly + 120); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(lx - 150, ly); ctx.lineTo(lx + 150, ly); ctx.stroke();
      ctx.setLineDash([]);

      // Hepatic artery tree
      const artBranches: [number, number, number, number][] = [
        [lx - 160, ly + 20, lx - 30, ly + 5],
        [lx - 30, ly + 5, lx + 30, ly - 25],
        [lx - 30, ly + 5, lx + 20, ly + 35],
        [lx + 30, ly - 25, lx + 90, ly - 35],
        [lx + 30, ly - 25, lx + 75, ly - 5],
        [lx + 20, ly + 35, lx + 80, ly + 50],
      ];
      artBranches.forEach(([x1, y1, x2, y2], i) => {
        ctx.beginPath();
        ctx.strokeStyle = `rgba(234,179,8,${i === 0 ? 0.75 : 0.5})`;
        ctx.lineWidth = i === 0 ? 3 : 2;
        ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        ctx.stroke();
      });

      // Tumour
      const tx = lx + 62, ty2 = ly - 28;
      const tGrd = ctx.createRadialGradient(tx, ty2, 0, tx, ty2, 35);
      tGrd.addColorStop(0, "rgba(239,68,68,0.7)");
      tGrd.addColorStop(0.5, "rgba(239,68,68,0.35)");
      tGrd.addColorStop(1, "rgba(239,68,68,0)");
      ctx.fillStyle = tGrd;
      ctx.beginPath(); ctx.arc(tx, ty2, 35, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(239,68,68,${0.7 + Math.sin(time * 3) * 0.15})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(tx, ty2, 22, 0, Math.PI * 2); ctx.stroke();

      // Entry point marker
      if (entryPoint) {
        const { x: ex, y: ey } = entryPoint;
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = 2;
        const s = 10;
        ctx.beginPath(); ctx.moveTo(ex - s, ey); ctx.lineTo(ex + s, ey); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ex, ey - s); ctx.lineTo(ex, ey + s); ctx.stroke();
        ctx.beginPath(); ctx.arc(ex, ey, 6, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(34,197,94,0.4)"; ctx.fill();
        ctx.strokeStyle = "#22c55e"; ctx.stroke();
        ctx.fillStyle = "#22c55e";
        ctx.font = "11px monospace";
        ctx.fillText("Entry", ex + 10, ey - 8);
      }

      // Labels
      ctx.fillStyle = "rgba(59,130,246,0.6)";
      ctx.font = "10px monospace";
      ctx.fillText("Liver", lx - 160, ly - 90);
      ctx.fillStyle = "rgba(239,68,68,0.7)";
      ctx.fillText("HCC", tx + 26, ty2);
      ctx.fillStyle = "rgba(234,179,8,0.7)";
      ctx.fillText("HA", lx - 150, ly + 10);

      animId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [entryPoint]);

  // Click-to-set entry point on 2D canvas
  const handle2DClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!(trainingMode && trainingStep === 2)) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      setEntryPoint({
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY,
      });
    },
    [trainingMode, trainingStep],
  );

  // ── 3D viewer canvas + drag rotation ────────────────────────────────────
  useEffect(() => {
    const canvas = viewerRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Pointer handlers
    const onDown = (e: PointerEvent) => {
      isDragging.current = true;
      lastX.current = e.clientX;
      lastY.current = e.clientY;
      momentumX.current = 0;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
    };

    const onMove = (e: PointerEvent) => {
      if (!isDragging.current) return;
      const dx = e.clientX - lastX.current;
      const dy = e.clientY - lastY.current;
      momentumX.current = dx;
      rotAngle.current += dx * 0.008;
      rotTiltAngle.current = Math.max(-0.6, Math.min(0.6, rotTiltAngle.current + dy * 0.005));
      lastX.current = e.clientX;
      lastY.current = e.clientY;
    };

    const onUp = () => {
      isDragging.current = false;
      canvas.style.cursor = "grab";
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointerleave", onUp);
    canvas.style.cursor = "grab";

    const render = () => {
      // Apply gentle momentum when not dragging
      if (!isDragging.current) {
        momentumX.current *= 0.92;
        rotAngle.current += momentumX.current * 0.004;
      }

      const angle = rotAngle.current;
      const tilt = rotTiltAngle.current;
      const W = canvas.width;
      const H = canvas.height;
      const cx = W / 2;
      const cy = H / 2;

      ctx.fillStyle = "#080c14";
      ctx.fillRect(0, 0, W, H);

      // Grid
      ctx.strokeStyle = "rgba(255,255,255,0.035)";
      ctx.lineWidth = 1;
      for (let gx = 0; gx < W; gx += 60) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
      }
      for (let gy = 0; gy < H; gy += 60) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
      }

      const project = (x: number, y: number, z: number) => {
        // Yaw (horizontal drag)
        const xYaw = x * Math.cos(angle) - z * Math.sin(angle);
        const zYaw = x * Math.sin(angle) + z * Math.cos(angle);
        // Tilt (vertical drag)
        const yTilt = y * Math.cos(tilt) - zYaw * Math.sin(tilt);
        const zFinal = y * Math.sin(tilt) + zYaw * Math.cos(tilt);
        const fov = 520;
        const sc = fov / (fov + zFinal + 180);
        return { px: cx + xYaw * sc, py: cy + yTilt * sc, sc };
      };

      // Liver wireframe sphere
      const R = 120;
      for (let lat = -90; lat <= 90; lat += 18) {
        const latRad = (lat * Math.PI) / 180;
        const r = R * Math.cos(latRad);
        const yy = R * Math.sin(latRad) * 0.78;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(59,130,246,${lat % 36 === 0 ? 0.42 : 0.14})`;
        ctx.lineWidth = lat % 36 === 0 ? 1.5 : 0.7;
        for (let lon = 0; lon <= 360; lon += 5) {
          const lonRad = (lon * Math.PI) / 180;
          const { px, py } = project(r * Math.cos(lonRad), yy, r * Math.sin(lonRad));
          lon === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      for (let lon = 0; lon < 360; lon += 18) {
        const lonRad = (lon * Math.PI) / 180;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(59,130,246,${lon % 90 === 0 ? 0.42 : 0.14})`;
        ctx.lineWidth = lon % 90 === 0 ? 1.5 : 0.7;
        for (let lat = -90; lat <= 90; lat += 5) {
          const latRad = (lat * Math.PI) / 180;
          const r2 = R * Math.cos(latRad);
          const { px, py } = project(r2 * Math.cos(lonRad), R * Math.sin(latRad) * 0.78, r2 * Math.sin(lonRad));
          lat === -90 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Liver glow
      const lc = project(0, 0, 0);
      const lg = ctx.createRadialGradient(lc.px, lc.py, 0, lc.px, lc.py, 130 * lc.sc);
      lg.addColorStop(0, "rgba(59,130,246,0.07)");
      lg.addColorStop(1, "rgba(59,130,246,0)");
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.arc(lc.px, lc.py, 130 * lc.sc, 0, Math.PI * 2); ctx.fill();

      // ── Risk heatmap on hepatic artery tree ──────────────────────────
      // Each skeleton segment maps 1-to-1 with vesselSegments from the path
      const SKELETON: [[number,number,number],[number,number,number]][] = [
        [[-165, 8, 0],   [-85, 15, 8]],
        [[-85, 15, 8],   [0,   0,  0]],
        [[0,   0,  0],   [42, -22, 22]],
        [[42, -22, 22],  [92, -32, 30]],
        [[0,   0,  0],   [32,  26, -16]],
        [[32,  26, -16], [72,  42, -22]],
        [[42, -22, 22],  [67, -12, 12]],
        [[67, -12, 12],  [92,   8,  2]],
        [[72,  42, -22], [95,  55, -18]],
      ];

      // Get risk segments from the visible/selected path
      const riskSource = (!trainingMode && paths)
        ? (paths.find(p => p.isSelected || session?.selectedPathId === p.id) ?? paths[0])
        : (trainingMode && trainingPathPick && paths)
          ? paths.find(p => p.id === trainingPathPick)
          : paths?.[0];

      const riskSegs: Array<{ riskLevel: string }> =
        Array.isArray(riskSource?.vesselSegments)
          ? (riskSource!.vesselSegments as Array<{ riskLevel: string }>)
          : [];

      const riskColor = (level: string, alpha = 1) => {
        if (level === "high")   return `rgba(239,68,68,${alpha})`;
        if (level === "medium") return `rgba(245,158,11,${alpha})`;
        return `rgba(34,197,94,${alpha})`;           // low / default
      };

      SKELETON.forEach(([[fx, fy, fz], [tx, ty, tz]], si) => {
        const seg = riskSegs[si];
        const level = seg?.riskLevel ?? "low";
        const isMain = si <= 1; // common hepatic artery trunk = always prominent

        // Glow pass for high/medium risk segments
        if (level !== "low") {
          ctx.beginPath();
          ctx.strokeStyle = riskColor(level, 0.18);
          ctx.lineWidth = isMain ? 14 : 10;
          const { px: fpx, py: fpy } = project(fx, fy, fz);
          const { px: tpx, py: tpy } = project(tx, ty, tz);
          ctx.moveTo(fpx, fpy); ctx.lineTo(tpx, tpy); ctx.stroke();
        }

        // Main segment line
        ctx.beginPath();
        ctx.strokeStyle = riskSegs.length > 0
          ? riskColor(level, isMain ? 0.92 : 0.75)
          : `rgba(234,179,8,${isMain ? 0.8 : 0.55})`;
        ctx.lineWidth = isMain ? 3 : si <= 3 ? 2.2 : 1.6;
        const { px: fpx2, py: fpy2 } = project(fx, fy, fz);
        const { px: tpx2, py: tpy2 } = project(tx, ty, tz);
        ctx.moveTo(fpx2, fpy2); ctx.lineTo(tpx2, tpy2); ctx.stroke();

        // Junction dot at to-point for branching segments
        if (si >= 2) {
          const { px, py, sc } = project(tx, ty, tz);
          ctx.fillStyle = riskSegs.length > 0
            ? riskColor(level, 0.8)
            : "rgba(234,179,8,0.6)";
          ctx.beginPath(); ctx.arc(px, py, 3.5 * sc, 0, Math.PI * 2); ctx.fill();
        }
      });

      // Tumour
      const { px: tx, py: ty, sc: tsc } = project(62, -26, 26);
      const tg = ctx.createRadialGradient(tx, ty, 0, tx, ty, 30 * tsc);
      tg.addColorStop(0, "rgba(239,68,68,0.95)");
      tg.addColorStop(0.55, "rgba(239,68,68,0.45)");
      tg.addColorStop(1, "rgba(239,68,68,0)");
      ctx.fillStyle = tg;
      ctx.beginPath(); ctx.arc(tx, ty, 30 * tsc, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(239,68,68,0.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(tx, ty, 22 * tsc, 0, Math.PI * 2); ctx.stroke();

      // Entry point in 3D (roughly map 2D click to artery entry)
      if (entryPoint && trainingMode) {
        const { px: epx, py: epy, sc: epsc } = project(-140, 10, 0);
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = 2;
        const s = 8 * epsc;
        ctx.beginPath(); ctx.moveTo(epx - s, epy); ctx.lineTo(epx + s, epy); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(epx, epy - s); ctx.lineTo(epx, epy + s); ctx.stroke();
        ctx.beginPath(); ctx.arc(epx, epy, 5 * epsc, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(34,197,94,0.4)"; ctx.fill();
      }

      // Planned paths
      const activePaths = trainingMode && trainingStep >= 3 && paths
        ? paths
        : (!trainingMode && paths ? paths : []);

      activePaths.forEach((path) => {
        const isSel = trainingMode
          ? path.id === trainingPathPick
          : (path.isSelected || session?.selectedPathId === path.id);
        const rawWps: Array<{ x: number; y: number; z: number }> =
          Array.isArray(path.waypoints) && path.waypoints.length > 0
            ? (path.waypoints as Array<{ x: number; y: number; z: number }>)
            : [];
        const wps = rawWps.map((wp) => ({
          x: (wp.x - 0.5) * 280,
          y: (0.5 - wp.y) * 200,
          z: (wp.z - 0.5) * 200,
        }));
        if (wps.length < 2) return;

        const pathColors = ["#22c55e", "#3b82f6", "#f59e0b"];
        const col = isSel ? pathColors[path.rank - 1] ?? "#22c55e" : "rgba(148,163,184,0.28)";

        if (isSel) {
          ctx.beginPath();
          ctx.strokeStyle = col.replace(")", ",0.18)").replace("rgb", "rgba");
          ctx.lineWidth = 12;
          wps.forEach(({ x, y, z }, i) => {
            const { px, py } = project(x, y, z);
            i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          });
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.strokeStyle = col;
        ctx.lineWidth = isSel ? 3 : 1.5;
        wps.forEach(({ x, y, z }, i) => {
          const { px, py } = project(x, y, z);
          i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
        });
        ctx.stroke();

        wps.forEach(({ x, y, z }, i) => {
          const { px, py, sc } = project(x, y, z);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(px, py, Math.max((i === 0 || i === wps.length - 1 ? 5 : 3) * sc, 2), 0, Math.PI * 2);
          ctx.fill();
        });

        // Path label
        if (isSel || trainingMode) {
          const mid = wps[Math.floor(wps.length / 2)];
          const { px: mx, py: my } = project(mid.x, mid.y, mid.z);
          ctx.fillStyle = col;
          ctx.font = "bold 11px monospace";
          ctx.fillText(path.label ?? `P${path.rank}`, mx + 6, my - 4);
        }
      });

      // Drag hint overlay
      if (!isDragging.current && Math.abs(momentumX.current) < 0.1) {
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.font = "11px monospace";
        ctx.fillText("Drag to rotate", W / 2 - 44, H - 18);
      }

      // Axis indicator
      const axX = 55, axY = H - 55;
      [
        { v: [40, 0, 0] as [number,number,number], color: "#ef4444", label: "X" },
        { v: [0, -40, 0] as [number,number,number], color: "#22c55e", label: "Y" },
        { v: [0, 0, 40] as [number,number,number], color: "#3b82f6", label: "Z" },
      ].forEach(({ v, color, label }) => {
        const { px: ex, py: ey } = project(v[0], v[1], v[2]);
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.moveTo(axX, axY);
        ctx.lineTo(axX + (ex - cx) * 0.5, axY + (ey - cy) * 0.5);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.font = "10px monospace";
        ctx.fillText(label, axX + (ex - cx) * 0.55, axY + (ey - cy) * 0.55 + 4);
      });

      animFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onUp);
    };
  }, [paths, session?.selectedPathId, trainingMode, trainingStep, trainingPathPick, entryPoint]);

  // ── Render ────────────────────────────────────────────────────────────────
  if (sessionLoading) {
    return (
      <div className="p-8 max-w-7xl mx-auto w-full">
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!session) {
    return (
      <div className="p-8 max-w-7xl mx-auto w-full text-sm text-[#64748B]">
        Session not found
      </div>
    );
  }

  const currentStep =
    session.status === "pending" ? 1 :
    session.status === "uploaded" ? 2 :
    session.status === "segmented" ? 3 : 4;

  const show3D = currentStep >= 4;

  const feedbackGradeLabel: Record<TrainingFeedback["grade"], { label: string; tone: string }> = {
    excellent: { label: "Optimal", tone: "text-[#15803D]" },
    good: { label: "Proficient", tone: "text-[#1D4ED8]" },
    acceptable: { label: "Acceptable", tone: "text-[#B45309]" },
    poor: { label: "Review", tone: "text-[#B91C1C]" },
  };

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-64px)] w-full overflow-hidden bg-[#FAFAFA]">
      {/* ─── Sidebar ─────────────────────────────────────────────────────── */}
      <aside className="w-full lg:w-[380px] flex-shrink-0 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] flex flex-col bg-white">
        {/* Header */}
        <div className="p-5 border-b border-[#E2E8F0] space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono tabular-nums text-[#111827] font-medium truncate">
                {session.patientId}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{session.status}</span>
            </div>
            {trainingMode && (
              <span className="font-medium text-[#1D4ED8] whitespace-nowrap shrink-0">
                Training active
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-semibold text-base tracking-[-0.015em] text-[#111827] truncate">
                {session.patientName || session.patientId}
              </h1>
              <p className="text-xs text-[#64748B]">
                Modality: {session.scanType ?? "DICOM"}
              </p>
            </div>
            <Button
              size="sm"
              variant={trainingMode ? "destructive" : "outline"}
              className="h-8 gap-1.5 shrink-0"
              onClick={() => {
                if (trainingMode) {
                  setTrainingMode(false);
                  resetTraining();
                } else {
                  setTrainingMode(true);
                }
              }}
            >
              <GraduationCap className="w-3.5 h-3.5" strokeWidth={1.5} />
              {trainingMode ? "Exit Training" : "Train"}
            </Button>
          </div>
        </div>

        <ScrollArea className="flex-1 p-5">
          {trainingMode ? (
            /* ─── Training panel ─────────────────────────────────────── */
            <div className="space-y-4">
              <div className="space-y-2 pb-2 border-b border-[#E2E8F0]">
                <div className="flex justify-between text-xs text-[#64748B] font-mono tabular-nums">
                  <span>Step {Math.min(trainingStep, 4)} / 4</span>
                  <span className="font-medium text-[#111827]">{trainingScore} pts</span>
                </div>
                <Progress value={(Math.min(trainingStep - 1, 4) / 4) * 100} className="h-1.5" />
              </div>

              {TRAINING_STEPS.map((step) => {
                const isActive = step.id === trainingStep;
                const isDone = step.id < trainingStep;
                const Icon = step.icon;
                return (
                  <div
                    key={step.id}
                    className={`rounded-none border p-4 transition-colors duration-150 ${
                      isActive
                        ? "border-[#1D4ED8] bg-[#F8FAFC]"
                        : isDone
                          ? "border-[#E2E8F0] bg-white opacity-70"
                          : "border-[#E2E8F0] bg-white opacity-45"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 mb-1.5">
                      <div
                        className={`p-1 rounded-none border ${
                          isActive
                            ? "border-[#1D4ED8]/30 bg-[#EFF6FF] text-[#1D4ED8]"
                            : isDone
                              ? "border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]"
                              : "border-[#E2E8F0] bg-[#F8F9FA] text-[#64748B]"
                        }`}
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                        ) : (
                          <Icon className="w-3.5 h-3.5" strokeWidth={1.5} />
                        )}
                      </div>
                      <span
                        className={`text-sm font-medium ${
                          isActive ? "text-[#111827]" : "text-[#64748B]"
                        }`}
                      >
                        {step.title}
                      </span>
                    </div>

                    {isActive && (
                      <div className="space-y-3 mt-2.5">
                        <p className="text-xs text-[#64748B] leading-relaxed">
                          {step.instruction}
                        </p>

                        {step.id === 2 && entryPoint && (
                          <div className="text-xs text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-none p-2.5">
                            Entry point marked. Click angiogram to reposition.
                          </div>
                        )}
                        {step.id === 2 && !entryPoint && (
                          <div className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded-none p-2.5 flex gap-1.5">
                            <MousePointer className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" strokeWidth={1.5} />
                            Click CT angiogram to mark entry point.
                          </div>
                        )}

                        {step.id === 3 && paths && (
                          <div className="space-y-2">
                            {paths.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                data-testid={`training-path-${p.id}`}
                                onClick={() => setTrainingPathPick(p.id)}
                                className={`w-full text-left p-2.5 rounded-none border text-xs transition-colors duration-150 cursor-pointer ${
                                  trainingPathPick === p.id
                                    ? "border-[#1D4ED8] bg-[#EFF6FF]"
                                    : "border-[#E2E8F0] bg-white hover:border-[#94A3B8]"
                                }`}
                              >
                                <div className="flex justify-between font-medium text-[#111827] mb-1">
                                  <span>{p.label ?? `Path ${p.rank}`}</span>
                                  {trainingPathPick === p.id && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#1D4ED8]" strokeWidth={1.5} />
                                  )}
                                </div>
                                <div className="flex gap-4 font-mono tabular-nums text-[#64748B]">
                                  <span>
                                    Coverage{" "}
                                    <span className="text-[#15803D] font-medium">
                                      {(p.tumorCoverage * 100).toFixed(1)}%
                                    </span>
                                  </span>
                                  <span>
                                    Risk{" "}
                                    <span
                                      className={`font-medium ${
                                        p.offTargetRisk > 0.15 ? "text-[#B91C1C]" : "text-[#15803D]"
                                      }`}
                                    >
                                      {(p.offTargetRisk * 100).toFixed(1)}%
                                    </span>
                                  </span>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}

                        {step.id === 4 && (
                          <div className="space-y-3">
                            <div className="rounded-none border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0]">
                              {feedbacks.map((fb, i) => {
                                const info = feedbackGradeLabel[fb.grade];
                                return (
                                  <div key={i} className="p-2.5 text-xs space-y-0.5">
                                    <div className={`font-medium ${info.tone}`}>{info.label}</div>
                                    <div className="text-[#64748B]">{fb.message}</div>
                                  </div>
                                );
                              })}
                            </div>
                            <div className="text-center py-3 border border-[#E2E8F0] rounded-none bg-white">
                              <div className="font-mono text-3xl font-semibold tabular-nums text-[#111827]">
                                {trainingScore}
                              </div>
                              <div className="text-xs font-mono tabular-nums text-[#64748B]">
                                / 90 pts
                              </div>
                              <div className={`text-sm font-semibold mt-1 ${gradeScore(trainingScore).color}`}>
                                {gradeScore(trainingScore).label}
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full gap-1.5"
                              onClick={resetTraining}
                            >
                              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} /> Retrain
                            </Button>
                          </div>
                        )}

                        {step.id < 4 && (
                          <Button
                            size="sm"
                            className="w-full gap-1.5"
                            onClick={handleTrainingStepAction}
                          >
                            {step.action} <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </Button>
                        )}
                        {step.id === 4 && (
                          <Button
                            size="sm"
                            className="w-full gap-1.5"
                            onClick={handleTrainingStepAction}
                          >
                            Finish session <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* ─── Normal planning workflow ─────────────────────────────── */
            <div className="space-y-6">
              {/* Step 1 */}
              <div className={`space-y-3 ${currentStep < 1 ? "opacity-50" : ""}`}>
                <div className="flex items-center gap-2.5 font-medium text-sm text-[#111827]">
                  <div
                    className={`flex items-center justify-center w-6 h-6 rounded-none text-xs font-mono tabular-nums flex-shrink-0 border ${
                      currentStep > 1
                        ? "bg-[#1D4ED8] border-[#1D4ED8] text-white"
                        : "bg-[#F8F9FA] border-[#E2E8F0] text-[#111827]"
                    }`}
                  >
                    {currentStep > 1 ? <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} /> : "1"}
                  </div>
                  Imaging Acquisition
                </div>
                {currentStep === 1 && (
                  <div className="rounded-none border border-dashed border-[#CBD5E1] hover:border-[#1D4ED8] bg-[#FAFAFA] transition-colors duration-150">
                    <div className="p-5 text-center">
                      <input type="file" id="file" className="hidden" onChange={handleUpload} />
                      <label htmlFor="file" className="cursor-pointer flex flex-col items-center gap-1.5">
                        <UploadCloud className="w-6 h-6 text-[#64748B]" strokeWidth={1.5} />
                        <span className="text-sm font-medium text-[#111827]">
                          Upload DICOM / NIfTI
                        </span>
                      </label>
                      {isUploading && (
                        <div className="mt-4 space-y-1.5">
                          <Progress value={uploadProgress} />
                          <p className="text-xs font-mono tabular-nums text-[#64748B]">
                            {uploadProgress}%
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2 */}
              <div className={`space-y-3 ${currentStep < 2 ? "opacity-45 pointer-events-none" : ""}`}>
                <div className="flex items-center gap-2.5 font-medium text-sm text-[#111827]">
                  <div
                    className={`flex items-center justify-center w-6 h-6 rounded-none text-xs font-mono tabular-nums flex-shrink-0 border ${
                      currentStep > 2
                        ? "bg-[#1D4ED8] border-[#1D4ED8] text-white"
                        : currentStep === 2
                          ? "bg-[#111827] border-[#111827] text-white"
                          : "bg-[#F8F9FA] border-[#E2E8F0] text-[#64748B]"
                    }`}
                  >
                    {currentStep > 2 ? <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} /> : "2"}
                  </div>
                  Segmentation
                </div>
                {currentStep === 2 && (
                  <Button
                    className="w-full"
                    onClick={handleRunSegmentation}
                    disabled={runSegmentation.isPending}
                    data-testid="button-run-segmentation"
                  >
                    {runSegmentation.isPending ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <BrainCircuit className="w-4 h-4 mr-2" strokeWidth={1.5} />
                    )}
                    Run Segmentation
                  </Button>
                )}
              </div>

              {/* Step 3 */}
              <div className={`space-y-3 ${currentStep < 3 ? "opacity-45 pointer-events-none" : ""}`}>
                <div className="flex items-center gap-2.5 font-medium text-sm text-[#111827]">
                  <div
                    className={`flex items-center justify-center w-6 h-6 rounded-none text-xs font-mono tabular-nums flex-shrink-0 border ${
                      currentStep > 3
                        ? "bg-[#1D4ED8] border-[#1D4ED8] text-white"
                        : currentStep === 3
                          ? "bg-[#111827] border-[#111827] text-white"
                          : "bg-[#F8F9FA] border-[#E2E8F0] text-[#64748B]"
                    }`}
                  >
                    {currentStep > 3 ? <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} /> : "3"}
                  </div>
                  Trajectory Planning
                </div>
                {currentStep === 3 && (
                  <Button
                    className="w-full"
                    onClick={handleRunPlanning}
                    disabled={runPlanning.isPending}
                    data-testid="button-run-planning"
                  >
                    {runPlanning.isPending ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <Navigation className="w-4 h-4 mr-2" strokeWidth={1.5} />
                    )}
                    Generate Paths
                  </Button>
                )}
              </div>

              {/* Path list */}
              {currentStep >= 4 && paths && (
                <div className="space-y-3 pt-2 border-t border-[#E2E8F0]">
                  <h2 className="text-xs font-medium text-[#64748B]">
                    Trajectories
                  </h2>
                  <div className="space-y-2.5">
                    {paths.map((path) => {
                      const isSel = path.isSelected || session.selectedPathId === path.id;
                      return (
                        <button
                          key={path.id}
                          type="button"
                          data-testid={`card-path-${path.id}`}
                          className={`w-full text-left rounded-none border p-3.5 transition-colors duration-150 cursor-pointer ${
                            isSel
                              ? "border-[#1D4ED8] bg-[#EFF6FF]/60"
                              : "border-[#E2E8F0] bg-white hover:border-[#94A3B8]"
                          }`}
                          onClick={() => handleSelectPath(path.id)}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-semibold text-sm text-[#111827]">
                              {path.label ?? `Path ${path.rank}`}
                            </span>
                            {isSel ? (
                              <span className="text-xs font-medium text-[#1D4ED8]">
                                Selected
                              </span>
                            ) : (
                              <span className="text-xs font-mono tabular-nums text-[#64748B]">
                                Rank {path.rank}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div>
                              <div className="text-[#64748B]">Coverage</div>
                              <div className="font-mono tabular-nums text-[#15803D] font-medium mt-0.5">
                                {(path.tumorCoverage * 100).toFixed(1)}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[#64748B]">Off-target</div>
                              <div
                                className={`font-mono tabular-nums font-medium mt-0.5 ${
                                  path.offTargetRisk > 0.15 ? "text-[#B91C1C]" : "text-[#15803D]"
                                }`}
                              >
                                {(path.offTargetRisk * 100).toFixed(1)}%
                              </div>
                            </div>
                            <div>
                              <div className="text-[#64748B]">Length</div>
                              <div className="font-mono tabular-nums text-[#111827] font-medium mt-0.5">
                                {path.pathLength.toFixed(0)} mm
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {(session.selectedPathId || paths.some((p) => p.isSelected)) && (
                    <Button className="w-full" asChild data-testid="button-generate-report">
                      <Link href={`/sessions/${id}/report`}>
                        Procedure Report <ArrowRight className="ml-2 w-4 h-4" strokeWidth={1.5} />
                      </Link>
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </ScrollArea>
      </aside>

      {/* ─── Main viewport ───────────────────────────────────────────────── */}
      <div className="flex-1 bg-[#080C14] relative flex flex-col overflow-hidden">
        {/* Top HUD tags */}
        <div className="absolute top-4 left-4 z-10 flex gap-2 flex-wrap">
          {!show3D && (
            <>
              <span className="rounded-none border border-white/15 bg-[#0F172A]/95 px-2.5 py-1 text-xs font-medium text-white">
                CT Angiogram — Axial
              </span>
              {currentStep <= 2 && (
                <span className="rounded-none border border-amber-500/40 bg-[#0F172A]/95 px-2.5 py-1 text-xs font-medium text-amber-300">
                  Awaiting Segmentation
                </span>
              )}
              {currentStep === 3 && (
                <span className="rounded-none border border-emerald-500/40 bg-[#0F172A]/95 px-2.5 py-1 text-xs font-medium text-emerald-300">
                  Segmented
                </span>
              )}
              {trainingMode && trainingStep === 2 && (
                <span className="rounded-none border border-blue-400/50 bg-[#0F172A]/95 px-2.5 py-1 text-xs font-medium text-blue-300">
                  Mark entry point
                </span>
              )}
            </>
          )}
          {show3D && (
            <>
              <span className="rounded-none border border-white/15 bg-[#0F172A]/95 px-2.5 py-1 text-xs font-medium text-white">
                3D Trajectory
              </span>
              {trainingMode && (
                <span className="rounded-none border border-blue-400/50 bg-[#0F172A]/95 px-2.5 py-1 text-xs font-medium text-blue-300 font-mono tabular-nums">
                  Training · Step {trainingStep}
                </span>
              )}
            </>
          )}
        </div>

        {/* Legend */}
        {show3D && (
          <div className="absolute bottom-4 right-4 z-10 flex flex-col gap-2 bg-[#0F172A]/95 px-3.5 py-3 rounded-none border border-white/15 text-xs text-slate-200 min-w-[180px]">
            <div className="text-slate-400 font-medium text-[11px] pb-0.5">Anatomy</div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-none border border-blue-400 bg-blue-500/20 flex-shrink-0" />
              <span>Liver</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-none bg-red-500 flex-shrink-0" />
              <span>HCC target</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-none bg-green-500 flex-shrink-0" />
              <span>Selected path</span>
            </div>
            <div className="border-t border-white/10 my-0.5" />
            <div className="text-slate-400 font-medium text-[11px] pb-0.5">Vessel Risk</div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-none bg-green-500 flex-shrink-0" />
              <span>Low risk</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-none bg-amber-500 flex-shrink-0" />
              <span>Moderate risk</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-none bg-red-500 flex-shrink-0" />
              <span>High risk</span>
            </div>
          </div>
        )}

        {/* Canvases — both mounted, visibility switched */}
        <canvas
          ref={canvasRef}
          width={800}
          height={600}
          className="w-full h-full"
          style={{ display: show3D ? "none" : "block", cursor: trainingMode && trainingStep === 2 ? "crosshair" : "default" }}
          onClick={handle2DClick}
        />
        <canvas
          ref={viewerRef}
          width={1000}
          height={800}
          className="w-full h-full"
          style={{ display: show3D ? "block" : "none", touchAction: "none" }}
        />
      </div>
    </div>
  );
}
