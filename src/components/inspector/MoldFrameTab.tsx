import { memo, useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Droplets,
  Loader2,
  RotateCcw,
  RotateCw,
  Shuffle,
} from 'lucide-react';
import { DICE_CHAOS_APP_LOGO_SVG } from '../../engine/assets/diceChaosAppLogo';
import {
  computeRotatedMoldGroupPlacements,
  solveMoldLayout,
} from '../../engine/mold/moldLayout';
import { getDieInstanceLabel, getProjectDieOrder } from '../../engine/presets';
import { useDiceStore } from '../../store/useDiceStore';
import type {
  MoldEmbossStyle,
  MoldHousingShape,
  MoldKeyPreset,
  MoldLogoSide,
  MoldLogoVerticalAlign,
  MoldSizingMode,
  MoldTapeFaceMode,
  MoldWallProfile,
  PressurePotPreset,
} from '../../types/dice';
import { StudioSlider } from '../StudioSlider';

export const MoldFrameTab = memo(function MoldFrameTab() {
  const project = useDiceStore((s) => s.project);
  const trayResults = useDiceStore((s) => s.trayResults);
  const activeResult = useDiceStore((s) => s.activeResult);
  const moldSelectedDieIds = useDiceStore((s) => s.moldSelectedDieIds);
  const isExportingMold = useDiceStore((s) => s.isExportingMold);
  const moldError = useDiceStore((s) => s.moldError);

  const updateMoldFrame = useDiceStore((s) => s.updateMoldFrame);
  const applyMoldKeyPreset = useDiceStore((s) => s.applyMoldKeyPreset);
  const setMoldSelectedDieIds = useDiceStore((s) => s.setMoldSelectedDieIds);
  const setMoldDicePlacements = useDiceStore((s) => s.setMoldDicePlacements);
  const resetMoldDiePlacements = useDiceStore((s) => s.resetMoldDiePlacements);
  const exportMoldFrameOnly = useDiceStore((s) => s.exportMoldFrameOnly);

  const config = project.moldFrame;
  const dieOrder = getProjectDieOrder(project);

  const dieVolumeMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [id, res] of Object.entries(trayResults)) {
      if (res && res.masterMesh.volumeMm3 > 0) map[id] = res.masterMesh.volumeMm3;
    }
    if (activeResult && activeResult.masterMesh.volumeMm3 > 0) {
      map[activeResult.dieId] = activeResult.masterMesh.volumeMm3;
    }
    return map;
  }, [trayResults, activeResult]);

  const layout = useMemo(
    () => solveMoldLayout(project, dieVolumeMap),
    [project, dieVolumeMap],
  );

  const isRound =
    config.housingShape === 'round_cylinder' || config.housingShape === 'single_die_cup';
  const hasManualPlacements = Object.keys(config.diePlacements).length > 0;
  const activeLogoSides: MoldLogoSide[] =
    config.outerSvgSides && config.outerSvgSides.length > 0
      ? config.outerSvgSides
      : ['front'];

  const setLogoSides = (nextSides: MoldLogoSide[]) => {
    const safeSides: MoldLogoSide[] = nextSides.length > 0 ? nextSides : ['front'];
    const legacyCount: 1 | 2 | 4 =
      safeSides.length <= 1 ? 1 : safeSides.length <= 2 ? 2 : 4;
    updateMoldFrame({
      enableOuterSvg: true,
      outerSvgSides: safeSides,
      outerSvgCount: legacyCount,
    });
  };

  const toggleLogoSide = (side: MoldLogoSide) => {
    const has = activeLogoSides.includes(side);
    if (has) {
      if (activeLogoSides.length <= 1) return; // Keep at least 1 side active for brand attribution
      setLogoSides(activeLogoSides.filter((s) => s !== side));
    } else {
      setLogoSides([...activeLogoSides, side]);
    }
  };

  const isSidesPresetActive = (preset: MoldLogoSide[]) =>
    preset.length === activeLogoSides.length &&
    preset.every((s) => activeLogoSides.includes(s));

  const selectedPlacedDice = useMemo(() => {
    if (moldSelectedDieIds.length === 0) return [];
    const sel = new Set(moldSelectedDieIds);
    return layout.placedDice.filter((d) => sel.has(d.dieId));
  }, [layout.placedDice, moldSelectedDieIds]);

  const rotateSelectedDice = (deltaDeg: number) => {
    if (selectedPlacedDice.length === 0) return;
    setMoldDicePlacements(
      computeRotatedMoldGroupPlacements(selectedPlacedDice, deltaDeg),
      true,
      'mold-rot',
    );
  };

  return (
    <div role="tabpanel" aria-labelledby="inspector-tab-mold">
      <div className="inspector-body">
        {/* 1. Housing Shape & Sizing */}
        <section className="panel-section">
          <h2 className="section-heading">Housing Shape &amp; Sizing</h2>

          <div className="field-row">
            <label htmlFor="mold-shape-select" className="field-label-line">
              <span>Frame Style</span>
              <span className="field-value">Push-Through</span>
            </label>
            <select
              id="mold-shape-select"
              className="studio-select"
              value={config.housingShape}
              onChange={(e) =>
                updateMoldFrame({ housingShape: e.target.value as MoldHousingShape })
              }
            >
              <option value="round_cylinder">Round Cylinder (V2 Classic)</option>
              <option value="rounded_rect">Rounded Rectangle Slab</option>
              <option value="single_die_cup">Single-Die Mini-Mold Cup</option>
            </select>
          </div>

          {config.housingShape === 'single_die_cup' && (
            <div className="field-row">
              <label htmlFor="mold-single-die-select" className="field-label-line">
                <span>Target Die</span>
              </label>
              <select
                id="mold-single-die-select"
                className="studio-select"
                value={config.singleDieTargetId ?? project.activeDie}
                onChange={(e) => updateMoldFrame({ singleDieTargetId: e.target.value })}
              >
                {dieOrder.map((id) => {
                  const d = project.dice[id];
                  if (!d) return null;
                  return (
                    <option key={id} value={id}>
                      {getDieInstanceLabel(d, project)} ({d.sizeMm.toFixed(1)} mm)
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="field-row">
            <span className="control-label">Dimension Sizing</span>
            <div className="theme-segment" role="group" aria-label="Mold sizing mode">
              {(
                [
                  ['auto_fit', 'Auto-Fit Set'],
                  ['manual', 'Manual Size'],
                ] as Array<[MoldSizingMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className="btn btn-compact"
                  aria-pressed={config.sizingMode === mode}
                  onClick={() => updateMoldFrame({ sizingMode: mode })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <label htmlFor="mold-wall-profile-select" className="field-label-line">
              <span>Wall Profile</span>
              <span className="field-value">
                {layout.frameMaterial.savedPct >= 3
                  ? `−${Math.round(layout.frameMaterial.savedPct)}% material`
                  : '0° Inner Bore'}
              </span>
            </label>
            <select
              id="mold-wall-profile-select"
              className="studio-select"
              value={config.wallProfile}
              onChange={(e) =>
                updateMoldFrame({ wallProfile: e.target.value as MoldWallProfile })
              }
            >
              <option value="flanged_slim">Flanged Slim (Fast Print · Strong)</option>
              <option value="smooth_taper">Smooth Taper (Conical Draft)</option>
              <option value="straight">Straight Uniform Wall</option>
            </select>
          </div>

          <div className="field-row">
            <label htmlFor="mold-wall-slider" className="field-label-line">
              <span>
                {config.wallProfile === 'straight'
                  ? 'Frame Wall Thickness'
                  : 'Base Tape-Flange Thickness'}
              </span>
              <span className="field-value">{config.wallThicknessMm.toFixed(1)} mm</span>
            </label>
            <StudioSlider
              id="mold-wall-slider"
              min={2.5}
              max={8.0}
              step={0.5}
              value={config.wallThicknessMm}
              numberAriaLabel="Frame wall thickness in mm"
              ariaValueText={`${config.wallThicknessMm.toFixed(1)} mm`}
              onChange={(v) => updateMoldFrame({ wallThicknessMm: v }, 'wall')}
            />
          </div>

          {config.wallProfile !== 'straight' && (
            <>
              <div className="field-row">
                <label htmlFor="mold-slim-wall-slider" className="field-label-line">
                  <span>Upper Slim Wall</span>
                  <span className="field-value">
                    {Math.min(config.slimUpperWallMm, config.wallThicknessMm).toFixed(1)} mm
                  </span>
                </label>
                <StudioSlider
                  id="mold-slim-wall-slider"
                  min={1.8}
                  max={config.wallThicknessMm}
                  step={0.2}
                  value={Math.min(config.slimUpperWallMm, config.wallThicknessMm)}
                  numberAriaLabel="Upper slim wall thickness in mm"
                  ariaValueText={`${Math.min(config.slimUpperWallMm, config.wallThicknessMm).toFixed(1)} mm`}
                  onChange={(v) => updateMoldFrame({ slimUpperWallMm: v }, 'slimWall')}
                />
              </div>
              <p className="field-hint">
                Inner bore stays 100% straight (0°) for smooth push-through. 2.2–2.6 mm prints as
                pure solid FDM walls with zero slow infill.
              </p>
            </>
          )}

          {config.sizingMode === 'manual' ? (
            <>
              {isRound ? (
                <div className="field-row">
                  <label htmlFor="mold-od-slider" className="field-label-line">
                    <span>Outer Diameter</span>
                    <span className="field-value">{config.manualOuterDiameterMm.toFixed(0)} mm</span>
                  </label>
                  <StudioSlider
                    id="mold-od-slider"
                    min={44}
                    max={240}
                    step={2}
                    value={config.manualOuterDiameterMm}
                    numberAriaLabel="Outer diameter in mm"
                    ariaValueText={`${config.manualOuterDiameterMm.toFixed(0)} mm`}
                    onChange={(v) => updateMoldFrame({ manualOuterDiameterMm: v }, 'od')}
                  />
                </div>
              ) : (
                <>
                  <div className="field-row">
                    <label htmlFor="mold-rect-w-slider" className="field-label-line">
                      <span>Outer Width</span>
                      <span className="field-value">{config.manualRectWidthMm.toFixed(0)} mm</span>
                    </label>
                    <StudioSlider
                      id="mold-rect-w-slider"
                      min={50}
                      max={230}
                      step={2}
                      value={config.manualRectWidthMm}
                      numberAriaLabel="Outer width in mm"
                      ariaValueText={`${config.manualRectWidthMm.toFixed(0)} mm`}
                      onChange={(v) => updateMoldFrame({ manualRectWidthMm: v }, 'rw')}
                    />
                  </div>
                  <div className="field-row">
                    <label htmlFor="mold-rect-d-slider" className="field-label-line">
                      <span>Outer Depth</span>
                      <span className="field-value">{config.manualRectDepthMm.toFixed(0)} mm</span>
                    </label>
                    <StudioSlider
                      id="mold-rect-d-slider"
                      min={50}
                      max={200}
                      step={2}
                      value={config.manualRectDepthMm}
                      numberAriaLabel="Outer depth in mm"
                      ariaValueText={`${config.manualRectDepthMm.toFixed(0)} mm`}
                      onChange={(v) => updateMoldFrame({ manualRectDepthMm: v }, 'rd')}
                    />
                  </div>
                </>
              )}

              <div className="field-row">
                <label htmlFor="mold-height-slider" className="field-label-line">
                  <span>Total Cylinder Height</span>
                  <span className="field-value">{config.manualTotalHeightMm.toFixed(1)} mm</span>
                </label>
                <StudioSlider
                  id="mold-height-slider"
                  min={32}
                  max={110}
                  step={0.5}
                  value={config.manualTotalHeightMm}
                  numberAriaLabel="Total mold frame height in mm"
                  ariaValueText={`${config.manualTotalHeightMm.toFixed(1)} mm`}
                  onChange={(v) => updateMoldFrame({ manualTotalHeightMm: v }, 'height')}
                />
              </div>
            </>
          ) : (
            <p className="field-hint">
              Auto-fitted to{' '}
              <strong>
                {isRound
                  ? `Ø${layout.outerDiameterMm.toFixed(0)} × ${layout.totalHeightMm.toFixed(1)} mm`
                  : `${layout.outerWidthMm.toFixed(0)} × ${layout.outerDepthMm.toFixed(0)} × ${layout.totalHeightMm.toFixed(1)} mm`}
              </strong>{' '}
              for {layout.placedDice.length}{' '}
              {layout.placedDice.length === 1 ? 'die' : 'dice'} (tallest{' '}
              {layout.tallestDieMm.toFixed(1)} mm).
            </p>
          )}

          {config.housingShape === 'rounded_rect' && (
            <div className="field-row">
              <label htmlFor="mold-corner-slider" className="field-label-line">
                <span>Corner Radius</span>
                <span className="field-value">{config.rectCornerRadiusMm.toFixed(0)} mm</span>
              </label>
              <StudioSlider
                id="mold-corner-slider"
                min={6}
                max={32}
                step={2}
                value={config.rectCornerRadiusMm}
                numberAriaLabel="Corner radius in mm"
                ariaValueText={`${config.rectCornerRadiusMm.toFixed(0)} mm`}
                onChange={(v) => updateMoldFrame({ rectCornerRadiusMm: v }, 'corner')}
              />
            </div>
          )}
        </section>

        {/* 2. Dice Layout & Silicone Margins */}
        <section className="panel-section">
          <h2 className="section-heading">Dice Layout &amp; Silicone Margins</h2>

          <div className="field-row">
            <span className="control-label">Tape-Side Face (Cap Seam)</span>
            <div className="theme-segment" role="group" aria-label="Tape-side resting face">
              {(
                [
                  ['highest', 'Highest (20)'],
                  ['lowest', 'Lowest (1)'],
                  ['flattest', 'Flattest'],
                ] as Array<[MoldTapeFaceMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className="btn btn-compact"
                  aria-pressed={config.tapeFaceMode === mode}
                  onClick={() => updateMoldFrame({ tapeFaceMode: mode })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.standCoinsOnEdge}
              onChange={(e) => updateMoldFrame({ standCoinsOnEdge: e.target.checked })}
            />
            <span>Stand D2 coins vertically on edge (saves cavity space)</span>
          </label>

          <div className="field-row">
            <label htmlFor="mold-inter-gap-slider" className="field-label-line">
              <span>Min Inter-Die Wall</span>
              <span className="field-value">{config.minInterDieWallMm.toFixed(1)} mm</span>
            </label>
            <StudioSlider
              id="mold-inter-gap-slider"
              min={3.0}
              max={14.0}
              step={0.5}
              value={config.minInterDieWallMm}
              numberAriaLabel="Minimum silicone wall between dice in mm"
              ariaValueText={`${config.minInterDieWallMm.toFixed(1)} mm`}
              onChange={(v) => updateMoldFrame({ minInterDieWallMm: v }, 'interGap')}
            />
          </div>

          <div className="field-row">
            <label htmlFor="mold-outer-gap-slider" className="field-label-line">
              <span>Min Outer / Key Margin</span>
              <span className="field-value">{config.minOuterWallMm.toFixed(1)} mm</span>
            </label>
            <StudioSlider
              id="mold-outer-gap-slider"
              min={4.0}
              max={16.0}
              step={0.5}
              value={config.minOuterWallMm}
              numberAriaLabel="Minimum outer silicone margin in mm"
              ariaValueText={`${config.minOuterWallMm.toFixed(1)} mm`}
              onChange={(v) => updateMoldFrame({ minOuterWallMm: v }, 'outerGap')}
            />
          </div>

          <div className="field-row">
            <label htmlFor="mold-overpour-slider" className="field-label-line">
              <span>Base Over-Pour Depth</span>
              <span className="field-value">{config.baseOverpourMm.toFixed(1)} mm</span>
            </label>
            <StudioSlider
              id="mold-overpour-slider"
              min={5.0}
              max={20.0}
              step={0.5}
              value={config.baseOverpourMm}
              numberAriaLabel="Silicone base over-pour above tallest die in mm"
              ariaValueText={`${config.baseOverpourMm.toFixed(1)} mm`}
              onChange={(v) => updateMoldFrame({ baseOverpourMm: v }, 'overpour')}
            />
          </div>

          <div className="field-row">
            <label htmlFor="mold-cap-slider" className="field-label-line">
              <span>Cap Lid Thickness (Step 2)</span>
              <span className="field-value">{config.capThicknessMm.toFixed(1)} mm</span>
            </label>
            <StudioSlider
              id="mold-cap-slider"
              min={6.0}
              max={20.0}
              step={0.5}
              value={config.capThicknessMm}
              numberAriaLabel="Cap silicone thickness in mm"
              ariaValueText={`${config.capThicknessMm.toFixed(1)} mm`}
              onChange={(v) => updateMoldFrame({ capThicknessMm: v }, 'cap')}
            />
          </div>

          <div className="field-row">
            <label htmlFor="mold-headroom-slider" className="field-label-line">
              <span>Push-Through Headroom</span>
              <span className="field-value">{config.pushHeadroomMm.toFixed(1)} mm</span>
            </label>
            <StudioSlider
              id="mold-headroom-slider"
              min={2.0}
              max={14.0}
              step={0.5}
              value={config.pushHeadroomMm}
              numberAriaLabel="Extra top rim headroom in mm"
              ariaValueText={`${config.pushHeadroomMm.toFixed(1)} mm`}
              onChange={(v) => updateMoldFrame({ pushHeadroomMm: v }, 'headroom')}
            />
          </div>

          {selectedPlacedDice.length > 0 && (
            <div className="mold-selected-die-bar">
              <span>
                {selectedPlacedDice.length === 1 ? (
                  <>
                    Selected: <strong>{selectedPlacedDice[0].shortTag}</strong> (
                    {Math.round(selectedPlacedDice[0].rotationDeg)}°)
                  </>
                ) : (
                  <>
                    Selected: <strong>{selectedPlacedDice.length} dice</strong> (Group)
                  </>
                )}
              </span>
              <div className="header-group">
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => rotateSelectedDice(-15)}
                  title={
                    selectedPlacedDice.length === 1
                      ? 'Rotate die counter-clockwise 15°'
                      : 'Rotate selected group counter-clockwise 15°'
                  }
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  -15°
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => rotateSelectedDice(15)}
                  title={
                    selectedPlacedDice.length === 1
                      ? 'Rotate die clockwise 15°'
                      : 'Rotate selected group clockwise 15°'
                  }
                >
                  <RotateCw size={12} aria-hidden="true" />
                  +15°
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => setMoldSelectedDieIds([])}
                  title="Clear selection (Esc)"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <p className="field-hint">
            Tip: Ctrl/Shift+Click dice, Shift+Drag on the tape bed, or use Box Select to move and
            rotate multiple dice together.
          </p>

          <button
            type="button"
            className="btn"
            onClick={resetMoldDiePlacements}
            title="Clear custom drag positions and re-run automatic polygon packing"
          >
            <Shuffle size={13} aria-hidden="true" />
            {hasManualPlacements ? 'Reset & Auto-Pack Dice Layout' : 'Re-Pack Dice Automatically'}
          </button>
        </section>

        {/* 3. 360° Lock-Ring & Registration Keys */}
        <section className="panel-section">
          <h2 className="section-heading">Lock-Ring &amp; Registration Keys</h2>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.enableLockRing}
              onChange={(e) => updateMoldFrame({ enableLockRing: e.target.checked })}
            />
            <span>360° Continuous Silicone Lock-Ring (V2 Seal)</span>
          </label>

          {config.enableLockRing && (
            <>
              <div className="field-row">
                <label htmlFor="mold-ring-w-slider" className="field-label-line">
                  <span>Lock-Ring Inward Width</span>
                  <span className="field-value">{config.lockRingWidthMm.toFixed(1)} mm</span>
                </label>
                <StudioSlider
                  id="mold-ring-w-slider"
                  min={2.5}
                  max={10.0}
                  step={0.5}
                  value={config.lockRingWidthMm}
                  numberAriaLabel="Lock-ring inward width in mm"
                  ariaValueText={`${config.lockRingWidthMm.toFixed(1)} mm`}
                  onChange={(v) => updateMoldFrame({ lockRingWidthMm: v }, 'ringW')}
                />
              </div>

              <div className="field-row">
                <label htmlFor="mold-ring-h-slider" className="field-label-line">
                  <span>Lock-Ring Axial Height</span>
                  <span className="field-value">{config.lockRingHeightMm.toFixed(1)} mm</span>
                </label>
                <StudioSlider
                  id="mold-ring-h-slider"
                  min={5.0}
                  max={16.0}
                  step={0.5}
                  value={config.lockRingHeightMm}
                  numberAriaLabel="Lock-ring axial height in mm"
                  ariaValueText={`${config.lockRingHeightMm.toFixed(1)} mm`}
                  onChange={(v) => updateMoldFrame({ lockRingHeightMm: v }, 'ringH')}
                />
              </div>
            </>
          )}

          <div className="field-row">
            <label htmlFor="mold-key-preset-select" className="field-label-line">
              <span>Cap Registration Key Preset</span>
            </label>
            <select
              id="mold-key-preset-select"
              className="studio-select"
              value={config.keyPreset}
              onChange={(e) => applyMoldKeyPreset(e.target.value as MoldKeyPreset)}
            >
              <option value="pro_sop">Pro Cap-Mold SOP (Beveled Moat · Smooth Domes)</option>
              <option value="v2_asymmetric">V2 Classic (Chevron · Square · Wing)</option>
              <option value="tapered_dimples">Tapered Dimples (Easy-Release Domes)</option>
              <option value="four_corner">4-Corner Keys (1 Master Notched)</option>
              <option value="none">None (Max Interior Space)</option>
            </select>
          </div>

          {config.enableLockRing && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={config.enableResinReliefVents}
                onChange={(e) => updateMoldFrame({ enableResinReliefVents: e.target.checked })}
              />
              <span>Resin-Escape Relief Notches (reduces raised cap faces)</span>
            </label>
          )}

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.enableAlignmentIndex}
              onChange={(e) => updateMoldFrame({ enableAlignmentIndex: e.target.checked })}
            />
            <span>Outer Master-Key Alignment Index Rib (90° visual match)</span>
          </label>

          {config.keyPreset !== 'none' && (
            <>
              <div className="field-row">
                <label htmlFor="mold-key-prot-slider" className="field-label-line">
                  <span>Key Protrusion</span>
                  <span className="field-value">{config.keyProtrusionMm.toFixed(1)} mm</span>
                </label>
                <StudioSlider
                  id="mold-key-prot-slider"
                  min={2.5}
                  max={12.0}
                  step={0.5}
                  value={config.keyProtrusionMm}
                  numberAriaLabel="Key protrusion in mm"
                  ariaValueText={`${config.keyProtrusionMm.toFixed(1)} mm`}
                  onChange={(v) => updateMoldFrame({ keyProtrusionMm: v }, 'keyProt')}
                />
              </div>

              <div className="field-row">
                <label htmlFor="mold-key-depth-slider" className="field-label-line">
                  <span>Key Vertical Depth</span>
                  <span className="field-value">{config.keyDepthMm.toFixed(1)} mm</span>
                </label>
                <StudioSlider
                  id="mold-key-depth-slider"
                  min={4.0}
                  max={14.0}
                  step={0.5}
                  value={config.keyDepthMm}
                  numberAriaLabel="Key vertical depth in mm"
                  ariaValueText={`${config.keyDepthMm.toFixed(1)} mm`}
                  onChange={(v) => updateMoldFrame({ keyDepthMm: v }, 'keyDepth')}
                />
              </div>
            </>
          )}

          {(config.enableLockRing || config.keyPreset !== 'none') && (
            <div className="field-row">
              <label htmlFor="mold-taper-slider" className="field-label-line">
                <span>Support-Free Taper Angle</span>
                <span className="field-value">{config.keyTaperDeg}°</span>
              </label>
              <StudioSlider
                id="mold-taper-slider"
                min={30}
                max={60}
                step={5}
                value={config.keyTaperDeg}
                numberAriaLabel="Support-free taper angle in degrees"
                ariaValueText={`${config.keyTaperDeg} degrees`}
                onChange={(v) => updateMoldFrame({ keyTaperDeg: v }, 'keyTaper')}
              />
            </div>
          )}
        </section>

        {/* 4. Outer Wall Branding & Fill Guides */}
        <section className="panel-section">
          <h2 className="section-heading">Outer Wall Branding &amp; Fill Guides</h2>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.enableOuterPourRings}
              onChange={(e) => updateMoldFrame({ enableOuterPourRings: e.target.checked })}
            />
            <span>Outer Base/Cap Pour-Level Witness Rings</span>
          </label>
          <p className="field-hint">
            Inner cylinder walls stay 100% smooth so cured silicone glides through effortlessly.
          </p>

          <div className="field-row">
            <span className="field-label-line">
              <span>DiceChaos.com/Masters Mark</span>
              <span className="field-value">Front Base Rim</span>
            </span>
            <div
              className="theme-segment"
              role="group"
              aria-label="DiceChaos.com/Masters mark style"
            >
              {(
                [
                  ['deboss', 'Deboss'],
                  ['emboss', 'Emboss'],
                ] as Array<[MoldEmbossStyle, string]>
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  className="btn btn-compact"
                  aria-pressed={config.brandMarkStyle === st}
                  onClick={() => updateMoldFrame({ brandMarkStyle: st })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <span className="field-label-line">
              <span>Dice Chaos Masters App Logo</span>
              <span className="field-value">
                {activeLogoSides.length === 4
                  ? 'All 4 Sides'
                  : activeLogoSides.length === 1
                    ? activeLogoSides[0].charAt(0).toUpperCase() + activeLogoSides[0].slice(1)
                    : `${activeLogoSides.length} Sides`}
              </span>
            </span>

            <div className="mold-logo-compass" role="group" aria-label="App logo side placement">
              <button
                type="button"
                className="mold-compass-side-btn"
                aria-pressed={activeLogoSides.includes('back')}
                title={
                  activeLogoSides.length === 1 && activeLogoSides[0] === 'back'
                    ? 'At least 1 side displays the Dice Chaos Masters App Logo'
                    : 'Toggle App Logo on Back wall (90° — above Master Key)'
                }
                onClick={() => toggleLogoSide('back')}
              >
                Back
              </button>

              <div className="mold-compass-mid">
                <button
                  type="button"
                  className="mold-compass-side-btn"
                  aria-pressed={activeLogoSides.includes('left')}
                  title={
                    activeLogoSides.length === 1 && activeLogoSides[0] === 'left'
                      ? 'At least 1 side displays the Dice Chaos Masters App Logo'
                      : 'Toggle App Logo on Left wall (180°)'
                  }
                  onClick={() => toggleLogoSide('left')}
                >
                  Left
                </button>

                <div
                  className={`mold-compass-frame ${isRound ? 'is-round' : 'is-rect'}`}
                  aria-hidden="true"
                >
                  <span
                    className="mold-compass-logo-svg"
                    style={
                      isRound && config.outerSvgAngleOffsetDeg !== 0
                        ? { transform: `rotate(${-config.outerSvgAngleOffsetDeg}deg)` }
                        : undefined
                    }
                    dangerouslySetInnerHTML={{ __html: DICE_CHAOS_APP_LOGO_SVG }}
                  />
                </div>

                <button
                  type="button"
                  className="mold-compass-side-btn"
                  aria-pressed={activeLogoSides.includes('right')}
                  title={
                    activeLogoSides.length === 1 && activeLogoSides[0] === 'right'
                      ? 'At least 1 side displays the Dice Chaos Masters App Logo'
                      : 'Toggle App Logo on Right wall (0°)'
                  }
                  onClick={() => toggleLogoSide('right')}
                >
                  Right
                </button>
              </div>

              <button
                type="button"
                className="mold-compass-side-btn"
                aria-pressed={activeLogoSides.includes('front')}
                title={
                  activeLogoSides.length === 1 && activeLogoSides[0] === 'front'
                    ? 'At least 1 side displays the Dice Chaos Masters App Logo'
                    : 'Toggle App Logo on Front wall (270° — above URL mark)'
                }
                onClick={() => toggleLogoSide('front')}
              >
                Front
              </button>
            </div>

            <div className="mold-compass-presets" role="group" aria-label="App logo placement presets">
              {(
                [
                  ['Front', ['front']],
                  ['Sides', ['left', 'right']],
                  ['Front + Back', ['front', 'back']],
                  ['All 4', ['front', 'back', 'left', 'right']],
                ] as Array<[string, MoldLogoSide[]]>
              ).map(([label, preset]) => (
                <button
                  key={label}
                  type="button"
                  className="btn btn-compact"
                  aria-pressed={isSidesPresetActive(preset)}
                  onClick={() => setLogoSides(preset)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <span className="control-label">Vertical Placement</span>
            <div
              className="theme-segment"
              role="group"
              aria-label="App logo vertical placement"
            >
              {(
                [
                  ['below_pour', 'Below Pour'],
                  ['center', 'Center'],
                  ['upper', 'Upper'],
                ] as Array<[MoldLogoVerticalAlign, string]>
              ).map(([align, label]) => (
                <button
                  key={align}
                  type="button"
                  className="btn btn-compact"
                  aria-pressed={config.outerSvgVerticalAlign === align}
                  onClick={() => updateMoldFrame({ outerSvgVerticalAlign: align })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <span className="control-label">App Logo Relief Style</span>
            <div className="theme-segment" role="group" aria-label="App logo relief style">
              {(
                [
                  ['emboss', 'Emboss'],
                  ['deboss', 'Deboss'],
                ] as Array<[MoldEmbossStyle, string]>
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  className="btn btn-compact"
                  aria-pressed={config.outerSvgStyle === st}
                  onClick={() => updateMoldFrame({ outerSvgStyle: st })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {isRound && (
            <div className="field-row">
              <label htmlFor="mold-svg-rot-slider" className="field-label-line">
                <span>Rotation Offset</span>
                <span className="field-value">
                  {config.outerSvgAngleOffsetDeg > 0
                    ? `+${config.outerSvgAngleOffsetDeg}°`
                    : `${config.outerSvgAngleOffsetDeg}°`}
                </span>
              </label>
              <StudioSlider
                id="mold-svg-rot-slider"
                min={-45}
                max={45}
                step={15}
                value={config.outerSvgAngleOffsetDeg}
                numberAriaLabel="App logo angular rotation offset in degrees"
                ariaValueText={`${config.outerSvgAngleOffsetDeg} degrees`}
                onChange={(v) => updateMoldFrame({ outerSvgAngleOffsetDeg: v }, 'svgRot')}
              />
            </div>
          )}

          <div className="field-row">
            <label htmlFor="mold-svg-height-slider" className="field-label-line">
              <span>Logo Height</span>
              <span className="field-value">{config.outerSvgHeightMm.toFixed(0)} mm</span>
            </label>
            <StudioSlider
              id="mold-svg-height-slider"
              min={10}
              max={32}
              step={1}
              value={config.outerSvgHeightMm}
              numberAriaLabel="App logo height in mm"
              ariaValueText={`${config.outerSvgHeightMm.toFixed(0)} mm`}
              onChange={(v) => updateMoldFrame({ outerSvgHeightMm: v }, 'svgH')}
            />
          </div>

          <div className="field-row">
            <label htmlFor="mold-svg-relief-slider" className="field-label-line">
              <span>Relief Depth</span>
              <span className="field-value">{config.outerSvgReliefMm.toFixed(1)} mm</span>
            </label>
            <StudioSlider
              id="mold-svg-relief-slider"
              min={0.5}
              max={2.2}
              step={0.1}
              value={config.outerSvgReliefMm}
              numberAriaLabel="App logo relief depth in mm"
              ariaValueText={`${config.outerSvgReliefMm.toFixed(1)} mm`}
              onChange={(v) => updateMoldFrame({ outerSvgReliefMm: v }, 'svgRel')}
            />
          </div>

          <p className="field-hint">
            Your dice masters are 100% yours; mold frames carry the Dice Chaos Masters mark &amp;
            logo.
          </p>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.enableOuterLabel}
              onChange={(e) => updateMoldFrame({ enableOuterLabel: e.target.checked })}
            />
            <span>Outer Set Name / Size Label</span>
          </label>

          {config.enableOuterLabel && (
            <>
              <input
                type="text"
                className="studio-text-input"
                maxLength={28}
                placeholder={`${project.setName.replace(/_/g, ' ')} · ${Math.round(
                  isRound ? layout.outerDiameterMm : layout.outerWidthMm,
                )}mm`}
                value={config.outerLabelText}
                aria-label="Outer mold frame label text"
                onChange={(e) => updateMoldFrame({ outerLabelText: e.target.value }, 'labelText')}
              />
              <div className="theme-segment" role="group" aria-label="Outer label style">
                {(
                  [
                    ['emboss', 'Embossed Text'],
                    ['deboss', 'Debossed Text'],
                  ] as Array<[MoldEmbossStyle, string]>
                ).map(([st, label]) => (
                  <button
                    key={st}
                    type="button"
                    className="btn btn-compact"
                    aria-pressed={config.outerLabelStyle === st}
                    onClick={() => updateMoldFrame({ outerLabelStyle: st })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        {/* 5. Silicone Recipe, Pressure Pot Guard & Export */}
        <section className="panel-section">
          <h2 className="section-heading">
            <Droplets size={13} aria-hidden="true" style={{ marginRight: 5, verticalAlign: -2 }} />
            Silicone Recipe &amp; Pressure Pot
          </h2>

          <div className="mold-recipe-card">
            <div className="mold-recipe-grid">
              <div>
                <span className="hud-metric-label">Base Pour</span>
                <strong className="hud-metric-value">
                  {layout.silicone.baseMl.toFixed(0)} mL / {layout.silicone.baseG.toFixed(0)} g
                </strong>
              </div>
              <div>
                <span className="hud-metric-label">Cap Pour</span>
                <strong className="hud-metric-value">
                  {layout.silicone.capMl.toFixed(0)} mL / {layout.silicone.capG.toFixed(0)} g
                </strong>
              </div>
              <div>
                <span className="hud-metric-label">Total Silicone</span>
                <strong className="hud-metric-value" style={{ color: 'var(--accent-cyan)' }}>
                  {layout.silicone.totalMl.toFixed(0)} mL / {layout.silicone.totalG.toFixed(0)} g
                </strong>
              </div>
              <div>
                <span className="hud-metric-label">1:1 Mix (A + B)</span>
                <strong className="hud-metric-value">
                  {layout.silicone.partAG.toFixed(0)} g + {layout.silicone.partBG.toFixed(0)} g
                </strong>
              </div>
            </div>
            <div className="mold-material-row">
              <div>
                <span className="hud-metric-label">Frame Print Est.</span>
                <strong className="hud-metric-value">
                  ~{layout.frameMaterial.volumeCm3.toFixed(0)} cm³ · ~
                  {layout.frameMaterial.plaGrams.toFixed(0)} g PLA
                </strong>
              </div>
              {layout.frameMaterial.savedPct >= 3 ? (
                <span className="mold-savings-pill">
                  −{Math.round(layout.frameMaterial.savedPct)}% vs straight
                </span>
              ) : (
                <span className="field-value">Uniform wall</span>
              )}
            </div>
          </div>

          <div className="field-row">
            <label htmlFor="mold-density-slider" className="field-label-line">
              <span>Silicone Density</span>
              <span className="field-value">{config.siliconeDensityGPerMl.toFixed(2)} g/mL</span>
            </label>
            <StudioSlider
              id="mold-density-slider"
              min={0.95}
              max={1.35}
              step={0.02}
              value={config.siliconeDensityGPerMl}
              numberAriaLabel="Silicone density in grams per milliliter"
              ariaValueText={`${config.siliconeDensityGPerMl.toFixed(2)} grams per milliliter`}
              onChange={(v) => updateMoldFrame({ siliconeDensityGPerMl: v }, 'density')}
            />
          </div>

          <div className="field-row">
            <label htmlFor="mold-pot-select" className="field-label-line">
              <span>Pressure Pot Fit Guard</span>
            </label>
            <select
              id="mold-pot-select"
              className="studio-select"
              value={config.pressurePotPreset}
              onChange={(e) =>
                updateMoldFrame({ pressurePotPreset: e.target.value as PressurePotPreset })
              }
            >
              <option value="pot_2_5_gal">2.5 Gal Pot (200 mm usable Ø)</option>
              <option value="pot_5_gal">5 Gal Pot (250 mm usable Ø)</option>
              <option value="custom">Custom Pot Inner Ø</option>
              <option value="none">Off</option>
            </select>
          </div>

          {config.pressurePotPreset === 'custom' && (
            <div className="field-row">
              <label htmlFor="mold-custom-pot-slider" className="field-label-line">
                <span>Custom Pot Inner Ø</span>
                <span className="field-value">{config.customPotDiameterMm.toFixed(0)} mm</span>
              </label>
              <StudioSlider
                id="mold-custom-pot-slider"
                min={100}
                max={340}
                step={5}
                value={config.customPotDiameterMm}
                numberAriaLabel="Custom pressure pot inner diameter in mm"
                ariaValueText={`${config.customPotDiameterMm.toFixed(0)} mm`}
                onChange={(v) => updateMoldFrame({ customPotDiameterMm: v }, 'customPot')}
              />
            </div>
          )}

          {layout.potCheck.enabled && (
            <div className={`status-badge ${layout.potCheck.fits ? 'ok' : 'warn'}`}>
              {layout.potCheck.fits ? (
                <CheckCircle2 size={14} aria-hidden="true" />
              ) : (
                <AlertTriangle size={14} aria-hidden="true" />
              )}
              <span>
                {layout.potCheck.fits
                  ? `Fits Ø${layout.potCheck.potDiameterMm.toFixed(0)} mm pot (+${layout.potCheck.marginMm.toFixed(1)} mm clearance)`
                  : `Exceeds Ø${layout.potCheck.potDiameterMm.toFixed(0)} mm pot by ${Math.abs(layout.potCheck.marginMm).toFixed(1)} mm`}
              </span>
            </div>
          )}

          {moldError && (
            <div className="status-badge warn" role="alert">
              <AlertTriangle size={14} aria-hidden="true" />
              <span>{moldError}</span>
            </div>
          )}

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.includeTapeGuideSvg}
              onChange={(e) => updateMoldFrame({ includeTapeGuideSvg: e.target.checked })}
            />
            <span>Include 1:1 Printable Tape Placement Guide (.svg)</span>
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={config.includeInBatchExport}
              onChange={(e) => updateMoldFrame({ includeInBatchExport: e.target.checked })}
            />
            <span>Also include MoldFrame/ in Batch &ldquo;Export Set&rdquo;</span>
          </label>

          <button
            type="button"
            className="btn btn-primary"
            disabled={isExportingMold}
            onClick={() => void exportMoldFrameOnly()}
          >
            {isExportingMold ? (
              <Loader2 size={14} className="spin" aria-hidden="true" />
            ) : (
              <Download size={14} aria-hidden="true" />
            )}
            {isExportingMold ? 'Exporting Mold Frame…' : 'Export Mold Frame…'}
          </button>
          <p className="field-hint">
            Exports empty housing flat with keys down on Z = 0 at exact 1.00× mm scale (support-free).
          </p>
        </section>
      </div>
    </div>
  );
});
