import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { isDesktopRuntime, openExternalUrl } from '../platform/desktopBridge';
import { useDiceStore } from '../store/useDiceStore';
import type { UpdaterInstallMode } from '../types/desktop';

const GITHUB_RELEASES_URL = 'https://github.com/dicechaos/DiceChaosMasters/releases';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}

function describeInstallMode(mode: UpdaterInstallMode): string {
  switch (mode) {
    case 'nsis':
      return 'Windows Installer · Auto-Update';
    case 'portable':
      return 'Windows Portable · Manual Download';
    case 'appimage':
      return 'Linux AppImage · Auto-Update';
    case 'deb':
      return 'Linux .deb · Manual Download';
    case 'mac-signed':
      return 'macOS · Auto-Update';
    case 'mac-unsigned':
      return 'macOS (Unsigned Beta) · Manual Download';
    case 'dev':
      return 'Development Build';
  }
}

export function UpdateModal() {
  const open = useDiceStore((s) => s.updateModalOpen);
  const updateState = useDiceStore((s) => s.updateState);
  const isDirty = useDiceStore((s) => s.isDirty);
  const setOpen = useDiceStore((s) => s.setUpdateModalOpen);
  const checkForUpdates = useDiceStore((s) => s.checkForUpdates);
  const downloadAppUpdate = useDiceStore((s) => s.downloadAppUpdate);
  const installAppUpdate = useDiceStore((s) => s.installAppUpdate);
  const setUpdaterPreferences = useDiceStore((s) => s.setUpdaterPreferences);

  const [isSavingBeforeInstall, setIsSavingBeforeInstall] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const status = updateState?.status ?? 'idle';
  const isChecking = status === 'checking';
  const isDownloading = status === 'downloading';
  const isAvailable = status === 'available';
  const isDownloaded = status === 'downloaded';
  const isUpToDate = status === 'not-available';
  const isError = status === 'error';
  const canAutoInstall = Boolean(updateState?.canAutoInstall);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  // Progressive fallback for browsers without native dialog closedby="any"
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg || 'closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!isDownloading && pressedOutside && outside(e)) {
        dlg.close();
      }
      pressedOutside = false;
    };

    dlg.addEventListener('pointerdown', onPointerDown);
    dlg.addEventListener('pointerup', onPointerUp);
    return () => {
      dlg.removeEventListener('pointerdown', onPointerDown);
      dlg.removeEventListener('pointerup', onPointerUp);
    };
  }, [isDownloading]);

  const releaseUrl = updateState?.releaseUrl || GITHUB_RELEASES_URL;
  const progress = updateState?.downloadProgress;
  const formattedCheckedAt = updateState?.lastCheckedAt
    ? new Date(updateState.lastCheckedAt).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

  const handleInstall = async (saveFirst: boolean) => {
    if (saveFirst) {
      setIsSavingBeforeInstall(true);
    }
    try {
      await installAppUpdate(saveFirst);
    } finally {
      setIsSavingBeforeInstall(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="studio-dialog update-dialog"
      aria-labelledby="update-modal-title"
      {...({ closedby: isDownloading ? 'closerequest' : 'any' } as Record<string, string>)}
      onClose={(e) => {
        e.currentTarget.returnValue = '';
        if (open) setOpen(false);
      }}
    >
      <div className="dialog-header">
        <h2 id="update-modal-title">Software Updates</h2>
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Close software updates dialog"
          onClick={() => setOpen(false)}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body">
        {updateState ? (
          <>
            <div className="update-meta-row">
              <div className="update-version-block">
                <span className="update-meta-label">Installed Version</span>
                <span className="update-version-value">v{updateState.currentVersion}</span>
              </div>
              <span className="update-mode-pill">
                {describeInstallMode(updateState.installMode)}
              </span>
            </div>

            {isChecking && (
              <div className="update-status-card info" role="status">
                <RefreshCw size={16} className="spin" aria-hidden="true" />
                <div>
                  <strong>Checking GitHub Releases…</strong>
                  <p>Looking for newer versions of Dice Chaos Masters.</p>
                </div>
              </div>
            )}

            {isUpToDate && (
              <div className="update-status-card ok" role="status">
                <CheckCircle2 size={16} aria-hidden="true" />
                <div>
                  <strong>You&apos;re up to date</strong>
                  <p>
                    Dice Chaos Masters v{updateState.currentVersion} is the latest available version
                    {formattedCheckedAt ? ` (checked at ${formattedCheckedAt})` : ''}.
                  </p>
                </div>
              </div>
            )}

            {isAvailable && updateState.availableVersion && (
              <div className="update-status-card accent" role="status">
                <Sparkles size={16} aria-hidden="true" />
                <div>
                  <strong>
                    {updateState.releaseName || `Version v${updateState.availableVersion} is available`}
                  </strong>
                  <p>
                    {canAutoInstall
                      ? `Ready to download v${updateState.availableVersion} and verify SHA-512 integrity before installing.`
                      : `Version v${updateState.availableVersion} is live on GitHub Releases. Download the matching package below to upgrade.`}
                  </p>
                </div>
              </div>
            )}

            {isDownloading && (
              <div className="panel-section">
                <div className="field-label-line">
                  <span style={{ fontWeight: 700, fontSize: 12.5 }}>
                    Downloading v{updateState.availableVersion ?? 'update'}…
                  </span>
                  <span className="field-value">
                    {progress ? `${Math.round(progress.percent)}%` : 'Starting…'}
                  </span>
                </div>
                <progress
                  className="export-progress"
                  max={100}
                  value={progress ? Math.round(progress.percent) : undefined}
                />
                {progress && progress.total > 0 && (
                  <div className="update-progress-meta">
                    <span>
                      {formatBytes(progress.transferred)} / {formatBytes(progress.total)}
                    </span>
                    {progress.bytesPerSecond > 0 && (
                      <span>{formatBytes(progress.bytesPerSecond)}/s</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {isDownloaded && (
              <div className="update-status-card ok" role="status">
                <CheckCircle2 size={16} aria-hidden="true" />
                <div>
                  <strong>
                    Update v{updateState.availableVersion ?? ''} downloaded and verified
                  </strong>
                  <p>
                    Restart Dice Chaos Masters to install now, or close normally later to install on
                    exit.
                  </p>
                </div>
              </div>
            )}

            {isDownloaded && isDirty && (
              <div className="update-dirty-guard" role="alert">
                <AlertTriangle size={15} aria-hidden="true" />
                <div>
                  <strong>You have unsaved project changes.</strong>
                  <p>
                    Save your current <code>.dcproj</code> before restarting so no die dimensions,
                    fonts, or face edits are lost.
                  </p>
                </div>
              </div>
            )}

            {isError && (
              <div className="status-badge warn" role="alert">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>{updateState.errorMessage || 'Could not check GitHub for updates.'}</span>
              </div>
            )}

            {status === 'idle' && (
              <p className="update-helper-text">
                Check GitHub Releases for newer builds, CAD fixes, and studio improvements.
                {formattedCheckedAt ? ` Last checked at ${formattedCheckedAt}.` : ''}
              </p>
            )}

            {updateState.releaseNotes.length > 0 && (isAvailable || isDownloading || isDownloaded) && (
              <details className="panel-section panel-accordion" open>
                <summary className="accordion-summary">
                  <span className="accordion-title">
                    What&apos;s New in v{updateState.availableVersion}
                  </span>
                  <span className="update-notes-count">
                    {updateState.releaseNotes.length}{' '}
                    {updateState.releaseNotes.length === 1 ? 'note' : 'notes'}
                  </span>
                </summary>
                <div className="accordion-body">
                  <ul className="update-notes-list">
                    {updateState.releaseNotes.map((line, index) => (
                      <li key={`${index}-${line.slice(0, 24)}`}>{line.replace(/^•\s*/, '')}</li>
                    ))}
                  </ul>
                </div>
              </details>
            )}

            <section className="panel-section update-prefs-section">
              <h3 className="section-heading">Update Preferences</h3>
              <label className="update-pref-row">
                <input
                  type="checkbox"
                  checked={updateState.checkOnStartup}
                  onChange={(e) =>
                    void setUpdaterPreferences({ checkOnStartup: e.target.checked })
                  }
                />
                <span>
                  <strong>Check for updates automatically on launch</strong>
                  <small>Quietly checks GitHub in the background without blocking startup.</small>
                </span>
              </label>

              <label
                className={`update-pref-row ${updateState.isPrereleaseBuild ? 'locked' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={updateState.includePrereleases}
                  disabled={updateState.isPrereleaseBuild}
                  onChange={(e) =>
                    void setUpdaterPreferences({ includePrereleases: e.target.checked })
                  }
                />
                <span>
                  <strong>Include Public Beta / Pre-Release builds</strong>
                  <small>
                    {updateState.isPrereleaseBuild
                      ? 'Automatically enabled while running a Public Beta build so you receive new beta and stable updates.'
                      : 'Opt in to early beta builds before stable releases ship.'}
                  </small>
                </span>
              </label>
            </section>
          </>
        ) : (
          <div className="update-status-card info" role="status">
            <Sparkles size={16} aria-hidden="true" />
            <div>
              <strong>Desktop Self-Updater</strong>
              <p>
                {isDesktopRuntime()
                  ? 'Connecting to the desktop updater service…'
                  : 'Automatic in-app updates run in the installed Dice Chaos Masters desktop app. Grab desktop builds from GitHub Releases.'}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="dialog-footer update-dialog-footer">
        <button
          type="button"
          className="btn btn-link"
          onClick={() => void openExternalUrl(releaseUrl)}
        >
          GitHub Releases <ExternalLink size={12} aria-hidden="true" />
        </button>

        <div className="update-footer-actions">
          <button type="button" className="btn" onClick={() => setOpen(false)}>
            {isDownloading ? 'Hide' : 'Close'}
          </button>

          {isDownloaded && isDirty ? (
            <>
              <button
                type="button"
                className="btn"
                disabled={isSavingBeforeInstall}
                onClick={() => void handleInstall(false)}
              >
                Restart Without Saving
              </button>
              <button
                type="button"
                className="btn btn-primary"
                autoFocus
                disabled={isSavingBeforeInstall}
                onClick={() => void handleInstall(true)}
              >
                <Save size={14} aria-hidden="true" />
                {isSavingBeforeInstall ? 'Saving…' : 'Save & Restart to Update'}
              </button>
            </>
          ) : isDownloaded ? (
            <button
              type="button"
              className="btn btn-primary"
              autoFocus
              onClick={() => void handleInstall(false)}
            >
              <RotateCw size={14} aria-hidden="true" />
              Restart &amp; Install
            </button>
          ) : isAvailable && canAutoInstall ? (
            <button
              type="button"
              className="btn btn-primary"
              autoFocus
              onClick={() => void downloadAppUpdate()}
            >
              <Download size={14} aria-hidden="true" />
              Download Update
            </button>
          ) : isAvailable && updateState?.manualDownloadUrl ? (
            <button
              type="button"
              className="btn btn-primary"
              autoFocus
              onClick={() => void openExternalUrl(updateState.manualDownloadUrl!)}
            >
              <Download size={14} aria-hidden="true" />
              {updateState.manualDownloadLabel || 'Download Installer'}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              autoFocus
              disabled={!updateState || isChecking || isDownloading}
              onClick={() => void checkForUpdates(false)}
            >
              <RefreshCw size={14} className={isChecking ? 'spin' : undefined} aria-hidden="true" />
              {isChecking ? 'Checking…' : 'Check for Updates'}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
