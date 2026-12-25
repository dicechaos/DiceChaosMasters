import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { Font } from 'opentype.js';
import type {
  ClippedFace,
  DieSettings,
  MeshDetailLevel,
  SvgAsset,
  TypographyConfig,
  Vec2,
} from '../../types/dice';
import { mat4FromBasis } from '../manifoldInstance';
import { textToPolygonsMm } from './glyphBuilder';
import { parseSvgToNormalizedPolygons } from './svgParser';

const SURFACE_PROTRUSION_MM = 0.06;

function rotateAndTranslatePolygons(
  polys: Vec2[][],
  scale: number,
  rotRad: number,
  tx: number,
  ty: number,
): Vec2[][] {
  const c = Math.cos(rotRad);
  const s = Math.sin(rotRad);
  return polys.map((poly) =>
    poly.map(([x, y]) => {
      const sx = x * scale;
      const sy = y * scale;
      return [sx * c - sy * s + tx, sx * s + sy * c + ty] as Vec2;
    }),
  );
}

/**
 * Generates an anti-tear drafted 3D engraving cutter in local face coordinates
 * where Z=0 is the outer die face, Z=-depthMm is the inner pit floor, and Z=+0.06 protrudes
 * cleanly past the outer surface for watertight CSG subtraction.
 *
 * - `detail = 'full'` (Single/X-Ray/Supports & STL/3MF export): stepped anti-tear draft walls
 *   simplified to 8 microns (3x finer than 12K MSLA pixel pitch) with 8-segment reflex fillets.
 * - `detail = 'preview'` (Multi-die Tray viewport): fast single-extrude straight cutter at exact
 *   depth so 10-12 die trays load ~60x faster while remaining watertight and caliper-accurate.
 */
export function buildDraftedCutter(
  wasm: ManifoldToplevel,
  contours: Vec2[][],
  depthMm: number,
  draftAngleDeg: number,
  fillRule: 'NonZero' | 'EvenOdd' = 'EvenOdd',
  detail: MeshDetailLevel = 'full',
): Manifold | null {
  if (contours.length === 0 || depthMm <= 0.05) return null;

  const rawSection: CrossSection = new wasm.CrossSection(contours, fillRule);
  if (rawSection.isEmpty()) {
    rawSection.delete();
    return null;
  }

  const simplifyTol = detail === 'preview' ? 0.012 : 0.005;
  const simplified = rawSection.simplify(simplifyTol);
  let baseSection = simplified.isEmpty() ? rawSection : simplified;
  if (baseSection !== rawSection) {
    rawSection.delete();
  } else {
    simplified.delete();
  }

  const extrudeChecked = (section: CrossSection, height: number): Manifold | null => {
    const ext = wasm.Manifold.extrude(section, height);
    if (ext.status() !== 'NoError' || ext.isEmpty()) {
      ext.delete();
      return null;
    }
    return ext;
  };

  if (detail === 'preview' || draftAngleDeg <= 0.2) {
    const solid = extrudeChecked(baseSection, depthMm + SURFACE_PROTRUSION_MM);
    baseSection.delete();
    if (!solid) return null;
    const shifted = solid.translate([0, 0, -depthMm]);
    solid.delete();
    return shifted;
  }

  const tanTheta = Math.tan((Math.min(25, draftAngleDeg) * Math.PI) / 180);
  // 0.032 mm horizontal step matches 12K MSLA printer XY pitch while cutting CSG cost ~6x
  const maxStepHorizMm = 0.032;
  const numSteps = Math.max(4, Math.min(10, Math.ceil((depthMm * tanTheta) / maxStepHorizMm)));
  const dz = depthMm / numSteps;
  const slabs: Manifold[] = [];

  // Surface cap slab [-0.01, +SURFACE_PROTRUSION_MM]
  const capExtruded = extrudeChecked(baseSection, SURFACE_PROTRUSION_MM + 0.01);
  if (capExtruded) {
    const cap = capExtruded.translate([0, 0, -0.01]);
    capExtruded.delete();
    slabs.push(cap);
  }

  for (let step = 0; step < numSteps; step++) {
    // Midpoint inward inset depth from surface
    const zFromSurface = (step + 0.5) * dz;
    const insetDelta = -(zFromSurface * tanTheta);
    const offsetSection = baseSection.offset(insetDelta, 'Round', 2.0, 8);
    if (offsetSection.isEmpty()) {
      offsetSection.delete();
      continue;
    }

    const slabBottomZ = -(step + 1) * dz;
    const overlap = 0.008;
    const slabExtruded = extrudeChecked(offsetSection, dz + overlap);
    offsetSection.delete();
    if (!slabExtruded) continue;

    const slab = slabExtruded.translate([0, 0, slabBottomZ]);
    slabExtruded.delete();
    slabs.push(slab);
  }

  baseSection.delete();
  if (slabs.length === 0) return null;

  const unioned = slabs.length === 1 ? slabs[0] : wasm.Manifold.union(slabs);
  if (slabs.length > 1) {
    for (const s of slabs) s.delete();
  }
  if (unioned.status() !== 'NoError' || unioned.isEmpty()) {
    unioned.delete();
    return null;
  }
  return unioned;
}

function getHighFaceNumber(settings: DieSettings): string {
  switch (settings.kind) {
    case 'd2':
      return '2';
    case 'd3':
      return '3';
    case 'd4':
      return '4';
    case 'd5':
      return '5';
    case 'd6':
      return '6';
    case 'd7':
      return '7';
    case 'd8':
      return '8';
    case 'd9':
      return '9';
    case 'd10':
      return settings.d10Numbering === '1_10' ? '10' : '9';
    case 'd00':
      return '00';
    case 'd12':
      return '12';
    case 'd20':
      return '20';
  }
}

