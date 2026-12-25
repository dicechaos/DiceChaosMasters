import { contextBridge, ipcRenderer } from 'electron';
import type {
  BundleExportFile,
  DesktopBridgeAPI,
  DesktopFontInfo,
  UpdaterPreferencesPatch,
  UpdateStateSnapshot,
} from '../../src/types/desktop';

const api: DesktopBridgeAPI = {
  platform: process.platform,
  isDesktop: true,
  fonts: {
    listSystem: () => ipcRenderer.invoke('fonts:listSystem') as Promise<DesktopFontInfo[]>,
    readFile: (filePath: string) => ipcRenderer.invoke('fonts:readFile', filePath) as Promise<Uint8Array>,
    readBundled: (fileName: string) =>
      ipcRenderer.invoke('fonts:readBundled', fileName) as Promise<Uint8Array>,
  },
  project: {
    openDialog: () => ipcRenderer.invoke('project:openDialog'),
    saveDialog: (suggestedName: string, bytes: Uint8Array, existingPath?: string | null) =>
      ipcRenderer.invoke('project:saveDialog', suggestedName, bytes, existingPath),
    autoSave: (filePath: string, bytes: Uint8Array) =>
      ipcRenderer.invoke('project:autoSave', filePath, bytes),
    setDirtyState: (state) => ipcRenderer.send('project:setDirtyState', state),
    onSaveAndQuit: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on('project:save-and-quit', listener);
      return () => {
        ipcRenderer.removeListener('project:save-and-quit', listener);
      };
    },
    confirmQuitClean: () => ipcRenderer.send('project:confirmQuitClean'),
    consumePendingOpenFile: () => ipcRenderer.invoke('project:consumePendingOpenFile'),
    onOpenExternalFile: (
      cb: (payload: { filePath: string; name: string; bytes: Uint8Array }) => void,
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: { filePath: string; name: string; bytes: Uint8Array },
      ) => cb(payload);
      ipcRenderer.on('project:open-external-file', listener);
      return () => {
        ipcRenderer.removeListener('project:open-external-file', listener);
      };
    },
  },
  export: {
    writeBundle: (folderName: string, files: BundleExportFile[]) =>
      ipcRenderer.invoke('export:writeBundle', folderName, files),
    saveBytesFile: (suggestedName: string, bytes: Uint8Array) =>
      ipcRenderer.invoke('export:saveBytesFile', suggestedName, bytes),
  },
  shell: {
    openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  },
  updater: {
    getState: () => ipcRenderer.invoke('updater:getState') as Promise<UpdateStateSnapshot>,
    checkForUpdates: (manual?: boolean) =>
      ipcRenderer.invoke('updater:check', Boolean(manual)) as Promise<UpdateStateSnapshot>,
    downloadUpdate: () =>
      ipcRenderer.invoke('updater:download') as Promise<{ ok: boolean; error?: string }>,
    installNow: (options?: { bypassDirtyGuard?: boolean }) =>
      ipcRenderer.invoke('updater:installNow', options) as Promise<{
        ok: boolean;
        reason?: string;
      }>,
    setPreferences: (patch: UpdaterPreferencesPatch) =>
      ipcRenderer.invoke('updater:setPreferences', patch) as Promise<UpdateStateSnapshot>,
    onStateChange: (cb: (state: UpdateStateSnapshot) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: UpdateStateSnapshot) => cb(state);
      ipcRenderer.on('updater:state-changed', listener);
      return () => {
        ipcRenderer.removeListener('updater:state-changed', listener);
      };
    },
  },
};

contextBridge.exposeInMainWorld('api', api);
