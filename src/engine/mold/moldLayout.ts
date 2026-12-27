import type {
  ClippedFace,
  DiceProjectState,
  DieSettings,
  Mat4,
  MoldDiePlacementOverride,
  MoldFrameConfig,
  MoldFrameMaterialEstimate,
  MoldHousingShape,
  MoldKeyFootprint,
  MoldLayoutSolution,
  MoldPressurePotCheck,
  MoldSiliconeEstimate,
  MoldTapeFaceMode,
  MoldWallProfile,
  PlacedMoldDie,
  PressurePotPreset,
  Vec2,
  Vec3,
} from '../../types/dice';
import {
  cross3,
  dot3,
  mat4RotationFromZToVector,
  sub3,
} from '../manifoldInstance';
import { buildDieHalfSpaces } from '../polyhedra/definitions';
import { applyEdgeChamfers, clipHalfSpaces } from '../polyhedra/halfspace';
import { getDieInstanceShortTag, getProjectDieOrder } from '../presets';

export function signedPolygonArea2D(poly: Vec2[]): number {
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    area2 += x0 * y1 - x1 * y0;
  }
  return area2 * 0.5;
}

export function ensureCCW(poly: Vec2[]): Vec2[] {
  return signedPolygonArea2D(poly) < 0 ? [...poly].reverse() : poly;
}

export function transformPolygon2D(
  poly: Vec2[],
  xMm: number,
  yMm: number,
  rotationDeg: number,
): Vec2[] {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return poly.map(([x, y]) => [x * c - y * s + xMm, x * s + y * c + yMm] as Vec2);
}

function convexHull2D(points: Vec2[]): Vec2[] {
  if (points.length <= 3) return ensureCCW([...points]);
  const sorted = [...points].sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  const cross = (o: Vec2, a: Vec2, b: Vec2) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower: Vec2[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-7) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-7) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function pointToSegmentDist2D(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const apx = p[0] - a[0];
  const apy = p[1] - a[1];
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-12) return Math.hypot(apx, apy);
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / lenSq));
  return Math.hypot(p[0] - (a[0] + t * abx), p[1] - (a[1] + t * aby));
}

function segmentsIntersect2D(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const orient = (p: Vec2, q: Vec2, r: Vec2) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const onSeg = (p: Vec2, q: Vec2, r: Vec2) =>
    q[0] <= Math.max(p[0], r[0]) + 1e-7 &&
    q[0] >= Math.min(p[0], r[0]) - 1e-7 &&
    q[1] <= Math.max(p[1], r[1]) + 1e-7 &&
    q[1] >= Math.min(p[1], r[1]) - 1e-7;

  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);

  if (((o1 > 1e-7 && o2 < -1e-7) || (o1 < -1e-7 && o2 > 1e-7)) &&
      ((o3 > 1e-7 && o4 < -1e-7) || (o3 < -1e-7 && o4 > 1e-7))) {
    return true;
  }
  if (Math.abs(o1) <= 1e-7 && onSeg(a, c, b)) return true;
  if (Math.abs(o2) <= 1e-7 && onSeg(a, d, b)) return true;
  if (Math.abs(o3) <= 1e-7 && onSeg(c, a, d)) return true;
  if (Math.abs(o4) <= 1e-7 && onSeg(c, b, d)) return true;
  return false;
}

export function pointInPolygon2D(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Computes exact signed minimum distance between two simple 2D polygons
 * (works for both convex dice hulls and concave notched registration keys).
 * Returns positive gap in mm when separated, or negative when overlapping.
 */
export function polygonDistance2D(polyA: Vec2[], polyB: Vec2[]): number {
  if (polyA.length < 3 || polyB.length < 3) return Infinity;

  let overlaps = false;
  for (const p of polyA) {
    if (pointInPolygon2D(p, polyB)) {
      overlaps = true;
      break;
    }
  }
  if (!overlaps) {
    for (const p of polyB) {
      if (pointInPolygon2D(p, polyA)) {
        overlaps = true;
        break;
      }
    }
  }
  if (!overlaps) {
    outer: for (let i = 0; i < polyA.length; i++) {
      const a0 = polyA[i];
      const a1 = polyA[(i + 1) % polyA.length];
      for (let j = 0; j < polyB.length; j++) {
        const b0 = polyB[j];
        const b1 = polyB[(j + 1) % polyB.length];
        if (segmentsIntersect2D(a0, a1, b0, b1)) {
          overlaps = true;
          break outer;
        }
      }
    }
  }

  let minDist = Infinity;
  for (let i = 0; i < polyA.length; i++) {
    const p = polyA[i];
    for (let j = 0; j < polyB.length; j++) {
      const d = pointToSegmentDist2D(p, polyB[j], polyB[(j + 1) % polyB.length]);
      if (d < minDist) minDist = d;
    }
  }
  for (let i = 0; i < polyB.length; i++) {
    const p = polyB[i];
    for (let j = 0; j < polyA.length; j++) {
      const d = pointToSegmentDist2D(p, polyA[j], polyA[(j + 1) % polyA.length]);
      if (d < minDist) minDist = d;
    }
  }

  return overlaps ? -Math.max(0.25, minDist) : minDist;
}

function estimatePolyhedronVolume(faces: ClippedFace[]): number {
  let vol6 = 0;
  for (const f of faces) {
    const verts = f.vertices3D;
    if (verts.length < 3) continue;
    const v0 = verts[0];
    for (let i = 1; i + 1 < verts.length; i++) {
      const v1 = verts[i];
      const v2 = verts[i + 1];
      vol6 += dot3(v0, cross3(v1, v2));
    }
  }
  return Math.abs(vol6) / 6;
}

function parseFaceRank(label: string | undefined, mode: MoldTapeFaceMode): number {
  if (!label) return -1;
  const trimmed = label.trim();
  if (trimmed === '00') return mode === 'highest' ? 100 : 0;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return -1;
}

function pickRestingFace(
  faces: ClippedFace[],
  settings: DieSettings,
  mode: MoldTapeFaceMode,
  standCoinsOnEdge: boolean,
): ClippedFace {
  if (settings.kind === 'd2' && standCoinsOnEdge) {
    const rimFaces = faces.filter((f) => Math.abs(f.normal[2]) < 0.35 && f.vertices3D.length >= 3);
    if (rimFaces.length > 0) {
      return rimFaces.reduce((best, cur) =>
        Math.abs(signedPolygonArea2D(cur.vertices2D)) > Math.abs(signedPolygonArea2D(best.vertices2D))
          ? cur
          : best,
      );
    }
  }

  const primaryNumbered = faces.filter(
    (f) => f.isNumbered && f.role === 'primary' && f.vertices3D.length >= 3,
  );
  const candidates = primaryNumbered.length > 0 ? primaryNumbered : faces.filter((f) => f.vertices3D.length >= 3);
  if (candidates.length === 0) {
    return faces[0];
  }

  if (mode === 'flattest') {
    return candidates.reduce((best, cur) =>
      Math.abs(signedPolygonArea2D(cur.vertices2D)) > Math.abs(signedPolygonArea2D(best.vertices2D))
        ? cur
        : best,
    );
  }

  if (mode === 'lowest') {
    return candidates.reduce((best, cur) => {
      const rb = parseFaceRank(best.faceLabel, 'lowest');
      const rc = parseFaceRank(cur.faceLabel, 'lowest');
      if (rc >= 0 && (rb < 0 || rc < rb)) return cur;
      return best;
    });
  }

  // 'highest' (default — matches Mold Frame V2)
  return candidates.reduce((best, cur) => {
    const rb = parseFaceRank(best.faceLabel, 'highest');
    const rc = parseFaceRank(cur.faceLabel, 'highest');
    if (rc > rb) return cur;
    return best;
  });
}

export interface SeatedDieFootprint {
  dieId: string;
  kind: DieSettings['kind'];
  shortTag: string;
  restingFaceLabel: string;
  seatingMat4: Mat4;
  localHull2D: Vec2[];
  seatedHeightMm: number;
  boundingRadiusMm: number;
  volumeMm3: number;
}

const seatedFootprintCache = new Map<string, Omit<SeatedDieFootprint, 'dieId' | 'shortTag'>>();
const MAX_FOOTPRINT_CACHE = 128;

const basePackCache = new Map<
  string,
  Array<{ dieId: string; xMm: number; yMm: number; rotationDeg: number }>
>();
const MAX_BASE_PACK_CACHE = 32;

function getFootprintCacheKey(
  settings: DieSettings,
  tapeFaceMode: MoldTapeFaceMode,
  standCoinsOnEdge: boolean,
): string {
  return [
    settings.kind,
    settings.sizeMm.toFixed(3),
    settings.secondarySizeMm.toFixed(3),
    settings.edgeChamferMm.toFixed(3),
    settings.d2Variant,
    settings.d3Variant,
    settings.d4Variant,
    settings.oddVariant,
    settings.d6Variant,
    settings.d8Variant,
    settings.d10Variant,
    settings.d12Variant,
    settings.d10Numbering,
    settings.d00Orientation,
    settings.d20Numbering,
    tapeFaceMode,
    standCoinsOnEdge ? '1' : '0',
  ].join('|');
}

export function computeSeatedDieFootprint(
  settings: DieSettings,
  shortTag: string,
  tapeFaceMode: MoldTapeFaceMode,
  standCoinsOnEdge: boolean,
  knownVolumeMm3?: number,
): SeatedDieFootprint {
  const cacheKey = getFootprintCacheKey(settings, tapeFaceMode, standCoinsOnEdge);
  let cached = seatedFootprintCache.get(cacheKey);
  if (!cached) {
    const basePlanes = buildDieHalfSpaces(settings);
    const baseFaces = clipHalfSpaces(basePlanes);
    const chamferedPlanes = applyEdgeChamfers(basePlanes, settings.edgeChamferMm, baseFaces);
    const faces = chamferedPlanes === basePlanes ? baseFaces : clipHalfSpaces(chamferedPlanes);

    const restingFace = pickRestingFace(faces, settings, tapeFaceMode, standCoinsOnEdge);
    const { mat4: rotMat, rotatePoint } = mat4RotationFromZToVector(restingFace.normal);

    const rotatedVerts: Vec3[] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const f of faces) {
      for (const v of f.vertices3D) {
        const rv = rotatePoint(v);
        rotatedVerts.push(rv);
        if (rv[0] < minX) minX = rv[0];
        if (rv[0] > maxX) maxX = rv[0];
        if (rv[1] < minY) minY = rv[1];
        if (rv[1] > maxY) maxY = rv[1];
        if (rv[2] < minZ) minZ = rv[2];
        if (rv[2] > maxZ) maxZ = rv[2];
      }
    }

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const seatedHeightMm = Math.max(1, maxZ - minZ);

    const seatingMat4: Mat4 = [
      rotMat[0], rotMat[1], rotMat[2], 0,
      rotMat[4], rotMat[5], rotMat[6], 0,
      rotMat[8], rotMat[9], rotMat[10], 0,
      -cx, -cy, -minZ, 1,
    ];

    const xyPts: Vec2[] = rotatedVerts.map(([x, y]) => [x - cx, y - cy]);
    const localHull2D = convexHull2D(xyPts);
    let boundingRadiusMm = 0;
    for (const [x, y] of localHull2D) {
      const r = Math.hypot(x, y);
      if (r > boundingRadiusMm) boundingRadiusMm = r;
    }

    const analyticalVolume = estimatePolyhedronVolume(faces);
    const restingFaceLabel =
      settings.kind === 'd2' && standCoinsOnEdge
        ? 'Edge'
        : restingFace.faceLabel?.trim() || (restingFace.subLabels?.[0]?.text ?? 'Base');

    cached = {
      kind: settings.kind,
      restingFaceLabel,
      seatingMat4,
      localHull2D,
      seatedHeightMm,
      boundingRadiusMm: Math.max(2, boundingRadiusMm),
      volumeMm3: analyticalVolume,
    };

    if (seatedFootprintCache.size >= MAX_FOOTPRINT_CACHE) {
      const oldestKey = seatedFootprintCache.keys().next().value;
      if (oldestKey !== undefined) seatedFootprintCache.delete(oldestKey);
    }
    seatedFootprintCache.set(cacheKey, cached);
  }

  const volumeMm3 =
    knownVolumeMm3 && Number.isFinite(knownVolumeMm3) && knownVolumeMm3 > 0
      ? knownVolumeMm3
      : cached.volumeMm3;

  return {
    dieId: settings.id,
    kind: cached.kind,
    shortTag,
    restingFaceLabel: cached.restingFaceLabel,
    seatingMat4: cached.seatingMat4,
    localHull2D: cached.localHull2D,
    seatedHeightMm: cached.seatedHeightMm,
    boundingRadiusMm: cached.boundingRadiusMm,
    volumeMm3,
  };
}

