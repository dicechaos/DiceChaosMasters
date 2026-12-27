import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { Font } from 'opentype.js';
import type {
  DiceProjectState,
  GeneratedMoldFrameResult,
  MeshDetailLevel,
  MoldFrameConfig,
  MoldKeyFootprint,
  MoldLayoutSolution,
  Vec2,
} from '../../types/dice';
import { manifoldToMeshBufferData } from '../generator';
import { getManifold } from '../manifoldInstance';
import { textToPolygonsMm } from '../typography/glyphBuilder';
import { parseSvgToNormalizedPolygons } from '../typography/svgParser';
import { ensureCCW, solveMoldLayout } from './moldLayout';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

class WasmTracker {
  private handles: Array<{ delete: () => void }> = [];

  track<T extends { delete: () => void }>(obj: T): T {
    this.handles.push(obj);
    return obj;
  }

  disposeAll(): void {
    for (let i = this.handles.length - 1; i >= 0; i--) {
      try {
        this.handles[i].delete();
      } catch {
        // Ignore already-deleted handle
      }
    }
    this.handles = [];
  }
}

function getWitnessRingHeights(layout: MoldLayoutSolution, config: MoldFrameConfig): number[] {
  if (!config.enableOuterPourRings) return [];
  const H = layout.totalHeightMm;
  const candidates: number[] = [];
  const baseZ = layout.basePourHeightMm;
  if (baseZ >= 4 && baseZ <= H - 4) {
    candidates.push(baseZ);
  }
  const capZ = H - layout.capThicknessMm;
  if (capZ >= 4 && capZ <= H - 4 && candidates.every((z) => Math.abs(z - capZ) >= 2.8)) {
    candidates.push(capZ);
  }
  return candidates.sort((a, b) => a - b);
}

/**
 * Builds a single-revolution watertight round push-through mold housing
 * with optional 360° rounded/beveled lock-ring (<=45° print-safe taper)
 * and optional subtle outer pour-level witness bands (keeping inner wall 100% smooth).
 */
function buildRoundShell(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
  detail: MeshDetailLevel,
): Manifold {
  const outerR = layout.outerDiameterMm * 0.5;
  const innerR = layout.innerDiameterMm * 0.5;
  const H = layout.totalHeightMm;
  const segs = detail === 'preview' ? 64 : 128;

  const ringEnabled = config.enableLockRing && config.lockRingWidthMm > 0.4;
  const ringW = ringEnabled ? Math.min(config.lockRingWidthMm, innerR * 0.35) : 0;
  const taperDeg = clamp(config.keyTaperDeg, 25, 65);
  const taperRad = (taperDeg * Math.PI) / 180;
  const minSlopeH = ringW / Math.max(0.25, Math.tan(taperRad));
  const ringH = ringEnabled
    ? clamp(Math.max(config.lockRingHeightMm, minSlopeH + 2.2), 3.0, H - 6.0)
    : 0;

  const bottomInnerR = ringEnabled ? innerR - ringW * 0.6 : innerR;
  const witnessZs = getWitnessRingHeights(layout, config);

  // Build CCW closed meridian profile in (r, z) half-plane (r > 0)
  const profile: Vec2[] = [];
  profile.push([bottomInnerR, 0]);
  profile.push([outerR, 0]);

  // Outer wall with optional 45°-flanked witness bands (0.55 mm proud)
  for (const wz of witnessZs) {
    const bandHalfH = 0.65;
    const bandRelief = 0.55;
    profile.push([outerR, wz - bandHalfH]);
    profile.push([outerR + bandRelief, wz]);
    profile.push([outerR, wz + bandHalfH]);
  }

  profile.push([outerR, H]);
  profile.push([innerR, H]);

  // Glass-smooth vertical inner wall down to lock-ring top
  if (ringEnabled) {
    const peakR = innerR - ringW;
    const lowerArcZ = Math.min(ringH * 0.38, Math.max(1.8, ringW * 0.48));
    const upperReturnZ = Math.min(H - 4.0, Math.max(ringH, lowerArcZ + minSlopeH));
    profile.push([innerR, upperReturnZ]);

    // Smooth upper 45°-safe chamfer into rounded bead crest
    const midUpperR = innerR - ringW * 0.72;
    const midUpperZ = lowerArcZ + (upperReturnZ - lowerArcZ) * 0.3;
    profile.push([midUpperR, midUpperZ]);
    profile.push([peakR, lowerArcZ]);

    // Smooth lower nose meeting flat Z = 0 tape bed cleanly
    const noseSteps = 4;
    for (let i = 1; i < noseSteps; i++) {
      const t = i / noseSteps;
      const a = (t * Math.PI) / 2;
      const r = peakR + (bottomInnerR - peakR) * (1 - Math.cos(a));
      const z = lowerArcZ * (1 - Math.sin(a));
      profile.push([r, Math.max(0.05, z)]);
    }
  }

  const cs = tracker.track(wasm.CrossSection.ofPolygons([ensureCCW(profile)]));
  return tracker.track(cs.revolve(segs));
}

