import { KEY_MATRIX_TABLE } from '../../shared/models';
import type {
  DualFunctionSettings,
  FirmwareDeviceInfo,
  KeyboardProfile,
  KeyCodeTuple,
  LightSettings,
  MacroDefinition,
  MacroEvent,
  MacroEventKind,
  PollingRateValue,
  RgbColor,
  SystemSettings,
} from '../../shared/types';

export const REPORT_ID = 0x04;
export const PACKET_SIZE = 64;
export const HEADER_SIZE = 8;
export const MAX_CHUNK_SIZE = 0x38; // 56 bytes payload per packet
export const SETTINGS_SIZE = 0x1f; // 31 byte per keyboard profile
export const SETTINGS_SLOT_STRIDE = 0x40; // passo dei 3 profili onboard nella EEPROM della Thock (0x00, 0x40, 0x80)
export const SETTINGS_WRITE_ADDRESS = 0; // 0x49a420: tutti i chiamanti passano (0, 0, ...)
export const CUSTOM_LED_STRIDE = 0x200; // dimensione del blocco con cui 0x481620/0x4818b0 indirizzano la memoria Custom LED (0x0A/0x0B)
export const DEVICE_INFO_SIZE = 0x22; // 34 bytes returned by opcode 0x03
export const MAX_KEY_MATRIX_BYTES = 0x200; // 512 bytes max

export const VENDOR_USAGE_PAGE = 0xff1c;
export const VENDOR_USAGE = 0x0092;

export const OPCODES = {
  BEGIN_TX: 0x01,
  END_TX: 0x02,
  GET_DEVICE_INFO: 0x03,
  READ_SETTINGS: 0x05,
  WRITE_SETTINGS: 0x06,
  READ_KEY_MATRIX: 0x07,
  WRITE_KEY_MATRIX: 0x09,
  READ_CUSTOM_LED: 0x0a,
  WRITE_CUSTOM_LED: 0x0b,
  WRITE_LIVE_RGB: 0x12,
  WRITE_MACRO_TABLE: 0x15,
  WRITE_EXT_17: 0x17,
  READ_STATUS_1A: 0x1a,
  READ_LED_MAP: 0x1b,
  CMD_1C: 0x1c,
  WIRELESS_PING: 0xaa,
} as const;

export const OPCODE_NAMES: Record<number, string> = {
  [OPCODES.BEGIN_TX]: 'BeginTx',
  [OPCODES.END_TX]: 'EndTx',
  [OPCODES.GET_DEVICE_INFO]: 'GetDeviceInfo',
  [OPCODES.READ_SETTINGS]: 'ReadSettings',
  [OPCODES.WRITE_SETTINGS]: 'WriteSettings',
  [OPCODES.READ_KEY_MATRIX]: 'ReadKeyMatrix',
  [OPCODES.WRITE_KEY_MATRIX]: 'WriteKeyMatrix',
  [OPCODES.READ_CUSTOM_LED]: 'ReadCustomLed',
  [OPCODES.WRITE_CUSTOM_LED]: 'WriteCustomLed',
  [OPCODES.WRITE_LIVE_RGB]: 'WriteLiveRGB',
  [OPCODES.WRITE_MACRO_TABLE]: 'WriteMacroTable',
  [OPCODES.WRITE_EXT_17]: 'WriteExt17',
  [OPCODES.READ_STATUS_1A]: 'ReadStatus1A',
  [OPCODES.READ_LED_MAP]: 'ReadLedMap',
  [OPCODES.CMD_1C]: 'Cmd1C',
  [OPCODES.WIRELESS_PING]: 'WirelessPing',
};

/**
 * Calcola il checksum a 16 bit little-endian sui byte pkt[3..63],
 * identico a 0x47f310 / 0x47fdf0 nel binario originale.
 */
export function computePacketChecksum(pkt: Uint8Array): number {
  let sum = 0;
  for (let i = 3; i < Math.min(pkt.length, PACKET_SIZE); i++) {
    sum = (sum + pkt[i]) & 0xffff;
  }
  return sum;
}

export function verifyPacketChecksum(pkt: Uint8Array): boolean {
  if (pkt.length < PACKET_SIZE) return false;
  const expected = pkt[1] | (pkt[2] << 8);
  return expected === computePacketChecksum(pkt);
}

/**
 * Costruisce un pacchetto USB HID da 64 byte (Report ID 0x04).
 */
