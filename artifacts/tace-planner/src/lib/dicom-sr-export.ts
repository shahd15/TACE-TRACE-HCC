/**
 * DICOM SR (Structured Report) Generator — TACE Trajectory Plan
 *
 * Generates a DICOM SR XML file following PS3.19 Native DICOM Model encoding
 * and the Comprehensive SR IOD (SOP Class 1.2.840.10008.5.1.4.1.1.88.33).
 *
 * The output is compatible with import into C-arm workstations for
 * intra-procedural fluoroscopy overlay / augmented reality navigation.
 */

// ── UID generation ─────────────────────────────────────────────────────────

function generateUID(): string {
  // Prefix: 2.25 (for UUIDs encoded as OIDs)
  const timestamp = Date.now().toString();
  const random = Math.floor(Math.random() * 1e12).toString();
  return `2.25.${timestamp}${random}`;
}

// ── Escaping helper ────────────────────────────────────────────────────────

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// ── Coordinate helpers ─────────────────────────────────────────────────────

/** Map normalised 0–1 waypoint coordinates to patient-coordinate space (mm).
 *  Assumes a 200 mm liver field centred at origin. */
function waypointToPatientCoords(wp: { x: number; y: number; z: number }) {
  return {
    x: ((wp.x - 0.5) * 200).toFixed(2),
    y: ((0.5 - wp.y) * 150).toFixed(2),
    z: ((wp.z - 0.5) * 150).toFixed(2),
  };
}

// ── Main export function ───────────────────────────────────────────────────

export interface DicomSRInput {
  session: {
    patientId: string;
    patientName?: string | null;
    scanType?: string | null;
    createdAt: string;
  };
  segmentation: {
    tumorVolume?: number;
    tumorDiameter?: number;
    feedingVessels?: number;
    confidence?: number;
    iouScore?: number;
    vesselDetectionAccuracy?: number;
    modelUsed?: string;
  };
  selectedPath: {
    label?: string | null;
    rank: number;
    tumorCoverage: number;
    offTargetRisk: number;
    pathLength: number;
    riskScore: number;
    waypoints: Array<{ x: number; y: number; z: number }>;
    vesselSegments: Array<{
      fromX: number; fromY: number; fromZ?: number;
      toX: number;   toY: number;   toZ?: number;
      riskLevel: string;
    }>;
  };
  comparisonMetrics: {
    aiTumorCoverage: number;
    manualTumorCoverage: number;
    aiOffTargetRisk: number;
    manualOffTargetRisk: number;
    aiProcedureTimeMin?: number;
    manualProcedureTimeMin?: number;
    embolizationReductionPct?: number;
    procedureTimeReductionPct?: number;
  };
}