function makeRoundedRectCS(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  width: number,
  depth: number,
  cornerRadius: number,
  segs: number,
): CrossSection {
  const r = clamp(cornerRadius, 0.5, Math.min(width, depth) * 0.48);
  const coreW = Math.max(0.5, width - 2 * r);
  const coreD = Math.max(0.5, depth - 2 * r);
  const sq = tracker.track(wasm.CrossSection.square([coreW, coreD], true));
  return tracker.track(sq.offset(r, 'Round', 2, segs));
}

/**
 * Builds a watertight Rounded Rectangle push-through mold housing with
 * beveled inner perimeter lock-ring and outer pour-level witness bands.
 */
function buildRoundedRectShell(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
  detail: MeshDetailLevel,
): Manifold {
  const segs = detail === 'preview' ? 20 : 40;
  const outerW = layout.outerWidthMm;
  const outerD = layout.outerDepthMm;
  const innerW = layout.innerWidthMm;
  const innerD = layout.innerDepthMm;
  const outerR = layout.cornerRadiusMm;
  const innerR = Math.max(1.5, outerR - layout.wallThicknessMm);
  const H = layout.totalHeightMm;

  const outerCS = makeRoundedRectCS(wasm, tracker, outerW, outerD, outerR, segs);
  const innerCS = makeRoundedRectCS(wasm, tracker, innerW, innerD, innerR, segs);
  const wallCS = tracker.track(outerCS.subtract(innerCS));
  const parts: Manifold[] = [tracker.track(wallCS.extrude(H))];

  // Continuous inner perimeter lock-ring along Z = 0..ringH (stepped beveled slices for 45°-safe taper)
  if (config.enableLockRing && config.lockRingWidthMm > 0.4) {
    const ringW = Math.min(config.lockRingWidthMm, Math.min(innerW, innerD) * 0.22);
    const taperDeg = clamp(config.keyTaperDeg, 25, 65);
    const minSlopeH = ringW / Math.max(0.25, Math.tan((taperDeg * Math.PI) / 180));
    const ringH = clamp(Math.max(config.lockRingHeightMm, minSlopeH + 2.0), 3.0, H - 6.0);

    const anchorOuterCS = makeRoundedRectCS(
      wasm,
      tracker,
      innerW + 2.0,
      innerD + 2.0,
      innerR + 1.0,
      segs,
    );
    const sliceCount = 6;
    const lowerPeakZ = Math.min(ringH * 0.36, Math.max(1.6, ringW * 0.45));
    for (let i = 0; i < sliceCount; i++) {
      const z0 = (ringH * i) / sliceCount;
      const z1 = (ringH * (i + 1)) / sliceCount;
      const zMid = (z0 + z1) * 0.5;
      let inset: number;
      if (zMid <= lowerPeakZ) {
        const u = zMid / Math.max(0.1, lowerPeakZ);
        inset = ringW * (0.62 + 0.38 * Math.sin((u * Math.PI) / 2));
      } else {
        const u = (zMid - lowerPeakZ) / Math.max(0.1, ringH - lowerPeakZ);
        inset = ringW * Math.max(0.08, 1 - u);
      }
      const holeW = Math.max(8, innerW - 2 * inset);
      const holeD = Math.max(8, innerD - 2 * inset);
      const holeR = Math.max(1.0, innerR - inset);
      const holeCS = makeRoundedRectCS(wasm, tracker, holeW, holeD, holeR, segs);
      const ringSliceCS = tracker.track(anchorOuterCS.subtract(holeCS));
      const sliceM = tracker.track(ringSliceCS.extrude(z1 - z0 + 0.08));
      parts.push(tracker.track(sliceM.translate([0, 0, Math.max(0, z0 - 0.04)])));
    }
  }

  // Outer pour-level witness bands (keeping inner wall 100% smooth)
  const witnessZs = getWitnessRingHeights(layout, config);
  if (witnessZs.length > 0) {
    const bandOuterCS = makeRoundedRectCS(
      wasm,
      tracker,
      outerW + 1.1,
      outerD + 1.1,
      outerR + 0.55,
      segs,
    );
    const bandInnerCS = makeRoundedRectCS(
      wasm,
      tracker,
      outerW - 1.2,
      outerD - 1.2,
      Math.max(1, outerR - 0.6),
      segs,
    );
    const bandRingCS = tracker.track(bandOuterCS.subtract(bandInnerCS));
    for (const wz of witnessZs) {
      const bandM = tracker.track(bandRingCS.extrude(1.0));
      parts.push(tracker.track(bandM.translate([0, 0, wz - 0.5])));
    }
  }

  return parts.length === 1 ? parts[0] : tracker.track(wasm.Manifold.union(parts));
}