function polarToXY(r: number, deg: number): Vec2 {
  const rad = (deg * Math.PI) / 180;
  return [r * Math.cos(rad), r * Math.sin(rad)];
}

function makeRoundArcPoints(r: number, startDeg: number, endDeg: number, steps: number): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const deg = startDeg + ((endDeg - startDeg) * i) / steps;
    pts.push(polarToXY(r, deg));
  }
  return pts;
}

/**
 * Single geometric source of truth for registration keys across:
 * 1) 2D collision & auto-pack layout,
 * 2) 3D manifold-3d CSG extrusion,
 * 3) 1:1 printable SVG tape placement guide.
 */
export function buildKeyFootprints2D(
  housingShape: MoldHousingShape,
  innerRadiusMm: number,
  innerWidthMm: number,
  innerDepthMm: number,
  innerCornerRadiusMm: number,
  config: MoldFrameConfig,
): MoldKeyFootprint[] {
  if (config.keyPreset === 'none') return [];

  const wallEmbedMm = 1.0;
  const ringInset = config.enableLockRing ? config.lockRingWidthMm : 0;
  const protrusion = Math.max(2.0, config.keyProtrusionMm);

  if (housingShape === 'round_cylinder' || housingShape === 'single_die_cup') {
    const outerAnchorR = innerRadiusMm + wallEmbedMm;
    const ringInnerR = Math.max(10, innerRadiusMm - ringInset);
    const tipR = Math.max(7, ringInnerR - protrusion);
    const totalRadialSpan = outerAnchorR - tipR;

    const scaleDeg = (mmWidth: number) =>
      Math.max(6, Math.min(34, (mmWidth / Math.max(18, ringInnerR)) * (180 / Math.PI)));

    if (config.keyPreset === 'pro_sop') {
      const makeSmoothDome = (
        id: string,
        label: string,
        centerDeg: number,
        domeRadiusMm: number,
      ): MoldKeyFootprint => {
        const dTipR = Math.max(7, ringInnerR - domeRadiusMm);
        const halfSpan = scaleDeg(domeRadiusMm * 2.2) * 0.5;
        const outerArc = makeRoundArcPoints(outerAnchorR, centerDeg - halfSpan, centerDeg + halfSpan, 6);
        const innerSteps = 12;
        const innerPts: Vec2[] = [];
        for (let i = innerSteps; i >= 0; i--) {
          const t = (i / innerSteps) * 2 - 1;
          const angle = centerDeg + t * halfSpan;
          const bulge = Math.sqrt(Math.max(0, 1 - t * t));
          const r = ringInnerR - (ringInnerR - dTipR) * bulge;
          innerPts.push(polarToXY(r, angle));
        }
        return {
          id,
          label,
          polygon2D: ensureCCW([...outerArc, ...innerPts]),
          anchorAngleDeg: centerDeg,
          maxProtrusionMm: outerAnchorR - dTipR,
        };
      };

      const twinSepDeg = Math.max(12, Math.min(22, scaleDeg(protrusion * 2.7)));
      return [
        makeSmoothDome('pro_twin_a', 'KEY 1A · Twin', 90 - twinSepDeg * 0.5, protrusion * 0.92),
        makeSmoothDome('pro_twin_b', 'KEY 1B · Twin', 90 + twinSepDeg * 0.5, protrusion * 0.92),
        makeSmoothDome('pro_dome_2', 'KEY 2 · Dome', 208, protrusion * 1.05),
        makeSmoothDome('pro_dome_3', 'KEY 3 · Dome', 325, protrusion * 1.0),
      ];
    }

    if (config.keyPreset === 'v2_asymmetric') {
      const keys: MoldKeyFootprint[] = [];

      // Key 1 (~90°): Double-Prong V-Chevron (matching Mold Frame V2)
      {
        const center = 90;
        const halfSpan = scaleDeg(Math.min(18, innerRadiusMm * 0.34)) * 0.5;
        const notchR = Math.min(ringInnerR - 0.5, tipR + protrusion * 0.52);
        const outerArc = makeRoundArcPoints(outerAnchorR, center - halfSpan, center + halfSpan, 6);
        const poly: Vec2[] = [
          ...outerArc,
          polarToXY(tipR, center + halfSpan * 0.85),
          polarToXY(notchR, center),
          polarToXY(tipR, center - halfSpan * 0.85),
        ];
        keys.push({
          id: 'key_chevron',
          label: 'KEY 1 · Chevron',
          polygon2D: ensureCCW(poly),
          anchorAngleDeg: center,
          maxProtrusionMm: totalRadialSpan,
        });
      }

      // Key 2 (~180°): Square / Rectangular Registration Tab (matching Mold Frame V2)
      {
        const center = 180;
        const halfSpan = scaleDeg(Math.min(14, innerRadiusMm * 0.27)) * 0.5;
        const outerArc = makeRoundArcPoints(outerAnchorR, center - halfSpan, center + halfSpan, 5);
        const poly: Vec2[] = [
          ...outerArc,
          polarToXY(tipR, center + halfSpan * 0.92),
          polarToXY(tipR, center - halfSpan * 0.92),
        ];
        keys.push({
          id: 'key_square',
          label: 'KEY 2 · Square',
          polygon2D: ensureCCW(poly),
          anchorAngleDeg: center,
          maxProtrusionMm: totalRadialSpan,
        });
      }

      // Key 3 (~315°): Wide Double-Pointed Arrowhead / Wing (matching Mold Frame V2)
      {
        const center = 315;
        const halfSpan = scaleDeg(Math.min(26, innerRadiusMm * 0.48)) * 0.5;
        const wingTipR = Math.max(6, ringInnerR - protrusion * 1.28);
        const midNotchR = Math.min(ringInnerR - 0.5, wingTipR + protrusion * 0.62);
        const outerArc = makeRoundArcPoints(outerAnchorR, center - halfSpan, center + halfSpan, 8);
        const poly: Vec2[] = [
          ...outerArc,
          polarToXY(wingTipR, center + halfSpan * 0.72),
          polarToXY(midNotchR, center - halfSpan * 0.05),
          polarToXY(Math.max(7, tipR - protrusion * 0.1), center - halfSpan * 0.85),
        ];
        keys.push({
          id: 'key_wing',
          label: 'KEY 3 · Wing',
          polygon2D: ensureCCW(poly),
          anchorAngleDeg: center,
          maxProtrusionMm: outerAnchorR - wingTipR,
        });
      }

      return keys;
    }

    if (config.keyPreset === 'tapered_dimples') {
      const makeDimple = (id: string, label: string, centerDeg: number, radiusMm: number): MoldKeyFootprint => {
        const dTipR = Math.max(7, ringInnerR - Math.min(protrusion, radiusMm));
        const halfSpan = scaleDeg(radiusMm * 2.1) * 0.5;
        const outerArc = makeRoundArcPoints(outerAnchorR, centerDeg - halfSpan, centerDeg + halfSpan, 5);
        const innerSteps = 8;
        const innerPts: Vec2[] = [];
        for (let i = innerSteps; i >= 0; i--) {
          const t = (i / innerSteps) * 2 - 1; // +1 to -1
          const angle = centerDeg + t * halfSpan;
          const bulge = Math.sqrt(Math.max(0, 1 - t * t));
          const r = ringInnerR - (ringInnerR - dTipR) * bulge;
          innerPts.push(polarToXY(r, angle));
        }
        return {
          id,
          label,
          polygon2D: ensureCCW([...outerArc, ...innerPts]),
          anchorAngleDeg: centerDeg,
          maxProtrusionMm: outerAnchorR - dTipR,
        };
      };
      return [
        makeDimple('dimple_lg', 'KEY 1 · Large Dome', 90, protrusion * 1.15),
        makeDimple('dimple_md', 'KEY 2 · Med Dome', 205, protrusion * 0.85),
        makeDimple('dimple_twin_a', 'KEY 3A · Twin', 310, protrusion * 0.7),
        makeDimple('dimple_twin_b', 'KEY 3B · Twin', 332, protrusion * 0.7),
      ];
    }

    // 'four_corner': 4 keys at 45/135/225/315 with master notched key at 45°
    const angles = [45, 135, 225, 315];
    return angles.map((deg, idx) => {
      const isMaster = idx === 0;
      const halfSpan = scaleDeg(isMaster ? Math.min(18, innerRadiusMm * 0.34) : Math.min(11, innerRadiusMm * 0.22)) * 0.5;
      const kTipR = isMaster ? Math.max(6, tipR - protrusion * 0.2) : tipR;
      const outerArc = makeRoundArcPoints(outerAnchorR, deg - halfSpan, deg + halfSpan, 5);
      const poly: Vec2[] = isMaster
        ? [
            ...outerArc,
            polarToXY(kTipR, deg + halfSpan * 0.75),
            polarToXY(Math.min(ringInnerR - 0.5, kTipR + protrusion * 0.45), deg),
            polarToXY(kTipR, deg - halfSpan * 0.75),
          ]
        : [
            ...outerArc,
            polarToXY(kTipR, deg + halfSpan * 0.7),
            polarToXY(kTipR, deg - halfSpan * 0.7),
          ];
      return {
        id: `corner_${idx + 1}`,
        label: isMaster ? 'KEY 1 · Master' : `KEY ${idx + 1}`,
        polygon2D: ensureCCW(poly),
        anchorAngleDeg: deg,
        maxProtrusionMm: outerAnchorR - kTipR,
      };
    });
  }

  // Rounded rectangle keys placed cleanly on straight wall segments
  const hw = innerWidthMm * 0.5;
  const hd = innerDepthMm * 0.5;
  const rInset = ringInset;
  const maxStraightX = Math.max(8, hw - innerCornerRadiusMm - 4);
  const maxStraightY = Math.max(8, hd - innerCornerRadiusMm - 4);
  const keySpan = Math.min(16, maxStraightX * 0.85, maxStraightY * 0.85);
  const totalSpan = wallEmbedMm + rInset + protrusion;

  if (config.keyPreset === 'pro_sop') {
    const mkSmoothRectDome = (
      cx: number,
      cy: number,
      dx: number,
      dy: number,
      w: number,
      depth: number,
    ): Vec2[] => {
      const px = -dy;
      const py = dx;
      const hw2 = w * 0.5;
      const pts: Vec2[] = [
        [cx - px * hw2, cy - py * hw2],
        [cx + px * hw2, cy + py * hw2],
      ];
      const steps = 12;
      for (let i = steps; i >= 0; i--) {
        const t = (i / steps) * 2 - 1;
        const bulge = Math.sqrt(Math.max(0, 1 - t * t));
        pts.push([
          cx + px * hw2 * t + dx * (wallEmbedMm + rInset + depth * bulge),
          cy + py * hw2 * t + dy * (wallEmbedMm + rInset + depth * bulge),
        ]);
      }
      return ensureCCW(pts);
    };
    const twinHalfGap = Math.min(8.5, Math.max(5.5, maxStraightX * 0.35));
    const domeW = Math.min(10, protrusion * 2.3);
    const botOffX = -Math.min(14, maxStraightX * 0.35);
    return [
      {
        id: 'pro_twin_a',
        label: 'KEY 1A · Twin',
        polygon2D: mkSmoothRectDome(-twinHalfGap, hd + wallEmbedMm, 0, -1, domeW * 0.9, protrusion * 0.92),
        anchorAngleDeg: 90,
        maxProtrusionMm: totalSpan,
      },
      {
        id: 'pro_twin_b',
        label: 'KEY 1B · Twin',
        polygon2D: mkSmoothRectDome(twinHalfGap, hd + wallEmbedMm, 0, -1, domeW * 0.9, protrusion * 0.92),
        anchorAngleDeg: 90,
        maxProtrusionMm: totalSpan,
      },
      {
        id: 'pro_dome_2',
        label: 'KEY 2 · Dome',
        polygon2D: mkSmoothRectDome(hw + wallEmbedMm, 0, -1, 0, domeW, protrusion * 1.05),
        anchorAngleDeg: 0,
        maxProtrusionMm: totalSpan + protrusion * 0.05,
      },
      {
        id: 'pro_dome_3',
        label: 'KEY 3 · Dome',
        polygon2D: mkSmoothRectDome(botOffX, -hd - wallEmbedMm, 0, 1, domeW, protrusion),
        anchorAngleDeg: 270,
        maxProtrusionMm: totalSpan,
      },
    ];
  }

  if (config.keyPreset === 'v2_asymmetric') {
    const topY = hd + wallEmbedMm;
    const topTipY = hd - rInset - protrusion;
    const topNotchY = hd - rInset - protrusion * 0.48;
    const chevron: Vec2[] = [
      [-keySpan * 0.6, topY],
      [keySpan * 0.6, topY],
      [keySpan * 0.5, topTipY],
      [0, topNotchY],
      [-keySpan * 0.5, topTipY],
    ];

    const rightX = hw + wallEmbedMm;
    const rightTipX = hw - rInset - protrusion;
    const sqHalf = Math.min(7, maxStraightY * 0.6);
    const square: Vec2[] = [
      [rightX, -sqHalf],
      [rightX, sqHalf],
      [rightTipX, sqHalf * 0.9],
      [rightTipX, -sqHalf * 0.9],
    ];

    // Bottom wall offset slightly left (-X) so 180° flip is physically impossible
    const botY = -hd - wallEmbedMm;
    const botTipY = -hd + rInset + protrusion * 1.2;
    const botNotchY = -hd + rInset + protrusion * 0.5;
    const offX = -Math.min(12, maxStraightX * 0.25);
    const wingHalf = Math.min(11, maxStraightX * 0.65);
    const wing: Vec2[] = [
      [offX - wingHalf, botY],
      [offX + wingHalf, botY],
      [offX + wingHalf * 0.78, botTipY],
      [offX + wingHalf * 0.05, botNotchY],
      [offX - wingHalf * 0.85, botTipY - protrusion * 0.15],
    ];

    return [
      { id: 'key_chevron', label: 'KEY 1 · Chevron', polygon2D: ensureCCW(chevron), anchorAngleDeg: 90, maxProtrusionMm: totalSpan },
      { id: 'key_square', label: 'KEY 2 · Square', polygon2D: ensureCCW(square), anchorAngleDeg: 0, maxProtrusionMm: totalSpan },
      { id: 'key_wing', label: 'KEY 3 · Wing', polygon2D: ensureCCW(wing), anchorAngleDeg: 270, maxProtrusionMm: totalSpan + protrusion * 0.2 },
    ];
  }

  if (config.keyPreset === 'tapered_dimples') {
    const mkTab = (cx: number, cy: number, dx: number, dy: number, w: number, depth: number): Vec2[] => {
      const px = -dy;
      const py = dx;
      const hw2 = w * 0.5;
      const pts: Vec2[] = [
        [cx - px * hw2, cy - py * hw2],
        [cx + px * hw2, cy + py * hw2],
      ];
      for (let i = 6; i >= 0; i--) {
        const t = (i / 6) * 2 - 1;
        const bulge = Math.sqrt(Math.max(0, 1 - t * t));
        pts.push([
          cx + px * hw2 * t + dx * (wallEmbedMm + rInset + depth * bulge),
          cy + py * hw2 * t + dy * (wallEmbedMm + rInset + depth * bulge),
        ]);
      }
      return ensureCCW(pts);
    };
    return [
      { id: 'dimple_top', label: 'KEY 1 · Top Dome', polygon2D: mkTab(0, hd + wallEmbedMm, 0, -1, 14, protrusion * 1.1), anchorAngleDeg: 90, maxProtrusionMm: totalSpan },
      { id: 'dimple_right', label: 'KEY 2 · Right Dome', polygon2D: mkTab(hw + wallEmbedMm, 0, -1, 0, 11, protrusion * 0.85), anchorAngleDeg: 0, maxProtrusionMm: totalSpan },
      { id: 'dimple_bot', label: 'KEY 3 · Offset Dome', polygon2D: mkTab(-Math.min(14, maxStraightX * 0.35), -hd - wallEmbedMm, 0, 1, 11, protrusion * 0.85), anchorAngleDeg: 270, maxProtrusionMm: totalSpan },
    ];
  }

  // four_corner on rounded_rect: 4 walls with master notched key on top
  const halfW = Math.min(8, maxStraightX * 0.55);
  const halfH = Math.min(6, maxStraightY * 0.55);
  return [
    {
      id: 'corner_1',
      label: 'KEY 1 · Master',
      polygon2D: ensureCCW([
        [-halfW * 1.3, hd + wallEmbedMm],
        [halfW * 1.3, hd + wallEmbedMm],
        [halfW, hd - rInset - protrusion * 1.15],
        [0, hd - rInset - protrusion * 0.55],
        [-halfW, hd - rInset - protrusion * 1.15],
      ]),
      anchorAngleDeg: 90,
      maxProtrusionMm: totalSpan + protrusion * 0.15,
    },
    {
      id: 'corner_2',
      label: 'KEY 2',
      polygon2D: ensureCCW([
        [hw + wallEmbedMm, -halfH],
        [hw + wallEmbedMm, halfH],
        [hw - rInset - protrusion, halfH * 0.75],
        [hw - rInset - protrusion, -halfH * 0.75],
      ]),
      anchorAngleDeg: 0,
      maxProtrusionMm: totalSpan,
    },
    {
      id: 'corner_3',
      label: 'KEY 3',
      polygon2D: ensureCCW([
        [-halfW, -hd - wallEmbedMm],
        [halfW, -hd - wallEmbedMm],
        [halfW * 0.75, -hd + rInset + protrusion],
        [-halfW * 0.75, -hd + rInset + protrusion],
      ]),
      anchorAngleDeg: 270,
      maxProtrusionMm: totalSpan,
    },
    {
      id: 'corner_4',
      label: 'KEY 4',
      polygon2D: ensureCCW([
        [-hw - wallEmbedMm, -halfH],
        [-hw - wallEmbedMm, halfH],
        [-hw + rInset + protrusion, halfH * 0.75],
        [-hw + rInset + protrusion, -halfH * 0.75],
      ]),
      anchorAngleDeg: 180,
      maxProtrusionMm: totalSpan,
    },
  ];
}

