import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_MODEL,
  getBrightnessScale,
  getLayoutForModel,
  getMaxBrightness,
  LIGHT_MODE_BY_ID,
  MODEL_BY_PID,
} from '../../shared/models';
import type {
  AppSnapshot,
  ConnectionStatus,
  DetectedHidDevice,
  DualFunctionSettings,
  FirmwareDeviceInfo,
  KeyboardModelSpec,
  KeyboardProfile,
  KeyCodeTuple,
  LightSettings,
  MacroDefinition,
  MacroStopMode,
  PersistedAppStore,
  ProtocolLogEntry,
  RgbColor,
  SystemSettings,
  AppPreferences,
  ThemePreference,
} from '../../shared/types';
import {
  createTranslator,
  i18nError,
  LANGUAGE_PREFERENCES,
  localizeErrorMessage,
  resolveLocale,
  type Translator,
} from '../../shared/i18n';
import {
  buildHardwareKeyMaps,
  decodePerKeyRgbBuffer,
  decodeProfileSettings,
  encodeKeyMatrixAndMacros,
  encodeMacroTable,
  encodePerKeyRgbBuffer,
  encodeProfileSettings,
  HardwareKeyMaps,
  SETTINGS_SIZE,
  SETTINGS_SLOT_STRIDE,
  SETTINGS_WRITE_ADDRESS,
} from '../protocol/sonixProtocol';
import {
  discoverLinuxEndorfyDevices,
  LinuxHidrawTransport,
  SonixHidClient,
  VirtualKeyboardTransport,
} from './hidTransport';

const MAX_LOG_ENTRIES = 200;
/** La versione 2 ha portato la luminosità da 0..4 a 0..5 (livello massimo del firmware Thock). */
const STORE_VERSION = 3;
const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark'];
/** Cartella di configurazione dell'app: coincide con la userData di Electron, ricavata dal nome in package.json. */
export const CONFIG_DIR_NAME = 'endorfina-keyboard-studio';
/** Cartella usata dalle versioni 1.0.x, quando il software si chiamava endorfy-keyboard-studio. */
export const LEGACY_CONFIG_DIR_NAME = 'endorfy-keyboard-studio';

/**
 * Porta i profili salvati nella nuova cartella di configurazione: copia lo store della versione
 * precedente se quello nuovo non esiste ancora, senza toccare l'originale.
 * Restituisce true solo se la copia è stata fatta.
 */
export function migrateLegacyStore(legacyStorePath: string, storePath: string): boolean {
  try {
    if (fs.existsSync(storePath) || !fs.existsSync(legacyStorePath)) return false;
    fs.copyFileSync(legacyStorePath, storePath, fs.constants.COPYFILE_EXCL);
    return true;
  } catch {
    // Store precedente non leggibile: si parte dai valori predefiniti
    return false;
  }
}

function defaultLightSettings(): LightSettings {
  return {
    mode: 1, // Corrugated
    brightness: 5, // livello massimo del firmware (4 su Omnis/TKL, dove viene limitato)
    speed: 2,
    direction: 0,
    multiColor: true,
    color: { r: 255, g: 107, b: 26 },
    zzccMode: 0,
    customGroup: 0,
  };
}

function defaultSystemSettings(): SystemSettings {
  return {
    pollingRate: 0, // 1000 Hz
    nKeyRollover: true,
    winLock: false,
    wasdSwap: false,
  };
}

function defaultDualFunctionSettings(): DualFunctionSettings {
  return {
    key1ToF1: false,
    keyYToPrint: false,
    keyWToLeft: false,
    altRToLeft: false,
  };
}