/**
 * Extrudes registration keys flat on Z = 0 with a 45°-safe upper chamfer sloping
 * cleanly back into the wall so the mold frame prints 100% support-free and
 * releases smoothly when pushing cured silicone through the cylinder.
 */
function buildKeysManifold(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
  detail: MeshDetailLevel,
): Manifold | null {
  if (layout.keyFootprints.length === 0) return null;

  const isRound =
    layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';
  const taperDeg = clamp(config.keyTaperDeg, 25, 65);
  const slopeRatio = 1 / Math.max(0.25, Math.tan((taperDeg * Math.PI) / 180));
  const H = layout.totalHeightMm;

  // Clip envelope so no key can ever protrude through the outer cylinder/rect surface
  const segs = detail === 'preview' ? 64 : 128;
  let outerClip: Manifold;
  if (isRound) {
    const clipR = layout.outerDiameterMm * 0.5 - 0.45;
    outerClip = tracker.track(wasm.Manifold.cylinder(H + 2, clipR, clipR, segs));
    outerClip = tracker.track(outerClip.translate([0, 0, -1]));
  } else {
    const clipCS = makeRoundedRectCS(
      wasm,
      tracker,
      layout.outerWidthMm - 0.9,
      layout.outerDepthMm - 0.9,
      Math.max(1.0, layout.cornerRadiusMm - 0.45),
      detail === 'preview' ? 20 : 40,
    );
    const extruded = tracker.track(clipCS.extrude(H + 2));
    outerClip = tracker.track(extruded.translate([0, 0, -1]));
  }

  const useSmoothDomes =
    config.keyPreset === 'pro_sop' || config.keyPreset === 'tapered_dimples';

  const keyParts: Manifold[] = [];
  for (const key of layout.keyFootprints) {
    const keyM = useSmoothDomes
      ? buildSingleDomedKey(wasm, tracker, key, layout, config, slopeRatio, outerClip)
      : buildSingleTaperedKey(wasm, tracker, key, layout, config, slopeRatio, outerClip);
    if (keyM) keyParts.push(keyM);
  }

  if (keyParts.length === 0) return null;
  return keyParts.length === 1 ? keyParts[0] : tracker.track(wasm.Manifold.union(keyParts));
}

/**
 * Builds a smooth, tear-free, bubble-shedding tapered dome registration key
 * by stacking 5 rounded progressively inset slices sloping cleanly back into
 * the cylinder/rect wall at <= keyTaperDeg (100% support-free on Z = 0).
 */