function pointClearanceInsideBoundary(
  pt: Vec2,
  housingShape: MoldHousingShape,
  usableRadiusMm: number,
  usableWidthMm: number,
  usableDepthMm: number,
  usableCornerRadiusMm: number,
): number {
  if (housingShape === 'round_cylinder' || housingShape === 'single_die_cup') {
    return usableRadiusMm - Math.hypot(pt[0], pt[1]);
  }
  const hx = Math.max(1, usableWidthMm * 0.5 - usableCornerRadiusMm);
  const hy = Math.max(1, usableDepthMm * 0.5 - usableCornerRadiusMm);
  const qx = Math.abs(pt[0]) - hx;
  const qy = Math.abs(pt[1]) - hy;
  const outsideDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const insideDist = Math.min(Math.max(qx, qy), 0);
  // Signed distance to rounded-rect boundary (positive inside, negative outside)
  return usableCornerRadiusMm - (outsideDist + insideDist);
}

function hullClearanceInsideBoundary(
  hull: Vec2[],
  housingShape: MoldHousingShape,
  usableRadiusMm: number,
  usableWidthMm: number,
  usableDepthMm: number,
  usableCornerRadiusMm: number,
): number {
  let minGap = Infinity;
  for (const pt of hull) {
    const gap = pointClearanceInsideBoundary(
      pt,
      housingShape,
      usableRadiusMm,
      usableWidthMm,
      usableDepthMm,
      usableCornerRadiusMm,
    );
    if (gap < minGap) minGap = gap;
  }
  return minGap;
}