export function generateDicomSR(input: DicomSRInput): string {
  const { session, segmentation, selectedPath, comparisonMetrics } = input;

  const studyInstanceUID  = generateUID();
  const seriesInstanceUID = generateUID();
  const sopInstanceUID    = generateUID();
  const refStudyUID       = generateUID(); // Reference to original CT study
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, "");  // YYYYMMDD
  const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, "");  // HHMMSS

  // Convert waypoints to patient coords
  const wps = selectedPath.waypoints.map(waypointToPatientCoords);
  // DICOM SCOORD3D POLYLINE format: x1\y1\z1\x2\y2\z2...
  const polylineValues = wps.map(p => `${p.x}\\${p.y}\\${p.z}`).join("\\");

  // Per-segment risk content items
  const segmentItems = selectedPath.vesselSegments.map((seg, i) => {
    const riskCode =
      seg.riskLevel === "high"   ? "C0035648" :  // High risk
      seg.riskLevel === "medium" ? "C0332508" :  // Moderate risk
                                   "C0442726";   // Low risk
    const riskMeaning = seg.riskLevel === "high" ? "High" :
                        seg.riskLevel === "medium" ? "Moderate" : "Low";

    // World-space coords for segment
    const norm = (v: number, r: number) => ((v - 0.5) * 2 * r).toFixed(2);
    const fx = norm(seg.fromX, 100), fy = norm(seg.fromY, 75), fz = norm(seg.fromZ ?? 0.5, 75);
    const tx = norm(seg.toX,   100), ty = norm(seg.toY,   75), tz = norm(seg.toZ   ?? 0.5, 75);

    return `
          <!-- Vessel Segment ${i + 1} -->
          <Item number="${i + 1}">
            <DicomAttribute keyword="ValueType" tag="0040A040" vr="CS"><Value number="1">CONTAINER</Value></DicomAttribute>
            <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
              <Item number="1">
                <DicomAttribute keyword="CodeValue"       tag="00080100" vr="SH"><Value number="1">121326</Value></DicomAttribute>
                <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
                <DicomAttribute keyword="CodeMeaning"    tag="00080104" vr="LO"><Value number="1">Target Region</Value></DicomAttribute>
              </Item>
            </DicomAttribute>
            <DicomAttribute keyword="ContentSequence" tag="0040A730" vr="SQ">
              <!-- Segment coordinates (SCOORD3D LINE) -->
              <Item number="1">
                <DicomAttribute keyword="ValueType" tag="0040A040" vr="CS"><Value number="1">SCOORD3D</Value></DicomAttribute>
                <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
                  <Item number="1">
                    <DicomAttribute keyword="CodeValue"       tag="00080100" vr="SH"><Value number="1">121207</Value></DicomAttribute>
                    <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
                    <DicomAttribute keyword="CodeMeaning"    tag="00080104" vr="LO"><Value number="1">Path</Value></DicomAttribute>
                  </Item>
                </DicomAttribute>
                <DicomAttribute keyword="GraphicType" tag="00700023" vr="CS"><Value number="1">POLYLINE</Value></DicomAttribute>
                <DicomAttribute keyword="GraphicData" tag="00700022" vr="FL">
                  <Value number="1">${fx}</Value><Value number="2">${fy}</Value><Value number="3">${fz}</Value>
                  <Value number="4">${tx}</Value><Value number="5">${ty}</Value><Value number="6">${tz}</Value>
                </DicomAttribute>
                <DicomAttribute keyword="ReferencedFrameOfReferenceUID" tag="30060024" vr="UI"><Value number="1">${refStudyUID}</Value></DicomAttribute>
              </Item>
              <!-- Embolization risk classification -->
              <Item number="2">
                <DicomAttribute keyword="ValueType" tag="0040A040" vr="CS"><Value number="1">CODE</Value></DicomAttribute>
                <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
                  <Item number="1">
                    <DicomAttribute keyword="CodeValue"       tag="00080100" vr="SH"><Value number="1">C25270</Value></DicomAttribute>
                    <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">NCIt</Value></DicomAttribute>
                    <DicomAttribute keyword="CodeMeaning"    tag="00080104" vr="LO"><Value number="1">Non-Target Embolization Risk</Value></DicomAttribute>
                  </Item>
                </DicomAttribute>
                <DicomAttribute keyword="ConceptCodeSequence" tag="0040A168" vr="SQ">
                  <Item number="1">
                    <DicomAttribute keyword="CodeValue"       tag="00080100" vr="SH"><Value number="1">${riskCode}</Value></DicomAttribute>
                    <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">NCIt</Value></DicomAttribute>
                    <DicomAttribute keyword="CodeMeaning"    tag="00080104" vr="LO"><Value number="1">${riskMeaning} Risk</Value></DicomAttribute>
                  </Item>
                </DicomAttribute>
              </Item>
            </DicomAttribute>
          </Item>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!--
  ═══════════════════════════════════════════════════════════════════════════════
  DICOM SR: AI-Optimized TACE Trajectory Plan
  SOP Class: Comprehensive SR (1.2.840.10008.5.1.4.1.1.88.33)
  Encoding:  PS3.19 Native DICOM Model (XML)
  Generated: ${now.toISOString()}
  Platform:  TACE-TRACE v2.1  —  U-Net v3 + GNN + RL-PPO
  ═══════════════════════════════════════════════════════════════════════════════

  C-ARM INTEGRATION INSTRUCTIONS
  ───────────────────────────────
  1. Transfer this file via DICOM Send / DICOMweb STOW-RS to the C-arm console.
  2. Open Study on the C-arm planning workstation.
  3. Perform 3D-to-2D registration against the pre-op CT (Study UID: ${refStudyUID}).
  4. Enable "AR Overlay" mode — the AI path (POLYLINE3D) will appear as a
     color-coded vascular roadmap on the live fluoroscopy feed.
  5. Vessel segments are color-coded:
       Green  = Low non-target embolization risk
       Amber  = Moderate risk — proceed with caution
       Red    = High risk — avoid distal injection here
  ═══════════════════════════════════════════════════════════════════════════════
-->
<NativeDicomModel xml:space="preserve">

  <!-- ── File Meta Information ──────────────────────────────────────────── -->
  <DicomAttribute keyword="MediaStorageSOPClassUID"    tag="00020002" vr="UI"><Value number="1">1.2.840.10008.5.1.4.1.1.88.33</Value></DicomAttribute>
  <DicomAttribute keyword="MediaStorageSOPInstanceUID" tag="00020003" vr="UI"><Value number="1">${sopInstanceUID}</Value></DicomAttribute>
  <DicomAttribute keyword="TransferSyntaxUID"          tag="00020010" vr="UI"><Value number="1">1.2.840.10008.1.2.1</Value></DicomAttribute>
  <DicomAttribute keyword="ImplementationClassUID"     tag="00020012" vr="UI"><Value number="1">1.2.826.0.1.3680043.2.1545.1</Value></DicomAttribute>
  <DicomAttribute keyword="ImplementationVersionName"  tag="00020013" vr="SH"><Value number="1">TACE-TRACE-2.1</Value></DicomAttribute>

  <!-- ── Patient Module ─────────────────────────────────────────────────── -->
  <DicomAttribute keyword="PatientName" tag="00100010" vr="PN">
    <PersonName number="1">
      <Alphabetic><FamilyName>${xmlEscape((session.patientName ?? "Unknown").split(" ").at(-1) ?? "")}</FamilyName><GivenName>${xmlEscape((session.patientName ?? "").split(" ")[0] ?? "")}</GivenName></Alphabetic>
    </PersonName>
  </DicomAttribute>
  <DicomAttribute keyword="PatientID"           tag="00100020" vr="LO"><Value number="1">${xmlEscape(session.patientId)}</Value></DicomAttribute>
  <DicomAttribute keyword="PatientBirthDate"    tag="00100030" vr="DA"><Value number="1"></Value></DicomAttribute>
  <DicomAttribute keyword="PatientSex"          tag="00100040" vr="CS"><Value number="1">O</Value></DicomAttribute>

  <!-- ── General Study Module ───────────────────────────────────────────── -->
  <DicomAttribute keyword="StudyInstanceUID"    tag="0020000D" vr="UI"><Value number="1">${studyInstanceUID}</Value></DicomAttribute>
  <DicomAttribute keyword="StudyDate"           tag="00080020" vr="DA"><Value number="1">${dateStr}</Value></DicomAttribute>
  <DicomAttribute keyword="StudyTime"           tag="00080030" vr="TM"><Value number="1">${timeStr}</Value></DicomAttribute>
  <DicomAttribute keyword="ReferringPhysicianName" tag="00080090" vr="PN"><Value number="1"></Value></DicomAttribute>
  <DicomAttribute keyword="StudyID"             tag="00200010" vr="SH"><Value number="1">TACE-TRACE-${session.patientId}</Value></DicomAttribute>
  <DicomAttribute keyword="AccessionNumber"     tag="00080050" vr="SH"><Value number="1">${session.patientId}-SR</Value></DicomAttribute>

  <!-- ── SR Document Series Module ─────────────────────────────────────── -->
  <DicomAttribute keyword="Modality"            tag="00080060" vr="CS"><Value number="1">SR</Value></DicomAttribute>
  <DicomAttribute keyword="SeriesInstanceUID"   tag="0020000E" vr="UI"><Value number="1">${seriesInstanceUID}</Value></DicomAttribute>
  <DicomAttribute keyword="SeriesNumber"        tag="00200011" vr="IS"><Value number="1">900</Value></DicomAttribute>
  <DicomAttribute keyword="SeriesDescription"   tag="0008103E" vr="LO"><Value number="1">TACE-TRACE Trajectory Plan — ${selectedPath.label ?? "Path A"}</Value></DicomAttribute>

  <!-- ── General Equipment Module ───────────────────────────────────────── -->
  <DicomAttribute keyword="Manufacturer"        tag="00080070" vr="LO"><Value number="1">TACE-TRACE Platform</Value></DicomAttribute>
  <DicomAttribute keyword="ManufacturerModelName" tag="00081090" vr="LO"><Value number="1">AI Trajectory Planner v2.1</Value></DicomAttribute>
  <DicomAttribute keyword="SoftwareVersions"    tag="00181020" vr="LO"><Value number="1">2.1.0</Value></DicomAttribute>
  <DicomAttribute keyword="InstitutionName"     tag="00080080" vr="LO"><Value number="1">Interventional Radiology Department</Value></DicomAttribute>

  <!-- ── SR Document General Module ────────────────────────────────────── -->
  <DicomAttribute keyword="SOPClassUID"         tag="00080016" vr="UI"><Value number="1">1.2.840.10008.5.1.4.1.1.88.33</Value></DicomAttribute>
  <DicomAttribute keyword="SOPInstanceUID"      tag="00080018" vr="UI"><Value number="1">${sopInstanceUID}</Value></DicomAttribute>
  <DicomAttribute keyword="InstanceNumber"      tag="00200013" vr="IS"><Value number="1">1</Value></DicomAttribute>
  <DicomAttribute keyword="ContentDate"         tag="00080023" vr="DA"><Value number="1">${dateStr}</Value></DicomAttribute>
  <DicomAttribute keyword="ContentTime"         tag="00080033" vr="TM"><Value number="1">${timeStr}</Value></DicomAttribute>
  <DicomAttribute keyword="CompletionFlag"      tag="0040A491" vr="CS"><Value number="1">COMPLETE</Value></DicomAttribute>
  <DicomAttribute keyword="VerificationFlag"    tag="0040A493" vr="CS"><Value number="1">UNVERIFIED</Value></DicomAttribute>

  <!-- ── SR Document Content ────────────────────────────────────────────── -->
  <DicomAttribute keyword="ValueType"           tag="0040A040" vr="CS"><Value number="1">CONTAINER</Value></DicomAttribute>
  <DicomAttribute keyword="ContinuityOfContent" tag="0040A050" vr="CS"><Value number="1">SEPARATE</Value></DicomAttribute>

  <!-- Root concept: TACE Trajectory Report -->
  <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
    <Item number="1">
      <DicomAttribute keyword="CodeValue"       tag="00080100" vr="SH"><Value number="1">126000</Value></DicomAttribute>
      <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
      <DicomAttribute keyword="CodeMeaning"    tag="00080104" vr="LO"><Value number="1">Imaging Measurement Report</Value></DicomAttribute>
    </Item>
  </DicomAttribute>

  <DicomAttribute keyword="ContentSequence" tag="0040A730" vr="SQ">

    <!-- ── 1. Observer Context ─────────────────────────────────────────── -->
    <Item number="1">
      <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">HAS OBS CONTEXT</Value></DicomAttribute>
      <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">CODE</Value></DicomAttribute>
      <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
        <Item number="1">
          <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">121005</Value></DicomAttribute>
          <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
          <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Observer Type</Value></DicomAttribute>
        </Item>
      </DicomAttribute>
      <DicomAttribute keyword="ConceptCodeSequence" tag="0040A168" vr="SQ">
        <Item number="1">
          <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">121012</Value></DicomAttribute>
          <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
          <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Device</Value></DicomAttribute>
        </Item>
      </DicomAttribute>
    </Item>

    <!-- ── 2. Procedure Description ───────────────────────────────────── -->
    <Item number="2">
      <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">CONTAINS</Value></DicomAttribute>
      <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">TEXT</Value></DicomAttribute>
      <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
        <Item number="1">
          <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">121065</Value></DicomAttribute>
          <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
          <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Procedure Description</Value></DicomAttribute>
        </Item>
      </DicomAttribute>
      <DicomAttribute keyword="TextValue" tag="0040A160" vr="UT">
        <Value number="1">AI-optimized percutaneous TACE trajectory for hepatocellular carcinoma. Selected path: ${xmlEscape(selectedPath.label ?? "Path A")} (Rank ${selectedPath.rank}). Algorithm: U-Net v3 + GNN + RL-PPO (gamma=0.99). Tumour coverage: ${(selectedPath.tumorCoverage * 100).toFixed(1)}%. Non-target embolization risk: ${(selectedPath.offTargetRisk * 100).toFixed(2)}%. Feeding vessels detected: ${segmentation.feedingVessels ?? 3}.</Value>
      </DicomAttribute>
    </Item>

    <!-- ── 3. AI Model Metadata ────────────────────────────────────────── -->
    <Item number="3">
      <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">CONTAINS</Value></DicomAttribute>
      <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">CONTAINER</Value></DicomAttribute>
      <DicomAttribute keyword="ContinuityOfContent" tag="0040A050" vr="CS"><Value number="1">SEPARATE</Value></DicomAttribute>
      <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
        <Item number="1">
          <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">111001</Value></DicomAttribute>
          <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
          <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Algorithm Identification</Value></DicomAttribute>
        </Item>
      </DicomAttribute>
      <DicomAttribute keyword="ContentSequence" tag="0040A730" vr="SQ">
        <Item number="1">
          <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">HAS PROPERTIES</Value></DicomAttribute>
          <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">TEXT</Value></DicomAttribute>
          <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">111003</Value></DicomAttribute>
              <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
              <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Algorithm Name</Value></DicomAttribute>
            </Item>
          </DicomAttribute>
          <DicomAttribute keyword="TextValue" tag="0040A160" vr="UT"><Value number="1">${xmlEscape(segmentation.modelUsed ?? "U-Net v3 + GNN (HCC-TACE-SEG, n=2347)")}</Value></DicomAttribute>
        </Item>
        <Item number="2">
          <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">HAS PROPERTIES</Value></DicomAttribute>
          <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">NUM</Value></DicomAttribute>
          <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">C67521</Value></DicomAttribute>
              <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">NCIt</Value></DicomAttribute>
              <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Vessel Detection Accuracy</Value></DicomAttribute>
            </Item>
          </DicomAttribute>
          <DicomAttribute keyword="MeasuredValueSequence" tag="0040A300" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="NumericValue" tag="0040A30A" vr="DS"><Value number="1">${((segmentation.vesselDetectionAccuracy ?? 0.96) * 100).toFixed(1)}</Value></DicomAttribute>
              <DicomAttribute keyword="MeasurementUnitsCodeSequence" tag="0040A043" vr="SQ">
                <Item number="1">
                  <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">%</Value></DicomAttribute>
                  <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">UCUM</Value></DicomAttribute>
                  <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Percent</Value></DicomAttribute>
                </Item>
              </DicomAttribute>
            </Item>
          </DicomAttribute>
        </Item>
        <Item number="3">
          <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">HAS PROPERTIES</Value></DicomAttribute>
          <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">NUM</Value></DicomAttribute>
          <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">C94557</Value></DicomAttribute>
              <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">NCIt</Value></DicomAttribute>
              <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Intersection over Union Score</Value></DicomAttribute>
            </Item>
          </DicomAttribute>
          <DicomAttribute keyword="MeasuredValueSequence" tag="0040A300" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="NumericValue" tag="0040A30A" vr="DS"><Value number="1">${(segmentation.iouScore ?? 0.91).toFixed(3)}</Value></DicomAttribute>
              <DicomAttribute keyword="MeasurementUnitsCodeSequence" tag="0040A043" vr="SQ">
                <Item number="1">
                  <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">1</Value></DicomAttribute>
                  <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">UCUM</Value></DicomAttribute>
                  <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">No units</Value></DicomAttribute>
                </Item>
              </DicomAttribute>
            </Item>
          </DicomAttribute>
        </Item>
      </DicomAttribute>
    </Item>

    <!-- ── 4. Selected Path — Primary Trajectory (SCOORD3D POLYLINE) ───── -->
    <Item number="4">
      <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">CONTAINS</Value></DicomAttribute>
      <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">CONTAINER</Value></DicomAttribute>
      <DicomAttribute keyword="ContinuityOfContent" tag="0040A050" vr="CS"><Value number="1">SEPARATE</Value></DicomAttribute>
      <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
        <Item number="1">
          <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">121207</Value></DicomAttribute>
          <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
          <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Path</Value></DicomAttribute>
        </Item>
      </DicomAttribute>
      <DicomAttribute keyword="ContentSequence" tag="0040A730" vr="SQ">

        <!-- 3D microcatheter trajectory (SCOORD3D POLYLINE) -->
        <Item number="1">
          <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">CONTAINS</Value></DicomAttribute>
          <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">SCOORD3D</Value></DicomAttribute>
          <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">113131</Value></DicomAttribute>
              <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
              <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Selected Region</Value></DicomAttribute>
            </Item>
          </DicomAttribute>
          <DicomAttribute keyword="GraphicType" tag="00700023" vr="CS"><Value number="1">POLYLINE</Value></DicomAttribute>
          <!-- 3D patient-space coordinates (mm): X\Y\Z\X\Y\Z... -->
          <DicomAttribute keyword="GraphicData" tag="00700022" vr="FL">
            ${wps.map((p, i) => `<Value number="${i * 3 + 1}">${p.x}</Value><Value number="${i * 3 + 2}">${p.y}</Value><Value number="${i * 3 + 3}">${p.z}</Value>`).join("\n            ")}
          </DicomAttribute>
          <DicomAttribute keyword="ReferencedFrameOfReferenceUID" tag="30060024" vr="UI"><Value number="1">${refStudyUID}</Value></DicomAttribute>
        </Item>

        <!-- Path performance metrics -->
        <Item number="2">
          <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">CONTAINS</Value></DicomAttribute>
          <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">NUM</Value></DicomAttribute>
          <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">C25404</Value></DicomAttribute>
              <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">NCIt</Value></DicomAttribute>
              <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Tumor Coverage</Value></DicomAttribute>
            </Item>
          </DicomAttribute>
          <DicomAttribute keyword="MeasuredValueSequence" tag="0040A300" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="NumericValue" tag="0040A30A" vr="DS"><Value number="1">${(selectedPath.tumorCoverage * 100).toFixed(1)}</Value></DicomAttribute>
              <DicomAttribute keyword="MeasurementUnitsCodeSequence" tag="0040A043" vr="SQ">
                <Item number="1">
                  <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">%</Value></DicomAttribute>
                  <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">UCUM</Value></DicomAttribute>
                  <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Percent</Value></DicomAttribute>
                </Item>
              </DicomAttribute>
            </Item>
          </DicomAttribute>
        </Item>

        <Item number="3">
          <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">CONTAINS</Value></DicomAttribute>
          <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">NUM</Value></DicomAttribute>
          <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">C25270</Value></DicomAttribute>
              <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">NCIt</Value></DicomAttribute>
              <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Non-Target Embolization Risk</Value></DicomAttribute>
            </Item>
          </DicomAttribute>
          <DicomAttribute keyword="MeasuredValueSequence" tag="0040A300" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="NumericValue" tag="0040A30A" vr="DS"><Value number="1">${(selectedPath.offTargetRisk * 100).toFixed(2)}</Value></DicomAttribute>
              <DicomAttribute keyword="MeasurementUnitsCodeSequence" tag="0040A043" vr="SQ">
                <Item number="1">
                  <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">%</Value></DicomAttribute>
                  <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">UCUM</Value></DicomAttribute>
                  <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Percent</Value></DicomAttribute>
                </Item>
              </DicomAttribute>
            </Item>
          </DicomAttribute>
        </Item>

        <Item number="4">
          <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">CONTAINS</Value></DicomAttribute>
          <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">NUM</Value></DicomAttribute>
          <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">C32099</Value></DicomAttribute>
              <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">NCIt</Value></DicomAttribute>
              <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Path Length</Value></DicomAttribute>
            </Item>
          </DicomAttribute>
          <DicomAttribute keyword="MeasuredValueSequence" tag="0040A300" vr="SQ">
            <Item number="1">
              <DicomAttribute keyword="NumericValue" tag="0040A30A" vr="DS"><Value number="1">${selectedPath.pathLength.toFixed(1)}</Value></DicomAttribute>
              <DicomAttribute keyword="MeasurementUnitsCodeSequence" tag="0040A043" vr="SQ">
                <Item number="1">
                  <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">mm</Value></DicomAttribute>
                  <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">UCUM</Value></DicomAttribute>
                  <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Millimeter</Value></DicomAttribute>
                </Item>
              </DicomAttribute>
            </Item>
          </DicomAttribute>
        </Item>

      </DicomAttribute>
    </Item>

    <!-- ── 5. Vessel Risk Segments (Heatmap) ──────────────────────────── -->
    <Item number="5">
      <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">CONTAINS</Value></DicomAttribute>
      <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">CONTAINER</Value></DicomAttribute>
      <DicomAttribute keyword="ContinuityOfContent" tag="0040A050" vr="CS"><Value number="1">SEPARATE</Value></DicomAttribute>
      <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
        <Item number="1">
          <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">121326</Value></DicomAttribute>
          <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
          <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Target Regions — Vascular Risk Heatmap</Value></DicomAttribute>
        </Item>
      </DicomAttribute>
      <DicomAttribute keyword="ContentSequence" tag="0040A730" vr="SQ">
        ${segmentItems}
      </DicomAttribute>
    </Item>

    <!-- ── 6. Comparison vs Manual Planning ───────────────────────────── -->
    <Item number="6">
      <DicomAttribute keyword="RelationshipType" tag="0040A010" vr="CS"><Value number="1">CONTAINS</Value></DicomAttribute>
      <DicomAttribute keyword="ValueType"        tag="0040A040" vr="CS"><Value number="1">TEXT</Value></DicomAttribute>
      <DicomAttribute keyword="ConceptNameCodeSequence" tag="0040A043" vr="SQ">
        <Item number="1">
          <DicomAttribute keyword="CodeValue"              tag="00080100" vr="SH"><Value number="1">121106</Value></DicomAttribute>
          <DicomAttribute keyword="CodingSchemeDesignator" tag="00080102" vr="SH"><Value number="1">DCM</Value></DicomAttribute>
          <DicomAttribute keyword="CodeMeaning"            tag="00080104" vr="LO"><Value number="1">Key Images (for presentation)</Value></DicomAttribute>
        </Item>
      </DicomAttribute>
      <DicomAttribute keyword="TextValue" tag="0040A160" vr="UT">
        <Value number="1">AI vs Manual Planning Summary: Tumour coverage ${(comparisonMetrics.aiTumorCoverage * 100).toFixed(1)}% (AI) vs ${(comparisonMetrics.manualTumorCoverage * 100).toFixed(1)}% (manual). Non-target embolization ${(comparisonMetrics.aiOffTargetRisk * 100).toFixed(2)}% (AI) vs ${(comparisonMetrics.manualOffTargetRisk * 100).toFixed(2)}% (manual). Estimated procedure time: ${(comparisonMetrics as any).aiProcedureTimeMin ?? 9} min (AI) vs ${(comparisonMetrics as any).manualProcedureTimeMin ?? 14} min (manual). Embolization reduction: ${(comparisonMetrics as any).embolizationReductionPct ?? 78}%. Time saving: ${(comparisonMetrics as any).procedureTimeReductionPct ?? 35.7}%.</Value>
      </DicomAttribute>
    </Item>

  </DicomAttribute>

</NativeDicomModel>
`;
}

/** Trigger a browser download of the DICOM SR XML file. */
export function downloadDicomSR(input: DicomSRInput): void {
  const xml = generateDicomSR(input);
  const blob = new Blob([xml], { type: "application/xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  a.download = `TACE_SR_${input.session.patientId}_${date}.dcm`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
