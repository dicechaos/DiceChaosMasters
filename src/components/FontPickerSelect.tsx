import { useEffect, useMemo, useState } from 'react';
import { BUNDLED_FONT_CATEGORIES, BUNDLED_FONTS } from '../engine/presets';
import {
  ensureBundledPreviewFontFaces,
  ensureDynamicFontPreviewFace,
  getUploadedPreviewFamily,
  resolvePreviewFontFamily,
} from '../utils/fontPreviewLoader';
import type { BundledFontCategory, FontEntry, SixNineIndicator } from '../types/dice';

export interface UploadedFontRecord {
  id: string;
  name: string;
  dataBase64: string;
}

const supportsBaseSelect =
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('appearance', 'base-select');

const BUNDLED_GROUPS: Array<{ category: BundledFontCategory; fonts: FontEntry[] }> =
  BUNDLED_FONT_CATEGORIES.map((category) => ({
    category,
    fonts: BUNDLED_FONTS.filter((f) => f.category === category),
  })).filter((g) => g.fonts.length > 0);

const DROPDOWN_NUMERAL_SAMPLE = '0 1 2 3 4 5 6 7 8 9 · 20';
const TRIGGER_NUMERAL_SAMPLE = '12·20';

export interface FontPickerSelectProps {
  id: string;
  name: string;
  value: string;
  onChange: (nextFontId: string) => void;
  uploadedFonts: UploadedFontRecord[];
  systemFonts: FontEntry[];
  /** Include "Inherit Global Font" empty option (used for per-die Font Override). */
  allowInherit?: boolean;
  /** Show disabled mixed placeholder option (used for multi-die mixed selection). */
  isMixed?: boolean;
}

/**
 * Categorized 50-font native <select> picker enhanced with `appearance: base-select`
 * live numeral previews inside every option and a compact specimen badge in the trigger.
 */
export function FontPickerSelect({
  id,
  name,
  value,
  onChange,
  uploadedFonts,
  systemFonts,
  allowInherit = false,
  isMixed = false,
}: FontPickerSelectProps) {
  useEffect(() => {
    ensureBundledPreviewFontFaces();
  }, []);

  useEffect(() => {
    for (const uf of uploadedFonts) {
      void ensureDynamicFontPreviewFace({
        id: uf.id,
        name: uf.name,
        family: uf.name,
        source: 'uploaded',
        dataBase64: uf.dataBase64,
      });
    }
  }, [uploadedFonts]);

  const renderRichOption = (
    key: string,
    optValue: string,
    label: string,
    previewFontFamily: string,
  ) => {
    if (!supportsBaseSelect) {
      return (
        <option key={key} value={optValue}>
          {label}
        </option>
      );
    }

    return (
      <option key={key} value={optValue} className="font-picker-option">
        <span className="font-opt-row">
          <span className="font-opt-header">
            <span className="font-opt-name">{label}</span>
            <span
              className="font-opt-inline-sample"
              style={{ fontFamily: previewFontFamily }}
              aria-hidden="true"
            >
              {TRIGGER_NUMERAL_SAMPLE}
            </span>
          </span>
          <span
            className="font-opt-sample"
            style={{ fontFamily: previewFontFamily }}
            aria-hidden="true"
          >
            {DROPDOWN_NUMERAL_SAMPLE}
          </span>
        </span>
      </option>
    );
  };

  return (
    <select
      id={id}
      name={name}
      className="select-input font-picker-select"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {supportsBaseSelect && (
        <button type="button" className="font-picker-trigger">
          <selectedcontent />
        </button>
      )}

      {isMixed && (
        <option value="__mixed__" disabled>
          Mixed font overrides across selection…
        </option>
      )}

      {allowInherit && <option value="">Inherit Global Font</option>}

      {BUNDLED_GROUPS.map((group) => (
        <optgroup
          key={group.category}
          label={`${group.category} (${group.fonts.length}) · SIL OFL`}
        >
          {group.fonts.map((f) =>
            renderRichOption(f.id, f.id, f.name, resolvePreviewFontFamily(f)),
          )}
        </optgroup>
      ))}

      {uploadedFonts.length > 0 && (
        <optgroup label={`Uploaded Custom Fonts (${uploadedFonts.length})`}>
          {uploadedFonts.map((f) =>
            renderRichOption(
              f.id,
              f.id,
              f.name,
              `"${getUploadedPreviewFamily(f.id)}", var(--font-sans)`,
            ),
          )}
        </optgroup>
      )}

      {systemFonts.length > 0 && (
        <optgroup label={`Installed OS Fonts (${systemFonts.length})`}>
          {systemFonts.map((f) =>
            renderRichOption(f.id, f.id, f.name, resolvePreviewFontFamily(f)),
          )}
        </optgroup>
      )}
    </select>
  );
}