export function getPressurePotDiameterMm(preset: PressurePotPreset, customMm: number): number {
  switch (preset) {
    case 'pot_2_5_gal':
      return 200;
    case 'pot_5_gal':
      return 250;
    case 'custom':
      return Math.max(80, customMm);
    default:
      return 0;
  }
}

interface WorkingPlacement {
  fp: SeatedDieFootprint;
  xMm: number;
  yMm: number;
  rotationDeg: number;
  worldHull2D: Vec2[];
}

function packDiceRound(
  footprints: SeatedDieFootprint[],
  minInterDieWallMm: number,
): WorkingPlacement[] {
  const sorted = [...footprints].sort((a, b) => b.boundingRadiusMm - a.boundingRadiusMm);
  const placed: WorkingPlacement[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const fp = sorted[i];
    if (i === 0) {
      placed.push({
        fp,
        xMm: 0,
        yMm: 0,
        rotationDeg: 0,
        worldHull2D: transformPolygon2D(fp.localHull2D, 0, 0, 0),
      });
      continue;
    }

    let bestScore = Infinity;
    let bestPlacement: { x: number; y: number; rot: number; hull: Vec2[] } | null = null;
    const startR = Math.max(
      4,
      sorted[0].boundingRadiusMm * 0.55 + fp.boundingRadiusMm * 0.55 + minInterDieWallMm * 0.6,
    );
    const maxR = startR + sorted.length * (fp.boundingRadiusMm + minInterDieWallMm) + 60;

    for (let r = startR; r <= maxR; r += 1.5) {
      const angleSteps = Math.max(24, Math.min(60, Math.round((2 * Math.PI * r) / 5.5)));
      for (let ai = 0; ai < angleSteps; ai++) {
        const theta = (2 * Math.PI * ai) / angleSteps + i * 0.37;
        const cx = r * Math.cos(theta);
        const cy = r * Math.sin(theta);

        for (const rot of [0, 30]) {
          const candHull = transformPolygon2D(fp.localHull2D, cx, cy, rot);
          let valid = true;
          for (const p of placed) {
            // Fast bounding-circle rejection before exact polygon test
            const centerDist = Math.hypot(cx - p.xMm, cy - p.yMm);
            if (centerDist > fp.boundingRadiusMm + p.fp.boundingRadiusMm + minInterDieWallMm + 1) {
              continue;
            }
            const gap = polygonDistance2D(candHull, p.worldHull2D);
            if (gap < minInterDieWallMm - 0.05) {
              valid = false;
              break;
            }
          }
          if (!valid) continue;

          let maxVertexR = 0;
          for (const [vx, vy] of candHull) {
            const vr = Math.hypot(vx, vy);
            if (vr > maxVertexR) maxVertexR = vr;
          }
          if (maxVertexR < bestScore) {
            bestScore = maxVertexR;
            bestPlacement = { x: cx, y: cy, rot, hull: candHull };
          }
        }
      }
      if (bestPlacement && r > bestScore - fp.boundingRadiusMm + 4) {
        break;
      }
    }

    const chosen = bestPlacement ?? {
      x: startR + i * (fp.boundingRadiusMm * 2 + minInterDieWallMm),
      y: 0,
      rot: 0,
      hull: transformPolygon2D(
        fp.localHull2D,
        startR + i * (fp.boundingRadiusMm * 2 + minInterDieWallMm),
        0,
        0,
      ),
    };

    placed.push({
      fp,
      xMm: chosen.x,
      yMm: chosen.y,
      rotationDeg: chosen.rot,
      worldHull2D: chosen.hull,
    });
  }

  // Re-center packed cluster bounding box around (0, 0)
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of placed) {
    for (const [vx, vy] of p.worldHull2D) {
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
    }
  }
  const shiftX = (minX + maxX) * 0.5;
  const shiftY = (minY + maxY) * 0.5;
  for (const p of placed) {
    p.xMm -= shiftX;
    p.yMm -= shiftY;
    p.worldHull2D = transformPolygon2D(p.fp.localHull2D, p.xMm, p.yMm, p.rotationDeg);
  }
  return placed;
}

