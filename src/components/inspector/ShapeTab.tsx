import { memo, useEffect, useRef, useState } from 'react';
import { Copy, Sparkles, Trash2 } from 'lucide-react';
import { hasDieSecondaryDimension } from '../../engine/polyhedra/definitions';
import {
  SET_PRESETS,
  SET_TEMPLATE_LIST,
  getDieInstanceShortTag,
} from '../../engine/presets';
import { useDiceStore } from '../../store/useDiceStore';
import { StudioSlider } from '../StudioSlider';
import {
  D4_VARIANT_CARDS,
  PRESET_TILE_COPY,
  summarizeNullable,
  summarizeNumber,
  type InspectorTabSharedProps,
} from './inspectorShared';
import type {
  D10Variant,
  D12Variant,
  D2Variant,
  D3Variant,
  D6Variant,
  D8Variant,
  DieSettings,
  OddDieVariant,
  SetPresetId,
  SetTemplateId,
} from '../../types/dice';

export const ShapeTab = memo(function ShapeTab({
  dieOrder,
  selectedDice,
  selectedSettings,
  selectedCount,
  isGroupMode,
  die,
  activeDieLabel,
  targetDice,
}: InspectorTabSharedProps) {
  const project = useDiceStore((s) => s.project);
  const applyPreset = useDiceStore((s) => s.applyPreset);
  const applySetTemplate = useDiceStore((s) => s.applySetTemplate);
  const duplicateDieInstance = useDiceStore((s) => s.duplicateDieInstance);
  const requestRemoveDice = useDiceStore((s) => s.requestRemoveDice);
  const inspectorFocusRequest = useDiceStore((s) => s.inspectorFocusRequest);
  const clearInspectorFocusRequest = useDiceStore((s) => s.clearInspectorFocusRequest);
  const updateDieSettings = useDiceStore((s) => s.updateDieSettings);
  const updateDiceSettings = useDiceStore((s) => s.updateDiceSettings);
  const batchPatchDice = useDiceStore((s) => s.batchPatchDice);
  const setD4Variant = useDiceStore((s) => s.setD4Variant);

  const relBaseRef = useRef<Partial<
    Record<string, { sizeMm: number; secondarySizeMm: number }>
  > | null>(null);
  const [groupSizingMode, setGroupSizingMode] = useState<'relative' | 'uniform'>('relative');
  const [relPct, setRelPct] = useState<number>(100);
  const [selectedTemplateId, setSelectedTemplateId] = useState<SetTemplateId>('coin_twin_10');

  const selectedKey = selectedDice.join(',');
  useEffect(() => {
    relBaseRef.current = null;
    setRelPct(100);
  }, [selectedKey]);

  useEffect(() => {
    if (inspectorFocusRequest?.target !== 'die-label') return;
    clearInspectorFocusRequest();
    requestAnimationFrame(() => {
      const el = document.getElementById('die-instance-label-input') as HTMLInputElement | null;
      el?.focus();
      el?.select();
    });
  }, [inspectorFocusRequest, clearInspectorFocusRequest]);

  const sizeSummary = summarizeNumber(selectedSettings.map((d) => d.sizeMm), 0.05);
  const chamferSummary = summarizeNumber(selectedSettings.map((d) => d.edgeChamferMm), 0.005);
  const secDice = selectedDice.filter((id) => {
    const d = project.dice[id];
    return d ? hasDieSecondaryDimension(d) : false;
  });
  const secSummary =
    secDice.length > 0
      ? summarizeNumber(
          secDice.map((id) => project.dice[id].secondarySizeMm),
          0.05,
        )
      : null;

  const startRelativeBaseline = () => {
    if (relBaseRef.current) return;
    const snap: Partial<Record<string, { sizeMm: number; secondarySizeMm: number }>> = {};
    for (const id of selectedDice) {
      const cur = project.dice[id];
      if (!cur) continue;
      snap[id] = {
        sizeMm: cur.sizeMm,
        secondarySizeMm: cur.secondarySizeMm,
      };
    }
    relBaseRef.current = snap;
  };

  const applyRelativeFactor = (pct: number) => {
    startRelativeBaseline();
    const baseMap = relBaseRef.current!;
    const factor = pct / 100;
    const patches: Partial<Record<string, Partial<DieSettings>>> = {};
    for (const id of selectedDice) {
      const base = baseMap[id];
      const cur = project.dice[id];
      if (!base || !cur) continue;
      const nextSize = Math.max(8, Math.min(45, Math.round(base.sizeMm * factor * 2) / 2));
      const p: Partial<DieSettings> = { sizeMm: nextSize };
      if (hasDieSecondaryDimension(cur)) {
        const minSec = cur.kind === 'd2' ? 2.0 : 14;
        const maxSec = cur.kind === 'd2' ? 8.0 : 50;
        const nextSec = Math.max(
          minSec,
          Math.min(maxSec, Math.round(base.secondarySizeMm * factor * 5) / 5),
        );
        p.secondarySizeMm = nextSec;
      }
      patches[id] = p;
    }
    setRelPct(pct);
    batchPatchDice(patches, `dice-group:rel-size:${selectedDice.join('+')}`);
  };

  const commitRelativeBaseline = () => {
    if (!relBaseRef.current) return;
    relBaseRef.current = null;
    setRelPct(100);
  };

  const nudgeGroupSizeMm = (deltaMm: number) => {
    const patches: Partial<Record<string, Partial<DieSettings>>> = {};
    for (const id of selectedDice) {
      const cur = project.dice[id];
      if (!cur) continue;
      const nextSize = Math.max(8, Math.min(45, Math.round((cur.sizeMm + deltaMm) * 2) / 2));
      patches[id] = { sizeMm: nextSize };
    }
    batchPatchDice(patches, null);
  };

  const scaleGroupPercentQuick = (pct: number) => {
    const factor = pct / 100;
    const patches: Partial<Record<string, Partial<DieSettings>>> = {};
    for (const id of selectedDice) {
      const cur = project.dice[id];
      if (!cur) continue;
      const nextSize = Math.max(8, Math.min(45, Math.round(cur.sizeMm * factor * 2) / 2));
      const p: Partial<DieSettings> = { sizeMm: nextSize };
      if (hasDieSecondaryDimension(cur)) {
        const minSec = cur.kind === 'd2' ? 2.0 : 14;
        const maxSec = cur.kind === 'd2' ? 8.0 : 50;
        p.secondarySizeMm = Math.max(
          minSec,
          Math.min(maxSec, Math.round(cur.secondarySizeMm * factor * 5) / 5),
        );
      }
      patches[id] = p;
    }
    batchPatchDice(patches, null);
  };

  const hasSecondaryDim = hasDieSecondaryDimension(die);

  const primaryDimLabel =
    die.kind === 'd2'
      ? die.d2Variant === 'round'
        ? 'Coin Diameter'
        : 'Coin Width'
      : (die.kind === 'd4' &&
            (die.d4Variant === 'crystal' ||
              die.d4Variant === 'arch' ||
              die.d4Variant === 'pendulum')) ||
          ((die.kind === 'd5' || die.kind === 'd7' || die.kind === 'd9') &&
            die.oddVariant !== 'trapezohedron') ||
          (die.kind === 'd6' && die.d6Variant === 'crystal') ||
          (die.kind === 'd8' && (die.d8Variant === 'crystal' || die.d8Variant === 'shard')) ||
          ((die.kind === 'd10' || die.kind === 'd00') && die.d10Variant === 'crystal') ||
          (die.kind === 'd12' && die.d12Variant === 'crystal')
        ? 'Body Width (F2F)'
        : 'Face-to-Face Size';

  const allSecD2 = secDice.length > 0 && secDice.every((id) => project.dice[id]?.kind === 'd2');
  const allSecPrism =
    secDice.length > 0 &&
    secDice.every((id) => {
      const d = project.dice[id];
      return (
        d &&
        (d.kind === 'd3' ||
          ((d.kind === 'd5' || d.kind === 'd7' || d.kind === 'd9') && d.oddVariant === 'prism'))
      );
    });
  const someSecD2 = secDice.some((id) => project.dice[id]?.kind === 'd2');
  const secondaryDimLabel = allSecD2
    ? 'Coin Thickness'
    : allSecPrism
      ? 'Prism Height'
      : someSecD2
        ? 'Thickness / Length'
        : 'Tip-to-Tip Length';

  const d2Ids = targetDice.filter((id) => project.dice[id]?.kind === 'd2');
  const d4Ids = targetDice.filter((id) => project.dice[id]?.kind === 'd4');
  const d3Ids = targetDice.filter((id) => project.dice[id]?.kind === 'd3');
  const oddIds = targetDice.filter((id) => {
    const k = project.dice[id]?.kind;
    return k === 'd5' || k === 'd7' || k === 'd9';
  });
  const d6Ids = targetDice.filter((id) => project.dice[id]?.kind === 'd6');
  const d8Ids = targetDice.filter((id) => project.dice[id]?.kind === 'd8');
  const d10ShapeIds = targetDice.filter((id) => {
    const k = project.dice[id]?.kind;
    return k === 'd10' || k === 'd00';
  });
  const d12Ids = targetDice.filter((id) => project.dice[id]?.kind === 'd12');
  const d10Ids = targetDice.filter((id) => project.dice[id]?.kind === 'd10');
  const d00Ids = targetDice.filter((id) => project.dice[id]?.kind === 'd00');
  const d20Ids = targetDice.filter((id) => project.dice[id]?.kind === 'd20');

  const d2Summary = summarizeNullable(d2Ids.map((id) => project.dice[id]?.d2Variant ?? null));
  const d4Summary = summarizeNullable(d4Ids.map((id) => project.dice[id]?.d4Variant ?? null));
  const d3Summary = summarizeNullable(d3Ids.map((id) => project.dice[id]?.d3Variant ?? null));
  const oddSummary = summarizeNullable(oddIds.map((id) => project.dice[id]?.oddVariant ?? null));
  const d6Summary = summarizeNullable(d6Ids.map((id) => project.dice[id]?.d6Variant ?? null));
  const d8Summary = summarizeNullable(d8Ids.map((id) => project.dice[id]?.d8Variant ?? null));
  const d10ShapeSummary = summarizeNullable(
    d10ShapeIds.map((id) => project.dice[id]?.d10Variant ?? null),
  );
  const d12Summary = summarizeNullable(d12Ids.map((id) => project.dice[id]?.d12Variant ?? null));
  const d10Summary = summarizeNullable(d10Ids.map((id) => project.dice[id]?.d10Numbering ?? null));
  const d00Summary = summarizeNullable(
    d00Ids.map((id) => project.dice[id]?.d00Orientation ?? null),
  );
  const d20Summary = summarizeNullable(d20Ids.map((id) => project.dice[id]?.d20Numbering ?? null));

  const applyElongatedVariantPatch = (
    ids: string[],
    patch: Partial<DieSettings>,
    needsElongation: boolean,
    historySuffix: string,
  ) => {
    const patches: Partial<Record<string, Partial<DieSettings>>> = {};
    for (const id of ids) {
      const cur = project.dice[id];
      if (!cur) continue;
      const itemPatch: Partial<DieSettings> = { ...patch };
      if (needsElongation && cur.secondarySizeMm <= cur.sizeMm * 1.08) {
        itemPatch.secondarySizeMm = Math.round(cur.sizeMm * 1.5 * 2) / 2;
      }
      patches[id] = itemPatch;
    }
    batchPatchDice(patches, `dice:${ids.join('+')}:${historySuffix}`);
  };

  return (
    <div role="tabpanel" aria-labelledby="inspector-tab-shape">
      <div className="inspector-body">
        <section className="panel-section">
          <h2 className="section-heading">Global Set Scale</h2>
          <div className="preset-grid" role="group" aria-label="Set Sizing Presets">
            {(Object.keys(SET_PRESETS) as SetPresetId[]).map((pid) => {
              const copy = PRESET_TILE_COPY[pid];
              return (
                <button
                  key={pid}
                  type="button"
                  className="choice-tile preset-tile"
                  aria-pressed={project.presetId === pid}
                  onClick={() => applyPreset(pid)}
                >
                  <span className="choice-tile-title">{copy.title}</span>
                  <span className="choice-tile-desc">{copy.sub}</span>
                </button>
              );
            })}
          </div>
        </section>

        <details className="panel-section panel-accordion">
          <summary className="accordion-summary">
            <span className="accordion-title">Quick Game Set Templates</span>
            <span className="field-value">{dieOrder.length} dice</span>
          </summary>
          <div className="accordion-body">
            <div className="control-pair" style={{ gridTemplateColumns: '1fr auto' }}>
              <select
                id="quick-set-template-select"
                name="quick-set-template"
                aria-label="Quick game set template"
                className="select-input"
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value as SetTemplateId)}
              >
                {SET_TEMPLATE_LIST.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label} ({tpl.shortLabel})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-compact"
                onClick={() => applySetTemplate(selectedTemplateId)}
              >
                Apply Set
              </button>
            </div>
            <p className="field-hint">
              {SET_TEMPLATE_LIST.find((t) => t.id === selectedTemplateId)?.description}
            </p>
          </div>
        </details>

        <section className="panel-section">
          <h2 className="section-heading">
            <span>
              {isGroupMode
                ? `Group Geometry (${selectedCount} dice)`
                : `${activeDieLabel} Geometry`}
            </span>
            {sizeSummary.mixed ? (
              <span className="mixed-badge">
                Mixed {sizeSummary.min.toFixed(1)}–{sizeSummary.max.toFixed(1)} mm
              </span>
            ) : (
              <span className="section-metric-amber">{sizeSummary.value.toFixed(1)} mm</span>
            )}
          </h2>

          {!isGroupMode && (
            <div className="field-row">
              <label htmlFor="die-instance-label-input" className="field-label-line">
                <span>Die Instance Label</span>
                <span className="field-value">{die.id}</span>
              </label>
              <input
                id="die-instance-label-input"
                type="text"
                className="text-input"
                placeholder="e.g. Logo, Numbers, Hope, Fear…"
                value={die.customLabel ?? ''}
                onChange={(e) => updateDieSettings(die.id, { customLabel: e.target.value })}
              />
              <div className="die-action-row">
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => duplicateDieInstance(die.id)}
                  title="Duplicate active die (Ctrl+D)"
                >
                  <Copy size={12} aria-hidden="true" />
                  Duplicate
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => duplicateDieInstance(die.id, { asLogoNumbersPair: true })}
                  title="Create twin Logo + Numbers Only pair"
                >
                  <Sparkles size={12} aria-hidden="true" />
                  Logo + Pair
                </button>
                <button
                  type="button"
                  className="btn btn-compact btn-subtle-danger"
                  disabled={dieOrder.length <= 1}
                  onClick={() => requestRemoveDice([die.id])}
                  title="Remove this die from set (Delete)"
                  aria-label={`Remove ${activeDieLabel}`}
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {d2Ids.length > 0 && (
            <div className="field-row">
              <span className="field-label-line">
                <span>D2 Coin Silhouette (6 Styles)</span>
                {d2Summary.mixed && <span className="mixed-badge">Mixed</span>}
              </span>
              <div className="variant-grid">
                {(
                  [
                    { id: 'round', title: 'Round Coin', desc: 'Classic 360° circle' },
                    { id: 'oval', title: 'Oval Coin', desc: '1.28:1 elliptical medallion' },
                    { id: 'rounded_square', title: 'Rounded Square', desc: 'Cushion squircle coin' },
                    { id: 'hexagon', title: 'Hex Medallion', desc: '6-sided flat guild token' },
                    { id: 'octagon', title: 'Octagon Coin', desc: '8-sided beveled token' },
                    { id: 'shield', title: 'Shield Crest', desc: 'Gothic heater shield' },
                  ] as Array<{ id: D2Variant; title: string; desc: string }>
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="choice-tile"
                    aria-pressed={!d2Summary.mixed && d2Summary.value === v.id}
                    onClick={() => updateDiceSettings(d2Ids, { d2Variant: v.id }, 'd2Variant')}
                  >
                    <span className="choice-tile-title">{v.title}</span>
                    <span className="choice-tile-desc">{v.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {d4Ids.length > 0 && (
            <div className="field-row">
              <span className="field-label-line">
                <span>D4 Shape Variant (6 Styles)</span>
                {d4Summary.mixed && <span className="mixed-badge">Mixed</span>}
              </span>
              <div className="variant-grid">
                {D4_VARIANT_CARDS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="choice-tile"
                    aria-pressed={!d4Summary.mixed && d4Summary.value === v.id}
                    onClick={() => setD4Variant(v.id)}
                  >
                    <span className="choice-tile-title">{v.title}</span>
                    <span className="choice-tile-desc">{v.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {d3Ids.length > 0 && (
            <div className="field-row">
              <span className="field-label-line">
                <span>D3 Shape Style</span>
                {d3Summary.mixed && <span className="mixed-badge">Mixed</span>}
              </span>
              <div className="variant-grid">
                {(
                  [
                    { id: 'truncated_barrel', title: 'Truncated Barrel', desc: 'Flat top-read facets' },
                    { id: 'rounded_prism', title: 'Rounded Prism', desc: 'Arched 3-face body' },
                  ] as Array<{ id: D3Variant; title: string; desc: string }>
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="choice-tile"
                    aria-pressed={!d3Summary.mixed && d3Summary.value === v.id}
                    onClick={() => updateDiceSettings(d3Ids, { d3Variant: v.id }, 'd3Variant')}
                  >
                    <span className="choice-tile-title">{v.title}</span>
                    <span className="choice-tile-desc">{v.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {oddIds.length > 0 && (
            <div className="field-row">
              <span className="field-label-line">
                <span>Odd-Sided Shape Style</span>
                {oddSummary.mixed && <span className="mixed-badge">Mixed</span>}
              </span>
              <div className="variant-grid">
                {(
                  [
                    { id: 'trapezohedron', title: 'Trapezohedron (2×)', desc: 'Isohedral 2N-kite polyhedron' },
                    { id: 'crystal', title: 'Crystal Barrel (2×)', desc: 'Pointed 2N-facet crystal' },
                    { id: 'prism', title: 'Zocchi Prism (1×)', desc: 'Single-numbered N-face prism' },
                  ] as Array<{ id: OddDieVariant; title: string; desc: string }>
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="choice-tile"
                    aria-pressed={!oddSummary.mixed && oddSummary.value === v.id}
                    onClick={() =>
                      applyElongatedVariantPatch(
                        oddIds,
                        { oddVariant: v.id },
                        v.id === 'crystal' || v.id === 'prism',
                        'oddVariant',
                      )
                    }
                  >
                    <span className="choice-tile-title">{v.title}</span>
                    <span className="choice-tile-desc">{v.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {d6Ids.length > 0 && (
            <div className="field-row">
              <span className="field-label-line">
                <span>D6 Shape Style</span>
                {d6Summary.mixed && <span className="mixed-badge">Mixed</span>}
              </span>
              <div className="variant-grid">
                {(
                  [
                    { id: 'cube', title: 'Standard Cube', desc: 'Classic 6-face cube' },
                    { id: 'rhombic', title: 'Rhombic Diamond', desc: '63° skewed diamond cube' },
                    { id: 'truncated', title: 'Truncated Cube', desc: 'Corner-chamfered cube' },
                    { id: 'crystal', title: 'Crystal Barrel', desc: '6-sided pointed crystal' },
                  ] as Array<{ id: D6Variant; title: string; desc: string }>
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="choice-tile"
                    aria-pressed={!d6Summary.mixed && d6Summary.value === v.id}
                    onClick={() =>
                      applyElongatedVariantPatch(
                        d6Ids,
                        { d6Variant: v.id },
                        v.id === 'crystal',
                        'd6Variant',
                      )
                    }
                  >
                    <span className="choice-tile-title">{v.title}</span>
                    <span className="choice-tile-desc">{v.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {d8Ids.length > 0 && (
            <div className="field-row">
              <span className="field-label-line">
                <span>D8 Shape Style</span>
                {d8Summary.mixed && <span className="mixed-badge">Mixed</span>}
              </span>
              <div className="variant-grid">
                {(
                  [
                    { id: 'octahedron', title: 'Standard Octahedron', desc: 'Regular 8-triangle solid' },
                    { id: 'shard', title: 'Gem Shard', desc: 'Elongated diamond bipyramid' },
                    { id: 'crystal', title: 'Crystal Barrel', desc: '8-sided pointed crystal' },
                  ] as Array<{ id: D8Variant; title: string; desc: string }>
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="choice-tile"
                    aria-pressed={!d8Summary.mixed && d8Summary.value === v.id}
                    onClick={() =>
                      applyElongatedVariantPatch(
                        d8Ids,
                        { d8Variant: v.id },
                        v.id === 'crystal' || v.id === 'shard',
                        'd8Variant',
                      )
                    }
                  >
                    <span className="choice-tile-title">{v.title}</span>
                    <span className="choice-tile-desc">{v.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {d10ShapeIds.length > 0 && (
            <div className="field-row">
              <span className="field-label-line">
                <span>D10 / D00 Shape Style</span>
                {d10ShapeSummary.mixed && <span className="mixed-badge">Mixed</span>}
              </span>
              <div className="variant-grid">
                {(
                  [
                    { id: 'trapezohedron', title: 'Standard Kite', desc: 'Pentagonal trapezohedron' },
                    { id: 'crystal', title: 'Crystal Barrel', desc: '10-sided pointed crystal' },
                  ] as Array<{ id: D10Variant; title: string; desc: string }>
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="choice-tile"
                    aria-pressed={!d10ShapeSummary.mixed && d10ShapeSummary.value === v.id}
                    onClick={() =>
                      applyElongatedVariantPatch(
                        d10ShapeIds,
                        { d10Variant: v.id },
                        v.id === 'crystal',
                        'd10Variant',
                      )
                    }
                  >
                    <span className="choice-tile-title">{v.title}</span>
                    <span className="choice-tile-desc">{v.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {d12Ids.length > 0 && (
            <div className="field-row">
              <span className="field-label-line">
                <span>D12 Shape Style</span>
                {d12Summary.mixed && <span className="mixed-badge">Mixed</span>}
              </span>
              <div className="variant-grid">
                {(
                  [
                    { id: 'pentagonal', title: 'Pentagonal D12', desc: 'Regular dodecahedron' },
                    { id: 'rhombic', title: 'Rhombic D12', desc: 'Catalan diamond dodecahedron' },
                    { id: 'crystal', title: 'Crystal Barrel', desc: '12-sided pointed crystal' },
                  ] as Array<{ id: D12Variant; title: string; desc: string }>
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="choice-tile"
                    aria-pressed={!d12Summary.mixed && d12Summary.value === v.id}
                    onClick={() =>
                      applyElongatedVariantPatch(
                        d12Ids,
                        { d12Variant: v.id },
                        v.id === 'crystal',
                        'd12Variant',
                      )
                    }
                  >
                    <span className="choice-tile-title">{v.title}</span>
                    <span className="choice-tile-desc">{v.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {d10Ids.length > 0 && (
            <div className="field-row">
              <label htmlFor="d10-numbering-select" className="field-label-line">
                <span>D10 Numbering Range</span>
                {d10Summary.mixed && <span className="mixed-badge">Mixed</span>}
              </label>
              <select
                id="d10-numbering-select"
                name="d10-numbering"
                className="select-input"
                value={d10Summary.mixed ? '__mixed__' : (d10Summary.value ?? '0_9')}
                onChange={(e) => {
                  if (e.target.value === '__mixed__') return;
                  updateDiceSettings(
                    d10Ids,
                    { d10Numbering: e.target.value as '0_9' | '1_10' },
                    'd10Numbering',
                  );
                }}
              >
                {d10Summary.mixed && (
                  <option value="__mixed__" disabled>
                    Mixed numbering ranges…
                  </option>
                )}
                <option value="0_9">Standard RPG (0 – 9)</option>
                <option value="1_10">Sequential (1 – 10)</option>
              </select>
            </div>
          )}

          {d00Ids.length > 0 && (
            <div className="field-row">
              <label htmlFor="d00-orient-select" className="field-label-line">
                <span>Percentile Orientation</span>
                {d00Summary.mixed && <span className="mixed-badge">Mixed</span>}
              </label>
              <select
                id="d00-orient-select"
                name="d00-orientation"
                className="select-input"
                value={d00Summary.mixed ? '__mixed__' : (d00Summary.value ?? 'horizontal')}
                onChange={(e) => {
                  if (e.target.value === '__mixed__') return;
                  updateDiceSettings(
                    d00Ids,
                    { d00Orientation: e.target.value as 'horizontal' | 'vertical' },
                    'd00Orientation',
                  );
                }}
              >
                {d00Summary.mixed && (
                  <option value="__mixed__" disabled>
                    Mixed orientations…
                  </option>
                )}
                <option value="horizontal">Horizontal (Across Wide Kite)</option>
                <option value="vertical">Vertical (Along Kite Axis)</option>
              </select>
            </div>
          )}

          {d20Ids.length > 0 && (
            <div className="field-row">
              <label htmlFor="d20-layout-select" className="field-label-line">
                <span>D20 Face Layout</span>
                {d20Summary.mixed && <span className="mixed-badge">Mixed</span>}
              </label>
              <select
                id="d20-layout-select"
                name="d20-layout"
                className="select-input"
                value={d20Summary.mixed ? '__mixed__' : (d20Summary.value ?? 'balanced')}
                onChange={(e) => {
                  if (e.target.value === '__mixed__') return;
                  updateDiceSettings(
                    d20Ids,
                    { d20Numbering: e.target.value as 'balanced' | 'spindown' },
                    'd20Numbering',
                  );
                }}
              >
                {d20Summary.mixed && (
                  <option value="__mixed__" disabled>
                    Mixed face layouts…
                  </option>
                )}
                <option value="balanced">Balanced RPG (Opposite Sum = 21)</option>
                <option value="spindown">Spindown Counter (Sequential Path)</option>
              </select>
            </div>
          )}

          {isGroupMode && (
            <div className="field-row">
              <div className="field-label-line">
                <span>Group Sizing Mode</span>
              </div>
              <div className="theme-segment" role="group" aria-label="Group sizing mode">
                <button
                  type="button"
                  className="btn btn-compact"
                  aria-pressed={groupSizingMode === 'relative'}
                  onClick={() => setGroupSizingMode('relative')}
                >
                  Relative Scale (%)
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  aria-pressed={groupSizingMode === 'uniform'}
                  onClick={() => setGroupSizingMode('uniform')}
                >
                  Exact Uniform (mm)
                </button>
              </div>
            </div>
          )}

          {isGroupMode && groupSizingMode === 'relative' ? (
            <div className="field-row">
              <label htmlFor="group-rel-scale-range" className="field-label-line">
                <span>Proportional Scale</span>
                <span className="field-value">
                  {relPct}% ·{' '}
                  {sizeSummary.mixed
                    ? `${sizeSummary.min.toFixed(1)}–${sizeSummary.max.toFixed(1)} mm`
                    : `${sizeSummary.value.toFixed(1)} mm`}
                </span>
              </label>
              <StudioSlider
                id="group-rel-scale-range"
                min={50}
                max={150}
                step={1}
                value={relPct}
                numberAriaLabel="Relative group scale percentage"
                ariaValueText={`${relPct}%`}
                onPointerDown={startRelativeBaseline}
                onChange={applyRelativeFactor}
                onPointerUp={commitRelativeBaseline}
                onPointerCancel={commitRelativeBaseline}
                onBlur={commitRelativeBaseline}
                onNumberFocus={startRelativeBaseline}
                onNumberBlur={commitRelativeBaseline}
                onNumberChange={(raw) => {
                  if (raw.trim() === '') return;
                  const parsed = Number(raw);
                  if (Number.isNaN(parsed)) return;
                  applyRelativeFactor(Math.max(50, Math.min(150, parsed)));
                }}
              />
              <div className="nudge-row" role="group" aria-label="Quick size nudges">
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => nudgeGroupSizeMm(-1)}
                >
                  -1 mm
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => nudgeGroupSizeMm(-0.5)}
                >
                  -0.5 mm
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => nudgeGroupSizeMm(0.5)}
                >
                  +0.5 mm
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => nudgeGroupSizeMm(1)}
                >
                  +1 mm
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => scaleGroupPercentQuick(90)}
                >
                  90%
                </button>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => scaleGroupPercentQuick(110)}
                >
                  110%
                </button>
              </div>
            </div>
          ) : (
            <div className="field-row">
              <label htmlFor="die-size-range" className="field-label-line">
                <span>{isGroupMode ? 'Uniform Size (All Selected)' : primaryDimLabel}</span>
                {isGroupMode && sizeSummary.mixed ? (
                  <span className="mixed-badge">
                    Mixed ({sizeSummary.min.toFixed(1)}–{sizeSummary.max.toFixed(1)} mm)
                  </span>
                ) : (
                  <span className="field-value">{sizeSummary.value.toFixed(1)} mm</span>
                )}
              </label>
              <StudioSlider
                id="die-size-range"
                min={8}
                max={45}
                step={0.5}
                value={sizeSummary.value}
                numberValue={sizeSummary.mixed ? '' : sizeSummary.value}
                placeholder={sizeSummary.mixed ? 'Mix' : undefined}
                numberAriaLabel={`${isGroupMode ? 'Uniform size' : primaryDimLabel} in millimeters`}
                ariaValueText={`${sizeSummary.value.toFixed(1)} mm`}
                onChange={(val) => updateDiceSettings(targetDice, { sizeMm: val })}
                onNumberChange={(raw) => {
                  if (raw.trim() === '') return;
                  const parsed = Number(raw);
                  if (Number.isNaN(parsed)) return;
                  updateDiceSettings(targetDice, {
                    sizeMm: Math.max(8, Math.min(45, parsed)),
                  });
                }}
              />
            </div>
          )}

          {(isGroupMode ? secDice.length > 0 && secSummary !== null : hasSecondaryDim) && (
            <div className="field-row">
              <label htmlFor="die-sec-range" className="field-label-line">
                <span>
                  {isGroupMode
                    ? `${secondaryDimLabel} (${secDice
                        .map((id) =>
                          project.dice[id]
                            ? getDieInstanceShortTag(project.dice[id], project)
                            : id.toUpperCase(),
                        )
                        .join(', ')})`
                    : secondaryDimLabel}
                </span>
                {isGroupMode && secSummary?.mixed ? (
                  <span className="mixed-badge">
                    Mixed ({secSummary.min.toFixed(1)}–{secSummary.max.toFixed(1)} mm)
                  </span>
                ) : (
                  <span className="field-value">
                    {(secSummary?.value ?? die.secondarySizeMm).toFixed(1)} mm
                  </span>
                )}
              </label>
              <StudioSlider
                id="die-sec-range"
                min={(secDice.length > 0 ? allSecD2 : die.kind === 'd2') ? 2.0 : 14}
                max={(secDice.length > 0 ? allSecD2 : die.kind === 'd2') ? 8.0 : 50}
                step={0.2}
                value={secSummary?.value ?? die.secondarySizeMm}
                numberValue={secSummary?.mixed ? '' : (secSummary?.value ?? die.secondarySizeMm)}
                placeholder={secSummary?.mixed ? 'Mix' : undefined}
                numberAriaLabel={`${secondaryDimLabel} in millimeters`}
                ariaValueText={`${(secSummary?.value ?? die.secondarySizeMm).toFixed(1)} mm`}
                onChange={(val) => {
                  const ids = secDice.length > 0 ? secDice : [die.id];
                  const patches: Partial<Record<string, Partial<DieSettings>>> = {};
                  for (const id of ids) {
                    const cur = project.dice[id];
                    if (!cur) continue;
                    const minSec = cur.kind === 'd2' ? 2.0 : 14;
                    const maxSec = cur.kind === 'd2' ? 8.0 : 50;
                    patches[id] = {
                      secondarySizeMm: Math.max(minSec, Math.min(maxSec, val)),
                    };
                  }
                  batchPatchDice(patches, `dice:${ids.join('+')}:secondarySizeMm`);
                }}
                onNumberChange={(raw) => {
                  if (raw.trim() === '') return;
                  const parsed = Number(raw);
                  if (Number.isNaN(parsed)) return;
                  const ids = secDice.length > 0 ? secDice : [die.id];
                  const patches: Partial<Record<string, Partial<DieSettings>>> = {};
                  for (const id of ids) {
                    const cur = project.dice[id];
                    if (!cur) continue;
                    const minSec = cur.kind === 'd2' ? 2.0 : 14;
                    const maxSec = cur.kind === 'd2' ? 8.0 : 50;
                    patches[id] = {
                      secondarySizeMm: Math.max(minSec, Math.min(maxSec, parsed)),
                    };
                  }
                  batchPatchDice(patches, `dice:${ids.join('+')}:secondarySizeMm`);
                }}
              />
            </div>
          )}

          <div className="field-row">
            <label htmlFor="edge-chamfer-range" className="field-label-line">
              <span>Edge Chamfer / Bevel</span>
              {chamferSummary.mixed ? (
                <span className="mixed-badge">
                  Mixed ({chamferSummary.min.toFixed(2)}–{chamferSummary.max.toFixed(2)} mm)
                </span>
              ) : (
                <span className="field-value">
                  {chamferSummary.value <= 0.005
                    ? '0.00 mm (Hard Edge)'
                    : `${chamferSummary.value.toFixed(2)} mm`}
                </span>
              )}
            </label>
            <StudioSlider
              id="edge-chamfer-range"
              min={0}
              max={1.0}
              step={0.05}
              value={chamferSummary.value}
              numberValue={chamferSummary.mixed ? '' : chamferSummary.value}
              placeholder={chamferSummary.mixed ? 'Mix' : undefined}
              numberAriaLabel="Edge chamfer in millimeters"
              ariaValueText={
                chamferSummary.value <= 0.005
                  ? '0.00 mm hard edge'
                  : `${chamferSummary.value.toFixed(2)} mm`
              }
              onChange={(val) => updateDiceSettings(targetDice, { edgeChamferMm: val })}
              onNumberChange={(raw) => {
                if (raw.trim() === '') return;
                const v = Number(raw);
                if (Number.isNaN(v)) return;
                updateDiceSettings(targetDice, {
                  edgeChamferMm: Math.max(0, Math.min(1.0, v)),
                });
              }}
            />
          </div>
        </section>
      </div>
    </div>
  );
});
