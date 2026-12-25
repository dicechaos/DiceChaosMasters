import { app, BrowserWindow, net } from 'electron';
import { execFile } from 'child_process';
import { randomBytes } from 'crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, promises as fs } from 'fs';
import { dirname, join, resolve } from 'path';
import { autoUpdater, type ProgressInfo, type UpdateInfo } from 'electron-updater';
import type {
  UpdaterInstallMode,
  UpdaterPreferencesPatch,
  UpdateStateSnapshot,
} from '../../src/types/desktop';
import {
  buildReleaseTagUrl,
  extractPlainReleaseHighlights,
  formatUpdaterError,
  GITHUB_RELEASES_ATOM_URL,
  GITHUB_RELEASES_BASE_URL,
  isPrereleaseVersion,
  resolveManualDownloadAsset,
  selectLatestReleaseFromAtom,
} from './updaterCore';

interface PersistedUpdaterPrefs {
  checkOnStartup: boolean;
  includePrereleases: boolean;
}

export interface StudioUpdaterControllerOptions {
  hasDirtyWindows: () => boolean;
  prepareForceCloseAllWindows: () => void;
}

const STARTUP_CHECK_DELAY_MS = 4000;
const ATOM_FETCH_TIMEOUT_MS = 10000;
const PROGRESS_EMIT_INTERVAL_MS = 120;

async function detectMacSigned(): Promise<boolean> {
  if (process.platform !== 'darwin' || !app.isPackaged) {
    return false;
  }
  // Resolve the enclosing .app bundle path from process.execPath
  // (.../Dice Chaos Masters.app/Contents/MacOS/Dice Chaos Masters)
  const bundlePath = resolve(dirname(process.execPath), '..', '..');
  if (!bundlePath.endsWith('.app') || !existsSync(bundlePath)) {
    return false;
  }

  return new Promise((resolveSigned) => {
    execFile('codesign', ['-dv', '--verbose=2', bundlePath], { timeout: 3000 }, (err, stdout, stderr) => {
      if (err) {
        resolveSigned(false);
        return;
      }
      const output = `${stdout ?? ''}\n${stderr ?? ''}`;
      const isAdHoc = /Signature=adhoc/i.test(output);
      const hasDeveloperAuthority = /Authority=Developer ID Application/i.test(output);
      resolveSigned(!isAdHoc && hasDeveloperAuthority);
    });
  });
}

async function detectInstallMode(): Promise<UpdaterInstallMode> {
  if (!app.isPackaged) {
    return 'dev';
  }

  if (process.platform === 'win32') {
    try {
      const exeDir = dirname(process.execPath);
      const files = readdirSync(exeDir);
      const hasNsisUninstaller = files.some((name) => /^uninstall.*\.exe$/i.test(name));
      return hasNsisUninstaller ? 'nsis' : 'portable';
    } catch {
      return 'portable';
    }
  }

  if (process.platform === 'linux') {
    return process.env.APPIMAGE ? 'appimage' : 'deb';
  }

  if (process.platform === 'darwin') {
    const signed = await detectMacSigned();
    return signed ? 'mac-signed' : 'mac-unsigned';
  }

  return 'dev';
}

function canAutoInstallForMode(mode: UpdaterInstallMode): boolean {
  return mode === 'nsis' || mode === 'appimage' || mode === 'mac-signed';
}

export class StudioUpdaterController {
  private readonly options: StudioUpdaterControllerOptions;
  private readonly currentVersion: string;
  private readonly isPrereleaseBuild: boolean;
  private readonly prefsPath: string;
  private prefs: PersistedUpdaterPrefs;
  private state: UpdateStateSnapshot;
  private initPromise: Promise<void>;
  private activeCheckPromise: Promise<UpdateStateSnapshot> | null = null;
  private autoUpdaterWired = false;
  private startupScheduled = false;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private lastProgressEmitAt = 0;

  constructor(options: StudioUpdaterControllerOptions) {
    this.options = options;
    this.currentVersion = app.getVersion();
    this.isPrereleaseBuild = isPrereleaseVersion(this.currentVersion);
    this.prefsPath = join(app.getPath('userData'), 'updater-prefs.json');
    this.prefs = this.loadPrefsSync();

    this.state = {
      status: 'idle',
      currentVersion: this.currentVersion,
      installMode: app.isPackaged ? 'portable' : 'dev',
      canAutoInstall: false,
      includePrereleases: this.isPrereleaseBuild || this.prefs.includePrereleases,
      isPrereleaseBuild: this.isPrereleaseBuild,
      checkOnStartup: this.prefs.checkOnStartup,
      releaseUrl: GITHUB_RELEASES_BASE_URL,
      releaseNotes: [],
      isManualCheck: false,
    };

    this.initPromise = this.initialize();
  }

