import { memo, useEffect, useRef } from 'react';
import { BoxSelect, RotateCcw, Upload } from 'lucide-react';
import { useDiceStore } from '../../store/useDiceStore';
import { FontNumeralSpecimen, FontPickerSelect } from '../FontPickerSelect';
import { StudioSlider } from '../StudioSlider';
import {
  summarizeNullable,
  summarizeNumber,
  type InspectorTabSharedProps,
} from './inspectorShared';
import type { SixNineIndicator } from '../../types/dice';

export const TypographyTab = memo(function TypographyTab({
  selectedDice,
  selectedSettings,
  selectedCount,
  isGroupMode,
  die,
  activeDieLabel,
  targetDice,
}: InspectorTabSharedProps) {
  const project = useDiceStore((s) => s.project);
  const systemFonts = useDiceStore((s) => s.systemFonts);
  const activeResult = useDiceStore((s) => s.activeResult);
  const inspectorFocusRequest = useDiceStore((s) => s.inspectorFocusRequest);
  const clearInspectorFocusRequest = useDiceStore((s) => s.clearInspectorFocusRequest);
  const updateTypography = useDiceStore((s) => s.updateTypography);
  const updateDiceSettings = useDiceStore((s) => s.updateDiceSettings);
  const resetDiceOverrides = useDiceStore((s) => s.resetDiceOverrides);
  const updateFaceOverride = useDiceStore((s) => s.updateFaceOverride);
  const uploadFontFile = useDiceStore((s) => s.uploadFontFile);
  const uploadSvgFile = useDiceStore((s) => s.uploadSvgFile);

  const fontUploadRef = useRef<HTMLInputElement>(null);
  const highSvgUploadRef = useRef<HTMLInputElement>(null);
  const faceSvgUploadRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!inspectorFocusRequest) return;
    const { target } = inspectorFocusRequest;
    if (
      target !== 'face-custom-text' &&
      target !== 'face-svg-upload' &&
      target !== 'die-font-override'
    ) {
      return;
    }
    clearInspectorFocusRequest();
    requestAnimationFrame(() => {
      if (target === 'face-custom-text') {
        const el = document.getElementById('face-custom-text') as HTMLInputElement | null;
        el?.focus();
        el?.select();
      } else if (target === 'face-svg-upload') {
        faceSvgUploadRef.current?.click();
      } else if (target === 'die-font-override') {
        const el = document.getElementById('die-font-override-select') as HTMLSelectElement | null;
        el?.focus();
      }
    });
  }, [inspectorFocusRequest, clearInspectorFocusRequest]);

  const selectedFaceId = project.selectedFaceId;
  const selectedFace = activeResult?.faces.find((f) => f.id === selectedFaceId) ?? null;
  const faceOverride = selectedFaceId ? die.faceOverrides[selectedFaceId] : undefined;

  const fontMultSummary = summarizeNumber(
    selectedSettings.map((d) => d.fontScaleMultiplier),
    0.005,
  );
  const fontOvSummary = summarizeNullable(selectedSettings.map((d) => d.fontIdOverride));
  const depthOvSummary = summarizeNullable(
    selectedSettings.map((d) => d.engravingDepthOverrideMm),
    (a, b) => (a === null && b === null) || (a !== null && b !== null && Math.abs(a - b) < 0.005),
  );
  const emblemBoolSummary = summarizeNullable(
    selectedSettings.map((d) => d.useHighFaceEmblemOverride),
  );
  const emblemSvgSummary = summarizeNullable(
    selectedSettings.map((d) => d.highFaceSvgIdOverride),
  );
  const diceWithFaceOverrides = selectedSettings.filter(
    (d) => Object.keys(d.faceOverrides).length > 0,
  ).length;
  const diceWithCustomOverrides = selectedSettings.filter(
    (d) =>
      d.fontIdOverride !== null ||
      d.engravingDepthOverrideMm !== null ||
      d.useHighFaceEmblemOverride !== null ||
      d.highFaceSvgIdOverride !== null ||
      Math.abs(d.fontScaleMultiplier - 1.0) > 0.001,
  ).length;

  return (
    <div role="tabpanel" aria-labelledby="inspector-tab-typography">
      <div className="inspector-body">
        <section className="panel-section">
          <h2 className="section-heading">Font &amp; Engraving Geometry</h2>

          <div className="field-row">
            <label htmlFor="font-family-select" className="field-label-line">
              <span>Active Die Font</span>
              <span className="field-value">50 Built-In</span>
            </label>
            <FontPickerSelect
              id="font-family-select"
              name="active-font"
              value={project.typography.activeFontId}
              onChange={(nextFontId) => updateTypography({ activeFontId: nextFontId })}
              uploadedFonts={project.uploadedFonts}
              systemFonts={systemFonts}
            />

            <FontNumeralSpecimen
              fontId={project.typography.activeFontId}
              uploadedFonts={project.uploadedFonts}
              systemFonts={systemFonts}
              sixNineIndicator={project.typography.sixNineIndicator}
              twoDigitTrackingEm={project.typography.twoDigitTrackingEm}
            />

            <input
              ref={fontUploadRef}
              type="file"
              accept=".ttf,.otf"
              className="visually-hidden"
              aria-label="Upload custom .ttf or .otf font"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadFontFile(file);
                e.target.value = '';
              }}
            />
            <button type="button" className="btn" onClick={() => fontUploadRef.current?.click()}>
              <Upload size={13} aria-hidden="true" />
              Load Custom .TTF / .OTF Font
            </button>
          </div>

          <div className="field-row">
            <label htmlFor="font-scale-range" className="field-label-line">
              <span>Global Font Scale</span>
              <span className="field-value">{project.typography.fontScalePct}%</span>
            </label>
            <StudioSlider
              id="font-scale-range"
              min={30}
              max={90}
              step={1}
              value={project.typography.fontScalePct}
              numberAriaLabel="Global font scale percentage"
              ariaValueText={`${project.typography.fontScalePct}%`}
              onChange={(val) => updateTypography({ fontScalePct: val })}
              onNumberChange={(raw) => {
                if (raw.trim() === '') return;
                const parsed = Number(raw);
                if (Number.isNaN(parsed)) return;
                updateTypography({
                  fontScalePct: Math.max(30, Math.min(90, parsed)),
                });
              }}
            />
          </div>

          <div className="field-row">
            <label htmlFor="die-font-mult" className="field-label-line">
              <span>
                {isGroupMode
                  ? `Group Font Multiplier (${selectedCount} dice)`
                  : `${activeDieLabel} Font Multiplier`}
              </span>
              {fontMultSummary.mixed ? (
                <span className="mixed-badge">
                  Mixed ({fontMultSummary.min.toFixed(2)}–{fontMultSummary.max.toFixed(2)}×)
                </span>
              ) : (
                <span className="field-value">{fontMultSummary.value.toFixed(2)}×</span>
              )}
            </label>
            <StudioSlider
              id="die-font-mult"
              min={0.5}
              max={1.5}
              step={0.05}
              value={fontMultSummary.value}
              numberValue={fontMultSummary.mixed ? '' : fontMultSummary.value}
              placeholder={fontMultSummary.mixed ? 'Mix' : undefined}
              numberAriaLabel="Per-die font multiplier"
              ariaValueText={`${fontMultSummary.value.toFixed(2)}×`}
              onChange={(val) => updateDiceSettings(targetDice, { fontScaleMultiplier: val })}
              onNumberChange={(raw) => {
                if (raw.trim() === '') return;
                const parsed = Number(raw);
                if (Number.isNaN(parsed)) return;
                updateDiceSettings(targetDice, {
                  fontScaleMultiplier: Math.max(0.5, Math.min(1.5, parsed)),
                });
              }}
            />
          </div>

          <div className="field-row">
            <label htmlFor="engrave-depth-range" className="field-label-line">
              <span>Engraving Depth</span>
              <span className="field-value">
                {project.typography.engravingDepthMm.toFixed(2)} mm
              </span>
            </label>
            <StudioSlider
              id="engrave-depth-range"
              min={0.3}
              max={1.4}
              step={0.05}
              value={project.typography.engravingDepthMm}
              numberAriaLabel="Engraving depth in mm"
              ariaValueText={`${project.typography.engravingDepthMm.toFixed(2)} mm`}
              onChange={(val) => updateTypography({ engravingDepthMm: val })}
              onNumberChange={(raw) => {
                if (raw.trim() === '') return;
                const parsed = Number(raw);
                if (Number.isNaN(parsed)) return;
                updateTypography({
                  engravingDepthMm: Math.max(0.3, Math.min(1.4, parsed)),
                });
              }}
            />
          </div>

          <div className="field-row">
            <label htmlFor="draft-angle-range" className="field-label-line">
              <span>Anti-Tear Draft Angle</span>
              <span className="field-value">{project.typography.draftAngleDeg}°</span>
            </label>
            <StudioSlider
              id="draft-angle-range"
              min={0}
              max={25}
              step={1}
              value={project.typography.draftAngleDeg}
              numberAriaLabel="Anti-tear draft angle in degrees"
              ariaValueText={`${project.typography.draftAngleDeg} degrees`}
              onChange={(val) => updateTypography({ draftAngleDeg: val })}
              onNumberChange={(raw) => {
                if (raw.trim() === '') return;
                const parsed = Number(raw);
                if (Number.isNaN(parsed)) return;
                updateTypography({
                  draftAngleDeg: Math.max(0, Math.min(25, parsed)),
                });
              }}
            />
            <div className="draft-diagram">
              <svg width="46" height="24" viewBox="0 0 46 24" aria-hidden="true">
                <path
                  d="M2,4 L12,4 L16,20 L30,20 L34,4 L44,4"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2.2"
                />
              </svg>
              <span>
                Tapers number walls outward ({project.typography.draftAngleDeg}°) so silicone
                islands inside 0, 4, 6, 8, 9 release cleanly.
              </span>
            </div>
          </div>

          <div className="field-row">
            <label htmlFor="six-nine-select" className="field-label-line">
              6 &amp; 9 Orientation Indicator
            </label>
            <select
              id="six-nine-select"
              name="six-nine-indicator"
              className="select-input"
              value={project.typography.sixNineIndicator}
              onChange={(e) =>
                updateTypography({
                  sixNineIndicator: e.target.value as SixNineIndicator,
                })
              }
            >
              <option value="dot">Bottom Right Dot (6. / 9.)</option>
              <option value="bar">Underline Bar (6_ / 9_)</option>
              <option value="none">None</option>
            </select>
          </div>

          <div className="field-row">
            <label htmlFor="tracking-range" className="field-label-line">
              <span>Two-Digit Kerning</span>
              <span className="field-value">
                {project.typography.twoDigitTrackingEm.toFixed(2)} em
              </span>
            </label>
            <StudioSlider
              id="tracking-range"
              min={-0.16}
              max={0.12}
              step={0.01}
              value={project.typography.twoDigitTrackingEm}
              numberAriaLabel="Two-digit kerning in em"
              ariaValueText={`${project.typography.twoDigitTrackingEm.toFixed(2)} em`}
              onChange={(val) => updateTypography({ twoDigitTrackingEm: val })}
            />
          </div>
        </section>

        <section className="panel-section">
          <h2 className="section-heading">High-Face SVG Emblem</h2>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={project.typography.useHighFaceEmblem}
              onChange={(e) => updateTypography({ useHighFaceEmblem: e.target.checked })}
            />
            <span>Use SVG emblem on high face (20, 6, 2…)</span>
          </label>

          {project.typography.useHighFaceEmblem && (
            <div className="field-row">
              <label htmlFor="high-svg-select" className="field-label-line">
                Selected High-Face Graphic
              </label>
              <select
                id="high-svg-select"
                name="high-face-svg"
                className="select-input"
                value={project.typography.highFaceSvgId}
                onChange={(e) => updateTypography({ highFaceSvgId: e.target.value })}
              >
                {project.svgAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <input
            ref={highSvgUploadRef}
            type="file"
            accept=".svg"
            className="visually-hidden"
            aria-label="Import SVG file"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                const id = await uploadSvgFile(file);
                updateTypography({ highFaceSvgId: id, useHighFaceEmblem: true });
              }
              e.target.value = '';
            }}
          />
          <button type="button" className="btn" onClick={() => highSvgUploadRef.current?.click()}>
            <Upload size={13} aria-hidden="true" />
            Upload Custom .SVG Logo
          </button>
        </section>

        <section className="panel-section">
          <h2 className="section-heading">
            <span>
              {isGroupMode
                ? `Group Overrides (${selectedCount} dice)`
                : `${activeDieLabel} Overrides`}
            </span>
            {diceWithCustomOverrides > 0 && (
              <span className="mixed-badge">
                {isGroupMode ? `${diceWithCustomOverrides} Custom` : 'Custom'}
              </span>
            )}
          </h2>

          <div className="field-row">
            <label htmlFor="die-font-override-select" className="field-label-line">
              <span>Font Override</span>
              <span className="field-value">
                {fontOvSummary.mixed
                  ? 'Mixed'
                  : fontOvSummary.value === null
                    ? 'Global Default'
                    : 'Overridden'}
              </span>
            </label>
            <FontPickerSelect
              id="die-font-override-select"
              name="die-font-override"
              value={fontOvSummary.mixed ? '__mixed__' : (fontOvSummary.value ?? '')}
              onChange={(val) => {
                if (val === '__mixed__') return;
                updateDiceSettings(
                  targetDice,
                  { fontIdOverride: val === '' ? null : val },
                  'fontIdOverride',
                );
              }}
              uploadedFonts={project.uploadedFonts}
              systemFonts={systemFonts}
              allowInherit
              isMixed={fontOvSummary.mixed}
            />
            {!fontOvSummary.mixed && fontOvSummary.value && (
              <FontNumeralSpecimen
                fontId={fontOvSummary.value}
                uploadedFonts={project.uploadedFonts}
                systemFonts={systemFonts}
                sixNineIndicator={project.typography.sixNineIndicator}
                twoDigitTrackingEm={project.typography.twoDigitTrackingEm}
                compact
              />
            )}
          </div>

          <div className="field-row">
            <label htmlFor="die-depth-override-range" className="field-label-line">
              <span>Engraving Depth Override</span>
              {depthOvSummary.mixed ? (
                <span className="mixed-badge">Mixed</span>
              ) : (
                <span className="field-value">
                  {depthOvSummary.value === null
                    ? `Global (${project.typography.engravingDepthMm.toFixed(2)} mm)`
                    : `${depthOvSummary.value.toFixed(2)} mm`}
                </span>
              )}
            </label>
            <StudioSlider
              id="die-depth-override-range"
              min={0.3}
              max={1.4}
              step={0.05}
              value={depthOvSummary.value ?? project.typography.engravingDepthMm}
              numberValue={depthOvSummary.mixed ? '' : (depthOvSummary.value ?? '')}
              placeholder={depthOvSummary.mixed ? 'Mix' : 'Auto'}
              numberAriaLabel="Engraving depth override in mm"
              ariaValueText={`${(depthOvSummary.value ?? project.typography.engravingDepthMm).toFixed(2)} mm`}
              onChange={(val) =>
                updateDiceSettings(
                  targetDice,
                  { engravingDepthOverrideMm: val },
                  'engravingDepthOverrideMm',
                )
              }
              onNumberChange={(raw) => {
                if (raw.trim() === '') {
                  updateDiceSettings(
                    targetDice,
                    { engravingDepthOverrideMm: null },
                    'engravingDepthOverrideMm',
                  );
                  return;
                }
                const parsed = Number(raw);
                if (Number.isNaN(parsed)) return;
                updateDiceSettings(
                  targetDice,
                  { engravingDepthOverrideMm: Math.max(0.3, Math.min(1.4, parsed)) },
                  'engravingDepthOverrideMm',
                );
              }}
            />
            <button
              type="button"
              className="btn btn-compact"
              onClick={() =>
                updateDiceSettings(
                  targetDice,
                  { engravingDepthOverrideMm: null },
                  'engravingDepthOverrideMm',
                )
              }
            >
              Use Global Depth ({project.typography.engravingDepthMm.toFixed(2)} mm)
            </button>
          </div>

          <div className="field-row">
            <label htmlFor="die-emblem-override-select" className="field-label-line">
              <span>High-Face Emblem Override</span>
              <span className="field-value">
                {emblemBoolSummary.mixed
                  ? 'Mixed'
                  : emblemBoolSummary.value === null
                    ? 'Global'
                    : emblemBoolSummary.value
                      ? 'On'
                      : 'Off'}
              </span>
            </label>
            <select
              id="die-emblem-override-select"
              name="die-emblem-override"
              className="select-input"
              value={
                emblemBoolSummary.mixed
                  ? '__mixed__'
                  : emblemBoolSummary.value === null
                    ? 'inherit'
                    : emblemBoolSummary.value
                      ? 'on'
                      : 'off'
              }
              onChange={(e) => {
                const v = e.target.value;
                if (v === '__mixed__') return;
                if (v === 'inherit') {
                  updateDiceSettings(
                    targetDice,
                    { useHighFaceEmblemOverride: null, highFaceSvgIdOverride: null },
                    'emblemOverride',
                  );
                } else {
                  updateDiceSettings(
                    targetDice,
                    { useHighFaceEmblemOverride: v === 'on' },
                    'emblemOverride',
                  );
                }
              }}
            >
              {emblemBoolSummary.mixed && (
                <option value="__mixed__" disabled>
                  Mixed emblem overrides…
                </option>
              )}
              <option value="inherit">
                Inherit Global ({project.typography.useHighFaceEmblem ? 'Enabled' : 'Disabled'})
              </option>
              <option value="on">Enable Emblem on High Face</option>
              <option value="off">Disable Emblem (Numbers Only)</option>
            </select>
          </div>

          {selectedDice.some(
            (id) =>
              project.dice[id]?.useHighFaceEmblemOverride ?? project.typography.useHighFaceEmblem,
          ) && (
            <div className="field-row">
              <label htmlFor="die-emblem-svg-select" className="field-label-line">
                <span>High-Face Graphic Override</span>
              </label>
              <select
                id="die-emblem-svg-select"
                name="die-emblem-svg-override"
                className="select-input"
                value={emblemSvgSummary.mixed ? '__mixed__' : (emblemSvgSummary.value ?? '')}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === '__mixed__') return;
                  updateDiceSettings(
                    targetDice,
                    {
                      highFaceSvgIdOverride: v === '' ? null : v,
                      ...(v !== '' ? { useHighFaceEmblemOverride: true } : {}),
                    },
                    'highFaceSvgOverride',
                  );
                }}
              >
                {emblemSvgSummary.mixed && (
                  <option value="__mixed__" disabled>
                    Mixed SVG graphics…
                  </option>
                )}
                <option value="">Inherit Global Graphic</option>
                {project.svgAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="nudge-row">
            <button
              type="button"
              className="btn btn-compact"
              onClick={() => resetDiceOverrides(targetDice, 'typography')}
            >
              <RotateCcw size={12} aria-hidden="true" />
              Reset Font &amp; Depth Overrides
            </button>
            <button
              type="button"
              className="btn btn-compact"
              aria-disabled={diceWithFaceOverrides === 0 ? 'true' : undefined}
              onClick={() => {
                if (diceWithFaceOverrides === 0) return;
                resetDiceOverrides(targetDice, 'faces');
              }}
            >
              Clear Face Overrides ({diceWithFaceOverrides})
            </button>
          </div>
        </section>

        <section className="panel-section">
          <h2 className="section-heading">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <BoxSelect size={13} aria-hidden="true" />
              Per-Face Override
            </span>
            <span className="section-metric-amber">
              {isGroupMode
                ? 'Single-die only'
                : selectedFace
                  ? `Face ${selectedFace.label}`
                  : 'Click a face'}
            </span>
          </h2>

          {!isGroupMode && selectedFace && selectedFaceId ? (
            <>
              <div className="field-row">
                <label htmlFor="face-custom-text" className="field-label-line">
                  Custom Face Text
                </label>
                <input
                  id="face-custom-text"
                  type="text"
                  className="text-input"
                  value={faceOverride?.customText ?? selectedFace.label}
                  onChange={(e) =>
                    updateFaceOverride(die.id, selectedFaceId, {
                      customText: e.target.value,
                    })
                  }
                />
              </div>

              <div className="field-row">
                <label htmlFor="face-svg-select" className="field-label-line">
                  Custom SVG Logo (This Face Only)
                </label>
                <select
                  id="face-svg-select"
                  name="face-svg"
                  className="select-input"
                  value={faceOverride?.svgId ?? ''}
                  onChange={(e) =>
                    updateFaceOverride(die.id, selectedFaceId, {
                      svgId: e.target.value ? e.target.value : null,
                    })
                  }
                >
                  <option value="">Use Numeral / Global High-Face</option>
                  {project.svgAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>

                <input
                  ref={faceSvgUploadRef}
                  type="file"
                  accept=".svg"
                  className="visually-hidden"
                  aria-label="Upload SVG for selected face"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const id = await uploadSvgFile(file);
                      updateFaceOverride(die.id, selectedFaceId, { svgId: id });
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => faceSvgUploadRef.current?.click()}
                >
                  <Upload size={13} aria-hidden="true" />
                  Upload SVG for Face {selectedFace.label}
                </button>
              </div>

              <div className="field-row">
                <label htmlFor="face-scale-range" className="field-label-line">
                  <span>Face Scale</span>
                  <span className="field-value">
                    {(faceOverride?.scaleMultiplier ?? 1).toFixed(2)}×
                  </span>
                </label>
                <StudioSlider
                  id="face-scale-range"
                  min={0.4}
                  max={1.8}
                  step={0.05}
                  value={faceOverride?.scaleMultiplier ?? 1}
                  numberAriaLabel="Face scale multiplier"
                  ariaValueText={`${(faceOverride?.scaleMultiplier ?? 1).toFixed(2)}×`}
                  onChange={(val) =>
                    updateFaceOverride(die.id, selectedFaceId, { scaleMultiplier: val })
                  }
                />
              </div>

              <div className="field-row">
                <label htmlFor="face-rot-range" className="field-label-line">
                  <span>Face Rotation</span>
                  <span className="field-value">{faceOverride?.rotationDeg ?? 0}°</span>
                </label>
                <StudioSlider
                  id="face-rot-range"
                  min={-180}
                  max={180}
                  step={5}
                  value={faceOverride?.rotationDeg ?? 0}
                  numberAriaLabel="Face rotation in degrees"
                  ariaValueText={`${faceOverride?.rotationDeg ?? 0} degrees`}
                  onChange={(val) =>
                    updateFaceOverride(die.id, selectedFaceId, { rotationDeg: val })
                  }
                />
              </div>

              <div className="variant-grid">
                <div className="field-row">
                  <label htmlFor="face-offx" className="field-label-line">
                    Offset X (mm)
                  </label>
                  <input
                    id="face-offx"
                    type="number"
                    className="num-input"
                    step={0.1}
                    min={-6}
                    max={6}
                    value={faceOverride?.offsetXMm ?? 0}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isNaN(v)) {
                        updateFaceOverride(die.id, selectedFaceId, { offsetXMm: v });
                      }
                    }}
                  />
                </div>
                <div className="field-row">
                  <label htmlFor="face-offy" className="field-label-line">
                    Offset Y (mm)
                  </label>
                  <input
                    id="face-offy"
                    type="number"
                    className="num-input"
                    step={0.1}
                    min={-6}
                    max={6}
                    value={faceOverride?.offsetYMm ?? 0}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isNaN(v)) {
                        updateFaceOverride(die.id, selectedFaceId, { offsetYMm: v });
                      }
                    }}
                  />
                </div>
              </div>

              <button
                type="button"
                className="btn"
                onClick={() => updateFaceOverride(die.id, selectedFaceId, null)}
              >
                Reset Face {selectedFace.label} Override
              </button>
            </>
          ) : (
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '12px' }}>
              Click or right-click any face in the 3D viewport (or use the top-left{' '}
              <strong>Faces</strong> bar) to swap text, upload a custom SVG logo, or adjust
              X/Y/rotation on a specific face.
            </p>
          )}
        </section>
      </div>
    </div>
  );
});
