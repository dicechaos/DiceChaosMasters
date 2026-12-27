import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { Font } from 'opentype.js';
import type {
  DiceProjectState,
  GeneratedMoldFrameResult,
  MeshDetailLevel,
  MoldFrameConfig,
  MoldKeyFootprint,
  MoldLayoutSolution,
  MoldLogoSide,
  Vec2,
} from '../../types/dice';
import { getDiceChaosAppLogoPolygons } from '../assets/diceChaosAppLogo';
import { getDiceChaosWatermarkPolygons } from '../assets/diceChaosWatermark';
import { manifoldToMeshBufferData } from '../generator';
import { getManifold } from '../manifoldInstance';
import { textToPolygonsMm } from '../typography/glyphBuilder';
import {
  computeOuterWallProfile,
  ensureCCW,
  sampleOuterWallAtZ,
  solveMoldLayout,
  type OuterWallKnot,
  type OuterWallProfileSpec,
} from './moldLayout';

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

function buildOuterKnotsWithWitnessBands(
  baseKnots: readonly OuterWallKnot[],
  witnessZs: readonly number[],
  H: number,
): OuterWallKnot[] {
  const bandHalfH = 0.65;
  const bandRelief = 0.55;
  const validWitness: number[] = [];
  for (const wz of witnessZs) {
    if (wz < 4 || wz > H - 4) continue;
    if (validWitness.some((prev) => Math.abs(prev - wz) < 1.8)) continue;
    validWitness.push(wz);
  }

  const raw: Array<{ z: number; wallMm: number; isWitness: boolean }> = [];
  for (const k of baseKnots) {
    const isEndpoint = k.z <= 0.01 || k.z >= H - 0.01;
    if (
      !isEndpoint &&
      validWitness.some((wz) => Math.abs(k.z - wz) < bandHalfH + 0.08)
    ) {
      continue;
    }
    raw.push({ z: k.z, wallMm: k.wallMm, isWitness: false });
  }

  for (const wz of validWitness) {
    const zLo = Math.max(0.1, wz - bandHalfH);
    const zHi = Math.min(H - 0.1, wz + bandHalfH);
    raw.push({ z: zLo, wallMm: sampleOuterWallAtZ(zLo, baseKnots), isWitness: true });
    raw.push({ z: wz, wallMm: sampleOuterWallAtZ(wz, baseKnots) + bandRelief, isWitness: true });
    raw.push({ z: zHi, wallMm: sampleOuterWallAtZ(zHi, baseKnots), isWitness: true });
  }

  raw.sort((a, b) => a.z - b.z);
  const merged: OuterWallKnot[] = [];
  for (const pt of raw) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(pt.z - prev.z) < 0.04) {
      if (pt.isWitness) {
        prev.wallMm = Math.max(prev.wallMm, pt.wallMm);
      }
      continue;
    }
    merged.push({ z: pt.z, wallMm: pt.wallMm });
  }
  if (merged.length > 0) {
    merged[0].z = 0;
    merged[merged.length - 1].z = H;
  }
  return merged;
}

/**
 * Builds a single-revolution watertight round push-through mold housing
 * with strictly vertical 0° inner bore, optional 360° rounded/beveled lock-ring,
 * selectable outer wall profile (flanged_slim / smooth_taper / straight),
 * and subtle outer pour-level witness bands.
 */