export function buildPacket(
  opcode: number,
  chunkLen = 0,
  address = 0,
  payload?: Uint8Array
): Uint8Array {
  const pkt = new Uint8Array(PACKET_SIZE);
  pkt[0] = REPORT_ID;
  pkt[3] = opcode & 0xff;
  pkt[4] = chunkLen & 0xff;
  pkt[5] = address & 0xff;
  pkt[6] = (address >> 8) & 0xff;
  pkt[7] = 0x00;

  if (payload && payload.length > 0) {
    const copyLen = Math.min(payload.length, MAX_CHUNK_SIZE);
    pkt.set(payload.subarray(0, copyLen), HEADER_SIZE);
  }

  const checksum = computePacketChecksum(pkt);
  pkt[1] = checksum & 0xff;
  pkt[2] = (checksum >> 8) & 0xff;
  return pkt;
}

export interface ParsedResponse {
  ok: boolean;
  errorCode: number; // 0 = OK, -102 (0xFF), -103 (0xFE), -101 (mismatch/checksum)
  opcode: number;
  chunkLen: number;
  address: number;
  statusByte: number;
  payload: Uint8Array;
}

export function parseResponse(rx: Uint8Array, expectedOpcode?: number): ParsedResponse {
  if (rx.length < PACKET_SIZE) {
    return {
      ok: false,
      errorCode: -101,
      opcode: 0,
      chunkLen: 0,
      address: 0,
      statusByte: 0xff,
      payload: new Uint8Array(0),
    };
  }
  const opcode = rx[3];
  const chunkLen = rx[4];
  const address = rx[5] | (rx[6] << 8);
  const statusByte = rx[7];

  if (expectedOpcode !== undefined && opcode !== (expectedOpcode & 0xff)) {
    return {
      ok: false,
      errorCode: -101,
      opcode,
      chunkLen,
      address,
      statusByte,
      payload: new Uint8Array(0),
    };
  }
  if (statusByte === 0xff) {
    return { ok: false, errorCode: -102, opcode, chunkLen, address, statusByte, payload: new Uint8Array(0) };
  }
  if (statusByte === 0xfe) {
    return { ok: false, errorCode: -103, opcode, chunkLen, address, statusByte, payload: new Uint8Array(0) };
  }

  return {
    ok: true,
    errorCode: 0,
    opcode,
    chunkLen,
    address,
    statusByte,
    payload: rx.slice(HEADER_SIZE, HEADER_SIZE + MAX_CHUNK_SIZE),
  };
}

/**
 * Decodifica i 34 byte di risposta di GetDeviceInfo (opcode 0x03).
 * - devInfo[5] = numero di tasti nella matrice fisica (keyCount)
 * - devInfo[6] * 128 = dimensione massima della tabella macro in flash
 */
export function parseDeviceInfo(raw: Uint8Array): FirmwareDeviceInfo {
  const bytes = Array.from(raw.subarray(0, DEVICE_INFO_SIZE));
  const keyCount = raw.length > 5 ? raw[5] : 0;
  const macroMaxBytes = (raw.length > 6 ? raw[6] : 0) << 7;
  return {
    rawHex: Buffer.from(raw.subarray(0, DEVICE_INFO_SIZE)).toString('hex'),
    keyCount,
    macroMaxBytes,
    firmwareBytes: bytes,
  };
}

/**
 * Ricostruisce le mappe uiKeyIdx -> hwIdx e uiKeyIdx -> ledIdx come fa 0x49a6a0:
 * confronta ogni tripla hardware in defaultKeyMatrix (opcode 0x07) contro TABLE_69ACD0
 * e associa l'indice LED da ledMap (opcode 0x1B).
 */
export interface HardwareKeyMaps {
  uiToHw: Map<number, number>;
  hwToUi: Map<number, number>;
  uiToLed: Map<number, number>;
}

