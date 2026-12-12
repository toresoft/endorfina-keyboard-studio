import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme } from 'electron';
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
import { installGracefulQuit } from './gracefulQuit';
import { KeyboardService } from './hid/keyboardService';

let mainWindow: BrowserWindow | null = null;
/** Creato in app.whenReady(): serve la lingua di sistema già al primo avvio, per i nomi dei profili di esempio. */
let service: KeyboardService;

/** Sfondo della finestra prima che il CSS sia caricato: deve coincidere con --bg-root dei due temi. */
const WINDOW_BG = { dark: '#0b0e14', light: '#f4f6fa' } as const;

function currentWindowBackground(): string {
  return WINDOW_BG[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'];
}

/** themeSource 'system' segue il tema dell'OS; 'light'/'dark' forzano prefers-color-scheme nel renderer. */
function applyThemePreference(prefs: AppPreferences): void {
  if (nativeTheme.themeSource !== prefs.theme) nativeTheme.themeSource = prefs.theme;
}

function sendSnapshotToRenderer(snapshot: AppSnapshot): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('endorfina:snapshot', snapshot);
  }
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: currentWindowBackground(),
    title: 'endorfina Keyboard Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('endorfina:get-snapshot', () => service.getSnapshot());
  ipcMain.handle('endorfina:set-preferences', async (_e, partial: Partial<AppPreferences>) => {
    const snap = await service.updatePreferences(partial);
    applyThemePreference(snap.store.preferences);
    return snap;
  });
  ipcMain.handle('endorfina:scan-devices', () => service.scanDevices());
  ipcMain.handle('endorfina:connect-hardware', (_e, devicePath?: string) =>
    service.connectHardware(devicePath)
  );
  ipcMain.handle('endorfina:connect-demo', (_e, pid?: number) =>
    service.connectDemo(pid)
  );
  ipcMain.handle('endorfina:read-device', () => service.readSettingsFromDevice());
  ipcMain.handle('endorfina:sync-device', () => service.syncActiveProfileToDevice());

  ipcMain.handle('endorfina:update-light', (_e, partial: Partial<LightSettings>) =>
    service.updateLight(partial)
  );
  ipcMain.handle(
    'endorfina:update-custom-colors',
    (_e, groupIndex: number, updates: Record<number, RgbColor | null>) =>
      service.updateCustomKeyColors(groupIndex, updates)
  );
  ipcMain.handle(
    'endorfina:fill-custom-group',
    (_e, groupIndex: number, color: RgbColor | null) =>
      service.fillCustomGroup(groupIndex, color)
  );

  ipcMain.handle('endorfina:update-system', (_e, partial: Partial<SystemSettings>) =>
    service.updateSystem(partial)
  );
  ipcMain.handle(
    'endorfina:update-dual-function',
    (_e, partial: Partial<DualFunctionSettings>) =>
      service.updateDualFunction(partial)
  );

  ipcMain.handle(
    'endorfina:assign-key',
    (
      _e,
      keyIndex: number,
      tuple: KeyCodeTuple | null,
      macroBinding?: { macroId: string; stopMode: MacroStopMode; repeatCount: number } | null
    ) => service.assignKey(keyIndex, tuple, macroBinding)
  );
  ipcMain.handle('endorfina:reset-all-keys', () => service.resetAllKeys());

  ipcMain.handle('endorfina:select-profile', (_e, profileId: string) =>
    service.selectProfile(profileId)
  );
  ipcMain.handle('endorfina:create-profile', (_e, name: string) =>
    service.createProfile(name)
  );
  ipcMain.handle('endorfina:duplicate-profile', (_e, profileId: string) =>
    service.duplicateProfile(profileId)
  );
  ipcMain.handle('endorfina:rename-profile', (_e, profileId: string, name: string) =>
    service.renameProfile(profileId, name)
  );
  ipcMain.handle('endorfina:delete-profile', (_e, profileId: string) =>
    service.deleteProfile(profileId)
  );
  ipcMain.handle('endorfina:reset-profile', () => service.resetActiveProfile());

  ipcMain.handle('endorfina:export-profile-file', async () => {
    const win = mainWindow ?? undefined;
    const t = service.translator();
    const profile = service.getActiveProfile();
    const safeName = profile.name.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
    const res = await dialog.showSaveDialog(win as BrowserWindow, {
      title: t('dialogs.exportProfileTitle'),
      defaultPath: `${safeName || 'endorfina-profile'}.json`,
      filters: [{ name: t('dialogs.profileFilter'), extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { saved: false };
    fs.writeFileSync(res.filePath, service.exportActiveProfileJson(), 'utf8');
    return { saved: true, path: res.filePath };
  });

  ipcMain.handle('endorfina:import-profile-file', async () => {
    const win = mainWindow ?? undefined;
    const t = service.translator();
    const res = await dialog.showOpenDialog(win as BrowserWindow, {
      title: t('dialogs.importProfileTitle'),
      properties: ['openFile'],
      filters: [{ name: t('dialogs.profileFilter'), extensions: ['json'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const content = fs.readFileSync(res.filePaths[0], 'utf8');
    return service.importProfileJson(content);
  });

  ipcMain.handle('endorfina:save-macro', (_e, macro: MacroDefinition) =>
    service.saveMacro(macro)
  );
  ipcMain.handle('endorfina:delete-macro', (_e, macroId: string) =>
    service.deleteMacro(macroId)
  );

  ipcMain.handle(
    'endorfina:export-macro-file',
    async (_e, macroId: string, legacyFormat: boolean) => {
      const win = mainWindow ?? undefined;
      const t = service.translator();
      const ext = legacyFormat ? 'mac' : 'json';
      const res = await dialog.showSaveDialog(win as BrowserWindow, {
        title: t('dialogs.exportMacroTitle'),
        defaultPath: `macro.${ext}`,
        filters: [
          {
            name: legacyFormat ? t('dialogs.macroLegacyFilter') : t('dialogs.macroJsonFilter'),
            extensions: [ext],
          },
        ],
      });
      if (res.canceled || !res.filePath) return { saved: false };
      fs.writeFileSync(res.filePath, service.exportMacroJson(macroId, legacyFormat), 'utf8');
      return { saved: true, path: res.filePath };
    }
  );

  ipcMain.handle('endorfina:import-macro-file', async () => {
    const win = mainWindow ?? undefined;
    const t = service.translator();
    const res = await dialog.showOpenDialog(win as BrowserWindow, {
      title: t('dialogs.importMacroTitle'),
      properties: ['openFile'],
      filters: [{ name: t('dialogs.macroImportFilter'), extensions: ['json', 'mac'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const content = fs.readFileSync(res.filePaths[0], 'utf8');
    return service.importMacroJson(content);
  });

  ipcMain.handle('endorfina:clear-log', () => service.clearProtocolLog());
  ipcMain.handle('endorfina:get-udev-rule', () => service.getUdevRuleText());
  ipcMain.handle('endorfina:copy-text', (_e, text: string) => {
    clipboard.writeText(text);
    return true;
  });
}

app.whenReady().then(async () => {
  service = new KeyboardService(undefined, app.getPreferredSystemLanguages());
  service.subscribe(sendSnapshotToRenderer);
  applyThemePreference(service.getPreferences());
  nativeTheme.on('updated', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(currentWindowBackground());
    }
  });
  registerIpcHandlers();
  await service.initialize();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

// Chiude la tastiera solo dopo le scritture in corso: uscire tra BeginTx ed EndTx la lascerebbe
// in modalità configurazione, senza più inviare i tasti.
installGracefulQuit(app, async () => {
  if (service) await service.shutdown();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