function emptyCustomGroups(): Record<number, Record<number, RgbColor>> {
  return { 0: {}, 1: {}, 2: {}, 3: {}, 4: {} };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Porta le impostazioni luce a valori validi per il modello: sono accettate solo le 19 modalità
 * del catalogo; il vecchio "Spento" (24) diventa Statico con luminosità 0.
 */
export function normalizeLightSettings(
  light: Partial<LightSettings>,
  model: KeyboardModelSpec
): LightSettings {
  const merged: LightSettings = { ...defaultLightSettings(), ...light };
  const maxBrightness = getMaxBrightness(model);
  let mode = Math.round(merged.mode);
  let brightness = clamp(Math.round(merged.brightness), 0, maxBrightness);

  if (mode === 24) {
    mode = 6;
    brightness = 0;
  } else if (!LIGHT_MODE_BY_ID[mode]) {
    mode = 6;
  }

  return {
    mode,
    brightness,
    speed: clamp(Math.round(merged.speed), 0, 4),
    direction: merged.direction ? 1 : 0,
    multiColor: Boolean(merged.multiColor),
    color: { r: merged.color.r & 0xff, g: merged.color.g & 0xff, b: merged.color.b & 0xff },
    zzccMode: clamp(Math.round(merged.zzccMode), 0, 3),
    customGroup: clamp(Math.round(merged.customGroup), 0, 4),
  };
}

export function createDefaultProfile(name: string, slotIndex: number): KeyboardProfile {
  return {
    id: crypto.randomUUID(),
    name,
    slotIndex,
    light: defaultLightSettings(),
    system: defaultSystemSettings(),
    dualFunction: defaultDualFunctionSettings(),
    keyOverrides: {},
    macroBindings: {},
    customRgbGroups: emptyCustomGroups(),
  };
}

function defaultPreferences(): AppPreferences {
  return { language: 'system', theme: 'system' };
}

/** Riporta ai default i campi mancanti o non validi, senza perdere quelli validi. */
export function normalizePreferences(raw: Partial<AppPreferences> | undefined): AppPreferences {
  const prefs = defaultPreferences();
  if (raw && (LANGUAGE_PREFERENCES as readonly unknown[]).includes(raw.language)) {
    prefs.language = raw.language as AppPreferences['language'];
  }
  if (raw && (THEME_PREFERENCES as readonly unknown[]).includes(raw.theme)) {
    prefs.theme = raw.theme as ThemePreference;
  }
  return prefs;
}

function createInitialStore(t: Translator, selectedModelPid = DEFAULT_MODEL.pid): PersistedAppStore {
  const p1 = createDefaultProfile(t('defaults.profileGaming'), 0);
  const p2 = createDefaultProfile(t('defaults.profileWork'), 1);
  p2.light.mode = 6; // Static
  p2.light.multiColor = false;
  p2.light.color = { r: 255, g: 255, b: 255 };
  const p3 = createDefaultProfile(t('defaults.profileCustom'), 2);
  p3.light.mode = 20; // Custom
  // Evidenzia WASD e Frecce in arancione sul profilo 3
  for (const k of [44, 64, 65, 66, 96, 113, 114, 115]) {
    p3.customRgbGroups[0][k] = { r: 255, g: 107, b: 26 };
  }

  const sampleMacro: MacroDefinition = {
    id: crypto.randomUUID(),
    name: t('defaults.sampleMacro'),
    events: [
      { id: crypto.randomUUID(), kind: 'modifier', action: 'down', button: 0x01, delayMs: 15, label: 'LCtrl' },
      { id: crypto.randomUUID(), kind: 'key', action: 'down', button: 0x16, delayMs: 25, label: 'S' },
      { id: crypto.randomUUID(), kind: 'key', action: 'up', button: 0x16, delayMs: 15, label: 'S' },
      { id: crypto.randomUUID(), kind: 'modifier', action: 'up', button: 0x01, delayMs: 10, label: 'LCtrl' },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  return {
    version: STORE_VERSION,
    preferences: defaultPreferences(),
    selectedModelPid,
    activeProfileId: p1.id,
    profiles: [p1, p2, p3],
    macros: [sampleMacro],
  };
}

/** Parti del profilo che possono essere inviate alla tastiera. */
type SyncTarget = 'light' | 'settings' | 'keyMatrix' | 'full';

export class KeyboardService {
  private storePath: string;
  private store: PersistedAppStore;
  private client: SonixHidClient | null = null;
  private model: KeyboardModelSpec = DEFAULT_MODEL;
  private firmwareInfo: FirmwareDeviceInfo | null = null;
  private defaultKeyMatrix: Uint8Array = new Uint8Array(0);
  private hardwareMaps: HardwareKeyMaps = {
    uiToHw: new Map(),
    hwToUi: new Map(),
    uiToLed: new Map(),
  };
  private detectedDevices: DetectedHidDevice[] = [];
  private activeHardwareSlot = 0;
  private lastSyncAt: number | null = null;
  private lastError: string | null = null;
  private protocolLog: ProtocolLogEntry[] = [];
  private listeners = new Set<(snapshot: AppSnapshot) => void>();
  /** Coda delle operazioni sul dispositivo: una alla volta, anche con richieste IPC concorrenti. */
  private opChain: Promise<unknown> = Promise.resolve();
  private lightSyncQueued = false;
  private lightNeedsCustomLed = false;
  private lightWaiters: Array<(snapshot: AppSnapshot) => void> = [];

  private systemLanguages: string[];

  constructor(configDir?: string, systemLanguages: readonly string[] = []) {
    this.systemLanguages = [...systemLanguages];
    const dir = configDir ?? path.join(os.homedir(), '.config', CONFIG_DIR_NAME);
    fs.mkdirSync(dir, { recursive: true });
    this.storePath = path.join(dir, 'store.json');
    if (configDir === undefined) {
      migrateLegacyStore(
        path.join(os.homedir(), '.config', LEGACY_CONFIG_DIR_NAME, 'store.json'),
        this.storePath
      );
    }
    this.store = this.loadStore();
    this.model = MODEL_BY_PID[this.store.selectedModelPid] ?? DEFAULT_MODEL;
  }

  subscribe(listener: (snapshot: AppSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    const snap = this.getSnapshot();
    for (const l of this.listeners) {
      l(snap);
    }
  }

  private pushLog(entry: ProtocolLogEntry): void {
    this.protocolLog.push(entry);
    if (this.protocolLog.length > MAX_LOG_ENTRIES) {
      this.protocolLog.splice(0, this.protocolLog.length - MAX_LOG_ENTRIES);
    }
  }

  private addInfoLog(summary: string, direction: 'INFO' | 'ERR' = 'INFO'): void {
    this.pushLog({
      id: (this.protocolLog[this.protocolLog.length - 1]?.id ?? 0) + 1,
      timestamp: Date.now(),
      direction,
      opcode: null,
      opcodeName: 'SYS',
      hex: '',
      summary,
    });
  }

  private loadStore(): PersistedAppStore {
    try {
      if (fs.existsSync(this.storePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf8')) as PersistedAppStore;
        if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
          // normalizeStore modifica l'oggetto letto: la versione originale va letta prima
          const loadedVersion = parsed.version;
          const store = this.normalizeStore(parsed);
          if (store.version !== loadedVersion) this.saveStore(store);
          return store;
        }
      }
    } catch {
      // fallback to defaults
    }
    const initial = createInitialStore(this.translator());
    this.saveStore(initial);
    return initial;
  }

  private normalizeStore(store: PersistedAppStore): PersistedAppStore {
    const model = MODEL_BY_PID[store.selectedModelPid] ?? DEFAULT_MODEL;
    // Prima della versione 2 il massimo della luminosità era 4: corrisponde al 5 del firmware Thock.
    const legacyBrightness = (store.version ?? 1) < 2 && getMaxBrightness(model) > 4;
    for (const p of store.profiles) {
      const light: Partial<LightSettings> = { ...p.light };
      if (legacyBrightness && light.brightness === 4) light.brightness = 5;
      p.light = normalizeLightSettings(light, model);
      p.customRgbGroups = { ...emptyCustomGroups(), ...(p.customRgbGroups ?? {}) };
      p.keyOverrides = p.keyOverrides ?? {};
      p.macroBindings = p.macroBindings ?? {};
    }
    store.preferences = normalizePreferences(store.preferences);
    store.version = STORE_VERSION;
    if (!store.profiles.some((p) => p.id === store.activeProfileId)) {
      store.activeProfileId = store.profiles[0].id;
    }
    return store;
  }

  private saveStore(store: PersistedAppStore = this.store): void {
    try {
      fs.writeFileSync(this.storePath, JSON.stringify(store, null, 2), 'utf8');
    } catch {
      // ignore persistence errors
    }
  }

  /** Traduttore nella lingua scelta dall'utente (o in quella di sistema). */
  translator(): Translator {
    const pref = this.store?.preferences?.language ?? 'system';
    return createTranslator(resolveLocale(pref, this.systemLanguages));
  }

  /** lastError nella lingua corrente, per il log del protocollo. */
  private localizedLastError(): string {
    return this.lastError ? localizeErrorMessage(this.lastError, this.translator()) : '';
  }

  getPreferences(): AppPreferences {
    return { ...this.store.preferences };
  }

  setSystemLanguages(languages: readonly string[]): void {
    this.systemLanguages = [...languages];
  }

  async updatePreferences(partial: Partial<AppPreferences>): Promise<AppSnapshot> {
    // si applicano solo i campi validi: un valore non valido non deve azzerare quello salvato
    const valid = normalizePreferences(partial);
    const next = { ...this.store.preferences };
    if (partial.language !== undefined && valid.language === partial.language) next.language = valid.language;
    if (partial.theme !== undefined && valid.theme === partial.theme) next.theme = valid.theme;
    this.store.preferences = next;
    this.saveStore();
    this.notify();
    return this.getSnapshot();
  }

  getActiveProfile(): KeyboardProfile {
    return (
      this.store.profiles.find((p) => p.id === this.store.activeProfileId) ??
      this.store.profiles[0]
    );
  }

  getSnapshot(): AppSnapshot {
    const vendorDevices = this.detectedDevices.filter((d) => d.isVendorInterface);
    const permissionHintNeeded =
      vendorDevices.length > 0 && vendorDevices.every((d) => !d.accessible);

    const connection: ConnectionStatus = {
      connected: this.client !== null && this.client.transport.isOpen(),
      mode: this.client ? this.client.transport.mode : 'disconnected',
      devicePath: this.client ? this.client.transport.devicePath : null,
      model: this.model,
      firmwareInfo: this.firmwareInfo,
      activeHardwareSlot: this.activeHardwareSlot,
      detectedDevices: this.detectedDevices,
      permissionHintNeeded,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
    };

    return {
      connection,
      store: this.store,
      protocolLog: this.protocolLog.slice(-120),
      systemLanguages: [...this.systemLanguages],
    };
  }

  /** Esegue `fn` quando tutte le operazioni sul dispositivo precedenti sono terminate. */
  private runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.opChain.then(fn, fn);
    this.opChain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async initialize(): Promise<AppSnapshot> {
    this.detectedDevices = discoverLinuxEndorfyDevices();
    const accessibleVendor = this.detectedDevices.find((d) => d.isVendorInterface && d.accessible);

    if (accessibleVendor) {
      try {
        await this.connectHardware(accessibleVendor.path);
        return this.getSnapshot();
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        this.addInfoLog(this.translator()('log.demoFallback', { error: this.localizedLastError() }), 'ERR');
      }
    }

    // Se una tastiera reale è stata rilevata (anche senza permessi udev), seleziona quel modello in Demo!
    const detectedModel = this.detectedDevices.find((d) => d.model)?.model;
    const demoModel = detectedModel ?? this.model;
    await this.connectDemo(demoModel.pid);
    return this.getSnapshot();
  }

  async scanDevices(): Promise<AppSnapshot> {
    this.detectedDevices = discoverLinuxEndorfyDevices();
    this.addInfoLog(this.translator()('log.scanDone', { count: this.detectedDevices.length }));
    this.notify();
    return this.getSnapshot();
  }

  async disconnect(): Promise<void> {
    await this.runExclusive(() => this.disconnectNow());
  }

  /**
   * Chiusura dell'app: aspetta che finiscano le operazioni in coda (così nessuna transazione resta
   * aperta) e chiude il dispositivo. Dopo `timeoutMs` chiude comunque, per non bloccare l'uscita.
   */
  async shutdown(timeoutMs = 3000): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
    });
    try {
      await Promise.race([this.disconnect(), timeout]);
    } finally {
      clearTimeout(timer);
    }
    if (this.client) {
      await this.client.transport.close();
      this.client = null;
    }
  }

  private async disconnectNow(): Promise<void> {
    if (this.client) {
      await this.client.transport.close();
      this.client = null;
    }
  }

  async connectHardware(devicePath?: string): Promise<AppSnapshot> {
    return this.runExclusive(() => this.connectHardwareNow(devicePath));
  }

  private async connectHardwareNow(devicePath?: string): Promise<AppSnapshot> {
    this.detectedDevices = discoverLinuxEndorfyDevices();
    const target = devicePath
      ? this.detectedDevices.find((d) => d.path === devicePath)
      : this.detectedDevices.find((d) => d.isVendorInterface && d.accessible);

    if (!target) {
      throw i18nError('errors.noAccessibleKeyboard');
    }
    if (!target.accessible) {
      throw i18nError('errors.insufficientPermissions', { path: target.path });
    }

    await this.disconnectNow();
    const transport = new LinuxHidrawTransport(target.path);
    await transport.open();
    this.model = target.model ?? DEFAULT_MODEL;
    this.store.selectedModelPid = this.model.pid;
    this.saveStore();

    this.client = new SonixHidClient(transport, (entry) => this.pushLog(entry));
    this.lastError = null;
    this.addInfoLog(
      this.translator()('log.connectedHardware', { model: this.model.displayName, path: target.path })
    );
    await this.performInitHandshake(true);
    this.notify();
    return this.getSnapshot();
  }

  async connectDemo(pid?: number): Promise<AppSnapshot> {
    return this.runExclusive(() => this.connectDemoNow(pid));
  }

  private async connectDemoNow(pid?: number): Promise<AppSnapshot> {
    await this.disconnectNow();
    const chosen = (pid !== undefined ? MODEL_BY_PID[pid] : undefined) ?? this.model ?? DEFAULT_MODEL;
    this.model = chosen;
    this.store.selectedModelPid = chosen.pid;
    this.saveStore();

    const transport = new VirtualKeyboardTransport(chosen);
    await transport.open();
    this.client = new SonixHidClient(transport, (entry) => this.pushLog(entry));
    this.lastError = null;
    this.addInfoLog(
      this.translator()('log.demoActive', {
        model: chosen.displayName,
        pid: chosen.pid.toString(16).padStart(4, '0').toUpperCase(),
      })
    );
    await this.performInitHandshake(false);
    this.notify();
    return this.getSnapshot();
  }

  /**
   * Sequenza esatta di CEevisionKeyboardDevice::InitDevice (0x4985c0) + 0x49a6a0:
   * BeginTx (0x01) -> GetDeviceInfo (0x03) -> ReadKeyMatrix (0x07) -> ReadLedMap (0x1B) -> EndTx (0x02)
   * Seguita opzionalmente da ReadSettings (0x05) per sincronizzare lo stato corrente hardware.
   * Chiamata sempre all'interno della coda delle operazioni sul dispositivo.
   */
  private async performInitHandshake(readFromHardware: boolean): Promise<void> {
    if (!this.client) return;
    const client = this.client;
    await client.withTransaction(async () => {
      this.firmwareInfo = await client.getDeviceInfo();
      const keyCount = this.firmwareInfo.keyCount;
      this.defaultKeyMatrix = await client.readKeyMatrix(keyCount * 3);
      const ledMap = await client.readLedMap(keyCount);
      this.hardwareMaps = buildHardwareKeyMaps(this.defaultKeyMatrix, ledMap, keyCount);
    });

    if (readFromHardware) {
      await this.readSettingsNow();
    } else {
      // In modalità demo, popola la EEPROM virtuale con il profilo corrente dell'app
      await this.applyToDevice('full');
    }
  }

  async readSettingsFromDevice(): Promise<AppSnapshot> {
    return this.runExclusive(() => this.readSettingsNow());
  }

  private async readSettingsNow(): Promise<AppSnapshot> {
    if (!this.client) return this.getSnapshot();
    try {
      // Il byte all'indirizzo 0 è il profilo onboard attivo. Il software originale leggerebbe poi il
      // blocco a slot * 0x1F (0x4987a4), ma sulla Thock i blocchi stanno a passo 0x40 e quel byte
      // vale 0: le impostazioni si leggono quindi dall'indirizzo 0, come fa anche l'originale.
      const slotBuf = await this.client.readSettings(1, 0);
      const slot = slotBuf[0] ?? 0;
      this.activeHardwareSlot = slot;
      const raw = await this.client.readSettings(SETTINGS_SIZE, slot * SETTINGS_SLOT_STRIDE);
      const decoded = decodeProfileSettings(raw, getMaxBrightness(this.model));

      const profile = this.getActiveProfile();
      profile.light = normalizeLightSettings({ ...profile.light, ...decoded.light }, this.model);
      profile.system = decoded.system;
      profile.dualFunction = decoded.dualFunction;

      if (profile.light.mode === 20 && this.firmwareInfo) {
        const customBuf = await this.client.readCustomLed(
          this.firmwareInfo.keyCount * 3,
          profile.light.customGroup
        );
        profile.customRgbGroups[profile.light.customGroup] = decodePerKeyRgbBuffer(
          customBuf,
          this.hardwareMaps
        );
      }

      this.saveStore();
      this.lastSyncAt = Date.now();
      this.lastError = null;
      this.addInfoLog(this.translator()('log.settingsRead', { slot }));
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.addInfoLog(this.translator()('log.readError', { error: this.localizedLastError() }), 'ERR');
    }
    this.notify();
    return this.getSnapshot();
  }

  /**
   * Invia alla tastiera le parti richieste del profilo attivo, come nel software originale:
   * - impostazioni luce/sistema: WriteSettings (0x06), sempre all'indirizzo 0 (0x49a420);
   * - modalità Custom: colori per-tasto con WriteCustomLed (0x0B), senza transazione (0x4a8180);
   * - mappa tasti e macro: WriteKeyMatrix (0x09) e WriteMacroTable (0x15).
   * Chiamata sempre all'interno della coda delle operazioni sul dispositivo.
   */
  private async applyToDevice(target: SyncTarget): Promise<AppSnapshot> {
    if (!this.client || !this.firmwareInfo) return this.getSnapshot();
    const client = this.client;
    const profile = this.getActiveProfile();
    const keyCount = this.firmwareInfo.keyCount;
    let summary = '';

    try {
      if (target === 'light' || target === 'settings' || target === 'full') {
        // In modalità Custom il software originale invia prima i colori per-tasto (0x49d3b0 →
        // 0x4a8180) e poi le impostazioni: la tastiera entra nella modalità 20 con i colori già a bordo.
        if (profile.light.mode === 20 && target !== 'settings') {
          const groupColors = profile.customRgbGroups[profile.light.customGroup] ?? {};
          const rgbBuf = encodePerKeyRgbBuffer(
            groupColors,
            this.hardwareMaps,
            keyCount,
            getBrightnessScale(this.model, profile.light.brightness)
          );
          await this.client.writeCustomLed(rgbBuf, 0);
        }

        const settingsBuf = encodeProfileSettings(
          profile.light,
          profile.system,
          profile.dualFunction,
          getMaxBrightness(this.model)
        );
        await client.withTransaction(() => client.writeSettings(settingsBuf, SETTINGS_WRITE_ADDRESS));
        this.activeHardwareSlot = 0;
        summary = this.translator()('log.syncLightSummary', {
          mode: profile.light.mode,
          brightness: profile.light.brightness,
        });
      }

      if (target === 'keyMatrix' || target === 'full') {
        const { keyMatrix, usedMacros } = encodeKeyMatrixAndMacros(
          profile,
          this.store.macros,
          this.defaultKeyMatrix,
          this.hardwareMaps,
          keyCount
        );

        await client.withTransaction(() => client.writeKeyMatrix(keyMatrix, 0));

        if (usedMacros.length > 0) {
          const encoded = encodeMacroTable(usedMacros, this.firmwareInfo.macroMaxBytes);
          if (encoded.overflowBytes > 0) {
            throw i18nError('errors.macroTooLarge', {
              size: encoded.overflowBytes,
              max: this.firmwareInfo.macroMaxBytes,
            });
          }
          await client.withTransaction(() => client.writeMacroTable(encoded.buffer));
        }
        const keySummary = this.translator()('log.syncKeySummary', {
          keys: Object.keys(profile.keyOverrides).length,
          macros: usedMacros.length,
        });
        summary = summary ? `${summary}, ${keySummary}` : keySummary;
      }

      this.lastSyncAt = Date.now();
      this.lastError = null;
      this.addInfoLog(this.translator()('log.profileApplied', { name: profile.name, summary }));
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.addInfoLog(this.translator()('log.syncError', { error: this.localizedLastError() }), 'ERR');
    }

    this.notify();
    return this.getSnapshot();
  }

  /**
   * Le modifiche rapide e ripetute alla luce (slider, colore) confluiscono in una sola
   * scrittura: mentre una è in corso le successive aspettano e viene inviato lo stato più recente.
   */
  private requestLightSync(includeCustomLed: boolean): Promise<AppSnapshot> {
    return new Promise((resolve) => {
      this.lightWaiters.push(resolve);
      this.lightNeedsCustomLed = this.lightNeedsCustomLed || includeCustomLed;
      if (this.lightSyncQueued) return;
      this.lightSyncQueued = true;
      void this.runExclusive(async () => {
        this.lightSyncQueued = false;
        const target: SyncTarget = this.lightNeedsCustomLed ? 'light' : 'settings';
        this.lightNeedsCustomLed = false;
        const waiters = this.lightWaiters.splice(0);
        const snapshot = await this.applyToDevice(target);
        waiters.forEach((w) => w(snapshot));
      });
    });
  }

  async syncActiveProfileToDevice(): Promise<AppSnapshot> {
    return this.runExclusive(() => this.applyToDevice('full'));
  }

  // === Mutazioni profilo & store ===

  async updateLight(partial: Partial<LightSettings>): Promise<AppSnapshot> {
    const profile = this.getActiveProfile();
    const next: LightSettings = { ...profile.light, ...partial };
    // Selezionare un colore primario esplicito disattiva sempre il flag multiColor
    if (partial.color !== undefined && partial.multiColor === undefined) {
      next.multiColor = false;
    }
    const modeSpec = LIGHT_MODE_BY_ID[next.mode];
    if (modeSpec && modeSpec.supportsColor && !modeSpec.supportsMultiColor) {
      next.multiColor = false;
    }
    profile.light = normalizeLightSettings(next, this.model);
    this.saveStore();
    return this.requestLightSync(true);
  }

  async updateCustomKeyColors(
    groupIndex: number,
    updates: Record<number, RgbColor | null>
  ): Promise<AppSnapshot> {
    const profile = this.getActiveProfile();
    if (!profile.customRgbGroups[groupIndex]) {
      profile.customRgbGroups[groupIndex] = {};
    }
    const group = profile.customRgbGroups[groupIndex];
    for (const [kStr, color] of Object.entries(updates)) {
      const k = Number(kStr);
      if (color === null) {
        delete group[k];
      } else {
        group[k] = color;
      }
    }
    profile.light.mode = 20;
    profile.light.customGroup = groupIndex;
    this.saveStore();
    return this.requestLightSync(true);
  }

  async fillCustomGroup(groupIndex: number, color: RgbColor | null): Promise<AppSnapshot> {
    const profile = this.getActiveProfile();
    const layout = getLayoutForModel(this.model);
    const next: Record<number, RgbColor> = {};
    if (color !== null) {
      for (const k of layout.keys) {
        next[k.keyIndex] = { ...color };
      }
    }
    profile.customRgbGroups[groupIndex] = next;
    profile.light.mode = 20;
    profile.light.customGroup = groupIndex;
    this.saveStore();
    return this.requestLightSync(true);
  }

  async updateSystem(partial: Partial<SystemSettings>): Promise<AppSnapshot> {
    const profile = this.getActiveProfile();
    profile.system = { ...profile.system, ...partial };
    if (partial.wasdSwap !== undefined) {
      profile.dualFunction.keyWToLeft = partial.wasdSwap;
    }
    this.saveStore();
    return this.requestLightSync(false);
  }

  async updateDualFunction(partial: Partial<DualFunctionSettings>): Promise<AppSnapshot> {
    const profile = this.getActiveProfile();
    profile.dualFunction = { ...profile.dualFunction, ...partial };
    if (partial.keyWToLeft !== undefined) {
      profile.system.wasdSwap = partial.keyWToLeft;
    }
    this.saveStore();
    return this.requestLightSync(false);
  }

  async assignKey(
    keyIndex: number,
    tuple: KeyCodeTuple | null,
    macroBinding?: { macroId: string; stopMode: MacroStopMode; repeatCount: number } | null
  ): Promise<AppSnapshot> {
    const profile = this.getActiveProfile();
    if (macroBinding) {
      profile.macroBindings[keyIndex] = macroBinding;
      delete profile.keyOverrides[keyIndex];
    } else {
      delete profile.macroBindings[keyIndex];
      if (tuple === null) {
        delete profile.keyOverrides[keyIndex];
      } else {
        profile.keyOverrides[keyIndex] = tuple;
      }
    }
    this.saveStore();
    return this.runExclusive(() => this.applyToDevice('keyMatrix'));
  }

  async resetAllKeys(): Promise<AppSnapshot> {
    const profile = this.getActiveProfile();
    profile.keyOverrides = {};
    profile.macroBindings = {};
    this.saveStore();
    return this.runExclusive(() => this.applyToDevice('keyMatrix'));
  }

  // === Gestione profili ===

  async selectProfile(profileId: string): Promise<AppSnapshot> {
    if (!this.store.profiles.some((p) => p.id === profileId)) {
      return this.getSnapshot();
    }
    this.store.activeProfileId = profileId;
    this.saveStore();
    return this.syncActiveProfileToDevice();
  }

  async createProfile(name: string): Promise<AppSnapshot> {
    const slot = this.store.profiles.length % 3;
    const p = createDefaultProfile(name.trim() || `Profilo ${this.store.profiles.length + 1}`, slot);
    this.store.profiles.push(p);
    this.store.activeProfileId = p.id;
    this.saveStore();
    return this.syncActiveProfileToDevice();
  }

  async duplicateProfile(profileId: string): Promise<AppSnapshot> {
    const src = this.store.profiles.find((p) => p.id === profileId);
    if (!src) return this.getSnapshot();
    const copy: KeyboardProfile = JSON.parse(JSON.stringify(src));
    copy.id = crypto.randomUUID();
    copy.name = this.translator()('defaults.copyName', { name: src.name });
    copy.slotIndex = this.store.profiles.length % 3;
    this.store.profiles.push(copy);
    this.store.activeProfileId = copy.id;
    this.saveStore();
    return this.syncActiveProfileToDevice();
  }

  async renameProfile(profileId: string, name: string): Promise<AppSnapshot> {
    const p = this.store.profiles.find((x) => x.id === profileId);
    if (p && name.trim()) {
      p.name = name.trim();
      this.saveStore();
    }
    this.notify();
    return this.getSnapshot();
  }

  async deleteProfile(profileId: string): Promise<AppSnapshot> {
    if (this.store.profiles.length <= 1) return this.getSnapshot();
    this.store.profiles = this.store.profiles.filter((p) => p.id !== profileId);
    if (this.store.activeProfileId === profileId) {
      this.store.activeProfileId = this.store.profiles[0].id;
    }
    this.saveStore();
    return this.syncActiveProfileToDevice();
  }

  async resetActiveProfile(): Promise<AppSnapshot> {
    const idx = this.store.profiles.findIndex((p) => p.id === this.store.activeProfileId);
    if (idx < 0) return this.getSnapshot();
    const old = this.store.profiles[idx];
    const fresh = createDefaultProfile(old.name, old.slotIndex);
    fresh.id = old.id;
    this.store.profiles[idx] = fresh;
    this.saveStore();
    return this.syncActiveProfileToDevice();
  }

  importProfileJson(rawJson: string): AppSnapshot {
    const parsed = JSON.parse(rawJson) as Partial<KeyboardProfile>;
    if (!parsed || !parsed.light || !parsed.system) {
      throw i18nError('errors.invalidProfileJson');
    }
    const base = createDefaultProfile(parsed.name || this.translator()('defaults.importedProfile'), this.store.profiles.length % 3);
    const imported: KeyboardProfile = {
      ...base,
      ...parsed,
      id: crypto.randomUUID(),
      light: normalizeLightSettings({ ...base.light, ...parsed.light }, this.model),
      system: { ...base.system, ...parsed.system },
      dualFunction: { ...base.dualFunction, ...(parsed.dualFunction ?? {}) },
      keyOverrides: parsed.keyOverrides ?? {},
      macroBindings: parsed.macroBindings ?? {},
      customRgbGroups: { ...emptyCustomGroups(), ...(parsed.customRgbGroups ?? base.customRgbGroups) },
    };
    this.store.profiles.push(imported);
    this.store.activeProfileId = imported.id;
    this.saveStore();
    this.notify();
    return this.getSnapshot();
  }

  exportActiveProfileJson(): string {
    return JSON.stringify(this.getActiveProfile(), null, 2);
  }

  // === Gestione Macro ===

  async saveMacro(macro: MacroDefinition): Promise<AppSnapshot> {
    const idx = this.store.macros.findIndex((m) => m.id === macro.id);
    const updated: MacroDefinition = { ...macro, updatedAt: Date.now() };
    if (idx >= 0) {
      this.store.macros[idx] = updated;
    } else {
      this.store.macros.push(updated);
    }
    this.saveStore();
    return this.runExclusive(() => this.applyToDevice('keyMatrix'));
  }

  async deleteMacro(macroId: string): Promise<AppSnapshot> {
    this.store.macros = this.store.macros.filter((m) => m.id !== macroId);
    for (const p of this.store.profiles) {
      for (const [k, b] of Object.entries(p.macroBindings)) {
        if (b.macroId === macroId) {
          delete p.macroBindings[Number(k)];
        }
      }
    }
    this.saveStore();
    return this.runExclusive(() => this.applyToDevice('keyMatrix'));
  }

  async importMacroJson(rawJson: string): Promise<AppSnapshot> {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    let macro: MacroDefinition;

    if (Array.isArray(parsed.Events)) {
      // Compatibilità con i file .mac del software ufficiale ({ Events: [{ Action, Button, Delay, Type }] })
      const events = (parsed.Events as Array<Record<string, unknown>>).map((e) => {
        const t = Number(e.Type ?? 0x0a);
        const kind =
          t === 0x09
            ? 'modifier'
            : t === 0x01
              ? 'mouse-button'
              : t === 0x04
                ? 'mouse-x'
                : t === 0x05
                  ? 'mouse-y'
                  : 'key';
        return {
          id: crypto.randomUUID(),
          kind: kind as MacroDefinition['events'][number]['kind'],
          action: (String(e.Action).toLowerCase() === 'down' ? 'down' : 'up') as 'down' | 'up',
          button: Number(e.Button ?? 0),
          delayMs: Number(e.Delay ?? 15),
        };
      });
      macro = {
        id: crypto.randomUUID(),
        name: String(parsed.Name ?? this.translator()('defaults.importedMacroLegacy')),
        events,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    } else if (Array.isArray(parsed.events)) {
      macro = {
        id: crypto.randomUUID(),
        name: String(parsed.name ?? this.translator()('defaults.importedMacro')),
        events: (parsed.events as MacroDefinition['events']).map((ev) => ({
          ...ev,
          id: ev.id || crypto.randomUUID(),
        })),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    } else {
      throw i18nError('errors.unknownMacroFormat');
    }

    this.store.macros.push(macro);
    this.saveStore();
    this.notify();
    return this.getSnapshot();
  }

  exportMacroJson(macroId: string, legacyFormat = false): string {
    const macro = this.store.macros.find((m) => m.id === macroId);
    if (!macro) throw i18nError('errors.macroNotFound');
    if (legacyFormat) {
      return JSON.stringify(
        {
          Name: macro.name,
          Events: macro.events.map((ev) => ({
            Action: ev.action,
            Button: ev.button,
            Delay: String(ev.delayMs),
            Type:
              ev.kind === 'modifier'
                ? 0x09
                : ev.kind === 'mouse-button'
                  ? 0x01
                  : ev.kind === 'mouse-x'
                    ? 0x04
                    : ev.kind === 'mouse-y'
                      ? 0x05
                      : 0x0a,
          })),
        },
        null,
        2
      );
    }
    return JSON.stringify(macro, null, 2);
  }

  clearProtocolLog(): AppSnapshot {
    this.protocolLog = [];
    this.notify();
    return this.getSnapshot();
  }

  getUdevRuleText(): string {
    return [
      '# Regole udev per tutte le tastiere cablate Endorfy (VID 3299)',
      '# Prefisso 70- per essere valutate prima di 73-seat-late.rules (TAG+="uaccess")',
      'SUBSYSTEM=="hidraw", SUBSYSTEMS=="hid", KERNELS=="0003:3299:*", MODE="0660", TAG+="uaccess"',
      'SUBSYSTEM=="hidraw", SUBSYSTEMS=="usb", ATTRS{idVendor}=="3299", MODE="0660", TAG+="uaccess"',
      'SUBSYSTEM=="usb", ATTRS{idVendor}=="3299", MODE="0660", TAG+="uaccess"',
    ].join('\n');
  }
}
