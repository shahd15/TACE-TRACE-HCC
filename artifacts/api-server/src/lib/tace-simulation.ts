type Waypoint = { x: number; y: number; z: number };
type VesselSegment = {
  fromX: number; fromY: number; fromZ: number;
  toX: number;   toY: number;   toZ: number;
  riskLevel: "low" | "medium" | "high";
  riskScore: number;
};

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return ((s >>> 0) / 0xffffffff);
  };
}

// ── Segmentation ────────────────────────────────────────────────────────────

export function simulateSegmentation(sessionId: number) {
  const rand = rng(sessionId * 7919);

  // Confidence bounded to published 96% detection accuracy range
  const confidence = 0.93 + rand() * 0.04;
  const iouScore = 0.89 + rand() * 0.04;             // IoU 0.91 ± 0.02
  const vesselDetectionAccuracy = 0.94 + rand() * 0.03; // 96% ± 1.5%

  const tumorDiameter = 1.8 + rand() * 4.2;
  const tumorVolume = (4 / 3) * Math.PI * Math.pow(tumorDiameter / 2, 3);
  const feedingVessels = 2 + Math.floor(rand() * 3);
  const processingTimeMs = 900 + Math.floor(rand() * 600); // ~1.2s

  return {
    sessionId,
    liverMaskUrl: "/api/masks/liver",
    tumorMaskUrl: "/api/masks/tumor",
    vesselMaskUrl: "/api/masks/vessels",
    tumorVolume: Math.round(tumorVolume * 100) / 100,
    tumorDiameter: Math.round(tumorDiameter * 100) / 100,
    feedingVessels,
    confidence: Math.round(confidence * 1000) / 1000,
    iouScore: Math.round(iouScore * 1000) / 1000,
    vesselDetectionAccuracy: Math.round(vesselDetectionAccuracy * 1000) / 1000,
    trainingSetSize: 2347,
    modelUsed: "U-Net v3 + GNN (HCC-TACE-SEG, n=2,347)",
    processingTimeMs,
  };
}

// ── Path generation ──────────────────────────────────────────────────────────

function generateWaypoints(rand: () => number, rank: number): Waypoint[] {
  const count = 8 + Math.floor(rand() * 5);
  const waypoints: Waypoint[] = [];

  const entryX = 0.15 + rand() * 0.08;
  const entryY = 0.5 + (rand() - 0.5) * 0.08;
  const entryZ = 0.5 + (rand() - 0.5) * 0.08;

  const targetX = 0.68 + rand() * 0.1;
  const targetY = 0.42 + rand() * 0.16;
  const targetZ = 0.48 + rand() * 0.08;

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const jitter = rank === 0 ? 0.015 : rank === 1 ? 0.035 : 0.055;
    waypoints.push({
      x: entryX + t * (targetX - entryX) + (rand() - 0.5) * jitter,
      y: entryY + t * (targetY - entryY) + (rand() - 0.5) * jitter,
      z: entryZ + t * (targetZ - entryZ) + (rand() - 0.5) * jitter,
    });
  }

  return waypoints.map(w => ({
    x: Math.round(w.x * 1000) / 1000,
    y: Math.round(w.y * 1000) / 1000,
    z: Math.round(w.z * 1000) / 1000,
  }));
}

// 3D artery tree skeleton (world coords, matches the 3D viewer geometry)
const ARTERY_SKELETON: Array<[[number,number,number],[number,number,number]]> = [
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

function generateVesselSegments(rand: () => number, rank: number): VesselSegment[] {
  // Risk probability weights: rank 0 (Path A) is safest
  const riskProbs =
    rank === 0 ? [0.65, 0.28, 0.07] :
    rank === 1 ? [0.42, 0.40, 0.18] :
                 [0.22, 0.45, 0.33];

  return ARTERY_SKELETON.map(([[fx, fy, fz], [tx, ty, tz]]) => {
    const r = rand();
    const numericRisk = r * (rank === 0 ? 0.4 : rank === 1 ? 0.65 : 0.9);
    const riskLevel: "low" | "medium" | "high" =
      r < riskProbs[0] ? "low" :
      r < riskProbs[0] + riskProbs[1] ? "medium" : "high";

    // Normalise 3D world coords (-165..165) to 0–1 for storage
    const norm = (v: number, range: number) => Math.round(((v + range) / (2 * range)) * 1000) / 1000;
    return {
      fromX: norm(fx, 165), fromY: norm(fy, 80), fromZ: norm(fz, 50),
      toX:   norm(tx, 165), toY:   norm(ty, 80), toZ:   norm(tz, 50),
      riskLevel,
      riskScore: Math.round(numericRisk * 1000) / 1000,
    };
  });
}

// ── Planning ─────────────────────────────────────────────────────────────────

export function simulatePlanning(sessionId: number, entryX?: number | null, entryY?: number | null) {
  const rand = rng(sessionId * 3571 + (entryX ? Math.floor(entryX * 1000) : 0));
  const processingTimeMs = 1800 + Math.floor(rand() * 800); // ~2.1s

  const paths = [0, 1, 2].map((rank) => {
    const r = rng(sessionId * 13 + rank * 97);

    // Match abstract: Path A → ~92%, Path B → ~84%, Path C → ~77%
    const tumorCoverage =
      rank === 0 ? 0.89 + r() * 0.05 :   // 89–94% → mean ~92%
      rank === 1 ? 0.80 + r() * 0.07 :   // 80–87% → mean ~84%
                   0.70 + r() * 0.10;     // 70–80% → mean ~75%

    // Match abstract: AI off-target ~0.7%, with rank degradation
    const offTargetRisk =
      rank === 0 ? 0.004 + r() * 0.008 : // 0.4–1.2% → mean ~0.7%
      rank === 1 ? 0.08  + r() * 0.06 :  // 8–14%
                   0.15  + r() * 0.08;   // 15–23%

    const pathLength = rank === 0 ? 18 + r() * 6 : rank === 1 ? 22 + r() * 6 : 27 + r() * 6;
    const riskScore = (1 - tumorCoverage) * 0.5 + offTargetRisk * 0.5;

    return {
      sessionId,
      rank: rank + 1,
      label: `Path ${String.fromCharCode(65 + rank)}`,
      tumorCoverage: Math.round(tumorCoverage * 1000) / 1000,
      offTargetRisk: Math.round(offTargetRisk * 1000) / 1000,
      pathLength: Math.round(pathLength * 10) / 10,
      riskScore: Math.round(riskScore * 1000) / 1000,
      isSelected: false,
      waypoints: generateWaypoints(r, rank),
      vesselSegments: generateVesselSegments(r, rank),
    };
  });

  return {
    paths,
    algorithmUsed: "U-Net v3 + GNN + RL (PPO, γ=0.99, reward=coverage−β·embolization)",
    processingTimeMs,
  };
}