function buildSingleDomedKey(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  key: MoldKeyFootprint,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
  slopeRatio: number,
  outerClip: Manifold,
): Manifold | null {
  if (key.polygon2D.length < 3) return null;

  const baseH = clamp(config.keyDepthMm, 2.5, layout.totalHeightMm - 8.0);
  const taperH = Math.min(
    layout.totalHeightMm - baseH - 3.0,
    Math.max(1.8, Math.min(key.maxProtrusionMm, config.keyProtrusionMm + 2.5) * slopeRatio),
  );
  const totalKeyH = baseH + taperH;

  const rad = (key.anchorAngleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);

  // Measure outermost wall-anchor projection along u so we shrink smoothly toward the wall
  let maxProj = -Infinity;
  let minProj = Infinity;
  for (const [x, y] of key.polygon2D) {
    const p = x * ux + y * uy;
    if (p > maxProj) maxProj = p;
    if (p < minProj) minProj = p;
  }
  const radialDepth = Math.max(1.5, maxProj - minProj);
  const anchorCenter: Vec2 = [
    ((key.polygon2D[0][0] + key.polygon2D[Math.floor(key.polygon2D.length / 2)][0]) * 0.5) * 0.2 +
      ux * maxProj * 0.8,
    ((key.polygon2D[0][1] + key.polygon2D[Math.floor(key.polygon2D.length / 2)][1]) * 0.5) * 0.2 +
      uy * maxProj * 0.8,
  ];
  // Compute clean anchor centroid on the outer wall edge
  const outerPts = key.polygon2D.filter(([x, y]) => x * ux + y * uy >= maxProj - 1.2);
  let ax = anchorCenter[0];
  let ay = anchorCenter[1];
  if (outerPts.length > 0) {
    ax = outerPts.reduce((s, p) => s + p[0], 0) / outerPts.length;
    ay = outerPts.reduce((s, p) => s + p[1], 0) / outerPts.length;
  }

  const slices: Manifold[] = [];
  const sliceCount = 6;
  const basePoly = ensureCCW(key.polygon2D);

  for (let i = 0; i < sliceCount; i++) {
    const z0 = (totalKeyH * i) / sliceCount;
    const z1 = (totalKeyH * (i + 1)) / sliceCount;
    const uMid = (i + 0.5) / sliceCount;
    // Smooth cosine dome crown tapering to ~18% right into the wall at top
    const domeFactor =
      uMid <= 0.35
        ? 1.0 - 0.08 * (uMid / 0.35)
        : Math.max(0.18, 0.92 * Math.cos(((uMid - 0.35) / 0.65) * (Math.PI * 0.44)));

    // Pull vertices smoothly toward the wall anchor (ax, ay) while keeping wall-embed anchored
    const scaledPoly: Vec2[] = basePoly.map(([x, y]) => {
      const proj = x * ux + y * uy;
      if (proj >= maxProj - 0.9) {
        // Keep wall anchor embedded so slice merges cleanly with shell
        return [x, y] as Vec2;
      }
      const dx = x - ax;
      const dy = y - ay;
      // Blend inward radial & lateral scale smoothly
      const latScale = 0.35 + 0.65 * domeFactor;
      const alongU = dx * ux + dy * uy;
      const alongT = -dx * uy + dy * ux;
      const newU = alongU * domeFactor;
      const newT = alongT * latScale;
      return [
        ax + newU * ux - newT * uy,
        ay + newU * uy + newT * ux,
      ] as Vec2;
    });

    const cs = tracker.track(wasm.CrossSection.ofPolygons([ensureCCW(scaledPoly)]));
    if (cs.isEmpty()) continue;
    const dz = z1 - z0 + 0.08;
    const ext = tracker.track(cs.extrude(dz));
    slices.push(tracker.track(ext.translate([0, 0, Math.max(0, z0 - 0.04)])));
  }

  if (slices.length === 0) return null;
  const merged = slices.length === 1 ? slices[0] : tracker.track(wasm.Manifold.union(slices));
  const clipped = tracker.track(merged.intersect(outerClip));
  // Ensure radialDepth referenced cleanly
  void radialDepth;
  return clipped.isEmpty() ? null : clipped;
}

/**
 * Carves 4 shallow smooth radial resin-escape relief notches across ONLY the
 * 360° lock-ring (stopping 0.8 mm inside the inner cylinder wall so the outer
 * housing remains 100% leak-proof during silicone pours).
 */