function packDiceRect(
  footprints: SeatedDieFootprint[],
  minInterDieWallMm: number,
  targetAspect = 1.35,
): WorkingPlacement[] {
  const sorted = [...footprints].sort((a, b) => b.boundingRadiusMm - a.boundingRadiusMm);
  const totalArea = sorted.reduce(
    (sum, fp) => sum + Math.pow(fp.boundingRadiusMm * 2 + minInterDieWallMm, 2),
    0,
  );
  const targetRowWidth = Math.max(
    (sorted[0]?.boundingRadiusMm ?? 12) * 2 + minInterDieWallMm,
    Math.sqrt(totalArea * targetAspect),
  );

  interface Row {
    items: Array<{ fp: SeatedDieFootprint; w: number; h: number }>;
    width: number;
    height: number;
  }
  const rows: Row[] = [];
  let curRow: Row = { items: [], width: 0, height: 0 };

  for (const fp of sorted) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of fp.localHull2D) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const w = maxX - minX;
    const h = maxY - minY;
    const nextW = curRow.items.length === 0 ? w : curRow.width + minInterDieWallMm + w;
    if (curRow.items.length > 0 && nextW > targetRowWidth) {
      rows.push(curRow);
      curRow = { items: [{ fp, w, h }], width: w, height: h };
    } else {
      curRow.items.push({ fp, w, h });
      curRow.width = nextW;
      curRow.height = Math.max(curRow.height, h);
    }
  }
  if (curRow.items.length > 0) rows.push(curRow);

  const totalH =
    rows.reduce((s, r) => s + r.height, 0) + Math.max(0, rows.length - 1) * minInterDieWallMm;
  let cursorY = totalH * 0.5;
  const placed: WorkingPlacement[] = [];

  for (const row of rows) {
    const cy = cursorY - row.height * 0.5;
    let cursorX = -row.width * 0.5;
    for (const item of row.items) {
      const cx = cursorX + item.w * 0.5;
      placed.push({
        fp: item.fp,
        xMm: cx,
        yMm: cy,
        rotationDeg: 0,
        worldHull2D: transformPolygon2D(item.fp.localHull2D, cx, cy, 0),
      });
      cursorX += item.w + minInterDieWallMm;
    }
    cursorY -= row.height + minInterDieWallMm;
  }
  return placed;
}

function rotateCluster(placed: WorkingPlacement[], deg: number): WorkingPlacement[] {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return placed.map((p) => {
    const nx = p.xMm * c - p.yMm * s;
    const ny = p.xMm * s + p.yMm * c;
    const nRot = (p.rotationDeg + deg) % 360;
    return {
      ...p,
      xMm: nx,
      yMm: ny,
      rotationDeg: nRot,
      worldHull2D: transformPolygon2D(p.fp.localHull2D, nx, ny, nRot),
    };
  });
}

function roundUpStep(val: number, step: number): number {
  return Math.ceil((val - 1e-6) / step) * step;
}

