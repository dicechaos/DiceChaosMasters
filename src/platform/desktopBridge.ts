import JSZip from 'jszip';
import type {
  BundleExportFile,
  UpdaterPreferencesPatch,
  UpdateStateSnapshot,
} from '../types/desktop';
import type { FontEntry } from '../types/dice';

const inMemoryFontCache = new Map<string, ArrayBuffer>();
let webBeforeUnloadAttached = false;
let webDocumentDirty = false;

function handleWebBeforeUnload(event: BeforeUnloadEvent): string | undefined {
  if (!webDocumentDirty) return undefined;
  event.preventDefault();
  event.returnValue = '';
  return '';
}

export function isDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.api?.isDesktop);
}

function hasDesktopApi(): boolean {
  return typeof window !== 'undefined' && Boolean(window.api);
}

/**
 * Discovers installed system TrueType/OpenType fonts via Electron main process.
 * Returns empty in browser mode (where bundled + drag/dropped fonts are used).
 */
export async function discoverSystemFonts(): Promise<FontEntry[]> {
  if (!isDesktopRuntime() || !window.api) {
    return [];
  }
  try {
    const fonts = await window.api.fonts.listSystem();
    return fonts.map((font) => ({
      id: font.id,
      name: font.name,
      family: font.family,
      source: 'system' as const,
      systemPath: font.filePath,
    }));
  } catch (err) {
    console.warn('System font discovery unavailable:', err);
    return [];
  }
}

