import type {
  CaliperMetrics,
  DiceProjectState,
  DieKind,
  MoldLayoutSolution,
} from '../../types/dice';
import { DIE_DISPLAY_NAMES } from '../presets';

export interface DieSpecRow {
  kind: DieKind;
  dieLabel?: string;
  variantLabel: string;
  calipers: CaliperMetrics;
  hasBreach: boolean;
  fontName?: string;
  engravingDepthMm?: number;
}

export function generateCaliperSpecSheet(
  project: DiceProjectState,
  fontDisplayName: string,
  rows: DieSpecRow[],
  moldLayout?: MoldLayoutSolution | null,
): string {
  const lines: string[] = [
    `# ${project.setName} — Master & Matched Insert Blank Caliper Specs`,
    ``,
    `Generated with **Dice Chaos Masters** (free community studio by https://dicechaos.com/)`,
    ``,
    `## Global Set Parameters`,
    `- **Font:** ${fontDisplayName}`,
    `- **Engraving Depth:** ${project.typography.engravingDepthMm.toFixed(2)} mm`,
    `- **Anti-Tear Draft Angle:** ${project.typography.draftAngleDeg.toFixed(1)} deg`,
    `- **Default Blank Clearance:** ${project.blanks.clearanceMm.toFixed(2)} mm (per-side)`,
    `- **Blank Bubble-Relief Bevel:** ${project.blanks.bubbleBevelMm.toFixed(2)} mm`,
    `- **Resin Shrinkage Compensation:** +${project.exportConfig.shrinkageCompensationPct.toFixed(2)}%`,
    `- **Print Pre-Supports Included:** ${project.supports.enabled ? `Yes (Point-Down=${project.supports.pointDown}, Contact=${project.supports.bumperContactWidthMm.toFixed(2)}mm)` : 'No (Clean Slicer-Ready Meshes)'}`,
    ``,
    `## Matched Insert Blank Formula`,
    `\`\`\``,
    `Blank F2F = Master F2F - 2 * (EngravingDepth + Clearance)`,
    `\`\`\``,
    ``,
    `## Caliper Reference Table (mm)`,
    `| Die | Shape Variant | Font | Depth | Master F2F (CAD) | Master Height | Blank F2F (CAD) | Blank Height | Clearance | Slicer Master F2F | Slicer Blank F2F | Status |`,
    `| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |`,
  ];

  for (const row of rows) {
    const c = row.calipers;
    const status = row.hasBreach ? 'WARNING: Check clearance' : 'Matched OK';
    const fontLabel = row.fontName ?? fontDisplayName;
    const depthLabel = (row.engravingDepthMm ?? project.typography.engravingDepthMm).toFixed(2);
    const dieLabel = row.dieLabel ?? DIE_DISPLAY_NAMES[row.kind];
    lines.push(
      `| ${dieLabel} | ${row.variantLabel} | ${fontLabel} | ${depthLabel} | ${c.masterFaceToFaceMm.toFixed(2)} | ${c.masterHeightMm.toFixed(2)} | ${c.blankFaceToFaceMm.toFixed(2)} | ${c.blankHeightMm.toFixed(2)} | ${c.effectiveClearanceMm.toFixed(2)} | ${c.masterSlicerF2FMm.toFixed(2)} | ${c.blankSlicerF2FMm.toFixed(2)} | ${status} |`,
    );
  }

  if (moldLayout) {
    const isRound =
      moldLayout.housingShape === 'round_cylinder' || moldLayout.housingShape === 'single_die_cup';
    const shapeLabel =
      moldLayout.housingShape === 'single_die_cup'
        ? 'Single-Die Mini-Mold Cup'
        : moldLayout.housingShape === 'rounded_rect'
          ? 'Rounded Rectangle Push-Through Housing'
          : 'Round Push-Through Cylinder (V2 Style)';
    const dimLabel = isRound
      ? `Ø${moldLayout.outerDiameterMm.toFixed(1)} mm OD / Ø${moldLayout.innerDiameterMm.toFixed(1)} mm ID`
      : `${moldLayout.outerWidthMm.toFixed(1)} × ${moldLayout.outerDepthMm.toFixed(1)} mm Outer (R${moldLayout.cornerRadiusMm.toFixed(1)} corners)`;
    const s = moldLayout.silicone;
    const fm = moldLayout.frameMaterial;
    const wallProfileLabel =
      fm.wallProfile === 'flanged_slim'
        ? `Flanged Slim (${fm.baseWallMm.toFixed(1)} mm tape flange → ${fm.effectiveUpperWallMm.toFixed(1)} mm upper wall + 45° top rim)`
        : fm.wallProfile === 'smooth_taper'
          ? `Smooth Taper (${fm.baseWallMm.toFixed(1)} mm base → ${fm.effectiveUpperWallMm.toFixed(1)} mm conical draft)`
          : `Straight Uniform (${fm.baseWallMm.toFixed(1)} mm)`;
    const potText = moldLayout.potCheck.enabled
      ? `${moldLayout.potCheck.fits ? 'Fits OK' : 'WARNING: Exceeds Pot'} (${moldLayout.potCheck.frameFootprintMm.toFixed(1)} mm vs Ø${moldLayout.potCheck.potDiameterMm.toFixed(0)} mm pot)`
      : 'Disabled';

    lines.push(
      ``,
      `## Mold Frame & Silicone Pour Recipe`,
      `- **Housing Style:** ${shapeLabel}`,
      `- **Outer / Inner Dimensions:** ${dimLabel} · Height ${moldLayout.totalHeightMm.toFixed(1)} mm`,
      `- **Outer Wall Profile:** ${wallProfileLabel} · Inner bore 0° vertical`,
      `- **Estimated Frame Print Material:** ~${fm.volumeCm3.toFixed(0)} cm³ (~${fm.plaGrams.toFixed(0)} g PLA / ~${fm.resinMl.toFixed(0)} mL resin${fm.savedPct >= 3 ? ` · **−${Math.round(fm.savedPct)}% vs straight wall**` : ''})`,
      `- **Print Orientation:** Flat with Keys & Lock-Ring Down on \`Z = 0\` (Support-Free, ${project.moldFrame.keyTaperDeg}° internal taper)`,
      `- **CAD Export Scale:** Exact \`1.00×\` mm (master resin shrinkage compensation is intentionally not applied to mold frames)`,
      `- **Base Pour (Step 1 — Tape Down):** ${moldLayout.basePourHeightMm.toFixed(1)} mm pour height · **${s.baseMl.toFixed(0)} mL** (**${s.baseG.toFixed(0)} g** at ${project.moldFrame.siliconeDensityGPerMl.toFixed(2)} g/mL)`,
      `- **Cap Pour (Step 2 — Flip & Push-Through):** ${moldLayout.capThicknessMm.toFixed(1)} mm lid thickness · **${s.capMl.toFixed(0)} mL** (**${s.capG.toFixed(0)} g**)`,
      `- **Total Silicone Needed:** **${s.totalMl.toFixed(0)} mL** (**${s.totalG.toFixed(0)} g** · 1:1 mix = ${s.partAG.toFixed(0)} g Part A + ${s.partBG.toFixed(0)} g Part B)`,
      `- **Minimum Silicone Wall Clearance:** ${moldLayout.minClearanceMm.toFixed(1)} mm (${moldLayout.hasCollisions ? 'WARNING: Overlap detected' : moldLayout.hasTightClearance ? 'Tight — review layout' : 'Clearance OK'})`,
      `- **Pressure Pot Check:** ${potText}`,
    );
  }

  lines.push(
    ``,
    `## Mold & Casting Notes`,
    `1. Verify post-cure physical resin dimensions using digital calipers against the **Master F2F (CAD)** column before pouring silicone.`,
    `2. Always print matched insert blanks on the same printer and resin batch as your numbered masters so dimensional shrinkage matches.`,
    `3. Pour a drop of clear resin into the mold before inserting the cured blank to lubricate seating against the raised silicone numbers.`,
  );

  return lines.join('\n');
}
