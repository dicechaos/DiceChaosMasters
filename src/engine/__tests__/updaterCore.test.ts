import { describe, expect, it } from 'vitest';
import {
  buildReleaseTagUrl,
  compareSemver,
  extractPlainReleaseHighlights,
  formatUpdaterError,
  isPrereleaseVersion,
  parseGitHubReleasesAtom,
  parseSemver,
  resolveManualDownloadAsset,
  selectLatestReleaseFromAtom,
} from '../../../electron/main/updaterCore';

const SAMPLE_ATOM_XML = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Release notes from DiceChaosMasters</title>
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.0.0-beta.4</id>
    <updated>2026-11-21T19:05:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/dicechaos/DiceChaosMasters/releases/tag/v1.0.0-beta.4"/>
    <title>Dice Chaos Masters v1.0.0-beta.4 (Public Beta)</title>
    <content type="html">&lt;h3&gt;What&#39;s New in v1.0.0-beta.4&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;&lt;strong&gt;UI Polish Pass:&lt;/strong&gt; Single-row header and branded sliders.&lt;/li&gt;&lt;/ul&gt;</content>
  </entry>
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.0.0-beta.10</id>
    <updated>2026-12-10T10:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/dicechaos/DiceChaosMasters/releases/tag/v1.0.0-beta.10"/>
    <title>Dice Chaos Masters v1.0.0-beta.10 (Public Beta)</title>
    <content type="html">&lt;h3&gt;What&#39;s New&lt;/h3&gt;&lt;script&gt;alert('xss')&lt;/script&gt;&lt;ul&gt;&lt;li&gt;Built-in GitHub auto-updater with SHA-512 verification.&lt;/li&gt;&lt;li&gt;Differential blockmap deltas for fast upgrades.&lt;/li&gt;&lt;li&gt;dice-chaos-masters-1.0.0-beta.10-setup.exe&lt;/li&gt;&lt;/ul&gt;</content>
  </entry>
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.0.0</id>
    <updated>2026-12-01T12:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/dicechaos/DiceChaosMasters/releases/tag/v1.0.0"/>
    <title>Dice Chaos Masters v1.0.0</title>
    <content type="html">&lt;p&gt;First stable release for dicemakers.&lt;/p&gt;</content>
  </entry>
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.1.0-beta.1</id>
    <updated>2026-12-12T12:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/dicechaos/DiceChaosMasters/releases/tag/v1.1.0-beta.1"/>
    <title>Dice Chaos Masters v1.1.0-beta.1 (Public Beta)</title>
    <content type="html">&lt;p&gt;Preview of v1.1 custom bevel curves.&lt;/p&gt;</content>
  </entry>
