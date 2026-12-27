import { useEffect, useMemo, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Download, ExternalLink, X } from 'lucide-react';
import { hasDieCustomOverrides } from '../engine/generator';
import { solveMoldLayout } from '../engine/mold/moldLayout';
import {
  getDieInstanceShortTag,
  getProjectDieOrder,
  normalizeSelectedDice,
} from '../engine/presets';
import { isDesktopRuntime, openExternalUrl } from '../platform/desktopBridge';
import { useDiceStore } from '../store/useDiceStore';

export function ExportModal() {
  const exportModalOpen = useDiceStore((s) => s.exportModalOpen);
  if (!exportModalOpen) return null;
  return <ExportModalDialog />;
}

function ExportModalDialog() {
  const project = useDiceStore((s) => s.project);
  const trayResults = useDiceStore((s) => s.trayResults);
  const activeResult = useDiceStore((s) => s.activeResult);
  const exportModalOpen = useDiceStore((s) => s.exportModalOpen);
  const exportScope = useDiceStore((s) => s.exportScope);
  const isExporting = useDiceStore((s) => s.isExporting);
  const exportProgress = useDiceStore((s) => s.exportProgress);
  const exportSummary = useDiceStore((s) => s.exportSummary);
  const exportError = useDiceStore((s) => s.exportError);
  const setExportModalOpen = useDiceStore((s) => s.setExportModalOpen);
  const setExportScope = useDiceStore((s) => s.setExportScope);
  const updateExportConfig = useDiceStore((s) => s.updateExportConfig);
  const updateMoldFrame = useDiceStore((s) => s.updateMoldFrame);
  const runBatchExport = useDiceStore((s) => s.runBatchExport);
  const cancelBatchExport = useDiceStore((s) => s.cancelBatchExport);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropDownRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (exportModalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!exportModalOpen && dialog.open) {
      dialog.close();
    }
  }, [exportModalOpen]);

  const dieOrder = getProjectDieOrder(project);
  const enabledDice = dieOrder.filter((id) => project.dice[id]?.enabled);
  const selectedDice = normalizeSelectedDice(project.selectedDice, project.activeDie, dieOrder);
  const targetDice = exportScope === 'selected' ? selectedDice : enabledDice;
  const targetCount = targetDice.length;
  const isMoldOnly = exportScope === 'mold_only';
  const hasPerDieOverrides = targetDice.some((id) => {
    const d = project.dice[id];
    return d ? hasDieCustomOverrides(d) : false;
  });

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

  const moldLayout = useMemo(
    () => (exportModalOpen && isMoldOnly ? solveMoldLayout(project, dieVolumeMap) : null),
    [exportModalOpen, isMoldOnly, project, dieVolumeMap],
  );

  const moldSelectedFormats = [
    project.exportConfig.exportStl ? '.STL' : null,
    project.exportConfig.export3mf ? '.3MF' : null,
    project.moldFrame.includeTapeGuideSvg ? '.SVG' : null,
  ].filter((v): v is string => Boolean(v));

  const hasAnyFormat = isMoldOnly
    ? moldSelectedFormats.length > 0
    : project.exportConfig.exportStl ||
      project.exportConfig.export3mf ||
      project.exportConfig.exportSpecSheet;

  const canStartExport = isMoldOnly ? hasAnyFormat : targetCount > 0 && hasAnyFormat;

  const moldExportCta = isDesktopRuntime()
    ? 'Export Mold Frame'
    : moldSelectedFormats.length === 1
      ? `Export & Download ${moldSelectedFormats[0]}`
      : 'Export & Download .ZIP';

  return (
    <dialog
      ref={dialogRef}
      className="studio-dialog"
      {...({ closedby: isExporting ? 'closerequest' : 'any' } as Record<string, string>)}
      aria-labelledby="export-modal-title"
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === dialogRef.current;
      }}
      onPointerUp={(e) => {
        if (!isExporting && backdropDownRef.current && e.target === dialogRef.current) {
          setExportModalOpen(false);
        }
        backdropDownRef.current = false;
      }}
      onClose={(e) => {
        e.currentTarget.returnValue = '';
        if (!exportModalOpen) return;
        if (isExporting) cancelBatchExport();
        setExportModalOpen(false);
      }}
      onCancel={(e) => {
        if (isExporting) {
          e.preventDefault();
          cancelBatchExport();
        }
      }}
    >
      <div className="dialog-header">
        <h2 id="export-modal-title">
          {isMoldOnly ? 'Export Push-Through Mold Frame' : 'Export Master Set & Matched Blanks'}
        </h2>
        <button
          type="button"
          className="btn"
          aria-label={isExporting ? 'Cancel export and close dialog' : 'Close export dialog'}
          onClick={() => {
            if (isExporting) cancelBatchExport();
            setExportModalOpen(false);
          }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body">
        <div className="field-row">
          <span className="control-label">Export Scope</span>
          <div className="theme-segment" role="group" aria-label="Batch export scope">
            <button
              type="button"
              className="btn btn-compact"
              aria-pressed={exportScope === 'enabled'}
              disabled={isExporting}
              onClick={() => setExportScope('enabled')}
            >
              Active Set ({enabledDice.length})
            </button>
            <button
              type="button"
              className="btn btn-compact"
              aria-pressed={exportScope === 'selected'}
              disabled={isExporting}
              onClick={() => setExportScope('selected')}
            >
              Selected Group ({selectedDice.length})
            </button>
            <button
              type="button"
              className="btn btn-compact"
              aria-pressed={exportScope === 'mold_only'}
              disabled={isExporting}
              onClick={() => setExportScope('mold_only')}
            >
              Mold Frame Only
            </button>
          </div>
        </div>

        {isMoldOnly ? (
          <>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              Exporting the empty, print-ready push-through mold housing for{' '}
              <strong>{project.setName}</strong> (keys &amp; lock-ring flat on{' '}
              <code>Z = 0</code>, support-free, exact <code>1.00×</code> mm scale).
            </p>

            {moldLayout && (
              <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)' }}>
                <li>
                  Housing:{' '}
                  {moldLayout.housingShape === 'rounded_rect'
                    ? `Rounded Rectangle (${moldLayout.outerWidthMm.toFixed(0)} × ${moldLayout.outerDepthMm.toFixed(0)} × ${moldLayout.totalHeightMm.toFixed(1)} mm)`
                    : moldLayout.housingShape === 'single_die_cup'
                      ? `Single-Die Mini-Mold Cup (Ø${moldLayout.outerDiameterMm.toFixed(0)} × ${moldLayout.totalHeightMm.toFixed(1)} mm)`
                      : `Round Cylinder (Ø${moldLayout.outerDiameterMm.toFixed(0)} × ${moldLayout.totalHeightMm.toFixed(1)} mm)`}{' '}
                  ·{' '}
                  {moldLayout.frameMaterial.wallProfile === 'straight'
                    ? `Wall ${moldLayout.wallThicknessMm.toFixed(1)} mm (Uniform)`
                    : `Wall ${moldLayout.frameMaterial.baseWallMm.toFixed(1)}→${moldLayout.frameMaterial.effectiveUpperWallMm.toFixed(1)} mm (${
                        moldLayout.frameMaterial.wallProfile === 'flanged_slim'
                          ? 'Flanged Slim'
                          : 'Smooth Taper'
                      })`}
                </li>
                <li>
                  Frame Print Est.:{' '}
                  <strong>
                    ~{moldLayout.frameMaterial.volumeCm3.toFixed(0)} cm³ (~
                    {moldLayout.frameMaterial.plaGrams.toFixed(0)} g PLA)
                  </strong>
                  {moldLayout.frameMaterial.savedPct >= 3
                    ? ` · −${Math.round(moldLayout.frameMaterial.savedPct)}% vs straight wall`
                    : ''}
                </li>
                <li>
                  Silicone Estimate: Base {moldLayout.silicone.baseMl.toFixed(0)} mL (
                  {moldLayout.silicone.baseG.toFixed(0)} g) + Cap{' '}
                  {moldLayout.silicone.capMl.toFixed(0)} mL (
                  {moldLayout.silicone.capG.toFixed(0)} g) ={' '}
                  <strong>
                    {moldLayout.silicone.totalMl.toFixed(0)} mL (
                    {moldLayout.silicone.totalG.toFixed(0)} g)
                  </strong>
                </li>
                {moldLayout.potCheck.enabled && (
                  <li>
                    Pressure Pot: Ø{moldLayout.potCheck.potDiameterMm.toFixed(0)} mm —{' '}
                    {moldLayout.potCheck.fits
                      ? `Fits OK (+${moldLayout.potCheck.marginMm.toFixed(1)} mm clearance)`
                      : `Exceeds pot by ${Math.abs(moldLayout.potCheck.marginMm).toFixed(1)} mm`}
                  </li>
                )}
              </ul>
            )}

            <div className="panel-section" style={{ gap: 6 }}>
              <span className="control-label">Files to Export</span>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={project.exportConfig.exportStl}
                  disabled={isExporting}
                  onChange={(e) => updateExportConfig({ exportStl: e.target.checked })}
                />
                <span>Binary .STL (empty print-ready mold frame)</span>
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={project.exportConfig.export3mf}
                  disabled={isExporting}
                  onChange={(e) => updateExportConfig({ export3mf: e.target.checked })}
                />
                <span>.3MF Archive (exact mm units)</span>
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={project.moldFrame.includeTapeGuideSvg}
                  disabled={isExporting}
                  onChange={(e) => updateMoldFrame({ includeTapeGuideSvg: e.target.checked })}
                />
                <span>1:1 Printable Tape Placement Guide (.svg)</span>
              </label>
            </div>
          </>
        ) : (
          <>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              Exporting <strong>{targetCount}</strong>{' '}
              {exportScope === 'selected' ? 'selected' : 'active'}{' '}
              {targetCount === 1 ? 'die' : 'dice'} (
              {targetDice
                .map((id) => {
                  const d = project.dice[id];
                  return d ? getDieInstanceShortTag(d, project) : id.toUpperCase();
                })
                .join(', ')}
              ) in set <strong>{project.setName}</strong>
              {project.blanks.includeBlanksOnExport
                ? ' with matched insert blanks in Masters/ and Blanks/ folders.'
                : ' (Masters only).'}
            </p>

            <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)' }}>
              <li>
                Formats:{' '}
                {[
                  project.exportConfig.exportStl ? 'Binary .STL' : null,
                  project.exportConfig.export3mf ? '.3MF' : null,
                  project.exportConfig.exportSpecSheet ? 'Caliper_Specs.md' : null,
                ]
                  .filter(Boolean)
                  .join(' + ') || 'None selected'}
              </li>
              <li>
                Engraving: {project.typography.engravingDepthMm.toFixed(2)} mm base depth ·{' '}
                {project.typography.draftAngleDeg}° anti-tear draft
                {hasPerDieOverrides ? ' (+ per-die overrides applied)' : ''}
              </li>
              <li>
                Blank Clearance: {project.blanks.clearanceMm.toFixed(2)} mm/side · Shrinkage: +
                {project.exportConfig.shrinkageCompensationPct.toFixed(2)}%
              </li>
              <li>
                Pre-Supports:{' '}
                {project.supports.enabled
                  ? 'Point-Down Edge Bumpers & Fins Included'
                  : 'Clean Unsupported Meshes'}
              </li>
              <li>
                Mold Frame:{' '}
                {project.moldFrame.includeInBatchExport
                  ? `Included in MoldFrame/ (${project.moldFrame.housingShape.replace(/_/g, ' ')}, 1.00× CAD mm${project.moldFrame.includeTapeGuideSvg ? ' + 1:1 Tape Guide .svg' : ''})`
                  : 'Not included (toggle below or choose Mold Frame Only above)'}
              </li>
            </ul>

            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={project.moldFrame.includeInBatchExport}
                disabled={isExporting}
                onChange={(e) => updateMoldFrame({ includeInBatchExport: e.target.checked })}
              />
              <span>
                Include Push-Through Mold Frame in <code>MoldFrame/</code> folder &amp; Silicone
                Recipe in <code>Caliper_Specs.md</code>
              </span>
            </label>
          </>
        )}

        {isExporting && exportProgress && (
          <div className="field-row">
            <div className="field-label-line">
              <span>{exportProgress.label}</span>
              <span className="field-value">
                {exportProgress.currentStep}/{exportProgress.totalSteps}
              </span>
            </div>
            <progress
              className="export-progress"
              max={exportProgress.totalSteps}
              value={exportProgress.currentStep}
            />
          </div>
        )}

        {exportError && (
          <div className="status-badge warn" role="alert">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{exportError}</span>
          </div>
        )}

        {exportSummary && (
          <div className="panel-section">
            <div className="status-badge ok">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>
                {exportSummary.fileCount} {exportSummary.fileCount === 1 ? 'file' : 'files'} ready:{' '}
                {exportSummary.destinationLabel}
              </span>
            </div>
            {exportSummary.downloadUrl && exportSummary.downloadFilename && (
              <a
                href={exportSummary.downloadUrl}
                download={exportSummary.downloadFilename}
                className="btn btn-compact"
                style={{ alignSelf: 'flex-start', textDecoration: 'none' }}
              >
                <Download size={13} aria-hidden="true" />
                Download {exportSummary.downloadFilename}
              </a>
            )}
            {exportSummary.breachedDice.length > 0 && (
              <div className="status-badge warn">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>
                  Warning: blank clearance breaches numbers on:{' '}
                  {exportSummary.breachedDice.join(', ')}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="dialog-footer">
        <button
          type="button"
          className="btn btn-link"
          onClick={() => void openExternalUrl('https://dicechaos.com/')}
        >
          Visit dicechaos.com
          <ExternalLink size={12} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="btn"
          onClick={() => {
            if (isExporting) {
              cancelBatchExport();
            } else {
              setExportModalOpen(false);
            }
          }}
        >
          {isExporting ? 'Cancel Export' : 'Close'}
        </button>

        <button
          type="button"
          className="btn btn-primary"
          autoFocus
          disabled={isExporting || !canStartExport}
          onClick={() => void runBatchExport()}
        >
          <Download size={14} aria-hidden="true" />
          {isExporting
            ? exportProgress?.label.startsWith('Packaging')
              ? 'Packaging ZIP…'
              : 'Generating Meshes…'
            : isMoldOnly
              ? moldExportCta
              : isDesktopRuntime()
                ? 'Start Batch Export'
                : 'Export & Download .ZIP'}
        </button>
      </div>
    </dialog>
  );
}
