export interface DesktopFontInfo {
  id: string;
  name: string;
  family: string;
  filePath: string;
}

export interface BundleExportFile {
  relativePath: string;
  bytes: Uint8Array;
}

export type UpdaterInstallMode =
  | 'nsis'
  | 'portable'
  | 'appimage'
  | 'deb'
  | 'mac-signed'
  | 'mac-unsigned'
  | 'dev';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'not-available'
  | 'error';

export interface UpdateProgressInfo {
  percent: number;
  transferred: number;
  total: number;
  bytesPerSecond: number;
}

export interface UpdateStateSnapshot {
  status: UpdateStatus;
  currentVersion: string;
  installMode: UpdaterInstallMode;
  canAutoInstall: boolean;
  includePrereleases: boolean;
  isPrereleaseBuild: boolean;
  checkOnStartup: boolean;
  availableVersion?: string;
  releaseName?: string;
  releaseDate?: string;
  releaseUrl?: string;
  manualDownloadUrl?: string;
  manualDownloadLabel?: string;
  releaseNotes: string[];
  downloadProgress?: UpdateProgressInfo;
  lastCheckedAt?: string;
  errorMessage?: string;
  isManualCheck: boolean;
}

export interface UpdaterPreferencesPatch {
  checkOnStartup?: boolean;
  includePrereleases?: boolean;
}

export interface DesktopBridgeAPI {
  platform: string;
  isDesktop: boolean;
  fonts: {
    listSystem: () => Promise<DesktopFontInfo[]>;
    readFile: (filePath: string) => Promise<Uint8Array>;
    readBundled: (fileName: string) => Promise<Uint8Array>;
  };
  project: {
    openDialog: () => Promise<{
      canceled: boolean;
      filePath?: string;
      name?: string;
      bytes?: Uint8Array;
    }>;
    saveDialog: (
      suggestedName: string,
      bytes: Uint8Array,
      existingPath?: string | null,
    ) => Promise<{
      canceled: boolean;
      filePath?: string;
      name?: string;
    }>;
    autoSave: (filePath: string, bytes: Uint8Array) => Promise<boolean>;
    setDirtyState: (state: {
      isDirty: boolean;
      filePath?: string | null;
      setName?: string;
    }) => void;
    onSaveAndQuit: (cb: () => void) => () => void;
    confirmQuitClean: () => void;
    consumePendingOpenFile: () => Promise<{
      filePath: string;
      name: string;
      bytes: Uint8Array;
    } | null>;
    onOpenExternalFile: (
      cb: (payload: { filePath: string; name: string; bytes: Uint8Array }) => void,
    ) => () => void;
  };
  export: {
    writeBundle: (
      folderName: string,
      files: BundleExportFile[],
    ) => Promise<{ canceled: boolean; outputDir?: string; count?: number }>;
    saveBytesFile: (
      suggestedName: string,
      bytes: Uint8Array,
    ) => Promise<{ canceled: boolean; filePath?: string }>;
  };
  shell: {
    openExternal: (url: string) => Promise<boolean>;
  };
  updater: {
    getState: () => Promise<UpdateStateSnapshot>;
    checkForUpdates: (manual?: boolean) => Promise<UpdateStateSnapshot>;
    downloadUpdate: () => Promise<{ ok: boolean; error?: string }>;
    installNow: (options?: {
      bypassDirtyGuard?: boolean;
    }) => Promise<{ ok: boolean; reason?: string }>;
    setPreferences: (patch: UpdaterPreferencesPatch) => Promise<UpdateStateSnapshot>;
    onStateChange: (cb: (state: UpdateStateSnapshot) => void) => () => void;
  };
}
