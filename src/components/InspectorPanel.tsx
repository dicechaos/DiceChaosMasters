import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Cylinder, Download, Layers, ShieldCheck, Sliders, Trash2, Type } from 'lucide-react';
import {
  getDieInstanceLabel,
  getDieInstanceShortTag,
  getProjectDieOrder,
  normalizeSelectedDice,
} from '../engine/presets';
import { useDiceStore } from '../store/useDiceStore';
import { BlanksTab } from './inspector/BlanksTab';
import { MoldFrameTab } from './inspector/MoldFrameTab';
import { ShapeTab } from './inspector/ShapeTab';
import { SupportsTab } from './inspector/SupportsTab';
import { TypographyTab } from './inspector/TypographyTab';
import type { DieSettings, InspectorTab } from '../types/dice';

const TABS: Array<{ id: InspectorTab; label: string; icon: typeof Sliders }> = [
  { id: 'shape', label: 'Shape', icon: Sliders },
  { id: 'typography', label: 'Fonts', icon: Type },
  { id: 'blanks', label: 'Blanks', icon: Layers },
  { id: 'export', label: 'Supports', icon: ShieldCheck },
  { id: 'mold', label: 'Mold', icon: Cylinder },
];

export function InspectorPanel() {
  const project = useDiceStore((s) => s.project);
  const setActiveTab = useDiceStore((s) => s.setActiveTab);
  const selectDiceGroup = useDiceStore((s) => s.selectDiceGroup);
  const updateDiceSettings = useDiceStore((s) => s.updateDiceSettings);
  const openExportModalWithScope = useDiceStore((s) => s.openExportModalWithScope);
  const requestRemoveDice = useDiceStore((s) => s.requestRemoveDice);

  const groupEnableRef = useRef<HTMLInputElement>(null);

  const dieOrder = getProjectDieOrder(project);
  const selectedDice = normalizeSelectedDice(project.selectedDice, project.activeDie, dieOrder);
  const selectedCount = selectedDice.length;
  const isGroupMode = selectedCount > 1;
  const selectedSettings = selectedDice
    .map((id) => project.dice[id])
    .filter((d): d is DieSettings => Boolean(d));
  const die = project.dice[project.activeDie] ?? project.dice[dieOrder[0]];
  const activeDieLabel = getDieInstanceLabel(die, project);
  const targetDice: string[] = isGroupMode ? selectedDice : [die.id];

  const allSelectedEnabled = selectedSettings.every((d) => d.enabled);
  const someSelectedEnabled = selectedSettings.some((d) => d.enabled);
  const mixedSelectedEnabled = someSelectedEnabled && !allSelectedEnabled;

  useEffect(() => {
    if (groupEnableRef.current) {
      groupEnableRef.current.indeterminate = isGroupMode && mixedSelectedEnabled;
    }
  }, [isGroupMode, mixedSelectedEnabled]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === project.activeTab);
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;
    else return;

    e.preventDefault();
    const nextTab = TABS[nextIdx].id;
    setActiveTab(nextTab);
    document.getElementById(`inspector-tab-${nextTab}`)?.focus();
  };

  const sharedTabProps = {
    dieOrder,
    selectedDice,
    selectedSettings,
    selectedCount,
    isGroupMode,
    die,
    activeDieLabel,
    targetDice,
  };

  return (
    <aside className="inspector-pane" aria-label="Die Inspector">
      <div
        className="inspector-tablist"
        role="tablist"
        aria-label="Die Configuration Tabs"
        onKeyDown={handleTabKeyDown}
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const isSelected = project.activeTab === t.id;
          return (
            <button
              key={t.id}
              id={`inspector-tab-${t.id}`}
              type="button"
              role="tab"
              className="inspector-tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(t.id)}
            >
              <Icon size={13} aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {isGroupMode && project.activeTab !== 'mold' && (
        <div className="group-banner" role="region" aria-label="Active multi-die group selection">
          <div className="group-banner-top">
            <span className="group-banner-title">Group Editing ({selectedCount} Dice)</span>
            <button
              type="button"
              className="btn btn-compact"
              onClick={() => selectDiceGroup('single')}
              title="Exit group editing (Esc)"
            >
              Single (Esc)
            </button>
          </div>
          <div className="group-chip-list">
            {selectedDice.map((id) => {
              const d = project.dice[id];
              return (
                <span
                  key={id}
                  className={`group-die-pill ${id === project.activeDie ? 'primary' : ''}`}
                >
                  {d ? getDieInstanceShortTag(d, project) : id.toUpperCase()}
                </span>
              );
            })}
          </div>
          <div className="group-banner-actions">
            <label className="checkbox-label" style={{ gap: 6 }}>
              <input
                ref={groupEnableRef}
                type="checkbox"
                checked={allSelectedEnabled}
                onChange={(e) =>
                  updateDiceSettings(selectedDice, { enabled: e.target.checked }, 'enabled')
                }
              />
              <span>Include selected in export</span>
              {mixedSelectedEnabled && <span className="mixed-badge">Mixed</span>}
            </label>
            <button
              type="button"
              className="btn btn-compact"
              onClick={() => openExportModalWithScope('selected')}
            >
              <Download size={12} aria-hidden="true" />
              Export Selected ({selectedCount})…
            </button>
            <button
              type="button"
              className="btn btn-compact btn-subtle-danger"
              disabled={dieOrder.length <= 1}
              onClick={() => requestRemoveDice(selectedDice)}
              title="Remove selected dice from set (Delete)"
            >
              <Trash2 size={12} aria-hidden="true" />
              Remove
            </button>
          </div>
        </div>
      )}

      <div className="inspector-scroll">
        {project.activeTab === 'shape' && <ShapeTab {...sharedTabProps} />}
        {project.activeTab === 'typography' && <TypographyTab {...sharedTabProps} />}
        {project.activeTab === 'blanks' && <BlanksTab {...sharedTabProps} />}
        {project.activeTab === 'export' && <SupportsTab />}
        {project.activeTab === 'mold' && <MoldFrameTab />}
      </div>
    </aside>
  );
}