function buildRoundShell(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
  wallSpec: OuterWallProfileSpec,
  detail: MeshDetailLevel,
): Manifold {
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
  const outerKnots = buildOuterKnotsWithWitnessBands(wallSpec.knots, witnessZs, H);

  // Build CCW closed meridian profile in (r, z) half-plane (r > 0)
  const profile: Vec2[] = [];
  profile.push([bottomInnerR, 0]);
  for (const knot of outerKnots) {
    profile.push([innerR + knot.wallMm, knot.z]);
  }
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
 * strictly vertical inner cavity, selectable outer wall profile
 * (flanged_slim / smooth_taper / straight), beveled inner perimeter lock-ring,
 * and integrated outer pour-level witness bands.
 */
function buildRoundedRectShell(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
  wallSpec: OuterWallProfileSpec,
  detail: MeshDetailLevel,
): Manifold {
  const segs = detail === 'preview' ? 20 : 40;
  const outerW = layout.outerWidthMm;
  const outerD = layout.outerDepthMm;
  const innerW = layout.innerWidthMm;
  const innerD = layout.innerDepthMm;
  const innerR = Math.max(1.5, layout.cornerRadiusMm - layout.wallThicknessMm);
  const outerR = clamp(innerR + layout.wallThicknessMm, 0.5, Math.min(outerW, outerD) * 0.48);
  const H = layout.totalHeightMm;

  const witnessZs = getWitnessRingHeights(layout, config);
  const outerKnots = buildOuterKnotsWithWitnessBands(wallSpec.knots, witnessZs, H);
  const K = Math.max(1, outerKnots.length - 1);

  const outerCS = makeRoundedRectCS(wasm, tracker, outerW, outerD, outerR, segs);
  const innerCS = makeRoundedRectCS(wasm, tracker, innerW, innerD, innerR, segs);

  const coreHalfW = Math.max(0, outerW * 0.5 - outerR);
  const coreHalfD = Math.max(0, outerD * 0.5 - outerR);
  const rawOuterSolid = tracker.track(outerCS.extrude(K, K));
  const warpedOuter = tracker.track(
    rawOuterSolid.warpBatch((verts, count) => {
      for (let i = 0; i < count * 3; i += 3) {
        const x = verts[i];
        const y = verts[i + 1];
        const k = clamp(Math.round(verts[i + 2]), 0, K);
        const knot = outerKnots[k];
        const inset = layout.wallThicknessMm - knot.wallMm;
        const px = clamp(x, -coreHalfW, coreHalfW);
        const py = clamp(y, -coreHalfD, coreHalfD);
        const dx = x - px;
        const dy = y - py;
        const dist = Math.hypot(dx, dy);
        if (dist > 1e-4) {
          const newDist = Math.max(0.25, dist - inset);
          const scale = newDist / dist;
          verts[i] = px + dx * scale;
          verts[i + 1] = py + dy * scale;
        }
        verts[i + 2] = knot.z;
      }
    }),
  );

  const innerHole = tracker.track(
    tracker.track(innerCS.extrude(H + 2)).translate([0, 0, -1]),
  );
  const parts: Manifold[] = [tracker.track(warpedOuter.subtract(innerHole))];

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
  wallSpec: OuterWallProfileSpec,
  detail: MeshDetailLevel,
): Manifold | null {
  if (layout.keyFootprints.length === 0) return null;

  const isRound =
    layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';
  const taperDeg = clamp(config.keyTaperDeg, 25, 65);
  const slopeRatio = 1 / Math.max(0.25, Math.tan((taperDeg * Math.PI) / 180));
  const H = layout.totalHeightMm;

  // Clip envelope against the minimum wall thickness so no key ever pokes through a slim wall
  const minWall = Math.min(wallSpec.baseWallMm, wallSpec.upperWallMm);
  const safeEmbed = Math.max(0.6, minWall - 0.35);
  const segs = detail === 'preview' ? 64 : 128;
  let outerClip: Manifold;
  if (isRound) {
    const clipR = layout.innerDiameterMm * 0.5 + safeEmbed;
    outerClip = tracker.track(wasm.Manifold.cylinder(H + 2, clipR, clipR, segs));
    outerClip = tracker.track(outerClip.translate([0, 0, -1]));
  } else {
    const innerR = Math.max(1.5, layout.cornerRadiusMm - layout.wallThicknessMm);
    const clipCS = makeRoundedRectCS(
      wasm,
      tracker,
      layout.innerWidthMm + 2 * safeEmbed,
      layout.innerDepthMm + 2 * safeEmbed,
      Math.max(1.0, innerR + safeEmbed),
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
  wallSpec: OuterWallProfileSpec,
): Manifold | null {
  if (!config.enableAlignmentIndex) return null;

  const isRound =
    layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';
  const ribW = 3.2;
  const ribProud = 1.15;
  const ribEmbed = Math.min(wallSpec.baseWallMm * 0.55, 1.8);
  const ribH =
    wallSpec.effectiveProfile === 'flanged_slim'
      ? Math.max(4.8, Math.min(wallSpec.flangeHeightMm - 0.1, 9.5))
      : Math.min(10.0, layout.totalHeightMm * 0.24);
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
 * onto the outer wall of a cylinder following the exact Z-varying outer wall profile
 * (flanged_slim, smooth_taper, or straight). Uses positive-Jacobian coordinates so
 * normals stay strictly outward and text/logos read upright and un-mirrored.
 */
function wrapReliefOnCylinder(
  tracker: WasmTracker,
  planarSolid: Manifold,
  innerR: number,
  baseKnots: readonly OuterWallKnot[],
  baseAngleRad: number,
  centerZ: number,
  detail: MeshDetailLevel,
  maxRefineLen?: number,
): Manifold {
  const refineLen = maxRefineLen ?? (detail === 'preview' ? 2.4 : 1.15);
  const refined = tracker.track(planarSolid.refineToLength(refineLen));
  return tracker.track(
    refined.warpBatch((verts, count) => {
      for (let i = 0; i < count * 3; i += 3) {
        const x = verts[i];
        const y = verts[i + 1];
        const z = verts[i + 2];
        const worldZ = centerZ + y;
        const localOuterR = innerR + sampleOuterWallAtZ(worldZ, baseKnots);
        const theta = baseAngleRad + x / localOuterR;
        const r = localOuterR + z;
        verts[i] = r * Math.cos(theta);
        verts[i + 1] = r * Math.sin(theta);
        verts[i + 2] = worldZ;
      }
    }),
  );
}

/**
 * Places a planar extruded relief onto one of the 4 flat exterior walls of a rounded rectangle,
 * conforming flush to flanged_slim, smooth_taper, or straight outer wall profiles.
 * face: 'front' (-Y), 'back' (+Y), 'right' (+X), 'left' (-X)
 */
function placeReliefOnRectWall(
  tracker: WasmTracker,
  planarSolid: Manifold,
  face: 'front' | 'back' | 'right' | 'left',
  innerW: number,
  innerD: number,
  wallSpec: OuterWallProfileSpec,
  centerZ: number,
  detail: MeshDetailLevel,
): Manifold {
  // Shift planar Z (outward normal before rotation) by the exact local outer wall thickness at worldZ = centerZ + y
  const source =
    wallSpec.effectiveProfile !== 'straight'
      ? tracker.track(planarSolid.refineToLength(detail === 'preview' ? 3.0 : 1.5))
      : planarSolid;
  const conformed = tracker.track(
    source.warpBatch((verts, count) => {
      for (let i = 0; i < count * 3; i += 3) {
        const worldZ = centerZ + verts[i + 1];
        verts[i + 2] += sampleOuterWallAtZ(worldZ, wallSpec.knots);
      }
    }),
  );

  // Planar solid has +X right, +Y up, +Z outward normal.
  // Rotate X by +90° -> +X right, +Y -> +Z (up), +Z -> -Y (front outward normal!).
  const upright = tracker.track(conformed.rotate([90, 0, 0]));
  if (face === 'front') {
    return tracker.track(upright.translate([0, -innerD * 0.5, centerZ]));
  }
  if (face === 'back') {
    const rot = tracker.track(upright.rotate([0, 0, 180]));
    return tracker.track(rot.translate([0, innerD * 0.5, centerZ]));
  }
  if (face === 'right') {
    const rot = tracker.track(upright.rotate([0, 0, 90]));
    return tracker.track(rot.translate([innerW * 0.5, 0, centerZ]));
  }
  const rot = tracker.track(upright.rotate([0, 0, -90]));
  return tracker.track(rot.translate([-innerW * 0.5, 0, centerZ]));
}

function applyOuterBranding(
  wasm: ManifoldToplevel,
  tracker: WasmTracker,
  shell: Manifold,
  project: DiceProjectState,
  layout: MoldLayoutSolution,
  wallSpec: OuterWallProfileSpec,
  font: Font | null,
  detail: MeshDetailLevel,
): Manifold {
  const config = project.moldFrame;
  const isRound =
    layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';
  const innerR = layout.innerDiameterMm * 0.5;
  const H = layout.totalHeightMm;

  const embossParts: Manifold[] = [];
  const debossParts: Manifold[] = [];

  // Pick a balanced vertical zone that avoids bottom flange chamfer, base-rim watermark & top stiffening collar
  const useSlimBand =
    wallSpec.effectiveProfile === 'flanged_slim' &&
    wallSpec.slimEndZ - wallSpec.slimStartZ >= 14;
  const safeBottomZ = useSlimBand ? wallSpec.slimStartZ + 1.2 : 7.2;
  const safeTopZ = useSlimBand ? wallSpec.slimEndZ - 1.2 : H - 4.0;
  const relief = clamp(config.outerSvgReliefMm, 0.3, 3.0);

  // 1) Always-on Dice Chaos Masters App Logo (locked to official App Logo SVG, at least 1 side)
  {
    const unitPolys = getDiceChaosAppLogoPolygons();
    if (unitPolys.length > 0) {
      const validSideSet = new Set<MoldLogoSide>(['front', 'back', 'left', 'right']);
      const rawSides: MoldLogoSide[] = [];
      for (const s of config.outerSvgSides ?? []) {
        if (validSideSet.has(s) && !rawSides.includes(s)) rawSides.push(s);
      }
      if (rawSides.length === 0) rawSides.push('front');

      const angleOffsetDeg = isRound
        ? clamp(config.outerSvgAngleOffsetDeg ?? 0, -45, 45)
        : 0;
      const vAlign = config.outerSvgVerticalAlign ?? 'below_pour';

      // Avoid overlapping optional front Set Name label when both occupy lower front wall
      let activeSides = rawSides;
      let forceUpperForFrontOverlap = false;
      if (config.enableOuterLabel && vAlign !== 'upper' && (!isRound || Math.abs(angleOffsetDeg) < 22)) {
        if (rawSides.length > 1) {
          activeSides = rawSides.filter((s) => s !== 'front');
        } else if (rawSides[0] === 'front') {
          forceUpperForFrontOverlap = true;
        }
      }

      const effectiveAlign = forceUpperForFrontOverlap ? 'upper' : vAlign;
      let effectiveLogoH: number;
      let logoCenterZ: number;

      if (
        effectiveAlign === 'below_pour' &&
        config.enableOuterPourRings &&
        layout.basePourHeightMm - 1.4 - safeBottomZ >= 10
      ) {
        const bandTop = layout.basePourHeightMm - 1.4;
        effectiveLogoH = clamp(config.outerSvgHeightMm, 8, Math.max(8, bandTop - safeBottomZ));
        logoCenterZ = (safeBottomZ + bandTop) * 0.5;
      } else if (effectiveAlign === 'below_pour') {
        effectiveLogoH = clamp(config.outerSvgHeightMm, 8, Math.max(8, safeTopZ - safeBottomZ));
        logoCenterZ = clamp(
          safeBottomZ + (safeTopZ - safeBottomZ) * 0.42,
          safeBottomZ + effectiveLogoH * 0.5,
          safeTopZ - effectiveLogoH * 0.5,
        );
      } else if (effectiveAlign === 'upper') {
        effectiveLogoH = clamp(config.outerSvgHeightMm, 8, Math.max(8, safeTopZ - safeBottomZ));
        logoCenterZ = clamp(
          safeTopZ - effectiveLogoH * 0.5,
          safeBottomZ + effectiveLogoH * 0.5,
          safeTopZ - effectiveLogoH * 0.5,
        );
      } else {
        effectiveLogoH = clamp(config.outerSvgHeightMm, 8, Math.max(8, safeTopZ - safeBottomZ));
        logoCenterZ = (safeBottomZ + safeTopZ) * 0.5;
      }

      const logoZoneWall = sampleOuterWallAtZ(logoCenterZ, wallSpec.knots);
      const logoEmbed = Math.min(1.15, Math.max(0.55, logoZoneWall * 0.45));
      const logoDeboss = Math.min(config.outerSvgReliefMm, Math.max(0.4, logoZoneWall * 0.38));
      const logoOuterR = innerR + logoZoneWall;

      const maxWidthMm = isRound
        ? Math.min(
            effectiveLogoH * 1.35,
            ((logoOuterR * Math.PI) / Math.max(2, activeSides.length)) * 0.72,
          )
        : Math.max(
            10,
            Math.min(layout.outerWidthMm, layout.outerDepthMm) - 2 * layout.cornerRadiusMm - 6,
          );
      const ub = buildPolygonsBounds(unitPolys);
      const uW = Math.max(1e-4, ub.maxX - ub.minX);
      const uH = Math.max(1e-4, ub.maxY - ub.minY);
      const scale = Math.min(effectiveLogoH / uH, maxWidthMm / uW);
      const finalPolys = unitPolys.map((poly) =>
        poly.map(([x, y]) => [x * scale, y * scale] as Vec2),
      );

      const svgCS = tracker.track(wasm.CrossSection.ofPolygons(finalPolys, 'EvenOdd'));
      if (!svgCS.isEmpty()) {
        const isEmboss = config.outerSvgStyle === 'emboss';
        const extrudeH = isEmboss ? logoEmbed + relief : logoEmbed + logoDeboss;
        const zShift = isEmboss ? -logoEmbed : -logoDeboss;
        const rawSolid = tracker.track(svgCS.extrude(extrudeH, 2));
        const planarSolid = tracker.track(rawSolid.translate([0, 0, zShift]));

        const sideToBaseAngle: Record<MoldLogoSide, number> = {
          right: 0,
          back: 90,
          left: 180,
          front: 270,
        };

        if (isRound) {
          for (const side of activeSides) {
            const deg = sideToBaseAngle[side] + angleOffsetDeg;
            const wrapped = wrapReliefOnCylinder(
              tracker,
              planarSolid,
              innerR,
              wallSpec.knots,
              (deg * Math.PI) / 180,
              logoCenterZ,
              detail,
              detail === 'preview' ? 1.8 : 0.95,
            );
            if (isEmboss) embossParts.push(wrapped);
            else debossParts.push(wrapped);
          }
        } else {
          for (const face of activeSides) {
            const placed = placeReliefOnRectWall(
              tracker,
              planarSolid,
              face,
              layout.innerWidthMm,
              layout.innerDepthMm,
              wallSpec,
              logoCenterZ,
              detail,
            );
            if (isEmboss) embossParts.push(placed);
            else debossParts.push(placed);
          }
        }
      }
    }
  }

  // 2) Optional Outer Set Name / Size Label Text
  const labelZoneWall = sampleOuterWallAtZ((safeBottomZ + safeTopZ) * 0.45, wallSpec.knots);
  const embedDepth = Math.min(1.15, Math.max(0.55, labelZoneWall * 0.45));
  const maxDeboss = Math.min(config.outerSvgReliefMm, Math.max(0.4, labelZoneWall * 0.38));
  const brandOuterR = innerR + labelZoneWall;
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
          ? brandOuterR * ((105 * Math.PI) / 180)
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

          // Sit neatly inside the vertical slim wall & below the Base Pour witness ring
          const textHalfH = (textH * scale) * 0.55;
          const minLabelZ = Math.max(8.5, safeBottomZ + textHalfH);
          const maxLabelZ = Math.max(minLabelZ, Math.min(H - 7.5, safeTopZ - textHalfH));
          const preferredZ = config.enableOuterPourRings
            ? Math.min((safeBottomZ + safeTopZ) * 0.45, layout.basePourHeightMm - textHalfH - 2.2)
            : (safeBottomZ + safeTopZ) * 0.5;
          const labelCenterZ = clamp(preferredZ, minLabelZ, maxLabelZ);
          const placed = isRound
            ? wrapReliefOnCylinder(
                tracker,
                planarSolid,
                innerR,
                wallSpec.knots,
                (270 * Math.PI) / 180,
                labelCenterZ,
                detail,
              )
            : placeReliefOnRectWall(
                tracker,
                planarSolid,
                'front',
                layout.innerWidthMm,
                layout.innerDepthMm,
                wallSpec,
                labelCenterZ,
                detail,
              );

          if (isEmboss) embossParts.push(placed);
          else debossParts.push(placed);
        }
      }
    }
  }

  // 3) Hardcoded "DiceChaos.com/masters" front base-rim mark (always applied: Deboss or Emboss)
  {
    const markPolys = getDiceChaosWatermarkPolygons();
    if (markPolys.length > 0) {
      const mb = buildPolygonsBounds(markPolys);
      const rawW = Math.max(1e-4, mb.maxX - mb.minX);
      const rawH = Math.max(1e-4, mb.maxY - mb.minY);

      let markH: number;
      let markCenterZ: number;
      if (wallSpec.effectiveProfile === 'flanged_slim') {
        markH = clamp(wallSpec.flangeHeightMm - 2.4, 2.8, 4.1);
        markCenterZ = clamp(
          wallSpec.flangeHeightMm * 0.5,
          1.2 + markH * 0.5,
          Math.max(1.2 + markH * 0.5, wallSpec.flangeHeightMm - 1.0 - markH * 0.5),
        );
      } else {
        markH = 4.2;
        markCenterZ = 3.6;
      }

      const markWall = sampleOuterWallAtZ(markCenterZ, wallSpec.knots);
      const outerRAtMark = innerR + markWall;
      const maxSpanW = isRound
        ? outerRAtMark * ((148 * Math.PI) / 180)
        : Math.max(18, layout.outerWidthMm - 2 * layout.cornerRadiusMm - 8);
      const scale = Math.min(markH / rawH, maxSpanW / rawW);

      const finalMarkPolys = markPolys.map((poly) =>
        poly.map(([x, y]) => [x * scale, y * scale] as Vec2),
      );
      const markCS = tracker.track(wasm.CrossSection.ofPolygons(finalMarkPolys, 'EvenOdd'));
      if (!markCS.isEmpty()) {
        const isEmboss = config.brandMarkStyle === 'emboss';
        const markEmbed = Math.min(1.0, Math.max(0.5, markWall * 0.35));
        const markRelief = 0.65;
        const markDeboss = Math.min(0.7, Math.max(0.4, markWall * 0.3));
        const extrudeH = isEmboss ? markEmbed + markRelief : markEmbed + markDeboss;
        const zShift = isEmboss ? -markEmbed : -markDeboss;
        const rawSolid = tracker.track(markCS.extrude(extrudeH, 2));
        const planarSolid = tracker.track(rawSolid.translate([0, 0, zShift]));

        const placed = isRound
          ? wrapReliefOnCylinder(
              tracker,
              planarSolid,
              innerR,
              wallSpec.knots,
              (270 * Math.PI) / 180,
              markCenterZ,
              detail,
              detail === 'preview' ? 1.5 : 0.85,
            )
          : placeReliefOnRectWall(
              tracker,
              planarSolid,
              'front',
              layout.innerWidthMm,
              layout.innerDepthMm,
              wallSpec,
              markCenterZ,
              detail,
            );

        if (isEmboss) embossParts.push(placed);
        else debossParts.push(placed);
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
    const wallSpec = computeOuterWallProfile(layout.totalHeightMm, layout.wallThicknessMm, config);
    let frame = isRound
      ? buildRoundShell(wasm, tracker, layout, config, wallSpec, detail)
      : buildRoundedRectShell(wasm, tracker, layout, config, wallSpec, detail);

    const keysM = buildKeysManifold(wasm, tracker, layout, config, wallSpec, detail);
    if (keysM) {
      frame = tracker.track(frame.add(keysM));
    }

    frame = applyResinReliefVents(wasm, tracker, frame, layout, config);

    const indexRib = buildAlignmentIndexRib(wasm, tracker, layout, config, wallSpec);
    if (indexRib) {
      frame = tracker.track(frame.add(indexRib));
    }

    frame = applyOuterBranding(wasm, tracker, frame, project, layout, wallSpec, font, detail);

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
