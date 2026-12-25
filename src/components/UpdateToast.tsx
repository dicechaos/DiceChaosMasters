import { useEffect, useRef, useState } from 'react';
import { Download, RotateCw, Sparkles, X } from 'lucide-react';
import { useDiceStore } from '../store/useDiceStore';

type PopoverEl = HTMLDivElement & {
  showPopover?: () => void;
  hidePopover?: () => void;
};

type DocumentWithAriaNotify = Document & {
  ariaNotify?: (message: string, options?: { priority?: 'normal' | 'high' }) => void;
};

export function UpdateToast() {
  const updateState = useDiceStore((s) => s.updateState);
  const dismissedKey = useDiceStore((s) => s.dismissedUpdateToastKey);
  const exportModalOpen = useDiceStore((s) => s.exportModalOpen);
  const shortcutsModalOpen = useDiceStore((s) => s.shortcutsModalOpen);
  const updateModalOpen = useDiceStore((s) => s.updateModalOpen);
  const tourOpen = useDiceStore((s) => s.tourOpen);
  const pendingRemoveDiceIds = useDiceStore((s) => s.pendingRemoveDiceIds);

  const setUpdateModalOpen = useDiceStore((s) => s.setUpdateModalOpen);
  const dismissUpdateToast = useDiceStore((s) => s.dismissUpdateToast);
  const installAppUpdate = useDiceStore((s) => s.installAppUpdate);
  const isDirty = useDiceStore((s) => s.isDirty);

  const toastRef = useRef<PopoverEl | null>(null);
  const announcedKeyRef = useRef<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const supportsNativePopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  const anyModalOpen =
    exportModalOpen ||
    shortcutsModalOpen ||
    updateModalOpen ||
    tourOpen ||
    Boolean(pendingRemoveDiceIds);

  const status = updateState?.status;
  const version = updateState?.availableVersion;
  const toastKey =
    (status === 'available' || status === 'downloaded') && version ? `${status}:${version}` : null;

  const shouldShow = Boolean(toastKey && dismissedKey !== toastKey && !anyModalOpen);
  const isDownloaded = status === 'downloaded';

  // Sync top-layer manual popover open/close without stealing keyboard focus
  useEffect(() => {
    const el = toastRef.current;
    if (!el || !supportsNativePopover) return;

    try {
      const isOpen = el.matches(':popover-open');
      if (shouldShow && !isOpen) {
        el.showPopover?.();
      } else if (!shouldShow && isOpen) {
        el.hidePopover?.();
      }
    } catch {
      // Ignore transient popover state errors
    }
  }, [shouldShow, supportsNativePopover]);

  // Announce newly surfaced toast once via ariaNotify() with aria-live fallback
  useEffect(() => {
    if (!shouldShow || !toastKey || !version) return;
    if (announcedKeyRef.current === toastKey) return;
    announcedKeyRef.current = toastKey;

    const message = isDownloaded
      ? `Dice Chaos Masters update v${version} is ready to install. Actions available.`
      : `Dice Chaos Masters update v${version} is available. Actions available.`;

    const doc = document as DocumentWithAriaNotify;
    if (typeof doc.ariaNotify === 'function') {
      doc.ariaNotify(message, { priority: 'normal' });
      setLiveAnnouncement('');
    } else {
      setLiveAnnouncement(message);
    }
  }, [shouldShow, toastKey, version, isDownloaded]);

  const handleDismiss = () => {
    if (!toastKey) return;
    const focusInside = Boolean(
      toastRef.current && document.activeElement && toastRef.current.contains(document.activeElement),
    );
    dismissUpdateToast(toastKey);
    if (focusInside) {
      const fallbackControl = document.querySelector<HTMLElement>(
        '.footer-update-pill, #dcm-project-menu-trigger',
      );
      fallbackControl?.focus();
    }
  };

  const handlePrimaryAction = () => {
    if (isDownloaded && !isDirty) {
      void installAppUpdate(false);
      return;
    }
    setUpdateModalOpen(true);
  };

  return (
    <div className="update-toast-region" role="region" aria-label="Application update notifications">
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <div
        ref={toastRef}
        id="dcm-update-toast"
        className={`update-toast ${!supportsNativePopover && shouldShow ? 'fallback-open' : ''}`}
        {...(supportsNativePopover
          ? ({ popover: 'manual' } as Record<string, string>)
          : { hidden: !shouldShow })}
      >
        <div className="update-toast-icon" aria-hidden="true">
          {isDownloaded ? <RotateCw size={15} /> : <Sparkles size={15} />}
        </div>

        <div className="update-toast-content">
          <div className="update-toast-title">
            {isDownloaded ? `Update v${version ?? ''} Ready` : `Update v${version ?? ''} Available`}
          </div>
          <div className="update-toast-desc">
            {isDownloaded
              ? isDirty
                ? 'Save your project and restart to install.'
                : 'Verified and ready to install on restart.'
              : updateState?.canAutoInstall
                ? 'A newer version of Dice Chaos Masters is available on GitHub.'
                : 'A newer build is ready to download from GitHub Releases.'}
          </div>
          <div className="update-toast-actions">
            <button
              type="button"
              className="btn btn-primary btn-compact"
              onClick={handlePrimaryAction}
            >
              {isDownloaded ? (
                <>
                  <RotateCw size={12} aria-hidden="true" />
                  {isDirty ? 'Review & Restart' : 'Restart & Install'}
                </>
              ) : (
                <>
                  <Download size={12} aria-hidden="true" />
                  View Update
                </>
              )}
            </button>
            <button
              type="button"
              className="btn btn-compact"
              popoverTarget="dcm-update-toast"
              popoverTargetAction="hide"
              onClick={handleDismiss}
            >
              Later
            </button>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-icon update-toast-close"
          aria-label="Close update notification"
          popoverTarget="dcm-update-toast"
          popoverTargetAction="hide"
          onClick={handleDismiss}
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
