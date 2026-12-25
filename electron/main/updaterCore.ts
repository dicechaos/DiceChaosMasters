import type { UpdaterInstallMode } from '../../src/types/desktop';

export const GITHUB_OWNER = 'dicechaos';
export const GITHUB_REPO = 'DiceChaosMasters';
export const GITHUB_RELEASES_BASE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
export const GITHUB_RELEASES_ATOM_URL = `${GITHUB_RELEASES_BASE_URL}.atom`;

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: Array<number | string>;
}

export interface AtomReleaseEntry {
  tag: string;
  version: string;
  title: string;
  updatedAt?: string;
  htmlContent: string;
  releaseUrl: string;
  isPrerelease: boolean;
}

export function parseSemver(raw: string): ParsedSemver | null {
  const trimmed = raw.trim().replace(/^v/i, '').split('+')[0];
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(trimmed);
  if (!match) return null;

  const prerelease = match[4]
    ? match[4]
        .split('.')
        .filter(Boolean)
        .map((part) => (/^\d+$/.test(part) ? Number(part) : part))
    : [];

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease,
  };
}

export function isPrereleaseVersion(raw: string): boolean {
  const parsed = parseSemver(raw);
  return Boolean(parsed && parsed.prerelease.length > 0);
}

/**
 * Standard SemVer 2.0.0 comparison returning -1, 0, or 1.
 */
export function compareSemver(aRaw: string, bRaw: string): number {
  const a = parseSemver(aRaw);
  const b = parseSemver(bRaw);
  if (!a || !b) {
    return aRaw.localeCompare(bRaw);
  }

  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;

  const aPre = a.prerelease;
  const bPre = b.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1; // Stable > prerelease
  if (bPre.length === 0) return -1;

  const maxLen = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < maxLen; i++) {
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = typeof ai === 'number';
    const bNum = typeof bi === 'number';
    if (aNum && bNum) return ai > bi ? 1 : -1;
    if (aNum) return -1; // Numeric identifiers have lower precedence than non-numeric
    if (bNum) return 1;
    return String(ai) > String(bi) ? 1 : -1;
  }

  return 0;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

export function parseGitHubReleasesAtom(atomXml: string): AtomReleaseEntry[] {
  const entries: AtomReleaseEntry[] = [];
  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(atomXml)) !== null) {
    const block = match[1];
    const linkMatch =
      /<link\b[^>]*href=["']([^"']*\/releases\/tag\/([^"'/?#]+))["'][^>]*\/?>/i.exec(block);
    if (!linkMatch) continue;

    const href = decodeHtmlEntities(linkMatch[1]);
    const rawTag = decodeHtmlEntities(linkMatch[2]);
    let tag = rawTag;
    try {
      tag = decodeURIComponent(rawTag);
    } catch {
      tag = rawTag;
    }
    const parsed = parseSemver(tag);
    if (!parsed) continue;

    const version = tag.replace(/^v/i, '');
    const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(block);
    const updatedMatch = /<updated\b[^>]*>([\s\S]*?)<\/updated>/i.exec(block);
    const contentMatch = /<content\b[^>]*>([\s\S]*?)<\/content>/i.exec(block);

    const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : tag;
    const updatedAt = updatedMatch ? updatedMatch[1].trim() : undefined;
    // GitHub Atom escapes HTML inside <content type="html">
    const htmlContent = contentMatch ? decodeHtmlEntities(contentMatch[1]).trim() : '';
    const canonicalReleaseUrl = `${GITHUB_RELEASES_BASE_URL}/tag/${encodeURIComponent(tag)}`;
    const releaseUrl = href.startsWith(`${GITHUB_RELEASES_BASE_URL}/tag/`)
      ? href
      : canonicalReleaseUrl;

    entries.push({
      tag,
      version,
      title: rawTitle || `Dice Chaos Masters ${tag}`,
      updatedAt,
      htmlContent,
      releaseUrl,
      isPrerelease: parsed.prerelease.length > 0,
    });
  }

  return entries;
}

/**
 * Selects the highest SemVer release from a GitHub releases.atom feed
 * that is strictly newer than `currentVersion`.
 */
export function selectLatestReleaseFromAtom(
  atomXml: string,
  currentVersion: string,
  includePrereleases: boolean,
): AtomReleaseEntry | null {
  const entries = parseGitHubReleasesAtom(atomXml);
  let best: AtomReleaseEntry | null = null;

  for (const entry of entries) {
    if (!includePrereleases && entry.isPrerelease) {
      continue;
    }
    if (compareSemver(entry.version, currentVersion) <= 0) {
      continue;
    }
    if (!best || compareSemver(entry.version, best.version) > 0) {
      best = entry;
    }
  }

  return best;
}

