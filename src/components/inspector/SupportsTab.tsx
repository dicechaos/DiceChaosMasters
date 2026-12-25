import { memo } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { useDiceStore } from '../../store/useDiceStore';
import { StudioSlider } from '../StudioSlider';

export const SupportsTab = memo(function SupportsTab() {
  const supports = useDiceStore((s) => s.project.supports);
  const exportConfig = useDiceStore((s) => s.project.exportConfig);
  const updateSupports = useDiceStore((s) => s.updateSupports);
  const updateExportConfig = useDiceStore((s) => s.updateExportConfig);
  const setViewportMode = useDiceStore((s) => s.setViewportMode);
  const setExportModalOpen = useDiceStore((s) => s.setExportModalOpen);

  return (
    <div role="tabpanel" aria-labelledby="inspector-tab-export">
      <div className="inspector-body">
        <section className="panel-section">
          <h2 className="section-heading">Point-Down Fin &amp; Edge Bumpers</h2>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={supports.enabled}
              onChange={(e) => updateSupports({ enabled: e.target.checked })}
            />
            <span>Bake edge bumpers &amp; fin supports into exported STLs</span>
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={supports.pointDown}
              onChange={(e) => updateSupports({ pointDown: e.target.checked })}
            />
            <span>Auto-orient lowest vertex point-down</span>
          </label>

          <div className="field-row">
            <label htmlFor="bumper-width-range" className="field-label-line">
              <span>Bumper Contact Width</span>
              <span className="field-value">{supports.bumperContactWidthMm.toFixed(2)} mm</span>
            </label>
            <StudioSlider
              id="bumper-width-range"
              min={0.14}
              max={0.5}
              step={0.02}
              value={supports.bumperContactWidthMm}
              numberAriaLabel="Bumper contact width in mm"
              ariaValueText={`${supports.bumperContactWidthMm.toFixed(2)} mm`}
              onChange={(val) => updateSupports({ bumperContactWidthMm: val })}
            />
          </div>

          <div className="field-row">
            <label htmlFor="raft-lift-range" className="field-label-line">
              <span>Build-Plate Lift Height</span>
              <span className="field-value">{supports.liftHeightMm.toFixed(1)} mm</span>
            </label>
            <StudioSlider
              id="raft-lift-range"
              min={2.0}
              max={8.0}
              step={0.5}
              value={supports.liftHeightMm}
              numberAriaLabel="Build-plate lift height in mm"
              ariaValueText={`${supports.liftHeightMm.toFixed(1)} mm`}
              onChange={(val) => updateSupports({ liftHeightMm: val })}
            />
          </div>

          <button type="button" className="btn" onClick={() => setViewportMode('supports')}>
            <ShieldCheck size={14} aria-hidden="true" />
            Preview Print Supports in 3D
          </button>
        </section>

        <section className="panel-section">
          <h2 className="section-heading">Export Formats &amp; Shrinkage</h2>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={exportConfig.exportStl}
              onChange={(e) => updateExportConfig({ exportStl: e.target.checked })}
            />
            <span>Binary .STL (Universal Slicers: Lychee / Chitubox)</span>
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={exportConfig.export3mf}
              onChange={(e) => updateExportConfig({ export3mf: e.target.checked })}
            />
            <span>.3MF Archive (Exact mm units &amp; metadata)</span>
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={exportConfig.exportSpecSheet}
              onChange={(e) => updateExportConfig({ exportSpecSheet: e.target.checked })}
            />
            <span>Caliper_Specs.md (Master &amp; Blank Target Table)</span>
          </label>

          <div className="field-row">
            <label htmlFor="shrinkage-range" className="field-label-line">
              <span>Resin Shrinkage Compensation</span>
              <span className="field-value">+{exportConfig.shrinkageCompensationPct.toFixed(2)}%</span>
            </label>
            <StudioSlider
              id="shrinkage-range"
              min={0}
              max={3.0}
              step={0.1}
              value={exportConfig.shrinkageCompensationPct}
              numberAriaLabel="Resin shrinkage compensation percentage"
              ariaValueText={`plus ${exportConfig.shrinkageCompensationPct.toFixed(2)} percent`}
              onChange={(val) => updateExportConfig({ shrinkageCompensationPct: val })}
            />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setExportModalOpen(true)}
          >
            <Download size={14} aria-hidden="true" />
            Export Complete Set…
          </button>
        </section>
      </div>
    </div>
  );
});