function applyResinReliefVents(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  frame: Manifold,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
): Manifold {
  if (!config.enableResinReliefVents || !config.enableLockRing) return frame;

  const isRound =
    layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';
  const ventWidth = 2.4;
  const ventDepthZ = Math.min(2.2, Math.max(1.2, config.lockRingHeightMm * 0.32));
  const ventPeakZ = ventDepthZ + ventWidth * 0.5; // 45° peaked roof = support-free!

  // Cross-section in (tangent, z) for a 45°-peaked gable channel starting slightly below Z=0
  const hw = ventWidth * 0.5;
  const channelProfile: Vec2[] = [
    [-hw, -0.3],
    [hw, -0.3],
    [hw, ventDepthZ],
    [0, ventPeakZ],
    [-hw, ventDepthZ],
  ];
  const channelCS = tracker.track(wasm.CrossSection.ofPolygons([ensureCCW(channelProfile)]));
  const cutters: Manifold[] = [];

  if (isRound) {
    const innerR = layout.innerDiameterMm * 0.5;
    const ringInnerR = Math.max(8, innerR - config.lockRingWidthMm);
    const radialStart = Math.max(4, ringInnerR - 3.0);
    // Stop strictly inside innerR - 0.8 so the main housing wall is NEVER pierced!
    const radialEnd = Math.max(radialStart + 1.5, innerR - 0.8);
    const len = radialEnd - radialStart;

    const rawBar = tracker.track(channelCS.extrude(len));
    // Extrude runs along +Z; rotate so extrusion runs radially along +X, while profile Y maps to +Z!
    // Rotate X by +90° -> profile (x, y) -> (x, 0, y), extrusion +Z -> -Y; then rotate Z by +90° -> extrusion runs along +X!
    const radialBar = tracker.track(
      tracker.track(rawBar.rotate([90, 0, 0])).rotate([0, 0, 90]),
    );
    const shifted = tracker.track(radialBar.translate([radialStart, 0, 0]));

    for (const deg of [30, 152, 266, 356]) {
      cutters.push(tracker.track(shifted.rotate([0, 0, deg])));
    }
  } else {
    const hwRect = layout.innerWidthMm * 0.5;
    const hdRect = layout.innerDepthMm * 0.5;
    const rw = config.lockRingWidthMm;
    const len = Math.max(2.0, rw + 2.2);
    const rawBar = tracker.track(channelCS.extrude(len));
    const radialBar = tracker.track(
      tracker.track(rawBar.rotate([90, 0, 0])).rotate([0, 0, 90]),
    );

    // 4 vents on clear straight wall zones (Left -X, Top-Right +Y, Bottom-Right -Y, Top-Left +Y)
    const offX = Math.min(20, Math.max(10, hwRect - layout.cornerRadiusMm - 4));
    const specs: Array<{ x: number; y: number; deg: number }> = [
      { x: -(hwRect - 0.8 - len), y: 0, deg: 180 },
      { x: offX, y: hdRect - 0.8 - len, deg: 90 },
      { x: offX, y: -(hdRect - 0.8 - len), deg: 270 },
      { x: -offX, y: hdRect - 0.8 - len, deg: 90 },
    ];
    for (const sp of specs) {
      const rotated = tracker.track(radialBar.rotate([0, 0, sp.deg]));
      const dx = Math.cos((sp.deg * Math.PI) / 180);
      const dy = Math.sin((sp.deg * Math.PI) / 180);
      const startX =
        sp.deg === 180 ? -(hwRect - 0.8) + len : sp.x;
      const startY =
        sp.deg === 90
          ? hdRect - 0.8 - len
          : sp.deg === 270
            ? -(hdRect - 0.8) + len
            : sp.y;
      void dx;
      void dy;
      cutters.push(tracker.track(rotated.translate([startX, startY, 0])));
    }
  }

  if (cutters.length === 0) return frame;
  const combined = cutters.length === 1 ? cutters[0] : tracker.track(wasm.Manifold.union(cutters));
  return tracker.track(frame.subtract(combined));
}

/**
 * Adds a sleek external vertical locator rib on the outer housing wall directly
 * behind the 90° (+Y) Master Twin-Dome so dicemakers can visually line up the
 * silicone cap in 1 second without flipping the lid over.
 */
function buildAlignmentIndexRib(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
): Manifold | null {
  if (!config.enableAlignmentIndex) return null;

  const isRound =
    layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';
  const ribW = 3.2;
  const ribProud = 1.15;
  const ribEmbed = 1.1;
  const ribH = Math.min(11.0, layout.totalHeightMm * 0.26);
  const hw = ribW * 0.5;

  // Rounded half-pill cross-section extending along +Y (90°)
  const pts: Vec2[] = [
    [-hw, -ribEmbed],
    [hw, -ribEmbed],
  ];
  const arcSteps = 8;
  for (let i = 0; i <= arcSteps; i++) {
    const a = (Math.PI * i) / arcSteps;
    pts.push([hw * Math.cos(a), ribProud * Math.sin(a)]);
  }

  const cs = tracker.track(wasm.CrossSection.ofPolygons([ensureCCW(pts)]));
  if (cs.isEmpty()) return null;

  // Taper top 1.6 mm cleanly at 45° so the external rib prints 100% support-free
  const straightH = Math.max(3.0, ribH - 1.6);
  const baseRib = tracker.track(cs.extrude(straightH));
  const capRib = tracker.track(cs.extrude(1.65, 1, 0, [0.25, 0.25]));
  const topCap = tracker.track(capRib.translate([0, 0, straightH - 0.05]));
  const rib = tracker.track(baseRib.add(topCap));

  const outerY = isRound ? layout.outerDiameterMm * 0.5 : layout.outerDepthMm * 0.5;
  return tracker.track(rib.translate([0, outerY, 0]));
}

