import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppPreferences,
  AppSnapshot,
  DualFunctionSettings,
  KeyCodeTuple,
  LightSettings,
  MacroDefinition,
  MacroStopMode,
  RgbColor,
  SystemSettings,
} from '../shared/types';

export interface EndorfinaBridgeApi {
  getSnapshot: () => Promise<AppSnapshot>;
  onSnapshot: (callback: (snapshot: AppSnapshot) => void) => () => void;
  setPreferences: (partial: Partial<AppPreferences>) => Promise<AppSnapshot>;
  scanDevices: () => Promise<AppSnapshot>;
  connectHardware: (devicePath?: string) => Promise<AppSnapshot>;
  connectDemo: (pid?: number) => Promise<AppSnapshot>;
  readDevice: () => Promise<AppSnapshot>;
  syncDevice: () => Promise<AppSnapshot>;
  updateLight: (partial: Partial<LightSettings>) => Promise<AppSnapshot>;
  updateCustomColors: (
    groupIndex: number,
    updates: Record<number, RgbColor | null>
  ) => Promise<AppSnapshot>;
  fillCustomGroup: (groupIndex: number, color: RgbColor | null) => Promise<AppSnapshot>;
  updateSystem: (partial: Partial<SystemSettings>) => Promise<AppSnapshot>;
  updateDualFunction: (partial: Partial<DualFunctionSettings>) => Promise<AppSnapshot>;
  assignKey: (
    keyIndex: number,
    tuple: KeyCodeTuple | null,
    macroBinding?: { macroId: string; stopMode: MacroStopMode; repeatCount: number } | null
  ) => Promise<AppSnapshot>;
  resetAllKeys: () => Promise<AppSnapshot>;
  selectProfile: (profileId: string) => Promise<AppSnapshot>;
  createProfile: (name: string) => Promise<AppSnapshot>;
  duplicateProfile: (profileId: string) => Promise<AppSnapshot>;
  renameProfile: (profileId: string, name: string) => Promise<AppSnapshot>;
  deleteProfile: (profileId: string) => Promise<AppSnapshot>;
  resetProfile: () => Promise<AppSnapshot>;
  exportProfileFile: () => Promise<{ saved: boolean; path?: string }>;
  importProfileFile: () => Promise<AppSnapshot | null>;
  saveMacro: (macro: MacroDefinition) => Promise<AppSnapshot>;
  deleteMacro: (macroId: string) => Promise<AppSnapshot>;
  exportMacroFile: (
    macroId: string,
    legacyFormat: boolean
  ) => Promise<{ saved: boolean; path?: string }>;
  importMacroFile: () => Promise<AppSnapshot | null>;
  clearLog: () => Promise<AppSnapshot>;
  getUdevRule: () => Promise<string>;
  copyText: (text: string) => Promise<boolean>;
}

const api: EndorfinaBridgeApi = {
  getSnapshot: () => ipcRenderer.invoke('endorfina:get-snapshot'),
  onSnapshot: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, snapshot: AppSnapshot) => {
      callback(snapshot);
    };
    ipcRenderer.on('endorfina:snapshot', handler);
    return () => ipcRenderer.removeListener('endorfina:snapshot', handler);
  },
  setPreferences: (partial) => ipcRenderer.invoke('endorfina:set-preferences', partial),
  scanDevices: () => ipcRenderer.invoke('endorfina:scan-devices'),
  connectHardware: (devicePath) => ipcRenderer.invoke('endorfina:connect-hardware', devicePath),
  connectDemo: (pid) => ipcRenderer.invoke('endorfina:connect-demo', pid),
  readDevice: () => ipcRenderer.invoke('endorfina:read-device'),
  syncDevice: () => ipcRenderer.invoke('endorfina:sync-device'),
  updateLight: (partial) => ipcRenderer.invoke('endorfina:update-light', partial),
  updateCustomColors: (groupIndex, updates) =>
    ipcRenderer.invoke('endorfina:update-custom-colors', groupIndex, updates),
  fillCustomGroup: (groupIndex, color) =>
    ipcRenderer.invoke('endorfina:fill-custom-group', groupIndex, color),
  updateSystem: (partial) => ipcRenderer.invoke('endorfina:update-system', partial),
  updateDualFunction: (partial) => ipcRenderer.invoke('endorfina:update-dual-function', partial),
  assignKey: (keyIndex, tuple, macroBinding) =>
    ipcRenderer.invoke('endorfina:assign-key', keyIndex, tuple, macroBinding),
  resetAllKeys: () => ipcRenderer.invoke('endorfina:reset-all-keys'),
  selectProfile: (profileId) => ipcRenderer.invoke('endorfina:select-profile', profileId),
  createProfile: (name) => ipcRenderer.invoke('endorfina:create-profile', name),
  duplicateProfile: (profileId) => ipcRenderer.invoke('endorfina:duplicate-profile', profileId),
  renameProfile: (profileId, name) => ipcRenderer.invoke('endorfina:rename-profile', profileId, name),
  deleteProfile: (profileId) => ipcRenderer.invoke('endorfina:delete-profile', profileId),
  resetProfile: () => ipcRenderer.invoke('endorfina:reset-profile'),
  exportProfileFile: () => ipcRenderer.invoke('endorfina:export-profile-file'),
  importProfileFile: () => ipcRenderer.invoke('endorfina:import-profile-file'),
  saveMacro: (macro) => ipcRenderer.invoke('endorfina:save-macro', macro),
  deleteMacro: (macroId) => ipcRenderer.invoke('endorfina:delete-macro', macroId),
  exportMacroFile: (macroId, legacyFormat) =>
    ipcRenderer.invoke('endorfina:export-macro-file', macroId, legacyFormat),
  importMacroFile: () => ipcRenderer.invoke('endorfina:import-macro-file'),
  clearLog: () => ipcRenderer.invoke('endorfina:clear-log'),
  getUdevRule: () => ipcRenderer.invoke('endorfina:get-udev-rule'),
  copyText: (text) => ipcRenderer.invoke('endorfina:copy-text', text),
};

contextBridge.exposeInMainWorld('endorfinaApi', api);