export interface FontNumeralSpecimenProps {
  fontId: string;
  uploadedFonts: UploadedFontRecord[];
  systemFonts: FontEntry[];
  sixNineIndicator: SixNineIndicator;
  twoDigitTrackingEm: number;
  /** Compact single-row preview for per-die Font Override cards */
  compact?: boolean;
}

const SINGLE_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;
const PAIR_SAMPLES = [
  { tag: 'D12', value: '12' },
  { tag: 'D20', value: '20' },
  { tag: 'D00', value: '00' },
] as const;

/**
 * Live numeral specimen strip displaying 0–9, 6/9 orientation marks, and two-digit
 * polyhedral pairs (12, 20, 00) rendered in the currently selected font.
 */
export function FontNumeralSpecimen({
  fontId,
  uploadedFonts,
  systemFonts,
  sixNineIndicator,
  twoDigitTrackingEm,
  compact = false,
}: FontNumeralSpecimenProps) {
  const fontEntry = useMemo<FontEntry>(() => {
    const bundled = BUNDLED_FONTS.find((f) => f.id === fontId);
    if (bundled) return bundled;

    const uploaded = uploadedFonts.find((f) => f.id === fontId);
    if (uploaded) {
      return {
        id: uploaded.id,
        name: uploaded.name,
        family: uploaded.name,
        source: 'uploaded',
        dataBase64: uploaded.dataBase64,
      };
    }

    const sys = systemFonts.find((f) => f.id === fontId);
    if (sys) return sys;

    return BUNDLED_FONTS[0];
  }, [fontId, uploadedFonts, systemFonts]);

  const [resolvedFamily, setResolvedFamily] = useState<string>(() =>
    resolvePreviewFontFamily(fontEntry),
  );

  useEffect(() => {
    ensureBundledPreviewFontFaces();
    setResolvedFamily(resolvePreviewFontFamily(fontEntry));

    if (fontEntry.source !== 'bundled') {
      let active = true;
      void ensureDynamicFontPreviewFace(fontEntry).then((fam) => {
        if (active) setResolvedFamily(fam);
      });
      return () => {
        active = false;
      };
    }
  }, [fontEntry]);

  const headerLabel =
    fontEntry.source === 'bundled'
      ? (fontEntry.category ?? 'Numeral Preview')
      : 'Numeral Preview';

  const badgeText =
    fontEntry.source === 'bundled'
      ? 'SIL OFL 1.1'
      : fontEntry.source === 'uploaded'
        ? 'Custom Upload'
        : 'OS Font';

  const renderDigit = (d: string) => {
    const isSixOrNine = d === '6' || d === '9';
    if (!isSixOrNine || sixNineIndicator === 'none') {
      return (
        <span key={d} className="font-specimen-digit">
          {d}
        </span>
      );
    }
    if (sixNineIndicator === 'bar') {
      return (
        <span key={d} className="font-specimen-digit font-specimen-digit--bar">
          {d}
        </span>
      );
    }
    return (
      <span key={d} className="font-specimen-digit font-specimen-digit--dot">
        {d}
        <span className="font-specimen-dot" aria-hidden="true">
          .
        </span>
      </span>
    );
  };

  if (compact) {
    return (
      <div
        className="font-specimen-card font-specimen-card--compact"
        aria-label={`Numeral preview for ${fontEntry.name}`}
      >
        <div
          className="font-specimen-compact-digits"
          style={{ fontFamily: resolvedFamily }}
          aria-hidden="true"
        >
          <span>{SINGLE_DIGITS.map((d) => renderDigit(d))}</span>
          <span className="font-specimen-compact-sep">·</span>
          <span style={{ letterSpacing: `${twoDigitTrackingEm}em` }}>20</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="font-specimen-card"
      aria-label={`Live numeral preview for ${fontEntry.name}`}
    >
      <div className="font-specimen-meta">
        <span className="font-specimen-label">{headerLabel}</span>
        <span
          className={
            fontEntry.source === 'bundled'
              ? 'font-specimen-badge font-specimen-badge--ofl'
              : 'font-specimen-badge'
          }
          title={
            fontEntry.source === 'bundled'
              ? 'SIL Open Font License 1.1 — Free for commercial resin dice production & sales'
              : undefined
          }
        >
          {badgeText}
        </span>
      </div>

      <div
        className="font-specimen-digits"
        style={{ fontFamily: resolvedFamily }}
        aria-hidden="true"
      >
        {SINGLE_DIGITS.map((d) => renderDigit(d))}
      </div>

      <div className="font-specimen-pairs" aria-hidden="true">
        {PAIR_SAMPLES.map((pair) => (
          <span key={pair.tag} className="font-specimen-pair-chip">
            <span className="font-specimen-pair-tag">{pair.tag}</span>
            <span
              className="font-specimen-pair-val"
              style={{
                fontFamily: resolvedFamily,
                letterSpacing: `${twoDigitTrackingEm}em`,
              }}
            >
              {pair.value}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
