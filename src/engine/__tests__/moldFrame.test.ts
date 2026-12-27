import { readFileSync } from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type {
  MoldHousingShape,
  MoldKeyPreset,
  MoldLogoSide,
  MoldLogoVerticalAlign,
  MoldTapeFaceMode,
  MoldWallProfile,
} from '../../types/dice';
import { getDiceChaosAppLogoPolygons } from '../assets/diceChaosAppLogo';
import {
  DICECHAOS_WATERMARK_TEXT,
  getDiceChaosWatermarkPolygons,
} from '../assets/diceChaosWatermark';
import { buildBatchExportFiles, exportMoldFrameFiles } from '../exporters/batchExporter';
import { packProjectArchive, unpackProjectArchive } from '../exporters/projectArchive';
import { generateMoldFrameGeometry } from '../mold/moldFrameGenerator';
import {
  computeCenteredMoldGroupPlacements,
  computeRotatedMoldGroupPlacements,
  computeSeatedDieFootprint,
  evaluateDraggedDiceStatuses,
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

    // 4x Embossed App Logo + Embossed Label (Straight Wall)
    const embossProj = createDefaultProjectState('standard');
    embossProj.moldFrame.housingShape = 'round_cylinder';
    embossProj.moldFrame.wallProfile = 'straight';
    embossProj.moldFrame.sizingMode = 'manual';
    embossProj.moldFrame.manualOuterDiameterMm = 120;
    embossProj.moldFrame.manualTotalHeightMm = 65.5;
    embossProj.moldFrame.enableOuterSvg = true;
    embossProj.moldFrame.outerSvgSides = ['front', 'back', 'left', 'right'];
    embossProj.moldFrame.outerSvgVerticalAlign = 'center';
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

    // Debossed App Logo + Debossed Label (Straight Wall)
    const debossProj = createDefaultProjectState('standard');
    debossProj.moldFrame.housingShape = 'round_cylinder';
    debossProj.moldFrame.wallProfile = 'straight';
    debossProj.moldFrame.sizingMode = 'manual';
    debossProj.moldFrame.manualOuterDiameterMm = 120;
    debossProj.moldFrame.manualTotalHeightMm = 65.5;
    debossProj.moldFrame.enableOuterSvg = true;
    debossProj.moldFrame.outerSvgSides = ['left', 'right'];
    debossProj.moldFrame.outerSvgStyle = 'deboss';
    debossProj.moldFrame.outerSvgReliefMm = 1.0;
    debossProj.moldFrame.brandMarkStyle = 'deboss';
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

    // Multi-die group drag collision evaluator & rigid group transforms
    const d6Placed = proLayout.placedDice.find((d) => d.dieId === 'd6')!;
    const groupThree = [d20Placed, d12Placed, d6Placed];

    // Stationary/zero-shift group statuses must all be 'ok'
    const okStatuses = evaluateDraggedDiceStatuses(
      groupThree.map((d) => ({
        dieId: d.dieId,
        xMm: d.xMm,
        yMm: d.yMm,
        rotationDeg: d.rotationDeg,
      })),
      proLayout,
      project.moldFrame,
    );
    expect(okStatuses.d20).toBe('ok');
    expect(okStatuses.d12).toBe('ok');
    expect(okStatuses.d6).toBe('ok');

    // Shifting the 3-die group far outside the cylinder wall must trigger 'collision'
    const wallHitStatuses = evaluateDraggedDiceStatuses(
      groupThree.map((d) => ({
        dieId: d.dieId,
        xMm: d.xMm + 80,
        yMm: d.yMm,
        rotationDeg: d.rotationDeg,
      })),
      proLayout,
      project.moldFrame,
    );
    expect(wallHitStatuses.d20).toBe('collision');
    expect(wallHitStatuses.d12).toBe('collision');

    // Rigid +90° group rotation preserves exact pairwise distances & advances each die's rotationDeg by 90°
    const distOrig20_12 = Math.hypot(d20Placed.xMm - d12Placed.xMm, d20Placed.yMm - d12Placed.yMm);
    const distOrig12_6 = Math.hypot(d12Placed.xMm - d6Placed.xMm, d12Placed.yMm - d6Placed.yMm);
    const rotated = computeRotatedMoldGroupPlacements(groupThree, 90);
    expect(
      Math.hypot(rotated.d20.xMm - rotated.d12.xMm, rotated.d20.yMm - rotated.d12.yMm),
    ).toBeCloseTo(distOrig20_12, 4);
    expect(
      Math.hypot(rotated.d12.xMm - rotated.d6.xMm, rotated.d12.yMm - rotated.d6.yMm),
    ).toBeCloseTo(distOrig12_6, 4);
    expect(rotated.d20.rotationDeg).toBeCloseTo((d20Placed.rotationDeg + 90) % 360, 4);

    // Centering group moves shared centroid to (0, 0) while preserving exact pairwise distances
    const centered = computeCenteredMoldGroupPlacements(groupThree);
    const avgX = (centered.d20.xMm + centered.d12.xMm + centered.d6.xMm) / 3;
    const avgY = (centered.d20.yMm + centered.d12.yMm + centered.d6.yMm) / 3;
    expect(avgX).toBeCloseTo(0, 4);
    expect(avgY).toBeCloseTo(0, 4);
    expect(
      Math.hypot(centered.d20.xMm - centered.d12.xMm, centered.d20.yMm - centered.d12.yMm),
    ).toBeCloseTo(distOrig20_12, 4);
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
    expect(migrated.moldFrame.wallProfile).toBe('flanged_slim');
    expect(migrated.moldFrame.slimUpperWallMm).toBe(2.4);
    expect(migrated.moldFrame.brandMarkStyle).toBe('deboss');
    expect(migrated.moldFrame.outerSvgSides.length).toBeGreaterThan(0);
    expect(migrated.moldFrame.outerSvgVerticalAlign).toBe('below_pour');
    expect(migrated.moldFrame.outerSvgAngleOffsetDeg).toBe(0);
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

  it('generates watertight Flanged Slim, Smooth Taper & Straight wall profiles with real material savings and conforming logos', async () => {
    const font = loadDefaultFont();
    const shapes: MoldHousingShape[] = ['round_cylinder', 'rounded_rect', 'single_die_cup'];
    const profiles: MoldWallProfile[] = ['flanged_slim', 'smooth_taper', 'straight'];

    for (const housingShape of shapes) {
      const volumesByProfile: Record<MoldWallProfile, number> = {
        flanged_slim: 0,
        smooth_taper: 0,
        straight: 0,
      };
      for (const wallProfile of profiles) {
        const project = createDefaultProjectState('standard');
        project.moldFrame.housingShape = housingShape;
        project.moldFrame.wallProfile = wallProfile;
        project.moldFrame.wallThicknessMm = 4.5;
        project.moldFrame.slimUpperWallMm = 2.4;
        project.moldFrame.enableOuterPourRings = true;
        project.moldFrame.enableOuterSvg = true;
        project.moldFrame.outerSvgSides = ['left', 'right'];
        project.moldFrame.outerSvgStyle = 'emboss';
        project.moldFrame.enableOuterLabel = housingShape !== 'single_die_cup';

        const res = await generateMoldFrameGeometry(project, font, { detail: 'preview' });
        expect(res.frameMesh.manifoldStatus).toBe('NoError');
        expect(res.frameMesh.boundsMin[2]).toBeGreaterThanOrEqual(-0.05);
        expect(res.frameMesh.boundsMin[2]).toBeLessThanOrEqual(0.05);
        expect(
          Math.abs(res.frameMesh.boundsMax[2] - res.layout.totalHeightMm),
        ).toBeLessThan(0.2);
        volumesByProfile[wallProfile] = res.frameMesh.volumeMm3;
      }

      // Both slim/taper profiles must genuinely reduce real manifold print volume vs straight uniform wall
      expect(volumesByProfile.flanged_slim).toBeLessThan(volumesByProfile.straight * 0.8);
      expect(volumesByProfile.smooth_taper).toBeLessThan(volumesByProfile.straight * 0.88);
    }

    // Verify analytical frameMaterial estimate matches true manifold mesh volume closely (within 6%)
    const bareProj = createDefaultProjectState('standard');
    bareProj.moldFrame.housingShape = 'round_cylinder';
    bareProj.moldFrame.wallProfile = 'flanged_slim';
    bareProj.moldFrame.outerSvgSides = ['front'];
    bareProj.moldFrame.outerSvgStyle = 'deboss';
    bareProj.moldFrame.enableOuterLabel = false;
    bareProj.moldFrame.enableOuterPourRings = false;
    bareProj.moldFrame.enableAlignmentIndex = false;
    const bareRes = await generateMoldFrameGeometry(bareProj, null, { detail: 'preview' });
    const actualCm3 = bareRes.frameMesh.volumeMm3 / 1000;
    const estCm3 = bareRes.layout.frameMaterial.volumeCm3;
    expect(Math.abs(actualCm3 - estCm3) / actualCm3).toBeLessThan(0.06);
    expect(bareRes.layout.frameMaterial.savedPct).toBeGreaterThan(25);
  });

  it('embeds hardcoded DiceChaos.com/Masters mark and always-on App Logo across all shapes, profiles & placement modes', async () => {
    expect(DICECHAOS_WATERMARK_TEXT).toBe('DiceChaos.com/Masters');

    // Guard against truncated SVG paths: full 21-char "DiceChaos.com/Masters" has >=25 contours & >10 aspect ratio
    const wmPolys = getDiceChaosWatermarkPolygons();
    expect(wmPolys.length).toBeGreaterThanOrEqual(25);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const poly of wmPolys) {
      for (const [x, y] of poly) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    expect((maxX - minX) / (maxY - minY)).toBeGreaterThan(10);

    // Pre-unioned monochrome Dice Chaos Masters App Logo must have crisp contours & holes
    const appLogoPolys = getDiceChaosAppLogoPolygons();
    expect(appLogoPolys.length).toBeGreaterThanOrEqual(8);

    const shapes: MoldHousingShape[] = ['round_cylinder', 'rounded_rect', 'single_die_cup'];
    const profiles: MoldWallProfile[] = ['flanged_slim', 'straight'];

    for (const housingShape of shapes) {
      for (const wallProfile of profiles) {
        const debossProj = createDefaultProjectState('standard');
        debossProj.moldFrame.housingShape = housingShape;
        debossProj.moldFrame.wallProfile = wallProfile;
        debossProj.moldFrame.brandMarkStyle = 'deboss';
        debossProj.moldFrame.outerSvgSides = ['left', 'right'];
        debossProj.moldFrame.outerSvgStyle = 'deboss';
        debossProj.moldFrame.enableOuterLabel = false;
        debossProj.moldFrame.enableOuterPourRings = false;

        const embossProj = createDefaultProjectState('standard');
        embossProj.moldFrame.housingShape = housingShape;
        embossProj.moldFrame.wallProfile = wallProfile;
        embossProj.moldFrame.brandMarkStyle = 'emboss';
        embossProj.moldFrame.outerSvgSides = ['left', 'right'];
        embossProj.moldFrame.outerSvgStyle = 'deboss';
        embossProj.moldFrame.enableOuterLabel = false;
        embossProj.moldFrame.enableOuterPourRings = false;

        // Pass font = null to prove watermark & App Logo are 100% hardcoded and independent of user dice font
        const debossRes = await generateMoldFrameGeometry(debossProj, null, { detail: 'preview' });
        const embossRes = await generateMoldFrameGeometry(embossProj, null, { detail: 'preview' });

        expect(debossRes.frameMesh.manifoldStatus).toBe('NoError');
        expect(embossRes.frameMesh.manifoldStatus).toBe('NoError');
        expect(debossRes.frameMesh.boundsMin[2]).toBeGreaterThanOrEqual(-0.05);
        expect(debossRes.frameMesh.boundsMin[2]).toBeLessThanOrEqual(0.05);
        expect(embossRes.frameMesh.boundsMin[2]).toBeGreaterThanOrEqual(-0.05);
        expect(embossRes.frameMesh.boundsMin[2]).toBeLessThanOrEqual(0.05);
        // Embossed mark adds solid material; debossed mark removes material
        expect(embossRes.frameMesh.volumeMm3).toBeGreaterThan(debossRes.frameMesh.volumeMm3);
      }
    }

    // Verify exact front (-Y) relief protrusion on straight 120 mm OD round cylinder (R = 60 mm)
    const straightDeboss = createDefaultProjectState('standard');
    straightDeboss.moldFrame.housingShape = 'round_cylinder';
    straightDeboss.moldFrame.wallProfile = 'straight';
    straightDeboss.moldFrame.sizingMode = 'manual';
    straightDeboss.moldFrame.manualOuterDiameterMm = 120;
    straightDeboss.moldFrame.manualTotalHeightMm = 54;
    straightDeboss.moldFrame.brandMarkStyle = 'deboss';
    straightDeboss.moldFrame.outerSvgSides = ['left', 'right'];
    straightDeboss.moldFrame.outerSvgStyle = 'deboss';
    straightDeboss.moldFrame.enableOuterPourRings = false;
    const dRes = await generateMoldFrameGeometry(straightDeboss, null, { detail: 'preview' });
    expect(dRes.frameMesh.boundsMin[1]).toBeGreaterThanOrEqual(-60.15);

    const straightEmboss = createDefaultProjectState('standard');
    straightEmboss.moldFrame.housingShape = 'round_cylinder';
    straightEmboss.moldFrame.wallProfile = 'straight';
    straightEmboss.moldFrame.sizingMode = 'manual';
    straightEmboss.moldFrame.manualOuterDiameterMm = 120;
    straightEmboss.moldFrame.manualTotalHeightMm = 54;
    straightEmboss.moldFrame.brandMarkStyle = 'emboss';
    straightEmboss.moldFrame.outerSvgSides = ['left', 'right'];
    straightEmboss.moldFrame.outerSvgStyle = 'deboss';
    straightEmboss.moldFrame.enableOuterPourRings = false;
    const eRes = await generateMoldFrameGeometry(straightEmboss, null, { detail: 'preview' });
    expect(eRes.frameMesh.boundsMin[1]).toBeLessThan(-60.3);

    // Always-on App Logo enforcement: even with enableOuterSvg=false & outerSvgSides=[], logo still renders watertight
    const forcedProj = createDefaultProjectState('standard');
    forcedProj.moldFrame.enableOuterSvg = false;
    forcedProj.moldFrame.outerSvgSides = [];
    forcedProj.moldFrame.outerSvgStyle = 'emboss';
    const forcedRes = await generateMoldFrameGeometry(forcedProj, null, { detail: 'preview' });
    expect(forcedRes.frameMesh.manifoldStatus).toBe('NoError');

    // Placement modes: sides, vertical zones & 45° angular offset
    const sidePresets: MoldLogoSide[][] = [
      ['front'],
      ['left', 'right'],
      ['front', 'back', 'left', 'right'],
    ];
    const vAligns: MoldLogoVerticalAlign[] = ['below_pour', 'center', 'upper'];
    for (const sides of sidePresets) {
      for (const vAlign of vAligns) {
        const p = createDefaultProjectState('standard');
        p.moldFrame.housingShape = vAlign === 'upper' ? 'rounded_rect' : 'round_cylinder';
        p.moldFrame.outerSvgSides = sides;
        p.moldFrame.outerSvgVerticalAlign = vAlign;
        p.moldFrame.outerSvgAngleOffsetDeg = p.moldFrame.housingShape === 'round_cylinder' ? 45 : 0;
        const r = await generateMoldFrameGeometry(p, null, { detail: 'preview' });
        expect(r.frameMesh.manifoldStatus).toBe('NoError');
      }
    }
  });
});
