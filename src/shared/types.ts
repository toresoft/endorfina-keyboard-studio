import type { LanguagePreference } from './i18n';
export type KeyboardFamily = 'K80' | 'K82' | 'K87' | 'K89' | 'K90';

export interface KeyboardModelSpec {
  vid: number;
  pid: number;
  internalName: string;
  displayName: string;
  family: KeyboardFamily;
  region: 'US' | 'DE' | 'IT' | 'CZ' | 'NORDIC' | 'HU' | 'FR';
  edition: 'Standard' | 'Pudding Black' | 'Pudding Onyx White';
  panelIndex: number;
  hasVolumeWheel: boolean;
  hasDualFunction: boolean;
  formFactor: 'Full-Size' | 'TKL' | '75%' | '60% Compact';
}

export interface KeyVisual {
  keyIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export interface KeyboardLayoutSpec {
  panelIndex: number;
  region: string;
  width: number;
  height: number;
  keys: KeyVisual[];
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/** Etichette di direzione (Fx) usate dal software originale per ciascuna modalità. */
export type DirectionKind = 'horizontal' | 'circular' | 'vertical' | 'radial';

export interface LightModeSpec {
  id: number; // firmware value in DefaultLightName[0]
  name: string;
  supportsColor: boolean;
  supportsMultiColor: boolean;
  supportsSpeed: boolean;
  supportsDirection: boolean;
  directionKind?: DirectionKind;
  /** L'effetto nasce dalla pressione dei tasti (Reaction, Ripples, Traverse). */
  isReactive?: boolean;
  isCustomPerKey?: boolean;
}

export interface LightSettings {
  mode: number; // LightModeSpec.id (1..18, 20)
  brightness: number; // 0..getMaxBrightness(model): 5 su Thock, 4 su Omnis/TKL
  speed: number; // 0..4 (UI speed; wire uses 4 - speed)
  direction: number; // 0 | 1, significato dato da LightModeSpec.directionKind
  multiColor: boolean;
  color: RgbColor;
  zzccMode: number; // 0..3 (Surmount sub-mode)
  customGroup: number; // 0..4
}

export type PollingRateValue = 0 | 1 | 2 | 3; // 0=1000Hz, 1=500Hz, 2=250Hz, 3=125Hz

export interface SystemSettings {
  pollingRate: PollingRateValue;
  nKeyRollover: boolean; // Key6Flag: 1 = N-Key, 0 = 6-Key
  winLock: boolean; // WinFlag
  wasdSwap: boolean; // WFlag / KeyWToLeft
}

export interface DualFunctionSettings {
  key1ToF1: boolean; // 1..= -> F1..F12
  keyYToPrint: boolean; // Y/U/I.. -> Print/Home/PgUp
  keyWToLeft: boolean; // WASD -> Arrows (shared with WFlag in buf[19])
  altRToLeft: boolean; // RAlt/Menu/RCtrl/RShift -> Arrows
}

/**
 * 3-byte hardware key assignment [b0, b1, b2], equivalent to 24-bit integer (b0<<16)|(b1<<8)|b2.
 */
export type KeyCodeTuple = [number, number, number];

export type MacroStopMode =
  | 'regular' // 0x70, idx, 0
  | 'release-stop' // 0x70, idx, 1
  | 'toggle' // 0x70, idx, 2
  | 'release-immediate' // 0x70, idx, 3
  | 'fixed-count'; // 0x71, idx, count

export type MacroEventKind = 'key' | 'modifier' | 'mouse-button' | 'mouse-x' | 'mouse-y';

export interface MacroEvent {
  id: string;
  kind: MacroEventKind;
  action: 'down' | 'up';
  button: number; // HID usage (key), modifier bitmask (modifier), mouse mask (mouse-button), signed delta (mouse-x/y)
  delayMs: number; // uint16 (0..65535)
  label?: string;
}

export interface MacroDefinition {
  id: string;
  name: string;
  events: MacroEvent[];
  createdAt: number;
  updatedAt: number;
}

export interface KeyboardProfile {
  id: string;
  name: string;
  slotIndex: number; // 0..2, ordinale del profilo; il firmware riceve comunque le impostazioni all'indirizzo 0
  light: LightSettings;
  system: SystemSettings;
  dualFunction: DualFunctionSettings;
  /** Map from UI keyIndex (0..125) to 3-byte KeyCodeTuple. Missing keys use default from TABLE_69ACD0. */
  keyOverrides: Record<number, KeyCodeTuple>;
  /** For keys assigned to a macro (b0 = 0x70 or 0x71), binds UI keyIndex -> macroId so compact hardware indices are computed on sync. */
  macroBindings: Record<number, { macroId: string; stopMode: MacroStopMode; repeatCount: number }>;
  /** 5 custom per-key RGB groups (0..4): each maps UI keyIndex -> RgbColor */
  customRgbGroups: Record<number, Record<number, RgbColor>>;
}

export interface DetectedHidDevice {
  path: string;
  vid: number;
  pid: number;
  productName: string;
  model: KeyboardModelSpec | null;
  isVendorInterface: boolean;
  usagePage: number | null;
  usage: number | null;
  reportId: number | null;
  accessible: boolean;
  permissionError: string | null;
}

export interface FirmwareDeviceInfo {
  rawHex: string;
  keyCount: number; // devInfo[5]
  macroMaxBytes: number; // devInfo[6] * 128
  firmwareBytes: number[];
}

export interface ProtocolLogEntry {
  id: number;
  timestamp: number;
  direction: 'TX' | 'RX' | 'INFO' | 'ERR';
  opcode: number | null;
  opcodeName: string;
  hex: string;
  summary: string;
}

export interface ConnectionStatus {
  connected: boolean;
  mode: 'hardware' | 'demo' | 'disconnected';
  devicePath: string | null;
  model: KeyboardModelSpec;
  firmwareInfo: FirmwareDeviceInfo | null;
  activeHardwareSlot: number; // indice di profilo onboard letto all'indirizzo 0 della EEPROM (0 dopo una scrittura)
  detectedDevices: DetectedHidDevice[];
  permissionHintNeeded: boolean;
  lastSyncAt: number | null;
  lastError: string | null;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface AppPreferences {
  language: LanguagePreference;
  theme: ThemePreference;
}

export interface PersistedAppStore {
  version: number;
  preferences: AppPreferences;
  selectedModelPid: number;
  activeProfileId: string;
  profiles: KeyboardProfile[];
  macros: MacroDefinition[];
}

export interface AppSnapshot {
  connection: ConnectionStatus;
  store: PersistedAppStore;
  protocolLog: ProtocolLogEntry[];
  /** Lingue preferite del sistema operativo, in ordine (da app.getPreferredSystemLanguages()). */
  systemLanguages: string[];
}
