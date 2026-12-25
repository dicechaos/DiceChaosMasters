import { BUNDLED_FONTS } from '../engine/presets';
import { loadFontArrayBuffer } from '../platform/desktopBridge';
import type { FontEntry } from '../types/dice';

const BUNDLED_STYLE_ID = 'dcm-bundled-font-faces';

let bundledInjected = false;
const loadedDynamicFaces = new Map<string, Promise<string>>();

function escapeCssString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function sanitizeIdForFamily(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '_');
}

export function getUploadedPreviewFamily(id: string): string {
  return `DCM Uploaded ${sanitizeIdForFamily(id)}`;
}

export function getSystemPreviewFamily(id: string): string {
  return `DCM System ${sanitizeIdForFamily(id)}`;
}

/**
 * Injects lazy @font-face declarations for all 50 bundled SIL OFL 1.1 fonts so
 * Chromium loads each .ttf on demand as options scroll into view without slowing startup.
 */
export function ensureBundledPreviewFontFaces(): void {
  if (typeof document === 'undefined') return;
  if (bundledInjected && document.getElementById(BUNDLED_STYLE_ID)) return;

  const baseUri = document.baseURI || window.location.href;
  const rules: string[] = [];

  for (const font of BUNDLED_FONTS) {
    if (!font.url || !font.previewFamily) continue;
    let resolvedUrl = font.url;
    try {
      resolvedUrl = new URL(font.url, baseUri).href;
    } catch {
      resolvedUrl = font.url;
    }
    const format = font.url.toLowerCase().endsWith('.otf') ? 'opentype' : 'truetype';
    rules.push(
      `@font-face {\n` +
        `  font-family: "${escapeCssString(font.previewFamily)}";\n` +
        `  src: url("${escapeCssString(resolvedUrl)}") format("${format}");\n` +
        `  font-weight: 100 900;\n` +
        `  font-style: normal;\n` +
        `  font-display: swap;\n` +
        `}`,
    );
  }

  let styleEl = document.getElementById(BUNDLED_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = BUNDLED_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = rules.join('\n');
  bundledInjected = true;
}

/**
 * Registers a dynamic FontFace for an uploaded (.ttf/.otf) or OS-installed font
 * so both the dropdown and the live numeral specimen card preview its exact glyphs.
 */
export function ensureDynamicFontPreviewFace(font: FontEntry): Promise<string> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') {
    return Promise.resolve(resolvePreviewFontFamily(font));
  }

  if (font.source === 'bundled') {
    ensureBundledPreviewFontFaces();
    return Promise.resolve(resolvePreviewFontFamily(font));
  }

  const existing = loadedDynamicFaces.get(font.id);
  if (existing) return existing;

  const targetFamily =
    font.source === 'uploaded'
      ? getUploadedPreviewFamily(font.id)
      : getSystemPreviewFamily(font.id);

  const task = (async () => {
    try {
      const ab = await loadFontArrayBuffer(font);
      const face = new FontFace(targetFamily, ab.slice(0), {
        weight: '100 900',
        style: 'normal',
      });
      await face.load();
      document.fonts.add(face);
      return `"${escapeCssString(targetFamily)}", var(--font-sans)`;
    } catch {
      loadedDynamicFaces.delete(font.id);
      return resolvePreviewFontFamily(font);
    }
  })();

  loadedDynamicFaces.set(font.id, task);
  return task;
}

/**
 * Synchronous CSS font-family stack for immediate preview rendering.
 */
export function resolvePreviewFontFamily(font: FontEntry | undefined): string {
  if (!font) return 'var(--font-sans)';
  if (font.source === 'bundled' && font.previewFamily) {
    return `"${escapeCssString(font.previewFamily)}", var(--font-sans)`;
  }
  if (font.source === 'uploaded') {
    return `"${escapeCssString(getUploadedPreviewFamily(font.id))}", var(--font-sans)`;
  }
  const sysAlias = getSystemPreviewFamily(font.id);
  const rawFamily = font.family?.trim();
  if (rawFamily) {
    return `"${escapeCssString(sysAlias)}", "${escapeCssString(rawFamily)}", var(--font-sans)`;
  }
  return `"${escapeCssString(sysAlias)}", var(--font-sans)`;
}
