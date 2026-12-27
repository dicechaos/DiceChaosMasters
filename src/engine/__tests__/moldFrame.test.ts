import { readFileSync } from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type {
  MoldHousingShape,
  MoldKeyPreset,
  MoldTapeFaceMode,
} from '../../types/dice';
import { buildBatchExportFiles, exportMoldFrameFiles } from '../exporters/batchExporter';
import { packProjectArchive, unpackProjectArchive } from '../exporters/projectArchive';
import { generateMoldFrameGeometry } from '../mold/moldFrameGenerator';
import {
  computeSeatedDieFootprint,
  evaluateDraggedDieStatus,
  solveMoldLayout,
} from '../mold/moldLayout';
import { generateTapePlacementGuideSvg } from '../mold/tapeGuideSvg';
import {
  BUNDLED_FONTS,
  DIE_ORDER,
  createDefaultDieSettings,
  createDefaultProjectState,
} from '../presets';
import { parseFontBuffer } from '../typography/glyphBuilder';

function loadDefaultFont() {
  const fontFile = path.resolve(
    process.cwd(),
    'public',
    BUNDLED_FONTS[0].url!.replace(/^\.\//, ''),
  );
  const buf = readFileSync(fontFile);
  return parseFontBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

describe('Mold Frame Studio CAD, Layout, Silicone & Export Engine', () => {
  it('generates strictly watertight mold frames across all 3 housing shapes and 5 key presets grounded on Z = 0', async () => {
    const shapes: MoldHousingShape[] = ['round_cylinder', 'rounded_rect', 'single_die_cup'];
    const presets: MoldKeyPreset[] = ['pro_sop', 'v2_asymmetric', 'tapered_dimples', 'four_corner', 'none'];

    for (const housingShape of shapes) {
      for (const keyPreset of presets) {
        const project = createDefaultProjectState('standard');
        project.moldFrame.housingShape = housingShape;
        project.moldFrame.keyPreset = keyPreset;
        project.moldFrame.enableOuterSvg = false;
        project.moldFrame.enableOuterLabel = false;

        const res = await generateMoldFrameGeometry(project, null, { detail: 'preview' });

        expect(res.frameMesh.manifoldStatus).toBe('NoError');
        expect(res.frameMesh.volumeMm3).toBeGreaterThan(1000);
        expect(res.frameMesh.triangleCount).toBeGreaterThan(100);
        // Flat on Z = 0 print bed (keys down, support-free)
        expect(res.frameMesh.boundsMin[2]).toBeGreaterThanOrEqual(-0.05);
        expect(res.frameMesh.boundsMin[2]).toBeLessThanOrEqual(0.05);
        expect(
          Math.abs(res.frameMesh.boundsMax[2] - res.layout.totalHeightMm),
        ).toBeLessThan(0.2);

        if (housingShape === 'round_cylinder' || housingShape === 'single_die_cup') {
          const spanX = res.frameMesh.boundsMax[0] - res.frameMesh.boundsMin[0];
          expect(spanX).toBeGreaterThanOrEqual(res.layout.outerDiameterMm - 0.5);
        } else {
          const spanX = res.frameMesh.boundsMax[0] - res.frameMesh.boundsMin[0];
          const spanY = res.frameMesh.boundsMax[1] - res.frameMesh.boundsMin[1];
          expect(spanX).toBeGreaterThanOrEqual(res.layout.outerWidthMm - 0.5);
          expect(spanY).toBeGreaterThanOrEqual(res.layout.outerDepthMm - 0.5);
        }
      }
    }
  });

  it('produces watertight cylindrical outer-wall SVG embossing/debossing and Set Name label text', async () => {
    const font = loadDefaultFont();

    // 4x Embossed SVG + Embossed Label
    const embossProj = createDefaultProjectState('standard');
    embossProj.moldFrame.housingShape = 'round_cylinder';
    embossProj.moldFrame.sizingMode = 'manual';
    embossProj.moldFrame.manualOuterDiameterMm = 120;
    embossProj.moldFrame.manualTotalHeightMm = 65.5;
    embossProj.moldFrame.enableOuterSvg = true;
    embossProj.moldFrame.outerSvgCount = 4;
    embossProj.moldFrame.outerSvgStyle = 'emboss';
    embossProj.moldFrame.outerSvgReliefMm = 1.5;
    embossProj.moldFrame.enableOuterLabel = true;
    embossProj.moldFrame.outerLabelText = 'DICE CHAOS 16MM';
    embossProj.moldFrame.outerLabelStyle = 'emboss';
    embossProj.moldFrame.enableOuterPourRings = false;

    const embossRes = await generateMoldFrameGeometry(embossProj, font, { detail: 'preview' });
    expect(embossRes.frameMesh.manifoldStatus).toBe('NoError');
    expect(embossRes.frameMesh.volumeMm3).toBeGreaterThan(20000);
    // Embossed relief should extend beyond base 60 mm outer radius
    expect(embossRes.frameMesh.boundsMax[0]).toBeGreaterThan(60.8);

    // Debossed SVG + Debossed Label
    const debossProj = createDefaultProjectState('standard');
    debossProj.moldFrame.housingShape = 'round_cylinder';
    debossProj.moldFrame.sizingMode = 'manual';
    debossProj.moldFrame.manualOuterDiameterMm = 120;
    debossProj.moldFrame.manualTotalHeightMm = 65.5;
    debossProj.moldFrame.enableOuterSvg = true;
    debossProj.moldFrame.outerSvgCount = 2;
    debossProj.moldFrame.outerSvgStyle = 'deboss';
    debossProj.moldFrame.outerSvgReliefMm = 1.0;
    debossProj.moldFrame.enableOuterLabel = true;
    debossProj.moldFrame.outerLabelText = 'CHAOS';
    debossProj.moldFrame.outerLabelStyle = 'deboss';
    debossProj.moldFrame.enableOuterPourRings = false;

    const debossRes = await generateMoldFrameGeometry(debossProj, font, { detail: 'preview' });
    expect(debossRes.frameMesh.manifoldStatus).toBe('NoError');
    expect(debossRes.frameMesh.boundsMax[0]).toBeLessThanOrEqual(60.2);
  });

  it('seats all 12 dice shapes cleanly on Z=0, auto-fits without collisions, and detects forced overlap', () => {
    const modes: MoldTapeFaceMode[] = ['highest', 'lowest', 'flattest'];
    for (const kind of DIE_ORDER) {
      const settings = createDefaultDieSettings(kind, 'standard', kind);
      for (const mode of modes) {
        const fp = computeSeatedDieFootprint(settings, kind.toUpperCase(), mode, false);
        expect(fp.seatedHeightMm).toBeGreaterThan(1.5);
        expect(fp.localHull2D.length).toBeGreaterThanOrEqual(3);
        expect(fp.volumeMm3).toBeGreaterThan(10);
      }
    }

    // D2 standing on edge should be significantly taller than flat coin thickness
    const d2 = createDefaultDieSettings('d2', 'standard', 'd2');
    const flatCoin = computeSeatedDieFootprint(d2, 'D2', 'highest', false);
    const edgeCoin = computeSeatedDieFootprint(d2, 'D2', 'highest', true);
    expect(edgeCoin.seatedHeightMm).toBeGreaterThan(flatCoin.seatedHeightMm * 2);

    // Full set auto-fit should pack with zero collisions and Pro SOP should save diameter & silicone vs V2 Classic
    const project = createDefaultProjectState('standard');
    project.moldFrame.sizingMode = 'auto_fit';
    const proLayout = solveMoldLayout(project);
    expect(proLayout.placedDice.length).toBe(9);
    expect(proLayout.hasCollisions).toBe(false);
    expect(proLayout.minClearanceMm).toBeGreaterThanOrEqual(
      Math.min(project.moldFrame.minInterDieWallMm, project.moldFrame.minOuterWallMm) - 0.15,
    );

    const v2Project = createDefaultProjectState('standard');
    v2Project.moldFrame.sizingMode = 'auto_fit';
    v2Project.moldFrame.keyPreset = 'v2_asymmetric';
    v2Project.moldFrame.lockRingWidthMm = 6.5;
    v2Project.moldFrame.lockRingHeightMm = 10.5;
    v2Project.moldFrame.keyProtrusionMm = 5.5;
    v2Project.moldFrame.keyDepthMm = 8.5;
    v2Project.moldFrame.enableResinReliefVents = false;
    const v2Layout = solveMoldLayout(v2Project);
    expect(proLayout.outerDiameterMm).toBeLessThan(v2Layout.outerDiameterMm);
    expect(proLayout.silicone.totalMl).toBeLessThan(v2Layout.silicone.totalMl);

    // Forcing two dice to overlap at (0, 0) must trigger collision flag
    project.moldFrame.diePlacements = {
      d20: { xMm: 0, yMm: 0, rotationDeg: 0 },
      d12: { xMm: 0, yMm: 0, rotationDeg: 0 },
    };
    const collided = solveMoldLayout(project);
    expect(collided.hasCollisions).toBe(true);

    // Fast live drag clearance check matches collision / ok states accurately
    const d20Placed = proLayout.placedDice.find((d) => d.dieId === 'd20')!;
    const d12Placed = proLayout.placedDice.find((d) => d.dieId === 'd12')!;
    expect(
      evaluateDraggedDieStatus(
        'd20',
        d20Placed.xMm,
        d20Placed.yMm,
        d20Placed.rotationDeg,
        proLayout,
        project.moldFrame,
      ),
    ).toBe('ok');
    expect(
      evaluateDraggedDieStatus(
        'd20',
        d12Placed.xMm,
        d12Placed.yMm,
        d20Placed.rotationDeg,
        proLayout,
        project.moldFrame,
      ),
    ).toBe('collision');
  });

  it('computes silicone volumes, pressure pot guard, valid 1:1 SVG tape guide, and legacy .dcproj migration', async () => {
    const project = createDefaultProjectState('standard');
    project.setName = 'Dragon <Test> & Set';
    project.moldFrame.sizingMode = 'manual';
    project.moldFrame.manualOuterDiameterMm = 120;
    project.moldFrame.manualTotalHeightMm = 65.5;
    project.moldFrame.siliconeDensityGPerMl = 1.1;

    project.moldFrame.enableLockRing = false;
    project.moldFrame.keyPreset = 'none';
    const noKeysLayout = solveMoldLayout(project);

    project.moldFrame.enableLockRing = true;
    project.moldFrame.keyPreset = 'v2_asymmetric';
    const withKeysLayout = solveMoldLayout(project);

    expect(withKeysLayout.silicone.baseMl).toBeGreaterThan(0);
    expect(withKeysLayout.silicone.capMl).toBeGreaterThan(noKeysLayout.silicone.capMl);
    expect(withKeysLayout.silicone.totalG).toBeCloseTo(
      withKeysLayout.silicone.totalMl * 1.1,
      1,
    );
    expect(withKeysLayout.potCheck.fits).toBe(true);

    // Oversized frame should warn against 2.5 gal (200 mm) pot
    project.moldFrame.manualOuterDiameterMm = 210;
    const tightPotLayout = solveMoldLayout(project);
    expect(tightPotLayout.potCheck.fits).toBe(false);

    // 1:1 SVG Tape Placement Guide checks
    const svg = generateTapePlacementGuideSvg(project, withKeysLayout);
    expect(svg).toContain('mm"');
    expect(svg).toContain('scale-bar-50mm');
    expect(svg).toContain('50.00 mm');
    expect(svg).toContain('INDEX (90°)');
    expect(svg).toContain('Dragon &lt;Test&gt; &amp; Set');
    expect(svg).toContain('D20');

    // .dcproj round-trip + legacy backfill when moldFrame is omitted
    const packed = await packProjectArchive(project);
    const roundTrip = await unpackProjectArchive(packed);
    expect(roundTrip.moldFrame.manualOuterDiameterMm).toBe(210);

    const legacyZip = await JSZip.loadAsync(packed);
    const manifest = JSON.parse(await legacyZip.file('manifest.json')!.async('string'));
    delete manifest.moldFrame;
    legacyZip.file('manifest.json', JSON.stringify(manifest));
    const legacyBytes = await legacyZip.generateAsync({ type: 'uint8array' });
    const migrated = await unpackProjectArchive(legacyBytes);
    expect(migrated.moldFrame.housingShape).toBe('round_cylinder');
    expect(migrated.moldFrame.keyPreset).toBe('pro_sop');
    expect(migrated.moldFrame.enableLockRing).toBe(true);
    expect(migrated.moldFrame.enableResinReliefVents).toBe(true);
    expect(migrated.moldFrame.enableAlignmentIndex).toBe(true);
  });

  it('includes MoldFrame/ STL, 3MF, 1:1 Tape Guide SVG & Silicone Recipe in Batch Export when enabled', async () => {
    const font = loadDefaultFont();
    const project = createDefaultProjectState('standard');
    project.moldFrame.includeInBatchExport = true;
    project.moldFrame.includeTapeGuideSvg = true;
    project.moldFrame.enableOuterSvg = false;
    project.blanks.includeBlanksOnExport = false;

    const batch = await buildBatchExportFiles(
      project,
      font,
      BUNDLED_FONTS[0].name,
      undefined,
      ['d20'],
    );
    const paths = batch.files.map((f) => f.relativePath);
    expect(paths.some((p) => p.startsWith('MoldFrame/') && p.endsWith('_MoldFrame.stl'))).toBe(true);
    expect(paths.some((p) => p.startsWith('MoldFrame/') && p.endsWith('_MoldFrame.3mf'))).toBe(true);
    expect(
      paths.some((p) => p.startsWith('MoldFrame/') && p.endsWith('_Tape_Placement_Guide.svg')),
    ).toBe(true);
    expect(batch.specMarkdown).toContain('## Mold Frame & Silicone Pour Recipe');
    expect(batch.specMarkdown).toContain('Keys & Lock-Ring Down on `Z = 0`');

    // Standalone Mold Frame export: STL-only produces exactly 1 file (no ZIP wrapper needed)
    project.exportConfig.exportStl = true;
    project.exportConfig.export3mf = false;
    project.moldFrame.includeTapeGuideSvg = false;
    const stlOnly = await exportMoldFrameFiles(project, font);
    expect(stlOnly.files.length).toBe(1);
    expect(stlOnly.files[0].relativePath.endsWith('_MoldFrame.stl')).toBe(true);
  });
});
