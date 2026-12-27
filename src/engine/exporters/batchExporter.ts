import type { Font } from 'opentype.js';
import type {
  DiceProjectState,
  DieSettings,
  ExportFileEntry,
  MoldLayoutSolution,
} from '../../types/dice';
import { generateExportPair, resolveDieTypography } from '../generator';
import { generateMoldFrameGeometry } from '../mold/moldFrameGenerator';
import { generateTapePlacementGuideSvg } from '../mold/tapeGuideSvg';
import {
  getDieInstanceLabel,
  getDieInstanceShortTag,
  getProjectDieOrder,
} from '../presets';
import { generateCaliperSpecSheet, type DieSpecRow } from './specSheetGenerator';
import { encodeBinaryStl } from './stlExporter';
import { encodeThreeMf } from './threeMfExporter';

export function formatDieVariantLabel(settings: DieSettings): string {
  switch (settings.kind) {
    case 'd2':
      switch (settings.d2Variant) {
        case 'oval':
          return 'Oval Coin';
        case 'rounded_square':
          return 'Rounded Square';
        case 'hexagon':
          return 'Hex Medallion';
        case 'octagon':
          return 'Octagon Coin';
        case 'shield':
          return 'Shield Crest';
        default:
          return 'Round Coin';
      }
    case 'd3':
      return settings.d3Variant === 'truncated_barrel' ? 'Truncated Barrel' : 'Rounded Prism';
    case 'd4':
      switch (settings.d4Variant) {
        case 'classic_vertex':
          return 'Classic Vertex-Read';
        case 'classic_base':
          return 'Classic Base-Read';
        case 'crystal':
          return 'Crystal Shard';
        case 'arch':
          return 'Arch / Barrel';
        case 'pendulum':
          return 'Pendulum / Teardrop';
        case 'truncated':
          return 'Truncated Tetrahedron';
      }
      break;
    case 'd5':
    case 'd7':
    case 'd9':
      if (settings.oddVariant === 'crystal') return 'Crystal Barrel (2x)';
      if (settings.oddVariant === 'prism') return 'Zocchi Prism';
      return 'Trapezohedron (2x)';
    case 'd6':
      switch (settings.d6Variant) {
        case 'rhombic':
          return 'Rhombic Diamond';
        case 'truncated':
          return 'Truncated Cube';
        case 'crystal':
          return 'Crystal Barrel';
        default:
          return 'Standard Cube';
      }
    case 'd8':
      switch (settings.d8Variant) {
        case 'shard':
          return 'Gem Shard';
        case 'crystal':
          return 'Crystal Barrel';
        default:
          return 'Standard Octahedron';
      }
    case 'd10': {
      const range = settings.d10Numbering === '1_10' ? '1-10' : '0-9';
      return settings.d10Variant === 'crystal' ? `Crystal (${range})` : `Standard (${range})`;
    }
    case 'd00': {
      const orient = settings.d00Orientation === 'vertical' ? 'Vertical' : 'Horizontal';
      return settings.d10Variant === 'crystal' ? `Crystal ${orient}` : `Percentile ${orient}`;
    }
    case 'd12':
      switch (settings.d12Variant) {
        case 'rhombic':
          return 'Rhombic D12';
        case 'crystal':
          return 'Crystal Barrel';
        default:
          return 'Pentagonal D12';
      }
    case 'd20':
      return settings.d20Numbering === 'spindown' ? 'Spindown Counter' : 'Balanced RPG';
    default:
      return 'Standard';
  }
}

function sanitizeSlug(name: string): string {
  return name.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'DiceChaos';
}

export interface BatchProgressInfo {
  currentStep: number;
  totalSteps: number;
  label: string;
}

export interface SingleDieExportPlan {
  dieId: string;
  diePrefix: string;
  shortTag: string;
  dieLabel: string;
  fontId: string;
}