  private loadPrefsSync(): PersistedUpdaterPrefs {
    const defaults: PersistedUpdaterPrefs = {
      checkOnStartup: true,
      includePrereleases: this.isPrereleaseBuild,
    };
    try {
      if (!existsSync(this.prefsPath)) {
        return defaults;
      }
      const parsed = JSON.parse(readFileSync(this.prefsPath, 'utf-8')) as Partial<PersistedUpdaterPrefs>;
      return {
        checkOnStartup:
          typeof parsed.checkOnStartup === 'boolean' ? parsed.checkOnStartup : defaults.checkOnStartup,
        includePrereleases:
          typeof parsed.includePrereleases === 'boolean'
            ? parsed.includePrereleases
            : defaults.includePrereleases,
      };
    } catch {
      return defaults;
    }
  }

  private async savePrefs(): Promise<void> {
    const tmp = `${this.prefsPath}.tmp-${process.pid}-${Date.now()}-${randomBytes(4).toString('hex')}`;
    try {
      const dir = dirname(this.prefsPath);
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
      }
      await fs.writeFile(tmp, JSON.stringify(this.prefs, null, 2), 'utf-8');
      await fs.rename(tmp, this.prefsPath);
    } catch {
      try {
        await fs.unlink(tmp);
      } catch {
        // Ignore temporary cleanup failure
      }
      // Ignore non-fatal preference persistence failures
    }
  }

  private async initialize(): Promise<void> {
    const installMode = await detectInstallMode();
    const canAutoInstall = canAutoInstallForMode(installMode);

    this.updateState({
      installMode,
      canAutoInstall,
      includePrereleases: this.effectiveIncludePrereleases(),
    });

    if (canAutoInstall) {
      this.wireAutoUpdater();
    }
  }

  private effectiveIncludePrereleases(): boolean {
    return this.isPrereleaseBuild || this.prefs.includePrereleases;
  }

  private broadcastState(): void {
    const snapshot = this.getSnapshot();
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('updater:state-changed', snapshot);
      }
    }
  }

  private updateState(patch: Partial<UpdateStateSnapshot>): UpdateStateSnapshot {
    this.state = {
      ...this.state,
      ...patch,
    };
    this.broadcastState();
    return this.getSnapshot();
  }

  public getSnapshot(): UpdateStateSnapshot {
    return {
      ...this.state,
      releaseNotes: [...this.state.releaseNotes],
      downloadProgress: this.state.downloadProgress ? { ...this.state.downloadProgress } : undefined,
    };
  }

  public async getState(): Promise<UpdateStateSnapshot> {
    await this.initPromise;
    return this.getSnapshot();
  }

  public scheduleStartupCheck(): void {
    if (this.startupScheduled || !app.isPackaged) {
      return;
    }
    this.startupScheduled = true;

    this.startupTimer = setTimeout(() => {
      this.startupTimer = null;
      void (async () => {
        await this.initPromise;
        if (!this.prefs.checkOnStartup) return;
        if (this.state.status === 'downloading' || this.state.status === 'downloaded') return;
        await this.checkForUpdates(false);
      })();
    }, STARTUP_CHECK_DELAY_MS);
  }

  public dispose(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
  }

  private wireAutoUpdater(): void {
    if (this.autoUpdaterWired) return;
    this.autoUpdaterWired = true;

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowDowngrade = false;
    autoUpdater.allowPrerelease = this.effectiveIncludePrereleases();

    autoUpdater.on('checking-for-update', () => {
      this.updateState({
        status: 'checking',
        errorMessage: undefined,
      });
    });

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      const releaseUrl = buildReleaseTagUrl(info.version);
      this.updateState({
        status: 'available',
        availableVersion: info.version,
        releaseName: info.releaseName || `Dice Chaos Masters v${info.version}`,
        releaseDate: info.releaseDate,
        releaseUrl,
        manualDownloadUrl: undefined,
        manualDownloadLabel: undefined,
        releaseNotes: extractPlainReleaseHighlights(info.releaseNotes),
        downloadProgress: undefined,
        lastCheckedAt: new Date().toISOString(),
        errorMessage: undefined,
      });
    });

    autoUpdater.on('update-not-available', () => {
      this.updateState({
        status: 'not-available',
        availableVersion: undefined,
        releaseName: undefined,
        releaseDate: undefined,
        releaseUrl: GITHUB_RELEASES_BASE_URL,
        manualDownloadUrl: undefined,
        manualDownloadLabel: undefined,
        releaseNotes: [],
        downloadProgress: undefined,
        lastCheckedAt: new Date().toISOString(),
        errorMessage: undefined,
      });
    });

    autoUpdater.on('download-progress', (progress: ProgressInfo) => {
      const now = Date.now();
      if (now - this.lastProgressEmitAt < PROGRESS_EMIT_INTERVAL_MS && progress.percent < 99.5) {
        return;
      }
      this.lastProgressEmitAt = now;
      this.updateState({
        status: 'downloading',
        downloadProgress: {
          percent: Math.max(0, Math.min(100, progress.percent)),
          transferred: progress.transferred,
          total: progress.total,
          bytesPerSecond: progress.bytesPerSecond,
        },
        errorMessage: undefined,
      });
    });

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      this.updateState({
        status: 'downloaded',
        availableVersion: info.version,
        releaseName: info.releaseName || this.state.releaseName || `Dice Chaos Masters v${info.version}`,
        releaseDate: info.releaseDate || this.state.releaseDate,
        releaseUrl: buildReleaseTagUrl(info.version),
        releaseNotes:
          this.state.releaseNotes.length > 0
            ? this.state.releaseNotes
            : extractPlainReleaseHighlights(info.releaseNotes),
        downloadProgress: {
          percent: 100,
          transferred: this.state.downloadProgress?.total ?? 0,
          total: this.state.downloadProgress?.total ?? 0,
          bytesPerSecond: 0,
        },
        errorMessage: undefined,
      });
    });

    autoUpdater.on('error', (err: Error) => {
      const raw = err?.message ?? String(err);
      // When no stable production release exists yet and prereleases are disabled, treat cleanly as up-to-date.
      if (/ERR_UPDATER_LATEST_VERSION_NOT_FOUND/i.test(raw) && !this.effectiveIncludePrereleases()) {
        this.updateState({
          status: 'not-available',
          lastCheckedAt: new Date().toISOString(),
          errorMessage: undefined,
        });
        return;
      }

      if (!this.state.isManualCheck && this.state.status === 'checking') {
        // Silently stay idle on offline/background startup failures
        this.updateState({
          status: 'idle',
          errorMessage: undefined,
        });
        return;
      }

      this.updateState({
        status: 'error',
        errorMessage: formatUpdaterError(err),
        downloadProgress: undefined,
      });
    });
  }

  public async checkForUpdates(manual = false): Promise<UpdateStateSnapshot> {
    await this.initPromise;

    if (this.state.status === 'downloading' || this.state.status === 'downloaded') {
      return this.getSnapshot();
    }

    if (this.activeCheckPromise) {
      if (manual && !this.state.isManualCheck) {
        this.updateState({ isManualCheck: true });
      }
      return this.activeCheckPromise;
    }

    const run = async (): Promise<UpdateStateSnapshot> => {
      this.updateState({
        status: 'checking',
        isManualCheck: manual,
        errorMessage: undefined,
      });

      if (this.state.canAutoInstall) {
        try {
          autoUpdater.allowPrerelease = this.effectiveIncludePrereleases();
          await autoUpdater.checkForUpdates();
          if (this.state.status === 'checking') {
            return this.updateState({
              status: 'not-available',
              lastCheckedAt: new Date().toISOString(),
              errorMessage: undefined,
            });
          }
          return this.getSnapshot();
        } catch (err) {
          const raw = err instanceof Error ? err.message : String(err);
          if (/ERR_UPDATER_LATEST_VERSION_NOT_FOUND/i.test(raw) && !this.effectiveIncludePrereleases()) {
            return this.updateState({
              status: 'not-available',
              lastCheckedAt: new Date().toISOString(),
              errorMessage: undefined,
            });
          }
          if (!this.state.isManualCheck) {
            return this.updateState({
              status: 'idle',
              errorMessage: undefined,
            });
          }
          return this.updateState({
            status: 'error',
            errorMessage: formatUpdaterError(err),
          });
        }
      }

      return this.checkViaReleasesAtom();
    };

    this.activeCheckPromise = run().finally(() => {
      this.activeCheckPromise = null;
    });
    return this.activeCheckPromise;
  }

  private async checkViaReleasesAtom(): Promise<UpdateStateSnapshot> {
    try {
      const resp = await net.fetch(GITHUB_RELEASES_ATOM_URL, {
        headers: {
          Accept: 'application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
          'User-Agent': `DiceChaosMasters/${this.currentVersion}`,
        },
        signal: AbortSignal.timeout(ATOM_FETCH_TIMEOUT_MS),
      });

      if (!resp.ok) {
        throw new Error(`GitHub Releases feed responded with HTTP ${resp.status}`);
      }

      const xml = await resp.text();
      const latest = selectLatestReleaseFromAtom(
        xml,
        this.currentVersion,
        this.effectiveIncludePrereleases(),
      );

      if (!latest) {
        return this.updateState({
          status: 'not-available',
          availableVersion: undefined,
          releaseName: undefined,
          releaseDate: undefined,
          releaseUrl: GITHUB_RELEASES_BASE_URL,
          manualDownloadUrl: undefined,
          manualDownloadLabel: undefined,
          releaseNotes: [],
          lastCheckedAt: new Date().toISOString(),
          errorMessage: undefined,
        });
      }

      const manualAsset = resolveManualDownloadAsset(
        latest.tag,
        process.platform,
        process.arch,
        this.state.installMode,
      );

      return this.updateState({
        status: 'available',
        availableVersion: latest.version,
        releaseName: latest.title,
        releaseDate: latest.updatedAt,
        releaseUrl: latest.releaseUrl,
        manualDownloadUrl: manualAsset.url,
        manualDownloadLabel: manualAsset.label,
        releaseNotes: extractPlainReleaseHighlights(latest.htmlContent),
        lastCheckedAt: new Date().toISOString(),
        errorMessage: undefined,
      });
    } catch (err) {
      if (!this.state.isManualCheck) {
        return this.updateState({
          status: 'idle',
          errorMessage: undefined,
        });
      }
      return this.updateState({
        status: 'error',
        errorMessage: formatUpdaterError(err),
      });
    }
  }

  public async downloadUpdate(): Promise<{ ok: boolean; error?: string }> {
    await this.initPromise;

    if (!this.state.canAutoInstall) {
      return {
        ok: false,
        error: 'Automatic in-app install is not available for this package type; use the download link.',
      };
    }

    if (this.state.status === 'downloading' || this.state.status === 'downloaded') {
      return { ok: true };
    }

    if (this.state.status !== 'available') {
      return {
        ok: false,
        error: 'No downloadable update is currently available. Check for updates first.',
      };
    }

    try {
      this.lastProgressEmitAt = 0;
      this.updateState({
        status: 'downloading',
        isManualCheck: true,
        errorMessage: undefined,
        downloadProgress: {
          percent: 0,
          transferred: 0,
          total: 0,
          bytesPerSecond: 0,
        },
      });
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      const msg = formatUpdaterError(err);
      const latest = this.getSnapshot();
      if (latest.status !== 'error' || latest.errorMessage !== msg) {
        this.updateState({
          status: 'error',
          errorMessage: msg,
          downloadProgress: undefined,
        });
      }
      return { ok: false, error: msg };
    }
  }

  public async installNow(options?: {
    bypassDirtyGuard?: boolean;
  }): Promise<{ ok: boolean; reason?: string }> {
    await this.initPromise;

    if (!this.state.canAutoInstall || this.state.status !== 'downloaded') {
      return { ok: false, reason: 'not-ready' };
    }

    if (!options?.bypassDirtyGuard && this.options.hasDirtyWindows()) {
      return { ok: false, reason: 'dirty' };
    }

    this.options.prepareForceCloseAllWindows();
    // Defer quitAndInstall one tick so the IPC response settles cleanly in the renderer.
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
    return { ok: true };
  }

  public async setPreferences(patch: UpdaterPreferencesPatch): Promise<UpdateStateSnapshot> {
    await this.initPromise;

    let changed = false;
    if (typeof patch.checkOnStartup === 'boolean' && patch.checkOnStartup !== this.prefs.checkOnStartup) {
      this.prefs.checkOnStartup = patch.checkOnStartup;
      changed = true;
    }
    if (
      typeof patch.includePrereleases === 'boolean' &&
      !this.isPrereleaseBuild &&
      patch.includePrereleases !== this.prefs.includePrereleases
    ) {
      this.prefs.includePrereleases = patch.includePrereleases;
      changed = true;
    }

    if (changed) {
      await this.savePrefs();
    }

    const effectivePre = this.effectiveIncludePrereleases();
    if (this.state.canAutoInstall) {
      autoUpdater.allowPrerelease = effectivePre;
    }

    return this.updateState({
      checkOnStartup: this.prefs.checkOnStartup,
      includePrereleases: effectivePre,
    });
  }
}