export function buildHardwareKeyMaps(
  defaultKeyMatrix: Uint8Array,
  ledMap: Uint8Array,
  keyCount: number
): HardwareKeyMaps {
  const uiToHw = new Map<number, number>();
  const hwToUi = new Map<number, number>();
  const uiToLed = new Map<number, number>();

  for (let uiIdx = 0; uiIdx < KEY_MATRIX_TABLE.length; uiIdx++) {
    const [t0, t1, t2] = KEY_MATRIX_TABLE[uiIdx];
    for (let hwIdx = 0; hwIdx < keyCount; hwIdx++) {
      const off = hwIdx * 3;
      if (off + 2 >= defaultKeyMatrix.length) break;
      if (
        defaultKeyMatrix[off] === t0 &&
        defaultKeyMatrix[off + 1] === t1 &&
        defaultKeyMatrix[off + 2] === t2
      ) {
        uiToHw.set(uiIdx, hwIdx);
        if (!hwToUi.has(hwIdx)) hwToUi.set(hwIdx, uiIdx);
        if (hwIdx < ledMap.length && ledMap[hwIdx] < 0xff) {
          uiToLed.set(uiIdx, ledMap[hwIdx]);
        }
        break;
      }
    }
  }
  return { uiToHw, hwToUi, uiToLed };
}

/**
 * Codifica i 31 byte (0x1F) delle impostazioni di profilo per WriteSettings (opcode 0x06),
 * fedele byte-per-byte a CEevisionKeyboardDevice::WriteSettings (0x49a420).
 * Tutti i chiamanti originali scrivono il blocco all'indirizzo 0 con buf[0] = 0, quindi il primo
 * byte è fisso a 0 e il profilo attivo della tastiera viene sovrascritto da questi parametri.
 * `maxBrightness` è il massimo livello accettato dal modello (5 su Thock, 4 su Omnis/TKL).
 */
export function encodeProfileSettings(
  light: LightSettings,
  system: SystemSettings,
  dualFunction: DualFunctionSettings,
  maxBrightness: number
): Uint8Array {
  const buf = new Uint8Array(SETTINGS_SIZE);
  const maxLevel = Math.max(0, Math.min(5, Math.round(maxBrightness)));
  const clampedBrightness = Math.max(0, Math.min(maxLevel, Math.round(light.brightness)));
  const clampedSpeed = Math.max(0, Math.min(4, Math.round(light.speed)));
  // 0x49a4e6: 0x41be30 indicizza l'elenco DefaultLightName (identità per le tastiere); i valori
  // 29 e 30 (Audio, Shadow) viaggiano come 0xFE
  const wireMode = light.mode === 29 || light.mode === 30 ? 0xfe : light.mode & 0xff;

  buf[0] = 0x00; // profilo 0: il firmware applica il blocco al profilo attivo
  buf[1] = wireMode;
  buf[2] = clampedBrightness;
  buf[3] = (4 - clampedSpeed) & 0xff; // 0x49a508: 4 - speed
  buf[4] = light.direction ? 1 : 0; // Fx
  buf[5] = light.multiColor ? 1 : 0; // MultiColor
  buf[6] = light.color.r & 0xff;
  buf[7] = light.color.g & 0xff;
  buf[8] = light.color.b & 0xff;
  // buf[9..17] = 0x00
  buf[18] = light.zzccMode & 0xff;
  buf[19] = (system.wasdSwap || dualFunction.keyWToLeft) ? 1 : 0; // WFlag / KeyWToLeft
  buf[20] = system.nKeyRollover ? 1 : 0; // Key6Flag: 1 con l'opzione "N key" selezionata (gestore 0x45d633)
  buf[21] = system.winLock ? 1 : 0; // WinFlag
  buf[22] = system.pollingRate & 0x03; // PollingRate (0=1000Hz,1=500Hz,2=250Hz,3=125Hz)
  buf[25] = 0x00; // CustomGroup scritto come 0 in 0x49a53a
  buf[28] = dualFunction.key1ToF1 ? 1 : 0;
  buf[29] = dualFunction.altRToLeft ? 1 : 0;
  buf[30] = dualFunction.keyYToPrint ? 1 : 0;

  return buf;
}

export interface DecodedProfileSettings {
  slotIndex: number;
  light: Partial<LightSettings>;
  system: SystemSettings;
  dualFunction: DualFunctionSettings;
}

/**
 * Decodifica i 31 byte (0x1F) letti da ReadSettings (opcode 0x05),
 * fedele a CEevisionKeyboardDevice::ReadSettings (0x498700), che dal blocco ricava modo,
 * luminosità, velocità (4 - byte), Fx, multicolore, RGB, ZZCC, gruppo Custom e le impostazioni
 * di sistema (byte 19..22 e 28..30). La luminosità viene limitata al massimo del modello
 * (5 su Thock, 4 su Omnis/TKL).
 */