export function solveMoldLayout(
  project: DiceProjectState,
  dieVolumeMap?: Record<string, number>,
): MoldLayoutSolution {
  const config = project.moldFrame;
  const dieOrder = getProjectDieOrder(project);

  let targetDieIds: string[];
  if (config.housingShape === 'single_die_cup') {
    const chosen =
      config.singleDieTargetId && project.dice[config.singleDieTargetId]
        ? config.singleDieTargetId
        : project.activeDie;
    targetDieIds = [chosen in project.dice ? chosen : dieOrder[0]];
  } else {
    targetDieIds = dieOrder.filter((id) => Boolean(project.dice[id]?.enabled));
    if (targetDieIds.length === 0 && dieOrder.length > 0) {
      targetDieIds = [project.activeDie in project.dice ? project.activeDie : dieOrder[0]];
    }
  }

  const footprints: SeatedDieFootprint[] = targetDieIds
    .map((id) => {
      const settings = project.dice[id];
      if (!settings) return null;
      return computeSeatedDieFootprint(
        settings,
        getDieInstanceShortTag(settings, project),
        config.tapeFaceMode,
        config.standCoinsOnEdge,
        dieVolumeMap?.[id],
      );
    })
    .filter((f): f is SeatedDieFootprint => Boolean(f));

  const isRound =
    config.housingShape === 'round_cylinder' || config.housingShape === 'single_die_cup';
  const wallT = Math.max(2.0, config.wallThicknessMm);
  const ringInset = config.enableLockRing ? config.lockRingWidthMm : 0;
  const tallestDieMm = footprints.reduce((m, f) => Math.max(m, f.seatedHeightMm), 16);

  // Auto-pack base layout (cached so drags & non-packing edits skip spiral search completely)
  const rectAspect =
    config.sizingMode === 'manual'
      ? Math.max(0.6, config.manualRectWidthMm / Math.max(20, config.manualRectDepthMm))
      : 1.35;
  const packKey = [
    isRound ? 'R' : `B:${rectAspect.toFixed(2)}`,
    config.minInterDieWallMm.toFixed(2),
    footprints
      .map(
        (fp) =>
          `${fp.dieId}:${fp.boundingRadiusMm.toFixed(2)}:${fp.localHull2D.length}:${fp.localHull2D[0]?.[0].toFixed(2) ?? 0}`,
      )
      .join('|'),
  ].join('::');

  let working: WorkingPlacement[];
  const cachedPack = footprints.length > 1 ? basePackCache.get(packKey) : undefined;
  if (cachedPack && cachedPack.length === footprints.length) {
    const fpById = new Map(footprints.map((fp) => [fp.dieId, fp]));
    working = cachedPack.map((entry) => {
      const fp = fpById.get(entry.dieId)!;
      return {
        fp,
        xMm: entry.xMm,
        yMm: entry.yMm,
        rotationDeg: entry.rotationDeg,
        worldHull2D: transformPolygon2D(fp.localHull2D, entry.xMm, entry.yMm, entry.rotationDeg),
      };
    });
  } else {
    working =
      footprints.length <= 1
        ? footprints.map((fp) => ({
            fp,
            xMm: 0,
            yMm: 0,
            rotationDeg: 0,
            worldHull2D: transformPolygon2D(fp.localHull2D, 0, 0, 0),
          }))
        : isRound
          ? packDiceRound(footprints, config.minInterDieWallMm)
          : packDiceRect(footprints, config.minInterDieWallMm, rectAspect);

    if (footprints.length > 1) {
      if (basePackCache.size >= MAX_BASE_PACK_CACHE) {
        const oldestKey = basePackCache.keys().next().value;
        if (oldestKey !== undefined) basePackCache.delete(oldestKey);
      }
      basePackCache.set(
        packKey,
        working.map((w) => ({
          dieId: w.fp.dieId,
          xMm: w.xMm,
          yMm: w.yMm,
          rotationDeg: w.rotationDeg,
        })),
      );
    }
  }

  const hasAnyManualOverride = working.some((w) => Boolean(config.diePlacements[w.fp.dieId]));

  // Compute outer/inner housing dimensions
  let outerDiameterMm = config.manualOuterDiameterMm;
  let innerDiameterMm = Math.max(24, outerDiameterMm - 2 * wallT);
  let outerWidthMm = config.manualRectWidthMm;
  let outerDepthMm = config.manualRectDepthMm;
  let innerWidthMm = Math.max(24, outerWidthMm - 2 * wallT);
  let innerDepthMm = Math.max(24, outerDepthMm - 2 * wallT);
  let cornerRadiusMm = Math.min(
    config.rectCornerRadiusMm,
    outerWidthMm * 0.42,
    outerDepthMm * 0.42,
  );

  // Apply manual placement overrides if present before computing clearances
  const applyOverrides = (list: WorkingPlacement[]): WorkingPlacement[] =>
    list.map((w) => {
      const ov = config.diePlacements[w.fp.dieId];
      if (!ov) return w;
      return {
        ...w,
        xMm: ov.xMm,
        yMm: ov.yMm,
        rotationDeg: ov.rotationDeg,
        worldHull2D: transformPolygon2D(w.fp.localHull2D, ov.xMm, ov.yMm, ov.rotationDeg),
      };
    });

  if (isRound) {
    if (config.sizingMode === 'auto_fit') {
      const evalRoundCluster = (cand: WorkingPlacement[], testInnerR: number) => {
        const usableR = Math.max(8, testInnerR - ringInset);
        const testKeys = buildKeyFootprints2D(
          config.housingShape,
          testInnerR,
          testInnerR * 2,
          testInnerR * 2,
          0,
          config,
        );
        let minGap = Infinity;
        for (const p of cand) {
          const wallGap = hullClearanceInsideBoundary(
            p.worldHull2D,
            config.housingShape,
            usableR,
            usableR * 2,
            usableR * 2,
            0,
          );
          if (wallGap < minGap) minGap = wallGap;
          for (const k of testKeys) {
            const kGap = polygonDistance2D(p.worldHull2D, k.polygon2D);
            if (kGap < minGap) minGap = kGap;
          }
        }
        return minGap;
      };

      const baseCandidate = applyOverrides(working);
      let maxVertR = 12;
      for (const p of baseCandidate) {
        for (const [vx, vy] of p.worldHull2D) {
          const vr = Math.hypot(vx, vy);
          if (vr > maxVertR) maxVertR = vr;
        }
      }

      const minOuterFloor = config.housingShape === 'single_die_cup' ? 52 : 76;
      let innerR = Math.max(
        minOuterFloor * 0.5 - wallT,
        maxVertR + config.minOuterWallMm + ringInset,
      );

      // If no manual drag overrides exist and >1 die, try rotating cluster in 15° steps to nest cleanly around asymmetric keys!
      if (!hasAnyManualOverride && working.length > 1 && config.keyPreset !== 'none') {
        let bestCluster = working;
        let bestGap = evalRoundCluster(working, innerR);
        for (let deg = 15; deg < 360; deg += 15) {
          const rot = rotateCluster(working, deg);
          const g = evalRoundCluster(rot, innerR);
          if (g > bestGap) {
            bestGap = g;
            bestCluster = rot;
          }
        }
        working = bestCluster;
      } else {
        working = baseCandidate;
      }

      // Expand innerR in 1 mm increments until every die meets minOuterWallMm clearance from ring & keys
      for (let guard = 0; guard < 120; guard++) {
        if (evalRoundCluster(working, innerR) >= config.minOuterWallMm - 0.05) {
          break;
        }
        innerR += 1.0;
      }

      outerDiameterMm = Math.max(minOuterFloor, roundUpStep((innerR + wallT) * 2, 2));
      innerDiameterMm = outerDiameterMm - 2 * wallT;
    } else {
      working = applyOverrides(working);
      outerDiameterMm = Math.max(36, config.manualOuterDiameterMm);
      innerDiameterMm = Math.max(24, outerDiameterMm - 2 * wallT);
    }
    outerWidthMm = outerDiameterMm;
    outerDepthMm = outerDiameterMm;
    innerWidthMm = innerDiameterMm;
    innerDepthMm = innerDiameterMm;
    cornerRadiusMm = outerDiameterMm * 0.5;
  } else {
    working = applyOverrides(working);
    if (config.sizingMode === 'auto_fit') {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of working) {
        for (const [vx, vy] of p.worldHull2D) {
          if (vx < minX) minX = vx;
          if (vx > maxX) maxX = vx;
          if (vy < minY) minY = vy;
          if (vy > maxY) maxY = vy;
        }
      }
      if (!Number.isFinite(minX)) {
        minX = -15; maxX = 15; minY = -15; maxY = 15;
      }
      const keyExtra = config.keyPreset !== 'none' ? config.keyProtrusionMm : 0;
      const spanX = Math.max(Math.abs(minX), Math.abs(maxX)) * 2;
      const spanY = Math.max(Math.abs(minY), Math.abs(maxY)) * 2;
      innerWidthMm = Math.max(46, spanX + 2 * (config.minOuterWallMm + ringInset + keyExtra * 0.6));
      innerDepthMm = Math.max(46, spanY + 2 * (config.minOuterWallMm + ringInset + keyExtra * 0.6));
      cornerRadiusMm = Math.min(config.rectCornerRadiusMm, innerWidthMm * 0.35, innerDepthMm * 0.35);

      // Iteratively expand if any corner or key is closer than minOuterWallMm
      for (let guard = 0; guard < 80; guard++) {
        const innerCornerR = Math.max(2, cornerRadiusMm - wallT);
        const testKeys = buildKeyFootprints2D(
          'rounded_rect',
          innerWidthMm * 0.5,
          innerWidthMm,
          innerDepthMm,
          innerCornerR,
          config,
        );
        const uW = Math.max(12, innerWidthMm - 2 * ringInset);
        const uD = Math.max(12, innerDepthMm - 2 * ringInset);
        const uR = Math.max(2, innerCornerR - ringInset);
        let minGap = Infinity;
        for (const p of working) {
          const wg = hullClearanceInsideBoundary(p.worldHull2D, 'rounded_rect', 0, uW, uD, uR);
          if (wg < minGap) minGap = wg;
          for (const k of testKeys) {
            const kg = polygonDistance2D(p.worldHull2D, k.polygon2D);
            if (kg < minGap) minGap = kg;
          }
        }
        if (minGap >= config.minOuterWallMm - 0.05) break;
        innerWidthMm += 2;
        innerDepthMm += 2;
      }

      outerWidthMm = roundUpStep(innerWidthMm + 2 * wallT, 2);
      outerDepthMm = roundUpStep(innerDepthMm + 2 * wallT, 2);
      innerWidthMm = outerWidthMm - 2 * wallT;
      innerDepthMm = outerDepthMm - 2 * wallT;
      cornerRadiusMm = Math.min(config.rectCornerRadiusMm, outerWidthMm * 0.42, outerDepthMm * 0.42);
    } else {
      outerWidthMm = Math.max(44, config.manualRectWidthMm);
      outerDepthMm = Math.max(44, config.manualRectDepthMm);
      innerWidthMm = Math.max(24, outerWidthMm - 2 * wallT);
      innerDepthMm = Math.max(24, outerDepthMm - 2 * wallT);
      cornerRadiusMm = Math.min(config.rectCornerRadiusMm, outerWidthMm * 0.42, outerDepthMm * 0.42);
    }
    outerDiameterMm = Math.hypot(
      Math.max(0, outerWidthMm - 2 * cornerRadiusMm),
      Math.max(0, outerDepthMm - 2 * cornerRadiusMm),
    ) + 2 * cornerRadiusMm;
    innerDiameterMm = Math.min(innerWidthMm, innerDepthMm);
  }

  // Height calculations
  const basePourHeightMm = tallestDieMm + config.baseOverpourMm;
  const autoTotalHeightMm = roundUpStep(
    basePourHeightMm + config.capThicknessMm + config.pushHeadroomMm,
    0.5,
  );
  const totalHeightMm =
    config.sizingMode === 'auto_fit'
      ? Math.max(34, autoTotalHeightMm)
      : Math.max(28, config.manualTotalHeightMm);

  const innerR = innerDiameterMm * 0.5;
  const innerCornerR = Math.max(2, cornerRadiusMm - wallT);
  const usableR = Math.max(8, innerR - ringInset);
  const usableW = Math.max(12, innerWidthMm - 2 * ringInset);
  const usableD = Math.max(12, innerDepthMm - 2 * ringInset);
  const usableCornerR = Math.max(2, innerCornerR - ringInset);

  const keyFootprints = buildKeyFootprints2D(
    config.housingShape,
    innerR,
    innerWidthMm,
    innerDepthMm,
    innerCornerR,
    config,
  );

  // Final per-die clearance evaluation
  let hasCollisions = false;
  let hasTightClearance = false;
  let globalMinClearance = Infinity;

  const placedDice: PlacedMoldDie[] = working.map((w, idx) => {
    let minInterDieGapMm = Infinity;
    const collidingWith: string[] = [];
    for (let j = 0; j < working.length; j++) {
      if (iEq(idx, j)) continue;
      const gap = polygonDistance2D(w.worldHull2D, working[j].worldHull2D);
      if (gap < minInterDieGapMm) minInterDieGapMm = gap;
      if (gap <= 0.1) collidingWith.push(working[j].fp.shortTag);
    }

    const minOuterWallGapMm = hullClearanceInsideBoundary(
      w.worldHull2D,
      config.housingShape,
      usableR,
      usableW,
      usableD,
      usableCornerR,
    );
    if (minOuterWallGapMm <= 0.1) collidingWith.push('Wall / Ring');

    let minKeyGapMm = Infinity;
    for (const k of keyFootprints) {
      const kg = polygonDistance2D(w.worldHull2D, k.polygon2D);
      if (kg < minKeyGapMm) minKeyGapMm = kg;
      if (kg <= 0.1) collidingWith.push(k.label);
    }

    const worstGap = Math.min(minInterDieGapMm, minOuterWallGapMm, minKeyGapMm);
    if (worstGap < globalMinClearance) globalMinClearance = worstGap;

    let status: PlacedMoldDie['status'] = 'ok';
    if (minInterDieGapMm <= 0.1 || minOuterWallGapMm <= 0.1 || minKeyGapMm <= 0.1) {
      status = 'collision';
      hasCollisions = true;
    } else if (
      minInterDieGapMm < config.minInterDieWallMm - 0.05 ||
      minOuterWallGapMm < config.minOuterWallMm - 0.05 ||
      minKeyGapMm < config.minOuterWallMm - 0.05
    ) {
      status = 'tight';
      hasTightClearance = true;
    }

    return {
      dieId: w.fp.dieId,
      kind: w.fp.kind,
      shortTag: w.fp.shortTag,
      restingFaceLabel: w.fp.restingFaceLabel,
      seatingMat4: w.fp.seatingMat4,
      localHull2D: w.fp.localHull2D,
      worldHull2D: w.worldHull2D,
      xMm: w.xMm,
      yMm: w.yMm,
      rotationDeg: w.rotationDeg,
      seatedHeightMm: w.fp.seatedHeightMm,
      boundingRadiusMm: w.fp.boundingRadiusMm,
      volumeMm3: w.fp.volumeMm3,
      minInterDieGapMm,
      minOuterWallGapMm,
      minKeyGapMm,
      status,
      collidingWith,
    };
  });

  // Silicone volume calculator (real displaced physics!)
  const cavityAreaMm2 = isRound
    ? Math.PI * innerR * innerR
    : innerWidthMm * innerDepthMm - (4 - Math.PI) * innerCornerR * innerCornerR;

  const innerPerimeterMm = isRound
    ? 2 * Math.PI * innerR
    : 2 * (innerWidthMm + innerDepthMm - 4 * innerCornerR) + 2 * Math.PI * innerCornerR;

  // Approximate cross-sectional volume of 360° rounded lock-ring + registration keys on tape side
  const ringVolMm3 = config.enableLockRing
    ? innerPerimeterMm * (config.lockRingWidthMm * config.lockRingHeightMm * 0.68)
    : 0;
  const keysVolMm3 = keyFootprints.reduce((sum, k) => {
    const polyArea = Math.abs(signedPolygonArea2D(k.polygon2D));
    return sum + polyArea * (config.keyDepthMm * 0.85);
  }, 0);
  const lockFeatureVolumeMm3 = ringVolMm3 + keysVolMm3;

  const totalDiceVolumeMm3 = placedDice.reduce((s, d) => s + d.volumeMm3, 0);
  const effectiveBaseHeight = Math.min(basePourHeightMm, totalHeightMm);
  const baseMl = Math.max(
    0,
    (cavityAreaMm2 * effectiveBaseHeight - totalDiceVolumeMm3 - lockFeatureVolumeMm3) / 1000,
  );
  // In Step 2 (Cap Pour), liquid silicone fills the cap slab PLUS the negative keyways & ring channel!
  const capMl = Math.max(
    0,
    (cavityAreaMm2 * config.capThicknessMm + lockFeatureVolumeMm3) / 1000,
  );
  const density = Math.max(0.8, config.siliconeDensityGPerMl);
  const baseG = baseMl * density;
  const capG = capMl * density;
  const totalMl = baseMl + capMl;
  const totalG = baseG + capG;

  const silicone: MoldSiliconeEstimate = {
    baseMl,
    baseG,
    capMl,
    capG,
    totalMl,
    totalG,
    partAG: totalG * 0.5,
    partBG: totalG * 0.5,
    totalDiceVolumeMm3,
    lockFeatureVolumeMm3,
  };

  // Pressure Pot clearance check
  const wallSpec = computeOuterWallProfile(totalHeightMm, wallT, config);

  const integrateShellVolumeMm3 = (knots: readonly OuterWallKnot[]): number => {
    let vol = 0;
    if (isRound) {
      for (let i = 0; i < knots.length - 1; i++) {
        const dz = knots[i + 1].z - knots[i].z;
        if (dz <= 0) continue;
        const r0 = innerR + knots[i].wallMm;
        const r1 = innerR + knots[i + 1].wallMm;
        vol +=
          ((Math.PI * dz) / 3) * (r0 * r0 + r0 * r1 + r1 * r1) -
          Math.PI * innerR * innerR * dz;
      }
    } else {
      const coreW = Math.max(0, innerWidthMm - 2 * innerCornerR);
      const coreD = Math.max(0, innerDepthMm - 2 * innerCornerR);
      const rectArea = (w: number) => {
        const r = innerCornerR + w;
        return coreW * coreD + 2 * (coreW + coreD) * r + Math.PI * r * r;
      };
      const innerA = rectArea(0);
      for (let i = 0; i < knots.length - 1; i++) {
        const dz = knots[i + 1].z - knots[i].z;
        if (dz <= 0) continue;
        const w0 = knots[i].wallMm;
        const w1 = knots[i + 1].wallMm;
        const wm = (w0 + w1) * 0.5;
        const outerVol = (dz / 6) * (rectArea(w0) + 4 * rectArea(wm) + rectArea(w1));
        vol += outerVol - innerA * dz;
      }
    }
    return Math.max(0, vol);
  };

  const shellVolMm3 = integrateShellVolumeMm3(wallSpec.knots);
  const straightShellVolMm3 = integrateShellVolumeMm3([
    { z: 0, wallMm: wallT },
    { z: totalHeightMm, wallMm: wallT },
  ]);
  const volumeCm3 = (shellVolMm3 + lockFeatureVolumeMm3) / 1000;
  const straightVolumeCm3 = (straightShellVolMm3 + lockFeatureVolumeMm3) / 1000;
  const savedPct =
    straightVolumeCm3 > 0.1
      ? Math.max(0, ((straightVolumeCm3 - volumeCm3) / straightVolumeCm3) * 100)
      : 0;

  const frameMaterial: MoldFrameMaterialEstimate = {
    wallProfile: wallSpec.effectiveProfile,
    baseWallMm: wallSpec.baseWallMm,
    effectiveUpperWallMm: wallSpec.upperWallMm,
    volumeCm3,
    plaGrams: volumeCm3 * 1.24,
    resinMl: volumeCm3,
    straightVolumeCm3,
    savedPct,
  };

  const potDiameterMm = getPressurePotDiameterMm(
    config.pressurePotPreset,
    config.customPotDiameterMm,
  );
  const logoMidWall = sampleOuterWallAtZ(totalHeightMm * 0.45, wallSpec.knots);
  const embossProtrusionBeyondBase = Math.max(0, logoMidWall + config.outerSvgReliefMm - wallT);
  const embossExtra =
    config.outerSvgStyle === 'emboss' ? 2 * embossProtrusionBeyondBase : 0;
  const brandMarkExtra = config.brandMarkStyle === 'emboss' ? 0.7 : 0;
  const frameFootprintMm = outerDiameterMm + Math.max(embossExtra, brandMarkExtra);
  const potCheck: MoldPressurePotCheck = {
    enabled: config.pressurePotPreset !== 'none' && potDiameterMm > 0,
    preset: config.pressurePotPreset,
    potDiameterMm,
    frameFootprintMm,
    fits: config.pressurePotPreset === 'none' || frameFootprintMm <= potDiameterMm - 2,
    marginMm: potDiameterMm > 0 ? potDiameterMm - frameFootprintMm : 0,
  };

  return {
    housingShape: config.housingShape,
    outerDiameterMm,
    innerDiameterMm,
    outerWidthMm,
    outerDepthMm,
    innerWidthMm,
    innerDepthMm,
    cornerRadiusMm,
    wallThicknessMm: wallT,
    lockRingInnerDiameterMm: Math.max(12, innerDiameterMm - 2 * ringInset),
    totalHeightMm,
    tallestDieMm,
    basePourHeightMm,
    capThicknessMm: config.capThicknessMm,
    placedDice,
    keyFootprints,
    silicone,
    potCheck,
    frameMaterial,
    hasCollisions,
    hasTightClearance,
    minClearanceMm: Number.isFinite(globalMinClearance) ? globalMinClearance : 0,
  };
}