function buildSingleTaperedKey(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  key: MoldKeyFootprint,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
  slopeRatio: number,
  outerClip: Manifold,
): Manifold | null {
  if (key.polygon2D.length < 3) return null;

  const keyStraightH = clamp(config.keyDepthMm, 2.0, layout.totalHeightMm - 8.0);
  const taperH = Math.min(
    layout.totalHeightMm - keyStraightH - 3.0,
    Math.max(1.5, key.maxProtrusionMm * slopeRatio),
  );
  const fullH = keyStraightH + Math.max(0.5, taperH);

  const cs = tracker.track(wasm.CrossSection.ofPolygons([ensureCCW(key.polygon2D)]));
  if (cs.isEmpty()) return null;
  const rawBlock = tracker.track(cs.extrude(fullH));

  // Build an inward-tilted clipping box so the key top slopes down from wall -> inward tip at <= taperDeg
  const rad = (key.anchorAngleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);

  // Measure radial projection range of key along outward wall normal u
  let minProj = Infinity;
  for (const [x, y] of key.polygon2D) {
    const p = x * ux + y * uy;
    if (p < minProj) minProj = p;
  }

  // Tilted top clipping plane passes through (minProj * u, z = keyStraightH) and rises along +u at slopeRatio
  const boxSize = Math.max(layout.outerWidthMm, layout.outerDepthMm, layout.outerDiameterMm) * 2.5;
  const tiltDeg = clamp(90 - config.keyTaperDeg, 25, 65);
  // Start with a large box occupying z <= 0, tilt so +X rises by tiltDeg, then rotate around Z to align +X with +u
  const baseCube = tracker.track(wasm.Manifold.cube([boxSize, boxSize, boxSize], true));
  const belowPlane = tracker.track(baseCube.translate([0, 0, -boxSize * 0.5]));
  // Rotating around Y by -tiltDeg raises the +X side in +Z!
  const tilted = tracker.track(belowPlane.rotate([0, -tiltDeg, 0]));
  const oriented = tracker.track(tilted.rotate([0, 0, key.anchorAngleDeg]));
  const positionedClip = tracker.track(
    oriented.translate([minProj * ux, minProj * uy, keyStraightH]),
  );

  const tapered = tracker.track(rawBlock.intersect(positionedClip));
  const clipped = tracker.track(tapered.intersect(outerClip));
  return clipped.isEmpty() ? null : clipped;
}

function buildPolygonsBounds(polys: Vec2[][]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const poly of polys) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Maps a planar extruded relief Manifold (XY centered, Z in [zMin, zMax])
 * onto the outer wall of a cylinder at `baseAngleRad` & `centerZ`.
 * Uses positive-Jacobian cylindrical coordinates (det J = r / outerR > 0)
 * so normals stay strictly outward and text/logos read upright and un-mirrored.
 */
function wrapReliefOnCylinder(
  tracker: WasmTracker,
  planarSolid: Manifold,
  outerR: number,
  baseAngleRad: number,
  centerZ: number,
  detail: MeshDetailLevel,
): Manifold {
  const refineLen = detail === 'preview' ? 2.4 : 1.15;
  const refined = tracker.track(planarSolid.refineToLength(refineLen));
  return tracker.track(
    refined.warpBatch((verts, count) => {
      for (let i = 0; i < count * 3; i += 3) {
        const x = verts[i];
        const y = verts[i + 1];
        const z = verts[i + 2];
        const theta = baseAngleRad + x / outerR;
        const r = outerR + z;
        verts[i] = r * Math.cos(theta);
        verts[i + 1] = r * Math.sin(theta);
        verts[i + 2] = centerZ + y;
      }
    }),
  );
}

/**
 * Places a planar extruded relief onto one of the 4 flat exterior walls of a rounded rectangle.
 * face: 'front' (-Y), 'back' (+Y), 'right' (+X), 'left' (-X)
 */
function placeReliefOnRectWall(
  tracker: WasmTracker,
  planarSolid: Manifold,
  face: 'front' | 'back' | 'right' | 'left',
  outerW: number,
  outerD: number,
  centerZ: number,
): Manifold {
  // Planar solid has +X right, +Y up, +Z outward normal.
  // Rotate X by +90° -> +X right, +Y -> +Z (up), +Z -> -Y (front outward normal!).
  const upright = tracker.track(planarSolid.rotate([90, 0, 0]));
  if (face === 'front') {
    return tracker.track(upright.translate([0, -outerD * 0.5, centerZ]));
  }
  if (face === 'back') {
    const rot = tracker.track(upright.rotate([0, 0, 180]));
    return tracker.track(rot.translate([0, outerD * 0.5, centerZ]));
  }
  if (face === 'right') {
    const rot = tracker.track(upright.rotate([0, 0, 90]));
    return tracker.track(rot.translate([outerW * 0.5, 0, centerZ]));
  }
  const rot = tracker.track(upright.rotate([0, 0, -90]));
  return tracker.track(rot.translate([-outerW * 0.5, 0, centerZ]));
}