export function decodeProfileSettings(
  buf: Uint8Array,
  maxBrightness: number
): DecodedProfileSettings {
  const maxLevel = Math.max(0, Math.min(5, Math.round(maxBrightness)));
  const mode = buf[1] ?? 1;
  const brightness = Math.max(0, Math.min(maxLevel, buf[2] ?? maxLevel));
  const rawSpeed = buf[3] ?? 2;
  const speed = Math.max(0, Math.min(4, 4 - rawSpeed));
  const direction = buf[4] ? 1 : 0;
  const multiColor = (buf[5] ?? 1) !== 0;
  const color: RgbColor = {
    r: buf[6] ?? 255,
    g: buf[7] ?? 255,
    b: buf[8] ?? 255,
  };
  const zzccMode = buf[18] ?? 0;
  const wFlag = (buf[19] ?? 0) !== 0;
  const nKeyRollover = (buf[20] ?? 1) !== 0;
  const winLock = (buf[21] ?? 0) !== 0;
  const pollingRate = (Math.min(3, buf[22] ?? 0)) as PollingRateValue;
  const customGroup = buf[25] ?? 0;
  const key1ToF1 = (buf[28] ?? 0) !== 0;
  const altRToLeft = (buf[29] ?? 0) !== 0;
  const keyYToPrint = (buf[30] ?? 0) !== 0;

  return {
    slotIndex: buf[0] ?? 0,
    light: {
      mode,
      brightness,
      speed,
      direction,
      multiColor,
      color,
      zzccMode,
      customGroup,
    },
    system: {
      pollingRate,
      nKeyRollover,
      winLock,
      wasdSwap: wFlag,
    },
    dualFunction: {
      key1ToF1,
      keyYToPrint,
      keyWToLeft: wFlag,
      altRToLeft,
    },
  };
}

/**
 * Codifica un singolo evento macro nei 4 byte esatti di 0x44b6e0:
 * - byte[0..1] = delayMs (uint16 LE)
 * - byte[2]    = (type & 0x7F) | (action === 'down' ? 0x80 : 0x00)
 * - byte[3]    = button (uint8)
 */
export function macroEventKindToWireType(kind: MacroEventKind): number {
  switch (kind) {
    case 'key':
      return 0x0a;
    case 'modifier':
      return 0x09;
    case 'mouse-button':
      return 0x01;
    case 'mouse-x':
      return 0x04;
    case 'mouse-y':
      return 0x05;
  }
}

export function encodeMacroEvent(ev: MacroEvent): Uint8Array {
  const out = new Uint8Array(4);
  const delay = Math.max(0, Math.min(0xffff, Math.round(ev.delayMs)));
  const wireType = macroEventKindToWireType(ev.kind);
  const downBit = ev.action === 'down' ? 0x80 : 0x00;

  out[0] = delay & 0xff;
  out[1] = (delay >> 8) & 0xff;
  out[2] = (wireType & 0x7f) | downBit;
  out[3] = ev.button & 0xff;
  return out;
}

/**
 * Costruisce il blob binario completo della tabella macro per WriteMacroTable (opcode 0x15),
 * fedele byte-per-byte a 0x4997a0:
 * - Header 16 byte: u16 magic=0x55AA, u16 totalBytes, u16 macroCount, 10 byte 0x00
 * - Offset table: macroCount * u16 (offset dall'inizio del blob)
 * - Per ogni macro: u16 eventCount, u16 0x0000, eventCount * 4 byte
 */
export function encodeMacroTable(
  macros: MacroDefinition[],
  maxBytes?: number
): { buffer: Uint8Array; totalBytes: number; overflowBytes: number } {
  const macroCount = macros.length;
  let totalBytes = 16 + macroCount * 2;
  for (const m of macros) {
    totalBytes += 4 + m.events.length * 4;
  }

  if (maxBytes !== undefined && maxBytes > 0 && totalBytes > maxBytes) {
    return {
      buffer: new Uint8Array(0),
      totalBytes,
      overflowBytes: totalBytes - maxBytes,
    };
  }

  const buf = new Uint8Array(totalBytes);
  const view = new DataView(buf.buffer);

  // Header 16 byte (0x499f0d..0x499f47)
  view.setUint16(0, 0x55aa, true);
  view.setUint16(2, totalBytes, true);
  view.setUint16(4, macroCount, true);

  let cursor = 16 + macroCount * 2;
  for (let i = 0; i < macroCount; i++) {
    const macro = macros[i];
    view.setUint16(16 + i * 2, cursor, true);
    view.setUint16(cursor, macro.events.length, true);
    view.setUint16(cursor + 2, 0, true);
    cursor += 4;
    for (const ev of macro.events) {
      buf.set(encodeMacroEvent(ev), cursor);
      cursor += 4;
    }
  }

  return { buffer: buf, totalBytes, overflowBytes: 0 };
}