export interface OuterWallKnot {
  z: number;
  wallMm: number;
}

export interface OuterWallProfileSpec {
  effectiveProfile: MoldWallProfile;
  baseWallMm: number;
  upperWallMm: number;
  flangeHeightMm: number;
  slimStartZ: number;
  slimEndZ: number;
  topLipExtraMm: number;
  knots: OuterWallKnot[];
}

/**
 * Computes piecewise-linear outer-wall thickness knots from Z = 0 to Z = H
 * while keeping the inner push-through bore strictly vertical (0° taper)
 * and all outer overhangs <= 45° support-free.
 */
export function computeOuterWallProfile(
  totalHeightMm: number,
  wallThicknessMm: number,
  config: MoldFrameConfig,
): OuterWallProfileSpec {
  const H = Math.max(20, totalHeightMm);
  const baseWall = Math.max(2.0, wallThicknessMm);
  const rawSlim =
    typeof config.slimUpperWallMm === 'number' && Number.isFinite(config.slimUpperWallMm)
      ? config.slimUpperWallMm
      : 2.4;
  const slimWall = Math.min(baseWall, Math.max(1.8, Math.min(6.0, rawSlim)));
  const delta = Math.max(0, baseWall - slimWall);
  const requestedProfile: MoldWallProfile = config.wallProfile ?? 'flanged_slim';

  if (requestedProfile === 'straight' || delta < 0.15) {
    return {
      effectiveProfile: 'straight',
      baseWallMm: baseWall,
      upperWallMm: baseWall,
      flangeHeightMm: 0,
      slimStartZ: 0,
      slimEndZ: H,
      topLipExtraMm: 0,
      knots: [
        { z: 0, wallMm: baseWall },
        { z: H, wallMm: baseWall },
      ],
    };
  }

  if (requestedProfile === 'smooth_taper') {
    const lipZ = Math.min(2.0, H * 0.08);
    return {
      effectiveProfile: 'smooth_taper',
      baseWallMm: baseWall,
      upperWallMm: slimWall,
      flangeHeightMm: lipZ,
      slimStartZ: lipZ,
      slimEndZ: H,
      topLipExtraMm: 0,
      knots: [
        { z: 0, wallMm: baseWall },
        { z: lipZ, wallMm: baseWall },
        { z: H, wallMm: slimWall },
      ],
    };
  }

  // flanged_slim: wide tape-seal base flange -> 45° inward chamfer -> slim vertical wall -> 45° top stiffening collar
  const flangeTarget = config.enableLockRing ? config.lockRingHeightMm * 0.85 : 6.5;
  const flangeH = Math.max(6.0, Math.min(Math.max(6.5, flangeTarget), Math.min(11.0, H * 0.24)));
  const chamferH = Math.min(delta, Math.max(0.5, H * 0.12));
  const zSlimStart = flangeH + chamferH;

  let topLipExtra = Math.min(1.0, delta * 0.6);
  const topLipFlatH = 2.4;
  let zTopRampStart = H - topLipFlatH - topLipExtra;
  if (zTopRampStart < zSlimStart + 4.0) {
    topLipExtra = 0;
    zTopRampStart = H;
  }

  const knots: OuterWallKnot[] = [
    { z: 0, wallMm: baseWall },
    { z: flangeH, wallMm: baseWall },
    { z: zSlimStart, wallMm: slimWall },
  ];

  if (topLipExtra > 0.08) {
    knots.push(
      { z: zTopRampStart, wallMm: slimWall },
      { z: H - topLipFlatH, wallMm: slimWall + topLipExtra },
      { z: H, wallMm: slimWall + topLipExtra },
    );
  } else {
    knots.push({ z: H, wallMm: slimWall });
  }

  return {
    effectiveProfile: 'flanged_slim',
    baseWallMm: baseWall,
    upperWallMm: slimWall,
    flangeHeightMm: flangeH,
    slimStartZ: zSlimStart,
    slimEndZ: zTopRampStart,
    topLipExtraMm: topLipExtra,
    knots,
  };
}