function applyOuterBranding(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  shell: Manifold,
  project: DiceProjectState,
  layout: MoldLayoutSolution,
  font: Font | null,
  detail: MeshDetailLevel,
): Manifold {
  const config = project.moldFrame;
  const isRound =
    layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';
  const outerR = layout.outerDiameterMm * 0.5;
  const H = layout.totalHeightMm;

  const embossParts: Manifold[] = [];
  const debossParts: Manifold[] = [];

  const embedDepth = 1.25;
  const maxDeboss = Math.min(config.outerSvgReliefMm, Math.max(0.4, layout.wallThicknessMm * 0.38));
  const relief = clamp(config.outerSvgReliefMm, 0.3, 3.0);

  // Pick a balanced vertical Z center that avoids the bottom rim & top rim
  const safeMarginZ = 5.0;
  const maxLogoH = Math.max(8, H - 2 * safeMarginZ);
  const logoH = clamp(config.outerSvgHeightMm, 8, maxLogoH);
  const centerZ = clamp(H * 0.5, safeMarginZ + logoH * 0.5, H - safeMarginZ - logoH * 0.5);

  // 1) Outer SVG Emblems
  if (config.enableOuterSvg && config.outerSvgCount > 0) {
    const svgAsset =
      project.svgAssets.find((a) => a.id === config.outerSvgId) ?? project.svgAssets[0];
    if (svgAsset) {
      const unitPolys = parseSvgToNormalizedPolygons(svgAsset.svgContent);
      if (unitPolys.length > 0) {
        // Clamp width so logo stays clean on flat rect walls or cylinder arcs
        const maxWidthMm = isRound
          ? Math.min(logoH * 1.4, (outerR * Math.PI) / Math.max(2, config.outerSvgCount) * 0.72)
          : Math.max(10, Math.min(layout.outerWidthMm, layout.outerDepthMm) - 2 * layout.cornerRadiusMm - 6);
        const scaledPolys = unitPolys.map((poly) =>
          poly.map(([x, y]) => [x * logoH, y * logoH] as Vec2),
        );
        const b = buildPolygonsBounds(scaledPolys);
        const wSpan = Math.max(0.1, b.maxX - b.minX);
        const fitScale = wSpan > maxWidthMm ? maxWidthMm / wSpan : 1.0;
        const finalPolys =
          fitScale < 0.999
            ? scaledPolys.map((poly) =>
                poly.map(([x, y]) => [x * fitScale, y * fitScale] as Vec2),
              )
            : scaledPolys;

        const svgCS = tracker.track(wasm.CrossSection.ofPolygons(finalPolys, 'EvenOdd'));
        if (!svgCS.isEmpty()) {
          const isEmboss = config.outerSvgStyle === 'emboss';
          const extrudeH = isEmboss ? embedDepth + relief : embedDepth + maxDeboss;
          const zShift = isEmboss ? -embedDepth : -maxDeboss;
          const rawSolid = tracker.track(svgCS.extrude(extrudeH, 2));
          const planarSolid = tracker.track(rawSolid.translate([0, 0, zShift]));

          if (isRound) {
            const baseAngles =
              config.outerSvgCount === 1
                ? [90]
                : config.outerSvgCount === 2
                  ? [0, 180]
                  : [0, 90, 180, 270];
            // If outer Set Name label is enabled on front (270°), skip 270° logo to prevent overlap
            const angles = config.enableOuterLabel
              ? baseAngles.filter((a) => a !== 270)
              : baseAngles;
            for (const deg of angles) {
              const wrapped = wrapReliefOnCylinder(
                tracker,
                planarSolid,
                outerR,
                (deg * Math.PI) / 180,
                centerZ,
                detail,
              );
              if (isEmboss) embossParts.push(wrapped);
              else debossParts.push(wrapped);
            }
          } else {
            const allFaces: Array<'front' | 'back' | 'right' | 'left'> =
              config.outerSvgCount === 1
                ? ['back']
                : config.outerSvgCount === 2
                  ? ['front', 'back']
                  : ['front', 'back', 'right', 'left'];
            const faces = config.enableOuterLabel
              ? allFaces.filter((f) => f !== 'front')
              : allFaces;
            for (const face of faces) {
              const placed = placeReliefOnRectWall(
                tracker,
                planarSolid,
                face,
                layout.outerWidthMm,
                layout.outerDepthMm,
                centerZ,
              );
              if (isEmboss) embossParts.push(placed);
              else debossParts.push(placed);
            }
          }
        }
      }
    }
  }

  // 2) Optional Outer Set Name / Size Label Text
  if (config.enableOuterLabel && font) {
    const defaultLabel = `${project.setName.replace(/_/g, ' ').trim()} · ${Math.round(
      isRound ? layout.outerDiameterMm : layout.outerWidthMm,
    )}mm`;
    const rawLabel = (config.outerLabelText.trim() || defaultLabel).slice(0, 28);
    // Double internal spaces slightly so word gaps remain crisp on curved 3D-printed cylinder walls
    const labelText = rawLabel.replace(/\s+/g, '  ');
    if (labelText.length > 0) {
      const rawTextPolys = textToPolygonsMm(font, labelText, 10.0, 0.05, 'none');
      if (rawTextPolys.length > 0) {
        const b = buildPolygonsBounds(rawTextPolys);
        const textW = Math.max(0.1, b.maxX - b.minX);
        const textH = Math.max(0.1, b.maxY - b.minY);
        const maxArcW = isRound
          ? outerR * ((105 * Math.PI) / 180)
          : Math.max(14, layout.outerWidthMm - 2 * layout.cornerRadiusMm - 8);
        const maxH = Math.min(11.0, H * 0.22);
        const scale = Math.min(maxArcW / textW, maxH / textH, 1.15);
        const finalPolys = rawTextPolys.map((poly) =>
          poly.map(([x, y]) => [x * scale, y * scale] as Vec2),
        );
        const textCS = tracker.track(wasm.CrossSection.ofPolygons(finalPolys, 'EvenOdd'));
        if (!textCS.isEmpty()) {
          const isEmboss = config.outerLabelStyle === 'emboss';
          const labelRelief = Math.min(relief, 1.2);
          const labelDeboss = Math.min(maxDeboss, 1.0);
          const extrudeH = isEmboss ? embedDepth + labelRelief : embedDepth + labelDeboss;
          const zShift = isEmboss ? -embedDepth : -labelDeboss;
          const rawSolid = tracker.track(textCS.extrude(extrudeH, 2));
          const planarSolid = tracker.track(rawSolid.translate([0, 0, zShift]));

          // Sit neatly below the Base Pour witness ring so horizontal rings never slice across letters
          const preferredZ = config.enableOuterPourRings
            ? Math.min(H * 0.42, layout.basePourHeightMm - (textH * scale) * 0.65 - 2.2)
            : H * 0.5;
          const labelCenterZ = clamp(preferredZ, 7.5, H - 7.5);
          const placed = isRound
            ? wrapReliefOnCylinder(
                tracker,
                planarSolid,
                outerR,
                (270 * Math.PI) / 180,
                labelCenterZ,
                detail,
              )
            : placeReliefOnRectWall(
                tracker,
                planarSolid,
                'front',
                layout.outerWidthMm,
                layout.outerDepthMm,
                labelCenterZ,
              );

          if (isEmboss) embossParts.push(placed);
          else debossParts.push(placed);
        }
      }
    }
  }

  let current = shell;
  if (embossParts.length > 0) {
    current = tracker.track(wasm.Manifold.union([current, ...embossParts]));
  }
  if (debossParts.length > 0) {
    const cutters =
      debossParts.length === 1 ? debossParts[0] : tracker.track(wasm.Manifold.union(debossParts));
    current = tracker.track(current.subtract(cutters));
  }
  return current;
}