/**
 * Costruisce il buffer della KeyMatrix (keyCount * 3 byte) per WriteKeyMatrix (opcode 0x09)
 * e la lista ordinata e deduplicata delle macro effettivamente referenziate dai tasti,
 * esattamente come 0x4991b0.
 */
export function encodeKeyMatrixAndMacros(
  profile: KeyboardProfile,
  allMacros: MacroDefinition[],
  defaultKeyMatrix: Uint8Array,
  maps: HardwareKeyMaps,
  keyCount: number
): { keyMatrix: Uint8Array; usedMacros: MacroDefinition[] } {
  const totalBytes = keyCount * 3;
  const out = new Uint8Array(totalBytes);
  out.set(defaultKeyMatrix.subarray(0, totalBytes));

  const macroById = new Map(allMacros.map((m) => [m.id, m]));
  const usedMacros: MacroDefinition[] = [];
  const compactMacroIndexById = new Map<string, number>();

  for (let uiIdx = 0; uiIdx < 126; uiIdx++) {
    const hwIdx = maps.uiToHw.get(uiIdx);
    if (hwIdx === undefined || hwIdx >= keyCount) continue;

    const binding = profile.macroBindings[uiIdx];
    let tuple: KeyCodeTuple | undefined = profile.keyOverrides[uiIdx];

    if (binding) {
      const macro = macroById.get(binding.macroId);
      if (macro) {
        let compactIdx = compactMacroIndexById.get(macro.id);
        if (compactIdx === undefined) {
          compactIdx = usedMacros.length;
          compactMacroIndexById.set(macro.id, compactIdx);
          usedMacros.push(macro);
        }
        if (binding.stopMode === 'fixed-count') {
          const count = Math.max(1, Math.min(255, Math.round(binding.repeatCount || 1)));
          tuple = [0x71, compactIdx & 0xff, count];
        } else {
          const modeCode =
            binding.stopMode === 'regular'
              ? 0
              : binding.stopMode === 'release-stop'
                ? 1
                : binding.stopMode === 'toggle'
                  ? 2
                  : 3;
          tuple = [0x70, compactIdx & 0xff, modeCode];
        }
      }
    }

    if (tuple) {
      const off = hwIdx * 3;
      out[off] = tuple[0] & 0xff;
      out[off + 1] = tuple[1] & 0xff;
      out[off + 2] = tuple[2] & 0xff;
    }
  }

  return { keyMatrix: out, usedMacros };
}

/**
 * Codifica il buffer RGB per-tasto (keyCount * 3 byte) usando la mappa uiToLed (0x1B)
 * e scalando i canali con `(ch * alpha) >> 8` come 0x4a8180 / 0x49a820.
 */
export function encodePerKeyRgbBuffer(
  colorsByUiKey: Record<number, RgbColor>,
  maps: HardwareKeyMaps,
  keyCount: number,
  brightnessScale = 255
): Uint8Array {
  const buf = new Uint8Array(keyCount * 3);
  const scale = Math.max(0, Math.min(255, Math.round(brightnessScale)));

  for (const [uiKeyStr, rgb] of Object.entries(colorsByUiKey)) {
    const uiIdx = Number(uiKeyStr);
    const ledIdx = maps.uiToLed.get(uiIdx);
    if (ledIdx === undefined) continue;
    const off = ledIdx * 3;
    if (off + 2 >= buf.length) continue;
    buf[off] = ((rgb.r & 0xff) * scale) >> 8;
    buf[off + 1] = ((rgb.g & 0xff) * scale) >> 8;
    buf[off + 2] = ((rgb.b & 0xff) * scale) >> 8;
  }

  return buf;
}

export function decodePerKeyRgbBuffer(
  buf: Uint8Array,
  maps: HardwareKeyMaps
): Record<number, RgbColor> {
  const result: Record<number, RgbColor> = {};
  for (const [uiIdx, ledIdx] of maps.uiToLed.entries()) {
    const off = ledIdx * 3;
    if (off + 2 >= buf.length) continue;
    result[uiIdx] = { r: buf[off], g: buf[off + 1], b: buf[off + 2] };
  }
  return result;
}