export function sampleOuterWallAtZ(z: number, knots: readonly OuterWallKnot[]): number {
  if (knots.length === 0) return 4.5;
  if (z <= knots[0].z) return knots[0].wallMm;
  const last = knots[knots.length - 1];
  if (z >= last.z) return last.wallMm;
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i];
    const b = knots[i + 1];
    if (z <= b.z) {
      const span = b.z - a.z;
      if (span <= 1e-6) return b.wallMm;
      const t = (z - a.z) / span;
      return a.wallMm + (b.wallMm - a.wallMm) * t;
    }
  }
  return last.wallMm;
}

/**
 * Ultra-fast O(N) single-die clearance check used during live 3D tape-bed
 * dragging (< 0.05 ms) so drag feedback stays locked at 60-120 FPS without
 * re-running full layout packing or Zustand state updates.
 */
export function evaluateDraggedDieStatus(
  dieId: string,
  xMm: number,
  yMm: number,
  rotationDeg: number,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
): PlacedMoldDie['status'] {
  const dragged = layout.placedDice.find((d) => d.dieId === dieId);
  if (!dragged) return 'ok';

  const candHull = transformPolygon2D(dragged.localHull2D, xMm, yMm, rotationDeg);
  let minInterDieGapMm = Infinity;
  for (const other of layout.placedDice) {
    if (other.dieId === dieId) continue;
    const centerDist = Math.hypot(xMm - other.xMm, yMm - other.yMm);
    if (centerDist > dragged.boundingRadiusMm + other.boundingRadiusMm + config.minInterDieWallMm + 1) {
      continue;
    }
    const gap = polygonDistance2D(candHull, other.worldHull2D);
    if (gap < minInterDieGapMm) minInterDieGapMm = gap;
  }

  const ringInset = config.enableLockRing ? config.lockRingWidthMm : 0;
  const innerR = layout.innerDiameterMm * 0.5;
  const innerCornerR = Math.max(2, layout.cornerRadiusMm - layout.wallThicknessMm);
  const usableR = Math.max(8, innerR - ringInset);
  const usableW = Math.max(12, layout.innerWidthMm - 2 * ringInset);
  const usableD = Math.max(12, layout.innerDepthMm - 2 * ringInset);
  const usableCornerR = Math.max(2, innerCornerR - ringInset);

  const minOuterWallGapMm = hullClearanceInsideBoundary(
    candHull,
    layout.housingShape,
    usableR,
    usableW,
    usableD,
    usableCornerR,
  );

  let minKeyGapMm = Infinity;
  for (const k of layout.keyFootprints) {
    const kg = polygonDistance2D(candHull, k.polygon2D);
    if (kg < minKeyGapMm) minKeyGapMm = kg;
  }

  if (minInterDieGapMm <= 0.1 || minOuterWallGapMm <= 0.1 || minKeyGapMm <= 0.1) {
    return 'collision';
  }
  if (
    minInterDieGapMm < config.minInterDieWallMm - 0.05 ||
    minOuterWallGapMm < config.minOuterWallMm - 0.05 ||
    minKeyGapMm < config.minOuterWallMm - 0.05
  ) {
    return 'tight';
  }
  return 'ok';
}

/**
 * Fast O(M * N) multi-die group clearance check used during live 3D tape-bed
 * group dragging (< 0.15 ms) so dragging a cluster of dice gives instant
 * per-die collision / tight color feedback at 60–120 FPS.
 */
export function evaluateDraggedDiceStatuses(
  movingDice: ReadonlyArray<{
    dieId: string;
    xMm: number;
    yMm: number;
    rotationDeg: number;
  }>,
  layout: MoldLayoutSolution,
  config: MoldFrameConfig,
): Record<string, PlacedMoldDie['status']> {
  const result: Record<string, PlacedMoldDie['status']> = {};
  if (movingDice.length === 0) return result;

  const placedById = new Map<string, PlacedMoldDie>();
  for (const d of layout.placedDice) placedById.set(d.dieId, d);

  const movingEntries: Array<{
    dieId: string;
    xMm: number;
    yMm: number;
    boundingRadiusMm: number;
    hull: Vec2[];
  }> = [];
  const movingMap = new Map<
    string,
    { xMm: number; yMm: number; boundingRadiusMm: number; hull: Vec2[] }
  >();

  for (const m of movingDice) {
    const base = placedById.get(m.dieId);
    if (!base) continue;
    const hull = transformPolygon2D(base.localHull2D, m.xMm, m.yMm, m.rotationDeg);
    const entry = {
      dieId: m.dieId,
      xMm: m.xMm,
      yMm: m.yMm,
      boundingRadiusMm: base.boundingRadiusMm,
      hull,
    };
    movingEntries.push(entry);
    movingMap.set(m.dieId, entry);
  }

  const ringInset = config.enableLockRing ? config.lockRingWidthMm : 0;
  const innerR = layout.innerDiameterMm * 0.5;
  const innerCornerR = Math.max(2, layout.cornerRadiusMm - layout.wallThicknessMm);
  const usableR = Math.max(8, innerR - ringInset);
  const usableW = Math.max(12, layout.innerWidthMm - 2 * ringInset);
  const usableD = Math.max(12, layout.innerDepthMm - 2 * ringInset);
  const usableCornerR = Math.max(2, innerCornerR - ringInset);

  for (const m of movingEntries) {
    let minInterDieGapMm = Infinity;
    for (const other of layout.placedDice) {
      if (other.dieId === m.dieId) continue;
      const movedOther = movingMap.get(other.dieId);
      const ox = movedOther ? movedOther.xMm : other.xMm;
      const oy = movedOther ? movedOther.yMm : other.yMm;
      const centerDist = Math.hypot(m.xMm - ox, m.yMm - oy);
      if (
        centerDist >
        m.boundingRadiusMm + other.boundingRadiusMm + config.minInterDieWallMm + 1
      ) {
        continue;
      }
      const gap = polygonDistance2D(m.hull, movedOther ? movedOther.hull : other.worldHull2D);
      if (gap < minInterDieGapMm) minInterDieGapMm = gap;
    }

    const minOuterWallGapMm = hullClearanceInsideBoundary(
      m.hull,
      layout.housingShape,
      usableR,
      usableW,
      usableD,
      usableCornerR,
    );

    let minKeyGapMm = Infinity;
    for (const k of layout.keyFootprints) {
      const kg = polygonDistance2D(m.hull, k.polygon2D);
      if (kg < minKeyGapMm) minKeyGapMm = kg;
    }

    if (minInterDieGapMm <= 0.1 || minOuterWallGapMm <= 0.1 || minKeyGapMm <= 0.1) {
      result[m.dieId] = 'collision';
    } else if (
      minInterDieGapMm < config.minInterDieWallMm - 0.05 ||
      minOuterWallGapMm < config.minOuterWallMm - 0.05 ||
      minKeyGapMm < config.minOuterWallMm - 0.05
    ) {
      result[m.dieId] = 'tight';
    } else {
      result[m.dieId] = 'ok';
    }
  }

  return result;
}

/**
 * Rotates a group of selected mold dice rigidly around their shared centroid
 * so exact inter-die spacing is preserved (reduces to in-place spin for 1 die).
 */
export function computeRotatedMoldGroupPlacements(
  dice: readonly PlacedMoldDie[],
  deltaDeg: number,
): Record<string, MoldDiePlacementOverride> {
  const updates: Record<string, MoldDiePlacementOverride> = {};
  if (dice.length === 0) return updates;
  const cx = dice.reduce((sum, d) => sum + d.xMm, 0) / dice.length;
  const cy = dice.reduce((sum, d) => sum + d.yMm, 0) / dice.length;
  const rad = (deltaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  for (const d of dice) {
    const rx = d.xMm - cx;
    const ry = d.yMm - cy;
    updates[d.dieId] = {
      xMm: cx + rx * cos - ry * sin,
      yMm: cy + rx * sin + ry * cos,
      rotationDeg: ((d.rotationDeg + deltaDeg) % 360 + 360) % 360,
    };
  }
  return updates;
}

/**
 * Translates a group of selected mold dice so their shared centroid sits at (0, 0)
 * while preserving all relative distances and orientations.
 */
export function computeCenteredMoldGroupPlacements(
  dice: readonly PlacedMoldDie[],
): Record<string, MoldDiePlacementOverride> {
  const updates: Record<string, MoldDiePlacementOverride> = {};
  if (dice.length === 0) return updates;
  const cx = dice.reduce((sum, d) => sum + d.xMm, 0) / dice.length;
  const cy = dice.reduce((sum, d) => sum + d.yMm, 0) / dice.length;

  for (const d of dice) {
    updates[d.dieId] = {
      xMm: d.xMm - cx,
      yMm: d.yMm - cy,
      rotationDeg: d.rotationDeg,
    };
  }
  return updates;
}

function iEq(a: number, b: number): boolean {
  return a === b;
}

// Re-export vector helper used by callers if needed
export { sub3 };
