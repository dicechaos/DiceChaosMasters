import type { D4Variant, DieSettings, SetPresetId } from '../../types/dice';

export function summarizeNumber(
  values: number[],
  eps = 0.005,
): { mixed: boolean; value: number; min: number; max: number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { mixed: max - min > eps, value: values[0], min, max };
}

export function summarizeNullable<T>(
  values: Array<T | null>,
  isEqual?: (a: T | null, b: T | null) => boolean,
): { mixed: boolean; value: T | null } {
  const first = values[0] ?? null;
  const eq = isEqual ?? ((a: T | null, b: T | null) => a === b);
  const mixed = values.some((v) => !eq(v ?? null, first));
  return { mixed, value: mixed ? null : first };
}

export const PRESET_TILE_COPY: Record<SetPresetId, { title: string; sub: string }> = {
  standard: { title: 'Standard', sub: '16 mm RPG' },
  mini: { title: 'Mini Set', sub: '0.7× scale' },
  chonk: { title: 'Chonk', sub: '1.5× scale' },
};

export const D4_VARIANT_CARDS: Array<{ id: D4Variant; title: string; desc: string }> = [
  { id: 'crystal', title: 'Crystal Shard', desc: 'Elongated 4-sided obelisk' },
  { id: 'arch', title: 'Arch / Barrel', desc: 'Curved rolling ends' },
  { id: 'pendulum', title: 'Pendulum Drop', desc: 'Teardrop bipyramid' },
  { id: 'truncated', title: 'Truncated Tet', desc: 'Top-read flat corners' },
  { id: 'classic_vertex', title: 'Classic Vertex', desc: '3 numbers at top tips' },
  { id: 'classic_base', title: 'Classic Base', desc: '3 numbers at base edges' },
];

export interface InspectorTabSharedProps {
  dieOrder: string[];
  selectedDice: string[];
  selectedSettings: DieSettings[];
  selectedCount: number;
  isGroupMode: boolean;
  die: DieSettings;
  activeDieLabel: string;
  targetDice: string[];
}