/**
 * Converts HTML or Markdown release notes (from electron-updater or Atom)
 * into clean, safe plain-text highlights with zero HTML rendering risk.
 */
export function extractPlainReleaseHighlights(
  rawNotes: string | Array<{ version?: string; note?: string | null }> | null | undefined,
  maxLines = 12,
): string[] {
  if (!rawNotes) return [];

  let combined = '';
  if (Array.isArray(rawNotes)) {
    combined = rawNotes
      .map((item) => item?.note ?? '')
      .filter(Boolean)
      .join('\n');
  } else {
    combined = rawNotes;
  }

  if (!combined.trim() || combined.trim() === 'No content.') {
    return [];
  }

  // Decode twice in case Atom XML double-encoded HTML tags, then strip markup safely.
  let text = decodeHtmlEntities(combined);
  if (/&lt;[a-z/]/i.test(text)) {
    text = decodeHtmlEntities(text);
  }

  text = text
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[-*]\s+/gm, '• ');

  const skipPatterns = [
    /^downloads?$/i,
    /^windows\s*\(x64\)/i,
    /^macos\s*\(/i,
    /^linux\s*\(x64\)/i,
    /^sha-?256\s+checksums?/i,
    /^os gatekeeper/i,
    /^•?\s*dice-chaos-masters[-_]/i,
    /^welcome to the latest/i,
    /^dice chaos masters is a free/i,
    /^---$/,
  ];

  const lines: string[] = [];
  const seen = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const cleaned = rawLine.replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length < 4) continue;
    if (skipPatterns.some((re) => re.test(cleaned))) continue;
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    lines.push(cleaned.length > 220 ? `${cleaned.slice(0, 217)}…` : cleaned);
    if (lines.length >= maxLines) break;
  }

  return lines;
}

export function buildReleaseTagUrl(versionOrTag: string): string {
  const cleanVer = versionOrTag.replace(/^v/i, '');
  const tag = `v${cleanVer}`;
  return `${GITHUB_RELEASES_BASE_URL}/tag/${encodeURIComponent(tag)}`;
}

/**
 * Resolves the exact architecture-matched manual download URL for targets
 * that cannot self-update in-place (Windows Portable, unsigned macOS, Linux .deb).
 */
export function resolveManualDownloadAsset(
  versionOrTag: string,
  platform: string,
  arch: string,
  installMode: UpdaterInstallMode,
): { url: string; label: string } {
  const cleanVer = versionOrTag.replace(/^v/i, '');
  const tag = `v${cleanVer}`;
  const downloadBase = `${GITHUB_RELEASES_BASE_URL}/download/${encodeURIComponent(tag)}`;
  const releaseUrl = buildReleaseTagUrl(tag);

  if (installMode === 'portable' && platform === 'win32') {
    return {
      url: `${downloadBase}/dice-chaos-masters-${cleanVer}-win-x64-portable.zip`,
      label: 'Download Portable .zip',
    };
  }

  if (installMode === 'mac-unsigned' && platform === 'darwin') {
    const macArch = arch === 'arm64' ? 'arm64' : 'x64';
    return {
      url: `${downloadBase}/dice-chaos-masters-${cleanVer}-${macArch}.dmg`,
      label: macArch === 'arm64' ? 'Download macOS (Apple Silicon) .dmg' : 'Download macOS (Intel) .dmg',
    };
  }

  if (installMode === 'deb' && platform === 'linux') {
    return {
      url: `${downloadBase}/dice-chaos-masters_${cleanVer}_amd64.deb`,
      label: 'Download Linux .deb',
    };
  }

  return {
    url: releaseUrl,
    label: 'Open GitHub Release',
  };
}

export function formatUpdaterError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown update error');
  if (/ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH/i.test(raw)) {
    return 'Unable to reach GitHub. Check your internet connection and try again.';
  }
  if (/ETIMEDOUT|AbortError|timed?\s*out/i.test(raw)) {
    return 'Timed out while contacting GitHub Releases. Please try again shortly.';
  }
  if (/ERR_UPDATER_LATEST_VERSION_NOT_FOUND|404/i.test(raw)) {
    return 'No matching release artifacts were found on GitHub yet.';
  }
  if (/sha512|checksum|hash/i.test(raw)) {
    return 'Downloaded installer failed SHA-512 verification. Please retry or download from GitHub.';
  }
  const firstLine = raw.split(/\r?\n/)[0].trim();
  return firstLine.length > 180 ? `${firstLine.slice(0, 177)}…` : firstLine;
}
