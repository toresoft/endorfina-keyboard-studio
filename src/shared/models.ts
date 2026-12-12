import type { MessageKey, Translator } from './i18n';
import keyLayoutsRaw from './generated/keyLayouts.json';
import keyMatrixTableRaw from './generated/keyMatrixTable.json';
import type {
  DirectionKind,
  KeyboardLayoutSpec,
  KeyboardModelSpec,
  KeyCodeTuple,
  LightModeSpec,
  RgbColor,
} from './types';

// Tabelle e limiti di luminosità del firmware, riesportati per avere un unico catalogo condiviso
export {
  ANIMATION_TICK_MS,
  getAnimationFamily,
  getBrightnessScale,
  getBrightnessTable,
  getMaxBrightness,
} from './animationTables';
export type { AnimationFamily, BrightnessTable } from './animationTables';

export const ENDORFY_VID = 0x3299;

/**
 * Tabella completa dei 35 modelli di tastiere cablate Endorfy estratti da
 * Endorfy Wired Keyboards.exe (v1.0.3.0, 0x404100..0x407500 e 0x496670..0x496aa0).
 */
export const ENDORFY_MODELS: KeyboardModelSpec[] = [
  // === K87 — Endorfy Thock (Full-Size 104/105 tasti con rotella volume) ===
  {
    vid: ENDORFY_VID, pid: 0x00a2, internalName: 'keyboard_K87_YDL',
    displayName: 'Endorfy Thock (IT)', family: 'K87', region: 'IT',
    edition: 'Standard', panelIndex: 14, hasVolumeWheel: true, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x0076, internalName: 'keyboard_K87_US',
    displayName: 'Endorfy Thock (US)', family: 'K87', region: 'US',
    edition: 'Standard', panelIndex: 6, hasVolumeWheel: true, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x0079, internalName: 'keyboard_K87_DE',
    displayName: 'Endorfy Thock (DE)', family: 'K87', region: 'DE',
    edition: 'Standard', panelIndex: 11, hasVolumeWheel: true, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x007b, internalName: 'keyboard_K87_BLACKDE',
    displayName: 'Endorfy Thock Pudding (DE)', family: 'K87', region: 'DE',
    edition: 'Pudding Black', panelIndex: 12, hasVolumeWheel: true, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x008d, internalName: 'keyboard_K87_JK',
    displayName: 'Endorfy Thock (CZ/SK)', family: 'K87', region: 'CZ',
    edition: 'Standard', panelIndex: 10, hasVolumeWheel: true, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x0093, internalName: 'keyboard_K87_BO',
    displayName: 'Endorfy Thock (Nordic)', family: 'K87', region: 'NORDIC',
    edition: 'Standard', panelIndex: 9, hasVolumeWheel: true, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x009b, internalName: 'keyboard_K87_XYL',
    displayName: 'Endorfy Thock (HU)', family: 'K87', region: 'HU',
    edition: 'Standard', panelIndex: 13, hasVolumeWheel: true, hasDualFunction: false, formFactor: 'Full-Size',
  },

  // === K90 — Endorfy Thock 75% (82/83 tasti con rotella volume) ===
  {
    vid: ENDORFY_VID, pid: 0x0038, internalName: 'keyboard_K90_US',
    displayName: 'Endorfy Thock 75% (US)', family: 'K90', region: 'US',
    edition: 'Standard', panelIndex: 7, hasVolumeWheel: true, hasDualFunction: false, formFactor: '75%',
  },
  {
    vid: ENDORFY_VID, pid: 0x00a1, internalName: 'keyboard_K90_YDL',
    displayName: 'Endorfy Thock 75% (IT)', family: 'K90', region: 'IT',
    edition: 'Standard', panelIndex: 17, hasVolumeWheel: true, hasDualFunction: false, formFactor: '75%',
  },
  {
    vid: ENDORFY_VID, pid: 0x008c, internalName: 'keyboard_K90_JK',
    displayName: 'Endorfy Thock 75% (CZ/SK)', family: 'K90', region: 'CZ',
    edition: 'Standard', panelIndex: 18, hasVolumeWheel: true, hasDualFunction: false, formFactor: '75%',
  },
  {
    vid: ENDORFY_VID, pid: 0x0095, internalName: 'keyboard_K90_BO',
    displayName: 'Endorfy Thock 75% (Nordic)', family: 'K90', region: 'NORDIC',
    edition: 'Standard', panelIndex: 15, hasVolumeWheel: true, hasDualFunction: false, formFactor: '75%',
  },
  {
    vid: ENDORFY_VID, pid: 0x009a, internalName: 'keyboard_K90_XYL',
    displayName: 'Endorfy Thock 75% (HU)', family: 'K90', region: 'HU',
    edition: 'Standard', panelIndex: 16, hasVolumeWheel: true, hasDualFunction: false, formFactor: '75%',
  },

  // === K89 — Endorfy Thock Compact (60% 61 tasti con DualFunction) ===
  {
    vid: ENDORFY_VID, pid: 0x0033, internalName: 'keyboard_K89_US',
    displayName: 'Endorfy Thock Compact 60% (US)', family: 'K89', region: 'US',
    edition: 'Standard', panelIndex: 8, hasVolumeWheel: false, hasDualFunction: true, formFactor: '60% Compact',
  },

  // === K82 — Endorfy Thock TKL (87/88 tasti) ===
  {
    vid: ENDORFY_VID, pid: 0x0041, internalName: 'keyboard_K82_US',
    displayName: 'Endorfy Thock TKL (US)', family: 'K82', region: 'US',
    edition: 'Standard', panelIndex: 0, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x004e, internalName: 'keyboard_K82_YDL',
    displayName: 'Endorfy Thock TKL (IT)', family: 'K82', region: 'IT',
    edition: 'Standard', panelIndex: 26, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x0042, internalName: 'keyboard_K82_DE',
    displayName: 'Endorfy Thock TKL (DE)', family: 'K82', region: 'DE',
    edition: 'Standard', panelIndex: 23, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x0045, internalName: 'keyboard_K82_JK',
    displayName: 'Endorfy Thock TKL (CZ/SK)', family: 'K82', region: 'CZ',
    edition: 'Standard', panelIndex: 22, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x0048, internalName: 'keyboard_K82_FW',
    displayName: 'Endorfy Thock TKL (FR)', family: 'K82', region: 'FR',
    edition: 'Standard', panelIndex: 0, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x004b, internalName: 'keyboard_K82_XYL',
    displayName: 'Endorfy Thock TKL (HU)', family: 'K82', region: 'HU',
    edition: 'Standard', panelIndex: 25, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x0051, internalName: 'keyboard_K82_BO',
    displayName: 'Endorfy Thock TKL (Nordic)', family: 'K82', region: 'NORDIC',
    edition: 'Standard', panelIndex: 24, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x0054, internalName: 'keyboard_K82_BLACK',
    displayName: 'Endorfy Thock TKL Pudding (US)', family: 'K82', region: 'US',
    edition: 'Pudding Black', panelIndex: 2, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x0056, internalName: 'keyboard_K82_BLACKDE',
    displayName: 'Endorfy Thock TKL Pudding (DE)', family: 'K82', region: 'DE',
    edition: 'Pudding Black', panelIndex: 0, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x0059, internalName: 'keyboard_K82_WHITE',
    displayName: 'Endorfy Thock TKL Pudding Onyx White (US)', family: 'K82', region: 'US',
    edition: 'Pudding Onyx White', panelIndex: 1, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },
  {
    vid: ENDORFY_VID, pid: 0x005b, internalName: 'keyboard_K82_WHITEDE',
    displayName: 'Endorfy Thock TKL Pudding Onyx White (DE)', family: 'K82', region: 'DE',
    edition: 'Pudding Onyx White', panelIndex: 27, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'TKL',
  },

  // === K80 — Endorfy Omnis (Full-Size 104/105 tasti) ===
  {
    vid: ENDORFY_VID, pid: 0x0012, internalName: 'keyboard_K80_US',
    displayName: 'Endorfy Omnis (US)', family: 'K80', region: 'US',
    edition: 'Standard', panelIndex: 3, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x0020, internalName: 'keyboard_K80_YDL',
    displayName: 'Endorfy Omnis (IT)', family: 'K80', region: 'IT',
    edition: 'Standard', panelIndex: 3, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x0017, internalName: 'keyboard_K80_DE',
    displayName: 'Endorfy Omnis (DE)', family: 'K80', region: 'DE',
    edition: 'Standard', panelIndex: 19, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x0014, internalName: 'keyboard_K80_JK',
    displayName: 'Endorfy Omnis (CZ/SK)', family: 'K80', region: 'CZ',
    edition: 'Standard', panelIndex: 3, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x001a, internalName: 'keyboard_K80_FW',
    displayName: 'Endorfy Omnis (FR)', family: 'K80', region: 'FR',
    edition: 'Standard', panelIndex: 3, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x001d, internalName: 'keyboard_K80_XYL',
    displayName: 'Endorfy Omnis (HU)', family: 'K80', region: 'HU',
    edition: 'Standard', panelIndex: 3, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x0023, internalName: 'keyboard_K80_BO',
    displayName: 'Endorfy Omnis (Nordic)', family: 'K80', region: 'NORDIC',
    edition: 'Standard', panelIndex: 3, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x0026, internalName: 'keyboard_K80_BLACK',
    displayName: 'Endorfy Omnis Pudding (US)', family: 'K80', region: 'US',
    edition: 'Pudding Black', panelIndex: 5, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x0028, internalName: 'keyboard_K80_BLACKDE',
    displayName: 'Endorfy Omnis Pudding (DE)', family: 'K80', region: 'DE',
    edition: 'Pudding Black', panelIndex: 20, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x002b, internalName: 'keyboard_K80_WHITE',
    displayName: 'Endorfy Omnis Pudding Onyx White (US)', family: 'K80', region: 'US',
    edition: 'Pudding Onyx White', panelIndex: 4, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
  {
    vid: ENDORFY_VID, pid: 0x002d, internalName: 'keyboard_K80_WHITEDE',
    displayName: 'Endorfy Omnis Pudding Onyx White (DE)', family: 'K80', region: 'DE',
    edition: 'Pudding Onyx White', panelIndex: 21, hasVolumeWheel: false, hasDualFunction: false, formFactor: 'Full-Size',
  },
];

export const MODEL_BY_PID: Record<number, KeyboardModelSpec> = Object.fromEntries(
  ENDORFY_MODELS.map((m) => [m.pid, m])
);

export const DEFAULT_MODEL: KeyboardModelSpec = MODEL_BY_PID[0x00a2]; // Endorfy Thock IT

export const KEYBOARD_LAYOUTS: Record<string, KeyboardLayoutSpec> =
  keyLayoutsRaw as unknown as Record<string, KeyboardLayoutSpec>;

export const KEY_MATRIX_TABLE: KeyCodeTuple[] =
  keyMatrixTableRaw as unknown as KeyCodeTuple[];

export function getLayoutForModel(model: KeyboardModelSpec): KeyboardLayoutSpec {
  return KEYBOARD_LAYOUTS[String(model.panelIndex)] ?? KEYBOARD_LAYOUTS['14'];
}

export function getDefaultAssignment(keyIndex: number): KeyCodeTuple {
  const row = KEY_MATRIX_TABLE[keyIndex];
  if (!row) return [0x20, 0x00, 0x00];
  return [row[0], row[1], row[2]];
}

/**
 * Effetti RGB ufficiali estratti da DefaultData/default_light.json (Group 0): sono le 19 modalità
 * visibili nel software originale per le tastiere (1..18 e 20). Le descrizioni riportano
 * l'animazione realmente calcolata dai metodi della vtable 0x6a2c50. Per spegnere i LED si usa la
 * luminosità 0: la modalità 24 non è "Off" ma un'ulteriore animazione non esposta.
 */
export const LIGHT_MODES: LightModeSpec[] = [
  { id: 1, name: 'Corrugated', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: true, directionKind: 'horizontal' },
  { id: 2, name: 'Cloud', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: true, directionKind: 'horizontal' },
  { id: 3, name: 'Serpentine', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: true, directionKind: 'circular' },
  { id: 4, name: 'Spectrum', supportsColor: false, supportsMultiColor: false, supportsSpeed: true, supportsDirection: false },
  { id: 5, name: 'Breath', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: false },
  { id: 6, name: 'Normal', supportsColor: true, supportsMultiColor: true, supportsSpeed: false, supportsDirection: false },
  { id: 7, name: 'Reaction', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: false, isReactive: true },
  { id: 8, name: 'Ripples', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: false, isReactive: true },
  { id: 9, name: 'Traverse', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: false, isReactive: true },
  { id: 10, name: 'Stars', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: false },
  { id: 11, name: 'Flowers', supportsColor: false, supportsMultiColor: false, supportsSpeed: true, supportsDirection: false },
  { id: 12, name: 'Roll', supportsColor: false, supportsMultiColor: false, supportsSpeed: true, supportsDirection: true, directionKind: 'vertical' },
  { id: 13, name: 'Wave', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: false },
  { id: 14, name: 'Cartoon', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: false },
  { id: 15, name: 'Rain', supportsColor: true, supportsMultiColor: true, supportsSpeed: true, supportsDirection: false },
  { id: 16, name: 'Scan', supportsColor: true, supportsMultiColor: true, supportsSpeed: false, supportsDirection: false },
  { id: 17, name: 'Surmount', supportsColor: false, supportsMultiColor: false, supportsSpeed: false, supportsDirection: false },
  { id: 18, name: 'Speed', supportsColor: false, supportsMultiColor: false, supportsSpeed: false, supportsDirection: true, directionKind: 'radial' },
  { id: 20, name: 'Custom', supportsColor: false, supportsMultiColor: false, supportsSpeed: false, supportsDirection: false, isCustomPerKey: true },
];

export const LIGHT_MODE_BY_ID: Record<number, LightModeSpec> = Object.fromEntries(
  LIGHT_MODES.map((m) => [m.id, m])
);

export function lightModeNameKey(modeId: number): MessageKey {
  return `lightModes.m${modeId}.name` as MessageKey;
}

export function lightModeDescriptionKey(modeId: number): MessageKey {
  return `lightModes.m${modeId}.description` as MessageKey;
}

/** Valori della direzione (Fx) con le etichette del software originale. */
export const DIRECTION_OPTIONS: Record<DirectionKind, Array<{ id: 0 | 1; labelKey: MessageKey }>> = {
  horizontal: [
    { id: 0, labelKey: 'directions.horizontal0' },
    { id: 1, labelKey: 'directions.horizontal1' },
  ],
  circular: [
    { id: 0, labelKey: 'directions.circular0' },
    { id: 1, labelKey: 'directions.circular1' },
  ],
  vertical: [
    { id: 0, labelKey: 'directions.vertical0' },
    { id: 1, labelKey: 'directions.vertical1' },
  ],
  radial: [
    { id: 0, labelKey: 'directions.radial0' },
    { id: 1, labelKey: 'directions.radial1' },
  ],
};

/** Le 4 varianti di Surmount (palette agli indici 0xAE, 0x19, 0x46, 0x5F). */
export const SURMOUNT_VARIANT_COLORS: RgbColor[] = [
  { r: 255, g: 0, b: 85 },
  { r: 255, g: 176, b: 0 },
  { r: 0, g: 255, b: 18 },
  { r: 0, g: 255, b: 255 },
];

/**
 * 20 colori predefiniti ufficiali estratti da DefaultData/color_option_info.config
 */
export const OFFICIAL_COLOR_PRESETS: RgbColor[] = [
  { r: 255, g: 0, b: 0 },
  { r: 255, g: 114, b: 0 },
  { r: 255, g: 240, b: 5 },
  { r: 0, g: 215, b: 15 },
  { r: 0, g: 153, b: 255 },
  { r: 49, g: 83, b: 255 },
  { r: 94, g: 1, b: 210 },
  { r: 255, g: 22, b: 169 },
  { r: 255, g: 0, b: 138 },
  { r: 255, g: 168, b: 0 },
  { r: 141, g: 255, b: 141 },
  { r: 61, g: 239, b: 255 },
  { r: 0, g: 72, b: 145 },
  { r: 255, g: 255, b: 255 },
  { r: 238, g: 0, b: 241 },
  { r: 255, g: 107, b: 26 },
];

export interface NamedAssignment {
  id: string;
  labelKey: MessageKey;
  category: 'mouse' | 'dpi' | 'media' | 'system' | 'office' | 'special';
  tuple: KeyCodeTuple;
}

/**
 * Tabelle esatte estratte dalla sezione .data del binario originale:
 * - Mouse: 0x6d4d76 (b0=0x10)
 * - DPI: 0x6d4d62 (b0=0x13)
 * - Multimedia: 0x6d4cf2 (b0=0x30)
 * - System: 0x6d4cda (b0=0x40)
 * - Office: 0x6d493a (b0=0x20, b1=0x10)
 */
export const PRESET_ASSIGNMENTS: NamedAssignment[] = [
  // Mouse
  { id: 'mouse_left', labelKey: 'assignments.mouse_left', category: 'mouse', tuple: [0x10, 0x01, 0x00] },
  { id: 'mouse_middle', labelKey: 'assignments.mouse_middle', category: 'mouse', tuple: [0x10, 0x04, 0x00] },
  { id: 'mouse_right', labelKey: 'assignments.mouse_right', category: 'mouse', tuple: [0x10, 0x02, 0x00] },
  { id: 'mouse_forward', labelKey: 'assignments.mouse_forward', category: 'mouse', tuple: [0x10, 0x10, 0x00] },
  { id: 'mouse_back', labelKey: 'assignments.mouse_back', category: 'mouse', tuple: [0x10, 0x08, 0x00] },

  // DPI
  { id: 'dpi_up', labelKey: 'assignments.dpi_up', category: 'dpi', tuple: [0x13, 0x01, 0x00] },
  { id: 'dpi_down', labelKey: 'assignments.dpi_down', category: 'dpi', tuple: [0x13, 0x02, 0x00] },
  { id: 'dpi_cycle', labelKey: 'assignments.dpi_cycle', category: 'dpi', tuple: [0x13, 0x03, 0x00] },

  // Multimedia (Consumer HID Usage 16-bit LE)
  { id: 'media_player', labelKey: 'assignments.media_player', category: 'media', tuple: [0x30, 0x83, 0x01] },
  { id: 'media_play', labelKey: 'assignments.media_play', category: 'media', tuple: [0x30, 0xcd, 0x00] },
  { id: 'media_stop', labelKey: 'assignments.media_stop', category: 'media', tuple: [0x30, 0xb7, 0x00] },
  { id: 'media_prev', labelKey: 'assignments.media_prev', category: 'media', tuple: [0x30, 0xb6, 0x00] },
  { id: 'media_next', labelKey: 'assignments.media_next', category: 'media', tuple: [0x30, 0xb5, 0x00] },
  { id: 'media_vol_down', labelKey: 'assignments.media_vol_down', category: 'media', tuple: [0x30, 0xea, 0x00] },
  { id: 'media_vol_up', labelKey: 'assignments.media_vol_up', category: 'media', tuple: [0x30, 0xe9, 0x00] },
  { id: 'media_mute', labelKey: 'assignments.media_mute', category: 'media', tuple: [0x30, 0xe2, 0x00] },
  { id: 'web_home', labelKey: 'assignments.web_home', category: 'media', tuple: [0x30, 0x23, 0x02] },
  { id: 'web_refresh', labelKey: 'assignments.web_refresh', category: 'media', tuple: [0x30, 0x27, 0x02] },
  { id: 'web_stop', labelKey: 'assignments.web_stop', category: 'media', tuple: [0x30, 0x26, 0x02] },
  { id: 'web_back', labelKey: 'assignments.web_back', category: 'media', tuple: [0x30, 0x24, 0x02] },
  { id: 'web_forward', labelKey: 'assignments.web_forward', category: 'media', tuple: [0x30, 0x25, 0x02] },
  { id: 'web_fav', labelKey: 'assignments.web_fav', category: 'media', tuple: [0x30, 0x2a, 0x02] },
  { id: 'web_search', labelKey: 'assignments.web_search', category: 'media', tuple: [0x30, 0x21, 0x02] },
  { id: 'app_mypc', labelKey: 'assignments.app_mypc', category: 'media', tuple: [0x30, 0x94, 0x01] },
  { id: 'app_calc', labelKey: 'assignments.app_calc', category: 'media', tuple: [0x30, 0x92, 0x01] },
  { id: 'app_mail', labelKey: 'assignments.app_mail', category: 'media', tuple: [0x30, 0x8a, 0x01] },

  // System
  { id: 'sys_power', labelKey: 'assignments.sys_power', category: 'system', tuple: [0x40, 0x01, 0x00] },
  { id: 'sys_sleep', labelKey: 'assignments.sys_sleep', category: 'system', tuple: [0x40, 0x02, 0x00] },
  { id: 'sys_wake', labelKey: 'assignments.sys_wake', category: 'system', tuple: [0x40, 0x04, 0x00] },

  // Office shortcuts (tabella 0x6d493a nel binario originale: b0=0x20, b1=0x10)
  { id: 'office_open', labelKey: 'assignments.office_open', category: 'office', tuple: [0x20, 0x10, 0x12] },
  { id: 'office_new', labelKey: 'assignments.office_new', category: 'office', tuple: [0x20, 0x10, 0x11] },
  { id: 'office_undo', labelKey: 'assignments.office_undo', category: 'office', tuple: [0x20, 0x10, 0x1d] },
  { id: 'office_save', labelKey: 'assignments.office_save', category: 'office', tuple: [0x20, 0x10, 0x16] },
  { id: 'office_copy', labelKey: 'assignments.office_copy', category: 'office', tuple: [0x20, 0x10, 0x06] },
  { id: 'office_cut', labelKey: 'assignments.office_cut', category: 'office', tuple: [0x20, 0x10, 0x1b] },
  { id: 'office_paste', labelKey: 'assignments.office_paste', category: 'office', tuple: [0x20, 0x10, 0x19] },
  { id: 'office_find', labelKey: 'assignments.office_find', category: 'office', tuple: [0x20, 0x10, 0x09] },
  { id: 'office_selall', labelKey: 'assignments.office_selall', category: 'office', tuple: [0x20, 0x10, 0x04] },
  { id: 'office_zoom_out', labelKey: 'assignments.office_zoom_out', category: 'office', tuple: [0x20, 0x10, 0x2d] },
  { id: 'office_zoom_in', labelKey: 'assignments.office_zoom_in', category: 'office', tuple: [0x20, 0x10, 0x2e] },

  // Special
  { id: 'special_disabled', labelKey: 'assignments.special_disabled', category: 'special', tuple: [0x20, 0x00, 0x00] },
  { id: 'special_fn', labelKey: 'assignments.special_fn', category: 'special', tuple: [0xa0, 0x01, 0x00] },
  { id: 'special_p1', labelKey: 'assignments.special_p1', category: 'special', tuple: [0xd0, 0xa2, 0x01] },
  { id: 'special_p2', labelKey: 'assignments.special_p2', category: 'special', tuple: [0xd0, 0xa2, 0x02] },
  { id: 'special_p3', labelKey: 'assignments.special_p3', category: 'special', tuple: [0xd0, 0xa2, 0x03] },
];

export const HID_USAGE_NAMES: Record<number, string> = {
  0x04: 'A', 0x05: 'B', 0x06: 'C', 0x07: 'D', 0x08: 'E', 0x09: 'F', 0x0a: 'G',
  0x0b: 'H', 0x0c: 'I', 0x0d: 'J', 0x0e: 'K', 0x0f: 'L', 0x10: 'M', 0x11: 'N',
  0x12: 'O', 0x13: 'P', 0x14: 'Q', 0x15: 'R', 0x16: 'S', 0x17: 'T', 0x18: 'U',
  0x19: 'V', 0x1a: 'W', 0x1b: 'X', 0x1c: 'Y', 0x1d: 'Z',
  0x1e: '1', 0x1f: '2', 0x20: '3', 0x21: '4', 0x22: '5', 0x23: '6', 0x24: '7',
  0x25: '8', 0x26: '9', 0x27: '0',
  0x28: 'Enter', 0x29: 'Esc', 0x2a: 'Backspace', 0x2b: 'Tab', 0x2c: 'Space',
  0x2d: '-', 0x2e: '=', 0x2f: '[', 0x30: ']', 0x31: '\\', 0x32: '#',
  0x33: ';', 0x34: "'", 0x35: '`', 0x36: ',', 0x37: '.', 0x38: '/',
  0x39: 'CapsLock',
  0x3a: 'F1', 0x3b: 'F2', 0x3c: 'F3', 0x3d: 'F4', 0x3e: 'F5', 0x3f: 'F6',
  0x40: 'F7', 0x41: 'F8', 0x42: 'F9', 0x43: 'F10', 0x44: 'F11', 0x45: 'F12',
  0x46: 'PrintScreen', 0x47: 'ScrollLock', 0x48: 'Pause',
  0x49: 'Insert', 0x4a: 'Home', 0x4b: 'PageUp', 0x4c: 'Delete', 0x4d: 'End', 0x4e: 'PageDown',
  0x4f: 'ArrowRight', 0x50: 'ArrowLeft', 0x51: 'ArrowDown', 0x52: 'ArrowUp',
  0x53: 'NumLock', 0x54: 'Num /', 0x55: 'Num *', 0x56: 'Num -', 0x57: 'Num +', 0x58: 'Num Enter',
  0x59: 'Num 1', 0x5a: 'Num 2', 0x5b: 'Num 3', 0x5c: 'Num 4', 0x5d: 'Num 5',
  0x5e: 'Num 6', 0x5f: 'Num 7', 0x60: 'Num 8', 0x61: 'Num 9', 0x62: 'Num 0', 0x63: 'Num .',
  0x64: 'ISO <>', 0x65: 'Menu',
};

/** Mappa da KeyboardEvent.code (DOM) a USB HID Usage ID + flag modificatore. */
export const DOM_CODE_TO_HID: Record<string, { kind: 'key' | 'modifier'; code: number; label: string }> = {
  KeyA: { kind: 'key', code: 0x04, label: 'A' }, KeyB: { kind: 'key', code: 0x05, label: 'B' },
  KeyC: { kind: 'key', code: 0x06, label: 'C' }, KeyD: { kind: 'key', code: 0x07, label: 'D' },
  KeyE: { kind: 'key', code: 0x08, label: 'E' }, KeyF: { kind: 'key', code: 0x09, label: 'F' },
  KeyG: { kind: 'key', code: 0x0a, label: 'G' }, KeyH: { kind: 'key', code: 0x0b, label: 'H' },
  KeyI: { kind: 'key', code: 0x0c, label: 'I' }, KeyJ: { kind: 'key', code: 0x0d, label: 'J' },
  KeyK: { kind: 'key', code: 0x0e, label: 'K' }, KeyL: { kind: 'key', code: 0x0f, label: 'L' },
  KeyM: { kind: 'key', code: 0x10, label: 'M' }, KeyN: { kind: 'key', code: 0x11, label: 'N' },
  KeyO: { kind: 'key', code: 0x12, label: 'O' }, KeyP: { kind: 'key', code: 0x13, label: 'P' },
  KeyQ: { kind: 'key', code: 0x14, label: 'Q' }, KeyR: { kind: 'key', code: 0x15, label: 'R' },
  KeyS: { kind: 'key', code: 0x16, label: 'S' }, KeyT: { kind: 'key', code: 0x17, label: 'T' },
  KeyU: { kind: 'key', code: 0x18, label: 'U' }, KeyV: { kind: 'key', code: 0x19, label: 'V' },
  KeyW: { kind: 'key', code: 0x1a, label: 'W' }, KeyX: { kind: 'key', code: 0x1b, label: 'X' },
  KeyY: { kind: 'key', code: 0x1c, label: 'Y' }, KeyZ: { kind: 'key', code: 0x1d, label: 'Z' },
  Digit1: { kind: 'key', code: 0x1e, label: '1' }, Digit2: { kind: 'key', code: 0x1f, label: '2' },
  Digit3: { kind: 'key', code: 0x20, label: '3' }, Digit4: { kind: 'key', code: 0x21, label: '4' },
  Digit5: { kind: 'key', code: 0x22, label: '5' }, Digit6: { kind: 'key', code: 0x23, label: '6' },
  Digit7: { kind: 'key', code: 0x24, label: '7' }, Digit8: { kind: 'key', code: 0x25, label: '8' },
  Digit9: { kind: 'key', code: 0x26, label: '9' }, Digit0: { kind: 'key', code: 0x27, label: '0' },
  Enter: { kind: 'key', code: 0x28, label: 'Enter' }, Escape: { kind: 'key', code: 0x29, label: 'Esc' },
  Backspace: { kind: 'key', code: 0x2a, label: 'Backspace' }, Tab: { kind: 'key', code: 0x2b, label: 'Tab' },
  Space: { kind: 'key', code: 0x2c, label: 'Space' }, Minus: { kind: 'key', code: 0x2d, label: '-' },
  Equal: { kind: 'key', code: 0x2e, label: '=' }, BracketLeft: { kind: 'key', code: 0x2f, label: '[' },
  BracketRight: { kind: 'key', code: 0x30, label: ']' }, Backslash: { kind: 'key', code: 0x31, label: '\\' },
  IntlHash: { kind: 'key', code: 0x32, label: '#' }, Semicolon: { kind: 'key', code: 0x33, label: ';' },
  Quote: { kind: 'key', code: 0x34, label: "'" }, Backquote: { kind: 'key', code: 0x35, label: '`' },
  Comma: { kind: 'key', code: 0x36, label: ',' }, Period: { kind: 'key', code: 0x37, label: '.' },
  Slash: { kind: 'key', code: 0x38, label: '/' }, CapsLock: { kind: 'key', code: 0x39, label: 'CapsLock' },
  F1: { kind: 'key', code: 0x3a, label: 'F1' }, F2: { kind: 'key', code: 0x3b, label: 'F2' },
  F3: { kind: 'key', code: 0x3c, label: 'F3' }, F4: { kind: 'key', code: 0x3d, label: 'F4' },
  F5: { kind: 'key', code: 0x3e, label: 'F5' }, F6: { kind: 'key', code: 0x3f, label: 'F6' },
  F7: { kind: 'key', code: 0x40, label: 'F7' }, F8: { kind: 'key', code: 0x41, label: 'F8' },
  F9: { kind: 'key', code: 0x42, label: 'F9' }, F10: { kind: 'key', code: 0x43, label: 'F10' },
  F11: { kind: 'key', code: 0x44, label: 'F11' }, F12: { kind: 'key', code: 0x45, label: 'F12' },
  PrintScreen: { kind: 'key', code: 0x46, label: 'PrtSc' }, ScrollLock: { kind: 'key', code: 0x47, label: 'ScrLk' },
  Pause: { kind: 'key', code: 0x48, label: 'Pause' }, Insert: { kind: 'key', code: 0x49, label: 'Insert' },
  Home: { kind: 'key', code: 0x4a, label: 'Home' }, PageUp: { kind: 'key', code: 0x4b, label: 'PageUp' },
  Delete: { kind: 'key', code: 0x4c, label: 'Delete' }, End: { kind: 'key', code: 0x4d, label: 'End' },
  PageDown: { kind: 'key', code: 0x4e, label: 'PageDown' },
  ArrowRight: { kind: 'key', code: 0x4f, label: '→' }, ArrowLeft: { kind: 'key', code: 0x50, label: '←' },
  ArrowDown: { kind: 'key', code: 0x51, label: '↓' }, ArrowUp: { kind: 'key', code: 0x52, label: '↑' },
  NumLock: { kind: 'key', code: 0x53, label: 'NumLock' }, NumpadDivide: { kind: 'key', code: 0x54, label: 'Num /' },
  NumpadMultiply: { kind: 'key', code: 0x55, label: 'Num *' }, NumpadSubtract: { kind: 'key', code: 0x56, label: 'Num -' },
  NumpadAdd: { kind: 'key', code: 0x57, label: 'Num +' }, NumpadEnter: { kind: 'key', code: 0x58, label: 'Num Enter' },
  Numpad1: { kind: 'key', code: 0x59, label: 'Num 1' }, Numpad2: { kind: 'key', code: 0x5a, label: 'Num 2' },
  Numpad3: { kind: 'key', code: 0x5b, label: 'Num 3' }, Numpad4: { kind: 'key', code: 0x5c, label: 'Num 4' },
  Numpad5: { kind: 'key', code: 0x5d, label: 'Num 5' }, Numpad6: { kind: 'key', code: 0x5e, label: 'Num 6' },
  Numpad7: { kind: 'key', code: 0x5f, label: 'Num 7' }, Numpad8: { kind: 'key', code: 0x60, label: 'Num 8' },
  Numpad9: { kind: 'key', code: 0x61, label: 'Num 9' }, Numpad0: { kind: 'key', code: 0x62, label: 'Num 0' },
  NumpadDecimal: { kind: 'key', code: 0x63, label: 'Num .' }, IntlBackslash: { kind: 'key', code: 0x64, label: '<>' },
  ContextMenu: { kind: 'key', code: 0x65, label: 'Menu' },
  // Modifiers (bitmask)
  ControlLeft: { kind: 'modifier', code: 0x01, label: 'LCtrl' },
  ShiftLeft: { kind: 'modifier', code: 0x02, label: 'LShift' },
  AltLeft: { kind: 'modifier', code: 0x04, label: 'LAlt' },
  MetaLeft: { kind: 'modifier', code: 0x08, label: 'LWin' },
  ControlRight: { kind: 'modifier', code: 0x10, label: 'RCtrl' },
  ShiftRight: { kind: 'modifier', code: 0x20, label: 'RShift' },
  AltRight: { kind: 'modifier', code: 0x40, label: 'RAlt' },
  MetaRight: { kind: 'modifier', code: 0x80, label: 'RWin' },
};

export function describeAssignment(tuple: KeyCodeTuple, t: Translator, macroName?: string): string {
  const [b0, b1, b2] = tuple;
  if (b0 === 0x70 || b0 === 0x71) {
    return macroName ? t('keymap.macroNamed', { name: macroName }) : t('keymap.macroNumber', { n: b1 + 1 });
  }
  const preset = PRESET_ASSIGNMENTS.find(
    (p) => p.tuple[0] === b0 && p.tuple[1] === b1 && p.tuple[2] === b2
  );
  if (preset) return t(preset.labelKey);

  if (b0 === 0x20) {
    if (b1 === 0x00 && b2 === 0x00) return t('assignments.special_disabled');
    const mods: string[] = [];
    if (b1 & 0x01) mods.push('LCtrl');
    if (b1 & 0x02) mods.push('LShift');
    if (b1 & 0x04) mods.push('LAlt');
    if (b1 & 0x08) mods.push('LWin');
    if (b1 & 0x10) mods.push('RCtrl');
    if (b1 & 0x20) mods.push('RShift');
    if (b1 & 0x40) mods.push('RAlt');
    if (b1 & 0x80) mods.push('RWin');
    const keyName = b2 !== 0 ? (HID_USAGE_NAMES[b2] ?? `0x${b2.toString(16).toUpperCase()}`) : '';
    if (mods.length > 0 && keyName) return `${mods.join('+')}+${keyName}`;
    if (mods.length > 0) return mods.join('+');
    return keyName || t('assignments.special_disabled');
  }
  return `0x${b0.toString(16).padStart(2, '0')} 0x${b1.toString(16).padStart(2, '0')} 0x${b2.toString(16).padStart(2, '0')}`;
}

// Verificato dal binario originale (0x45b306..0x45b457):
// idler_wheel_left = 0x13 (19), idler_wheel_push = 0x68 (104), idler_wheel_right = 0x14 (20)
export const VOLUME_WHEEL_KEYS = [
  { keyIndex: 19, role: 'left', labelKey: 'keymap.wheel.left' },
  { keyIndex: 104, role: 'push', labelKey: 'keymap.wheel.push' },
  { keyIndex: 20, role: 'right', labelKey: 'keymap.wheel.right' },
] as const satisfies ReadonlyArray<{ keyIndex: number; role: string; labelKey: MessageKey }>;

export const POLLING_RATES: Array<{ value: 0 | 1 | 2 | 3; hz: number; label: string }> = [
  { value: 3, hz: 125, label: '125 Hz (8 ms)' },
  { value: 2, hz: 250, label: '250 Hz (4 ms)' },
  { value: 1, hz: 500, label: '500 Hz (2 ms)' },
  { value: 0, hz: 1000, label: '1000 Hz (1 ms)' },
];