export function buildExportDiePlans(
  project: DiceProjectState,
  targetDice?: string[],
): SingleDieExportPlan[] {
  const targetSet = targetDice ? new Set<string>(targetDice) : null;
  const exportDice = getProjectDieOrder(project).filter((id) =>
    targetSet ? targetSet.has(id) : Boolean(project.dice[id]?.enabled),
  );

  const slug = sanitizeSlug(project.setName);
  const candidateCounts = new Map<string, number>();
  const candidateForId = new Map<string, string>();

  for (const dieId of exportDice) {
    const settings = project.dice[dieId];
    const kind = settings.kind;
    const variantSuffix =
      kind === 'd2' && settings.d2Variant !== 'round'
        ? `_${settings.d2Variant}`
        : kind === 'd3'
          ? `_${settings.d3Variant}`
          : kind === 'd4'
            ? `_${settings.d4Variant}`
            : kind === 'd5' || kind === 'd7' || kind === 'd9'
              ? `_${settings.oddVariant}`
              : kind === 'd6' && settings.d6Variant !== 'cube'
                ? `_${settings.d6Variant}`
                : kind === 'd8' && settings.d8Variant !== 'octahedron'
                  ? `_${settings.d8Variant}`
                  : (kind === 'd10' || kind === 'd00') && settings.d10Variant !== 'trapezohedron'
                    ? `_${settings.d10Variant}`
                    : kind === 'd12' && settings.d12Variant !== 'pentagonal'
                      ? `_${settings.d12Variant}`
                      : '';
    const rawLabel = settings.customLabel?.trim();
    const labelSuffix = rawLabel ? `_${sanitizeSlug(rawLabel)}` : '';
    const candidate = `${slug}_${kind.toUpperCase()}${variantSuffix}${labelSuffix}`;
    candidateForId.set(dieId, candidate);
    candidateCounts.set(candidate, (candidateCounts.get(candidate) ?? 0) + 1);
  }

  const seenCandidateIndex = new Map<string, number>();
  const plans: SingleDieExportPlan[] = [];

  for (const dieId of exportDice) {
    const settings = project.dice[dieId];
    const effectiveTypography = resolveDieTypography(project.typography, settings);
    const baseCandidate = candidateForId.get(dieId)!;
    const freq = candidateCounts.get(baseCandidate) ?? 1;
    let diePrefix = baseCandidate;
    if (freq > 1) {
      const nextIdx = (seenCandidateIndex.get(baseCandidate) ?? 0) + 1;
      seenCandidateIndex.set(baseCandidate, nextIdx);
      diePrefix = `${baseCandidate}_${nextIdx}`;
    }
    plans.push({
      dieId,
      diePrefix,
      shortTag: getDieInstanceShortTag(settings, project),
      dieLabel: getDieInstanceLabel(settings, project),
      fontId: effectiveTypography.activeFontId,
    });
  }

  return plans;
}

export async function exportSingleDieFiles(
  project: DiceProjectState,
  plan: SingleDieExportPlan,
  dieFont: Font,
  dieFontName: string,
): Promise<{
  files: ExportFileEntry[];
  specRow: DieSpecRow;
  hasBreach: boolean;
}> {
  const settings = project.dice[plan.dieId];
  const effectiveTypography = resolveDieTypography(project.typography, settings);
  const includeBlank = project.blanks.includeBlanksOnExport;
  const pair = await generateExportPair(plan.dieId, project, dieFont, includeBlank);
  const files: ExportFileEntry[] = [];

  if (project.exportConfig.exportStl) {
    files.push({
      relativePath: `Masters/${plan.diePrefix}_Master.stl`,
      bytes: encodeBinaryStl(pair.masterMesh, `${plan.diePrefix} Master`),
    });
  }
  if (project.exportConfig.export3mf) {
    files.push({
      relativePath: `Masters/${plan.diePrefix}_Master.3mf`,
      bytes: await encodeThreeMf(pair.masterMesh, `${plan.diePrefix}_Master`),
    });
  }

  if (includeBlank && pair.blankMesh) {
    if (project.exportConfig.exportStl) {
      files.push({
        relativePath: `Blanks/${plan.diePrefix}_Blank.stl`,
        bytes: encodeBinaryStl(pair.blankMesh, `${plan.diePrefix} Matched Blank`),
      });
    }
    if (project.exportConfig.export3mf) {
      files.push({
        relativePath: `Blanks/${plan.diePrefix}_Blank.3mf`,
        bytes: await encodeThreeMf(pair.blankMesh, `${plan.diePrefix}_Blank`),
      });
    }
  }

  const baseVariantLabel = formatDieVariantLabel(settings);
  const variantLabel =
    settings.useHighFaceEmblemOverride === true
      ? `${baseVariantLabel} · Emblem`
      : settings.useHighFaceEmblemOverride === false
        ? `${baseVariantLabel} · Numbers Only`
        : baseVariantLabel;

  return {
    files,
    hasBreach: includeBlank ? pair.breach.hasBreach : false,
    specRow: {
      kind: settings.kind,
      dieLabel: plan.dieLabel,
      variantLabel,
      calipers: pair.calipers,
      hasBreach: includeBlank ? pair.breach.hasBreach : false,
      fontName: dieFontName,
      engravingDepthMm: effectiveTypography.engravingDepthMm,
    },
  };
}