export async function loadFontArrayBuffer(font: FontEntry): Promise<ArrayBuffer> {
  const cached = inMemoryFontCache.get(font.id);
  if (cached) return cached;

  if (font.dataBase64) {
    const binary = atob(font.dataBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    inMemoryFontCache.set(font.id, bytes.buffer);
    return bytes.buffer;
  }

  if (font.source === 'system' && font.systemPath && hasDesktopApi()) {
    const bytes = await window.api!.fonts.readFile(font.systemPath);
    const ab = bytes.slice().buffer;
    inMemoryFontCache.set(font.id, ab);
    return ab;
  }

  if (font.url) {
    try {
      const resp = await fetch(font.url);
      if (resp.ok) {
        const ab = await resp.arrayBuffer();
        inMemoryFontCache.set(font.id, ab);
        return ab;
      }
    } catch {
      // Fallback to Electron bundled font IPC on restricted file:// environments
    }

    if (hasDesktopApi()) {
      const fileName = font.url.split('/').pop();
      if (fileName) {
        const bytes = await window.api!.fonts.readBundled(fileName);
        const ab = bytes.slice().buffer;
        inMemoryFontCache.set(font.id, ab);
        return ab;
      }
    }

    throw new Error(`Failed to fetch bundled font "${font.name}" from ${font.url}.`);
  }

  throw new Error(`Font "${font.name}" has no loadable source.`);
}

export function cacheFontBytes(fontId: string, ab: ArrayBuffer): void {
  inMemoryFontCache.set(fontId, ab);
}

export async function openExternalUrl(url: string): Promise<void> {
  if (hasDesktopApi()) {
    await window.api!.shell.openExternal(url);
    return;
  }
  if (typeof window === 'undefined') return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
  } catch {
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export type BundleFilePayload = BundleExportFile;

export async function openProjectFromDisk(): Promise<{
  canceled: boolean;
  filePath?: string;
  name?: string;
  bytes?: Uint8Array;
}> {
  if (hasDesktopApi()) {
    return window.api!.project.openDialog();
  }
  return { canceled: true };
}

export async function saveProjectToDisk(
  suggestedName: string,
  bytes: Uint8Array,
  existingPath?: string | null,
): Promise<{
  canceled: boolean;
  filePath?: string;
  name?: string;
}> {
  if (hasDesktopApi()) {
    return window.api!.project.saveDialog(suggestedName, bytes, existingPath);
  }
  triggerBrowserDownload(suggestedName, bytes, 'application/zip');
  return { canceled: false, name: suggestedName };
}

export async function autoSaveProjectToDisk(
  filePath: string,
  bytes: Uint8Array,
): Promise<boolean> {
  if (!hasDesktopApi()) return false;
  try {
    return await window.api!.project.autoSave(filePath, bytes);
  } catch {
    return false;
  }
}

export function syncWindowDirtyState(state: {
  isDirty: boolean;
  filePath?: string | null;
  setName?: string;
}): void {
  if (hasDesktopApi()) {
    window.api!.project.setDirtyState(state);
    return;
  }
  if (typeof window === 'undefined') return;
  webDocumentDirty = Boolean(state.isDirty);
  if (webDocumentDirty && !webBeforeUnloadAttached) {
    window.addEventListener('beforeunload', handleWebBeforeUnload);
    webBeforeUnloadAttached = true;
  } else if (!webDocumentDirty && webBeforeUnloadAttached) {
    window.removeEventListener('beforeunload', handleWebBeforeUnload);
    webBeforeUnloadAttached = false;
  }
  if (typeof document !== 'undefined') {
    const baseTitle = state.setName?.trim()
      ? `${state.setName.trim()} — Dice Chaos Masters`
      : 'Dice Chaos Masters — Parametric Polyhedral Die & Insert Blank Studio';
    document.title = webDocumentDirty ? `* ${baseTitle}` : baseTitle;
  }
}

export function subscribeSaveAndQuit(cb: () => void): () => void {
  if (hasDesktopApi()) {
    return window.api!.project.onSaveAndQuit(cb);
  }
  return () => {};
}

export function confirmQuitClean(): void {
  if (hasDesktopApi()) {
    window.api!.project.confirmQuitClean();
  }
}

export async function consumePendingOpenFile(): Promise<{
  filePath: string;
  name: string;
  bytes: Uint8Array;
} | null> {
  if (hasDesktopApi() && window.api?.project.consumePendingOpenFile) {
    try {
      return await window.api.project.consumePendingOpenFile();
    } catch {
      return null;
    }
  }
  return null;
}

export function subscribeOpenExternalFile(
  cb: (payload: { filePath: string; name: string; bytes: Uint8Array }) => void,
): () => void {
  if (hasDesktopApi() && window.api?.project.onOpenExternalFile) {
    return window.api.project.onOpenExternalFile(cb);
  }
  return () => {};
}

export async function getUpdaterState(): Promise<UpdateStateSnapshot | null> {
  if (hasDesktopApi() && window.api?.updater) {
    try {
      return await window.api.updater.getState();
    } catch {
      return null;
    }
  }
  return null;
}

export async function checkForAppUpdates(manual = true): Promise<UpdateStateSnapshot | null> {
  if (hasDesktopApi() && window.api?.updater) {
    return window.api.updater.checkForUpdates(manual);
  }
  return null;
}

export async function downloadAppUpdate(): Promise<{ ok: boolean; error?: string }> {
  if (hasDesktopApi() && window.api?.updater) {
    return window.api.updater.downloadUpdate();
  }
  return { ok: false, error: 'In-app updates are available in the desktop app.' };
}

export async function installAppUpdateNow(options?: {
  bypassDirtyGuard?: boolean;
}): Promise<{ ok: boolean; reason?: string }> {
  if (hasDesktopApi() && window.api?.updater) {
    return window.api.updater.installNow(options);
  }
  return { ok: false, reason: 'unavailable' };
}

export async function setUpdaterPreferences(
  patch: UpdaterPreferencesPatch,
): Promise<UpdateStateSnapshot | null> {
  if (hasDesktopApi() && window.api?.updater) {
    return window.api.updater.setPreferences(patch);
  }
  return null;
}

export function subscribeUpdaterState(cb: (state: UpdateStateSnapshot) => void): () => void {
  if (hasDesktopApi() && window.api?.updater) {
    return window.api.updater.onStateChange(cb);
  }
  return () => {};
}

export interface BundleExportResult {
  message: string;
  downloadFilename?: string;
  downloadBytes?: Uint8Array;
  mimeType?: string;
}

export async function exportBundleToDisk(
  folderName: string,
  files: BundleFilePayload[],
): Promise<BundleExportResult> {
  if (typeof window !== 'undefined' && window.api) {
    const res = await window.api.export.writeBundle(folderName, files);
    if (res.canceled || !res.outputDir) {
      throw new Error('Export canceled by user.');
    }
    return {
      message: `Saved ${res.count ?? files.length} files to ${res.outputDir}`,
    };
  }

  // Always zip and download in web/preview builds: showDirectoryPicker stalls
  // in embedded webviews and after async worker builds outlive user activation.
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.relativePath, file.bytes);
  }
  const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const zipName = `${folderName}.zip`;
  triggerBrowserDownload(zipName, zipBytes, 'application/zip');
  return {
    message: `Downloaded ${zipName} (${files.length} files).`,
    downloadFilename: zipName,
    downloadBytes: zipBytes,
    mimeType: 'application/zip',
  };
}

export async function saveBytesFile(
  suggestedName: string,
  bytes: Uint8Array,
  mimeType = 'application/octet-stream',
): Promise<boolean> {
  if (typeof window !== 'undefined' && window.api) {
    const res = await window.api.export.saveBytesFile(suggestedName, bytes);
    return !res.canceled;
  }
  triggerBrowserDownload(suggestedName, bytes, mimeType);
  return true;
}

function triggerBrowserDownload(filename: string, bytes: Uint8Array, mimeType: string): void {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }
  const blob = new Blob([Uint8Array.from(bytes)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