export interface GenerateMoldFrameOptions {
  detail?: MeshDetailLevel;
  dieVolumeMap?: Record<string, number>;
}

/**
 * Generates a watertight, support-free, true 1.00x mm push-through Mold Frame
 * sitting flat with keys & lock-ring on Z = 0.
 */
export async function generateMoldFrameGeometry(
  project: DiceProjectState,
  font: Font | null,
  options: GenerateMoldFrameOptions = {},
): Promise<GeneratedMoldFrameResult> {
  const t0 = performance.now();
  const detail: MeshDetailLevel = options.detail ?? 'full';
  const wasm = await getManifold();
  const layout = solveMoldLayout(project, options.dieVolumeMap);
  const config = project.moldFrame;
  const tracker = new WasmTracker();

  try {
    const isRound =
      layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';
    let frame = isRound
      ? buildRoundShell(wasm, tracker, layout, config, detail)
      : buildRoundedRectShell(wasm, tracker, layout, config, detail);

    const keysM = buildKeysManifold(wasm, tracker, layout, config, detail);
    if (keysM) {
      frame = tracker.track(frame.add(keysM));
    }

    frame = applyResinReliefVents(wasm, tracker, frame, layout, config);

    const indexRib = buildAlignmentIndexRib(wasm, tracker, layout, config);
    if (indexRib) {
      frame = tracker.track(frame.add(indexRib));
    }

    frame = applyOuterBranding(wasm, tracker, frame, project, layout, font, detail);

    const frameMesh = manifoldToMeshBufferData(frame, { computeNormals: true });
    return {
      frameMesh,
      layout,
      detail,
      generationMs: Math.round(performance.now() - t0),
    };
  } finally {
    tracker.disposeAll();
  }
}