export async function exportMoldFrameFiles(
  project: DiceProjectState,
  font: Font | null,
  dieVolumeMap?: Record<string, number>,
): Promise<{
  files: ExportFileEntry[];
  layout: MoldLayoutSolution;
}> {
  const slug = sanitizeSlug(project.setName);
  const res = await generateMoldFrameGeometry(project, font, {
    detail: 'full',
    dieVolumeMap,
  });
  const files: ExportFileEntry[] = [];
  const wantStl =
    project.exportConfig.exportStl ||
    (!project.exportConfig.export3mf && !project.moldFrame.includeTapeGuideSvg);
  const want3mf = project.exportConfig.export3mf;

  if (wantStl) {
    files.push({
      relativePath: `MoldFrame/${slug}_MoldFrame.stl`,
      bytes: encodeBinaryStl(res.frameMesh, `${slug} Mold Frame`),
    });
  }
  if (want3mf) {
    files.push({
      relativePath: `MoldFrame/${slug}_MoldFrame.3mf`,
      bytes: await encodeThreeMf(res.frameMesh, `${slug}_MoldFrame`),
    });
  }
  if (project.moldFrame.includeTapeGuideSvg) {
    const svgText = generateTapePlacementGuideSvg(project, res.layout);
    files.push({
      relativePath: `MoldFrame/${slug}_Tape_Placement_Guide.svg`,
      bytes: new TextEncoder().encode(svgText),
    });
  }
  return { files, layout: res.layout };
}

export async function buildBatchExportFiles(
  project: DiceProjectState,
  fontOrMap: Font | Record<string, Font>,
  fontDisplayNameOrMap: string | Record<string, string>,
  onProgress?: (info: BatchProgressInfo) => void,
  targetDice?: string[],
): Promise<{ files: ExportFileEntry[]; specMarkdown: string; breachedDice: string[] }> {
  const isFontInstance = typeof (fontOrMap as Font).getPath === 'function';
  const fontMap = isFontInstance ? null : (fontOrMap as Record<string, Font>);
  const fontNameMap = typeof fontDisplayNameOrMap === 'string' ? null : fontDisplayNameOrMap;
  const fallbackFont = isFontInstance
    ? (fontOrMap as Font)
    : fontMap![project.typography.activeFontId] ?? Object.values(fontMap!)[0];
  const fallbackFontName =
    typeof fontDisplayNameOrMap === 'string'
      ? fontDisplayNameOrMap
      : fontNameMap![project.typography.activeFontId] ??
        Object.values(fontNameMap!)[0] ??
        project.typography.activeFontId;

  const plans = buildExportDiePlans(project, targetDice);
  const includeMold = Boolean(project.moldFrame?.includeInBatchExport);
  const totalSteps = plans.length + (includeMold ? 2 : 1);
  let currentStep = 0;

  const files: ExportFileEntry[] = [];
  const specRows: DieSpecRow[] = [];
  const breachedDice: string[] = [];

  for (const plan of plans) {
    const settings = project.dice[plan.dieId];
    const dieFont = isFontInstance
      ? (fontOrMap as Font)
      : fontMap![plan.fontId] ?? fallbackFont;
    const dieFontName =
      typeof fontDisplayNameOrMap === 'string'
        ? fontDisplayNameOrMap
        : fontNameMap![plan.fontId] ?? fallbackFontName;

    currentStep++;
    onProgress?.({
      currentStep,
      totalSteps,
      label: project.blanks.includeBlanksOnExport
        ? `Building ${plan.shortTag} Master & Blank (${settings.sizeMm.toFixed(1)} mm)…`
        : `Building ${plan.shortTag} Master (${settings.sizeMm.toFixed(1)} mm)…`,
    });

    const single = await exportSingleDieFiles(project, plan, dieFont, dieFontName);
    files.push(...single.files);
    specRows.push(single.specRow);
    if (single.hasBreach) breachedDice.push(plan.shortTag);
  }

  let moldLayout: MoldLayoutSolution | null = null;
  if (includeMold) {
    currentStep++;
    onProgress?.({
      currentStep,
      totalSteps,
      label: 'Building Push-Through Mold Frame & 1:1 Tape Guide…',
    });
    const moldRes = await exportMoldFrameFiles(project, fallbackFont);
    files.push(...moldRes.files);
    moldLayout = moldRes.layout;
  }

  currentStep++;
  onProgress?.({
    currentStep,
    totalSteps,
    label: 'Writing Caliper Specs & packaging...',
  });

  const specMarkdown = generateCaliperSpecSheet(project, fallbackFontName, specRows, moldLayout);
  if (project.exportConfig.exportSpecSheet) {
    files.push({
      relativePath: 'Caliper_Specs.md',
      bytes: new TextEncoder().encode(specMarkdown),
    });
  }

  return { files, specMarkdown, breachedDice };
}