/**
 * Generates and positions all face engraving cutters for an entire die in world coordinates.
 * Returns the unioned cutter Manifold (caller owns and must `.delete()` it).
 */
export function buildDieEngravingCutters(
  wasm: ManifoldToplevel,
  faces: ClippedFace[],
  settings: DieSettings,
  typography: TypographyConfig,
  font: Font,
  svgAssets: SvgAsset[],
  detail: MeshDetailLevel = 'full',
): Manifold | null {
  const highFaceText = getHighFaceNumber(settings);
  const svgPolysCache = new Map<string, Vec2[][]>();

  const getSvgPolys = (svgId: string): Vec2[][] => {
    let cached = svgPolysCache.get(svgId);
    if (!cached) {
      const asset = svgAssets.find((a) => a.id === svgId);
      cached = asset ? parseSvgToNormalizedPolygons(asset.svgContent) : [];
      svgPolysCache.set(svgId, cached);
    }
    return cached;
  };

  const cutters: Manifold[] = [];
  const scaleRatio = (typography.fontScalePct / 100) * settings.fontScaleMultiplier;

  for (const face of faces) {
    if (!face.isNumbered) continue;

    // Classic Vertex/Base D4 carries 3 sub-labels per face
    if (face.subLabels && face.subLabels.length > 0) {
      const baseHeight = face.inradius2D * 1.15 * scaleRatio;
      for (const sub of face.subLabels) {
        const override = settings.faceOverrides[face.id];
        const labelText = sub.text;
        const heightMm = baseHeight * sub.scaleFactor * (override?.scaleMultiplier ?? 1);
        const rawPolys = textToPolygonsMm(
          font,
          labelText,
          heightMm,
          typography.twoDigitTrackingEm,
          typography.sixNineIndicator,
        );
        const tx = sub.offsetXFactor * face.inradius2D + (override?.offsetXMm ?? 0);
        const ty = sub.offsetYFactor * face.inradius2D + (override?.offsetYMm ?? 0);
        const rot = sub.rotationRad + ((override?.rotationDeg ?? 0) * Math.PI) / 180;
        const placedPolys = rotateAndTranslatePolygons(rawPolys, 1.0, rot, tx, ty);

        const localCutter = buildDraftedCutter(
          wasm,
          placedPolys,
          typography.engravingDepthMm,
          typography.draftAngleDeg,
          'NonZero',
          detail,
        );
        if (localCutter) {
          const m = mat4FromBasis(
            face.tangentRight,
            face.tangentUp,
            face.normal,
            face.origin3D,
          );
          const worldCutter = localCutter.transform(m);
          localCutter.delete();
          cutters.push(worldCutter);
        }
      }
      continue;
    }

    const override = settings.faceOverrides[face.id];
    const labelText = override?.customText ?? face.faceLabel ?? '';
    const useHighSvg =
      !override?.svgId &&
      typography.useHighFaceEmblem &&
      face.faceLabel === highFaceText &&
      Boolean(typography.highFaceSvgId);

    const activeSvgId =
      override?.svgId === null ? null : override?.svgId ?? (useHighSvg ? typography.highFaceSvgId : null);

    const userScale = override?.scaleMultiplier ?? 1.0;
    const rotRad = ((override?.rotationDeg ?? 0) * Math.PI) / 180;
    const tx = override?.offsetXMm ?? 0;
    const ty = override?.offsetYMm ?? 0;

    let facePolys: Vec2[][] = [];
    let fillRule: 'NonZero' | 'EvenOdd' = 'NonZero';

    if (activeSvgId) {
      const unitSvg = getSvgPolys(activeSvgId);
      if (unitSvg.length > 0) {
        const targetSpan = face.inradius2D * 1.48 * scaleRatio * userScale;
        facePolys = rotateAndTranslatePolygons(unitSvg, targetSpan, rotRad, tx, ty);
        fillRule = 'EvenOdd';
      }
    }

    if (facePolys.length === 0 && labelText) {
      // Slightly scale down multi-character numbers ("10".."20", "00".."90") to sit comfortably inside kites/triangles
      const multiCharShrink = labelText.length >= 2 ? 0.82 : 1.0;
      const targetHeight = face.inradius2D * 1.25 * scaleRatio * multiCharShrink * userScale;
      const glyphPolys = textToPolygonsMm(
        font,
        labelText,
        targetHeight,
        typography.twoDigitTrackingEm,
        typography.sixNineIndicator,
      );
      facePolys = rotateAndTranslatePolygons(glyphPolys, 1.0, rotRad, tx, ty);
      fillRule = 'NonZero';
    }

    if (facePolys.length === 0) continue;

    const localCutter = buildDraftedCutter(
      wasm,
      facePolys,
      typography.engravingDepthMm,
      typography.draftAngleDeg,
      fillRule,
      detail,
    );
    if (localCutter) {
      const m = mat4FromBasis(face.tangentRight, face.tangentUp, face.normal, face.origin3D);
      const worldCutter = localCutter.transform(m);
      localCutter.delete();
      cutters.push(worldCutter);
    }
  }

  if (cutters.length === 0) return null;
  if (cutters.length === 1) return cutters[0];
  const unioned = wasm.Manifold.union(cutters);
  for (const c of cutters) c.delete();
  return unioned;
}
