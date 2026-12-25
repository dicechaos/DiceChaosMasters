import { memo } from 'react';
import { Layers } from 'lucide-react';
import { resolveDieTypography } from '../../engine/generator';
import { useDiceStore } from '../../store/useDiceStore';
import { StudioSlider } from '../StudioSlider';
import { summarizeNullable, type InspectorTabSharedProps } from './inspectorShared';

export const BlanksTab = memo(function BlanksTab({
  selectedSettings,
  selectedCount,
  isGroupMode,
  die,
  activeDieLabel,
  targetDice,
}: InspectorTabSharedProps) {
  const project = useDiceStore((s) => s.project);
  const updateBlanks = useDiceStore((s) => s.updateBlanks);
  const updateDiceSettings = useDiceStore((s) => s.updateDiceSettings);
  const setViewportMode = useDiceStore((s) => s.setViewportMode);

  const resolvedActiveTypo = resolveDieTypography(project.typography, die);
  const clearanceSummary = summarizeNullable(
    selectedSettings.map((d) => d.blankClearanceOverrideMm),
    (a, b) => (a === null && b === null) || (a !== null && b !== null && Math.abs(a - b) < 0.005),
  );

  return (
    <div role="tabpanel" aria-labelledby="inspector-tab-blanks">
      <div className="inspector-body">
        <section className="panel-section">
          <h2 className="section-heading">Matched Insert Blanks</h2>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={project.blanks.includeBlanksOnExport}
              onChange={(e) => updateBlanks({ includeBlanksOnExport: e.target.checked })}
            />
            <span>Include matched blank STLs/3MFs on export</span>
          </label>

          <div className="formula-card">
            <p className="formula-desc">
              Exact per-plane normal inset keeps shell thickness uniform on asymmetric dice (Coins,
              Prisms, Crystal &amp; Arch D4s):
            </p>
            <code className="formula-eq">
              Blank = Master − 2 × ({resolvedActiveTypo.engravingDepthMm.toFixed(2)} +{' '}
              {(die.blankClearanceOverrideMm ?? project.blanks.clearanceMm).toFixed(2)}) mm
            </code>
          </div>

          <div className="field-row">
            <label htmlFor="blank-clearance-range" className="field-label-line">
              <span>Global Resin Clearance (Per Side)</span>
              <span className="field-value">{project.blanks.clearanceMm.toFixed(2)} mm</span>
            </label>
            <StudioSlider
              id="blank-clearance-range"
              min={0}
              max={0.4}
              step={0.01}
              numberMin={-0.5}
              numberMax={0.6}
              value={project.blanks.clearanceMm}
              numberAriaLabel="Global blank clearance in mm"
              ariaValueText={`${project.blanks.clearanceMm.toFixed(2)} mm`}
              onChange={(val) => updateBlanks({ clearanceMm: val })}
              onNumberChange={(raw) => {
                if (raw.trim() === '') return;
                const parsed = Number(raw);
                if (Number.isNaN(parsed)) return;
                updateBlanks({
                  clearanceMm: Math.max(-0.5, Math.min(0.6, parsed)),
                });
              }}
            />
          </div>

          <div className="field-row">
            <label htmlFor="die-blank-override" className="field-label-line">
              <span>
                {isGroupMode
                  ? `Group Clearance Override (${selectedCount} dice)`
                  : `${activeDieLabel} Clearance Override`}
              </span>
              {clearanceSummary.mixed ? (
                <span className="mixed-badge">Mixed</span>
              ) : (
                <span className="field-value">
                  {clearanceSummary.value === null
                    ? 'Auto'
                    : `${clearanceSummary.value.toFixed(2)} mm`}
                </span>
              )}
            </label>
            <div className="variant-grid">
              <input
                id="die-blank-override"
                type="number"
                className="num-input"
                placeholder={clearanceSummary.mixed ? 'Mixed' : 'Auto'}
                step={0.01}
                min={-0.2}
                max={0.8}
                value={clearanceSummary.mixed ? '' : (clearanceSummary.value ?? '')}
                onChange={(e) =>
                  updateDiceSettings(targetDice, {
                    blankClearanceOverrideMm: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
              />
              <button
                type="button"
                className="btn"
                onClick={() => updateDiceSettings(targetDice, { blankClearanceOverrideMm: null })}
              >
                Use Global
              </button>
            </div>
          </div>

          <div className="field-row">
            <label htmlFor="blank-bevel-range" className="field-label-line">
              <span>Blank Bubble-Relief Edge Bevel</span>
              <span className="field-value">{project.blanks.bubbleBevelMm.toFixed(2)} mm</span>
            </label>
            <StudioSlider
              id="blank-bevel-range"
              min={0}
              max={0.5}
              step={0.05}
              value={project.blanks.bubbleBevelMm}
              numberAriaLabel="Blank bubble-relief edge bevel in mm"
              ariaValueText={`${project.blanks.bubbleBevelMm.toFixed(2)} mm`}
              onChange={(val) => updateBlanks({ bubbleBevelMm: val })}
            />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setViewportMode('xray')}
          >
            <Layers size={14} aria-hidden="true" />
            Inspect X-Ray Shell &amp; Blank Fit
          </button>
        </section>
      </div>
    </div>
  );
});