</feed>`;

describe('updaterCore — SemVer, GitHub Atom feed & platform asset resolution', () => {
  it('parses and compares SemVer versions accurately including numeric prereleases', () => {
    expect(parseSemver('v1.0.0-beta.4')).toEqual({
      major: 1,
      minor: 0,
      patch: 0,
      prerelease: ['beta', 4],
    });
    expect(isPrereleaseVersion('1.0.0-beta.4')).toBe(true);
    expect(isPrereleaseVersion('1.0.0')).toBe(false);

    expect(compareSemver('1.0.0-beta.10', '1.0.0-beta.2')).toBe(1);
    expect(compareSemver('1.0.0', '1.0.0-beta.99')).toBe(1);
    expect(compareSemver('1.0.0-alpha.5', '1.0.0-beta.1')).toBe(-1);
    expect(compareSemver('v1.2.3+build.42', '1.2.3')).toBe(0);
    expect(compareSemver('1.1.0-beta.1', '1.0.0')).toBe(1);
  });

  it('selects the highest SemVer release from Atom feed respecting prerelease preference', () => {
    const entries = parseGitHubReleasesAtom(SAMPLE_ATOM_XML);
    expect(entries).toHaveLength(4);

    // Beta user upgrades to highest available version (1.1.0-beta.1) even if Atom feed is out of SemVer order
    const betaChoice = selectLatestReleaseFromAtom(SAMPLE_ATOM_XML, '1.0.0-beta.4', true);
    expect(betaChoice?.version).toBe('1.1.0-beta.1');

    // Stable user with prereleases disabled sees stable 1.0.0 from 0.9.5, ignoring 1.1.0-beta.1
    const stableChoice = selectLatestReleaseFromAtom(SAMPLE_ATOM_XML, '0.9.5', false);
    expect(stableChoice?.version).toBe('1.0.0');

    // Stable user on 1.0.0 with prereleases disabled is up to date (ignores 1.1.0-beta.1)
    expect(selectLatestReleaseFromAtom(SAMPLE_ATOM_XML, '1.0.0', false)).toBeNull();

    // Stable user on 1.0.0 who opts into prereleases sees 1.1.0-beta.1
    const optInChoice = selectLatestReleaseFromAtom(SAMPLE_ATOM_XML, '1.0.0', true);
    expect(optInChoice?.version).toBe('1.1.0-beta.1');
  });

  it('sanitizes HTML release notes safely without script injection or installer boilerplate', () => {
    const entries = parseGitHubReleasesAtom(SAMPLE_ATOM_XML);
    const beta10 = entries.find((e) => e.version === '1.0.0-beta.10');
    expect(beta10).toBeDefined();

    const highlights = extractPlainReleaseHighlights(beta10?.htmlContent);
    expect(highlights.some((line) => line.includes('Built-in GitHub auto-updater'))).toBe(true);
    expect(highlights.some((line) => line.includes('Differential blockmap deltas'))).toBe(true);
    expect(highlights.some((line) => /script|alert/i.test(line))).toBe(false);
    expect(highlights.some((line) => /setup\.exe/i.test(line))).toBe(false);
  });

  it('resolves exact architecture-matched manual download URLs for portable, macOS, and deb builds', () => {
    const winPortable = resolveManualDownloadAsset('v1.0.0-beta.5', 'win32', 'x64', 'portable');
    expect(winPortable.url).toBe(
      'https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5-win-x64-portable.zip',
    );
    expect(winPortable.label).toContain('Portable');

    const macArm = resolveManualDownloadAsset('1.0.0-beta.5', 'darwin', 'arm64', 'mac-unsigned');
    expect(macArm.url).toBe(
      'https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5-arm64.dmg',
    );
    expect(macArm.label).toContain('Apple Silicon');

    const macIntel = resolveManualDownloadAsset('1.0.0-beta.5', 'darwin', 'x64', 'mac-unsigned');
    expect(macIntel.url).toBe(
      'https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters-1.0.0-beta.5-x64.dmg',
    );
    expect(macIntel.label).toContain('Intel');

    const linuxDeb = resolveManualDownloadAsset('1.0.0-beta.5', 'linux', 'x64', 'deb');
    expect(linuxDeb.url).toBe(
      'https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.0.0-beta.5/dice-chaos-masters_1.0.0-beta.5_amd64.deb',
    );

    expect(buildReleaseTagUrl('1.0.0-beta.5')).toBe(
      'https://github.com/dicechaos/DiceChaosMasters/releases/tag/v1.0.0-beta.5',
    );
  });

  it('formats network, timeout, and SHA-512 updater errors cleanly for makers', () => {
    expect(formatUpdaterError(new Error('net::ERR_INTERNET_DISCONNECTED'))).toContain(
      'Unable to reach GitHub',
    );
    expect(formatUpdaterError(new Error('The operation timed out (AbortError)'))).toContain(
      'Timed out',
    );
    expect(formatUpdaterError(new Error('sha512 checksum mismatch'))).toContain('SHA-512');
  });

  it('guards against out-of-range HTML entities, malformed tag escapes, untrusted feed URLs, uppercase V prefixes, and uses ASCII SemVer order', () => {
    const hostileAtom = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>Malformed &#x99999999; &#999999999; Release</title>
          <link rel="alternate" href="https://evil.example/releases/tag/v2.0.0" />
          <content type="html">&lt;ul&gt;&lt;li&gt;Safe bullet &#x2022; ok&lt;/li&gt;&lt;/ul&gt;</content>
        </entry>
        <entry>
          <title>Broken Escape</title>
          <link rel="alternate" href="https://github.com/dicechaos/DiceChaosMasters/releases/tag/v2.1.0%ZZ" />
        </entry>
      </feed>`;

    const entries = parseGitHubReleasesAtom(hostileAtom);
    expect(entries.length).toBe(1);
    expect(entries[0].version).toBe('2.0.0');
    expect(entries[0].releaseUrl).toBe(
      'https://github.com/dicechaos/DiceChaosMasters/releases/tag/v2.0.0',
    );
    expect(extractPlainReleaseHighlights(entries[0].htmlContent).length).toBeGreaterThan(0);

    // Case-insensitive v/V prefix handling
    expect(buildReleaseTagUrl('V1.2.3')).toBe(
      'https://github.com/dicechaos/DiceChaosMasters/releases/tag/v1.2.3',
    );
    expect(resolveManualDownloadAsset('V1.2.3', 'win32', 'x64', 'portable').url).toBe(
      'https://github.com/dicechaos/DiceChaosMasters/releases/download/v1.2.3/dice-chaos-masters-1.2.3-win-x64-portable.zip',
    );

    // SemVer 2.0.0 §11.4.2 ASCII code-point order: 'Beta' (66) < 'alpha' (97)
    expect(compareSemver('1.0.0-Beta.1', '1.0.0-alpha.1')).toBe(-1);
  });
});
