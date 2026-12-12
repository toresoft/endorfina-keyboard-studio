import fs from 'node:fs';
import path from 'node:path';
import { i18nError } from '../../shared/i18n';
import {
  ENDORFY_VID,
  getLayoutForModel,
  KEY_MATRIX_TABLE,
  MODEL_BY_PID,
} from '../../shared/models';
import type {
  DetectedHidDevice,
  FirmwareDeviceInfo,
  KeyboardModelSpec,
  ProtocolLogEntry,
} from '../../shared/types';
import {
  buildPacket,
  CUSTOM_LED_STRIDE,
  DEVICE_INFO_SIZE,
  MAX_CHUNK_SIZE,
  OPCODE_NAMES,
  OPCODES,
  PACKET_SIZE,
  parseDeviceInfo,
  parseResponse,
  REPORT_ID,
  SETTINGS_SIZE,
  SETTINGS_SLOT_STRIDE,
  VENDOR_USAGE,
  VENDOR_USAGE_PAGE,
  verifyPacketChecksum,
} from '../protocol/sonixProtocol';

export interface IHidTransport {
  readonly mode: 'hardware' | 'demo';
  readonly devicePath: string;
  isOpen(): boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  writePacket(pkt: Uint8Array): Promise<void>;
  readPacket(timeoutMs?: number): Promise<Uint8Array>;
}

export interface ParsedDescriptorInfo {
  usagePage: number | null;
  usage: number | null;
  reportIds: number[];
  isVendorEndorfy: boolean;
}

/**
 * Parser minimale dello standard USB HID Report Descriptor per individuare
 * l'interfaccia vendor Endorfy (Usage Page 0xFF1C, Usage 0x0092, Report ID 0x04).
 */
export function parseHidReportDescriptor(buf: Uint8Array): ParsedDescriptorInfo {
  let usagePage: number | null = null;
  let usage: number | null = null;
  let currentUsagePage: number | null = null;
  const reportIds = new Set<number>();
  let matchedVendorPage = false;
  let matchedVendorUsage = false;

  let i = 0;
  while (i < buf.length) {
    const prefix = buf[i++];
    if (prefix === 0xfe) {
      // Long item
      if (i + 1 >= buf.length) break;
      const dataSize = buf[i];
      i += 2 + dataSize;
      continue;
    }
    const sizeCode = prefix & 0x03;
    const size = sizeCode === 3 ? 4 : sizeCode;
    const tagAndType = prefix & 0xfc;
    if (i + size > buf.length) break;

    let value = 0;
    for (let b = 0; b < size; b++) {
      value |= buf[i + b] << (b * 8);
    }
    i += size;

    if (tagAndType === 0x04) {
      // Usage Page (Global)
      currentUsagePage = value;
      if (usagePage === null) usagePage = value;
      if (value === VENDOR_USAGE_PAGE) {
        usagePage = value;
        matchedVendorPage = true;
      }
    } else if (tagAndType === 0x08) {
      // Usage (Local)
      if (usage === null) usage = value;
      if (currentUsagePage === VENDOR_USAGE_PAGE && value === VENDOR_USAGE) {
        usage = value;
        matchedVendorUsage = true;
      }
    } else if (tagAndType === 0x84) {
      // Report ID (Global)
      reportIds.add(value);
    }
  }

  return {
    usagePage,
    usage,
    reportIds: Array.from(reportIds),
    isVendorEndorfy: matchedVendorPage && matchedVendorUsage && reportIds.has(REPORT_ID),
  };
}

/**
 * Scansiona /sys/class/hidraw su Linux per rilevare tutte le interfacce HID Endorfy (VID 0x3299).
 * Non richiede moduli nativi C++ né privilegi di root per la rilevazione.
 */
export function discoverLinuxEndorfyDevices(): DetectedHidDevice[] {
  const results: DetectedHidDevice[] = [];
  const sysRoot = '/sys/class/hidraw';
  if (process.platform !== 'linux' || !fs.existsSync(sysRoot)) {
    return results;
  }

  let entries: string[];
  try {
    entries = fs.readdirSync(sysRoot).sort();
  } catch {
    return results;
  }

  for (const name of entries) {
    const devDir = path.join(sysRoot, name, 'device');
    const ueventPath = path.join(devDir, 'uevent');
    if (!fs.existsSync(ueventPath)) continue;

    let uevent: string;
    try {
      uevent = fs.readFileSync(ueventPath, 'utf8');
    } catch {
      continue;
    }

    const hidIdMatch = uevent.match(/^HID_ID=([0-9A-Fa-f]+):([0-9A-Fa-f]+):([0-9A-Fa-f]+)$/m);
    if (!hidIdMatch) continue;
    const vid = parseInt(hidIdMatch[2], 16);
    const pid = parseInt(hidIdMatch[3], 16);
    if (vid !== ENDORFY_VID) continue;

    const hidNameMatch = uevent.match(/^HID_NAME=(.+)$/m);
    const productName = hidNameMatch ? hidNameMatch[1].trim() : `Endorfy 0x${pid.toString(16)}`;
    const model = MODEL_BY_PID[pid] ?? null;
    const devNode = `/dev/${name}`;

    let descInfo: ParsedDescriptorInfo = {
      usagePage: null,
      usage: null,
      reportIds: [],
      isVendorEndorfy: false,
    };
    try {
      const descBuf = fs.readFileSync(path.join(devDir, 'report_descriptor'));
      descInfo = parseHidReportDescriptor(descBuf);
    } catch {
      // descriptor unreadable
    }

    let accessible = false;
    let permissionError: string | null = null;
    try {
      fs.accessSync(devNode, fs.constants.R_OK | fs.constants.W_OK);
      accessible = true;
    } catch (err) {
      permissionError = err instanceof Error ? err.message : String(err);
    }

    results.push({
      path: devNode,
      vid,
      pid,
      productName,
      model,
      isVendorInterface: descInfo.isVendorEndorfy,
      usagePage: descInfo.usagePage,
      usage: descInfo.usage,
      reportId: descInfo.reportIds.includes(REPORT_ID)
        ? REPORT_ID
        : (descInfo.reportIds[0] ?? null),
      accessible,
      permissionError,
    });
  }

  // Metti prima le interfacce vendor 0xFF1C:0x0092
  results.sort((a, b) => Number(b.isVendorInterface) - Number(a.isVendorInterface));
  return results;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Trasporto Linux /dev/hidrawX in Node.js puro (zero dipendenze native).
 */
export class LinuxHidrawTransport implements IHidTransport {
  readonly mode = 'hardware' as const;
  private fd: number | null = null;

  constructor(public readonly devicePath: string) {}

  isOpen(): boolean {
    return this.fd !== null;
  }

  async open(): Promise<void> {
    if (this.fd !== null) return;
    this.fd = fs.openSync(
      this.devicePath,
      fs.constants.O_RDWR | fs.constants.O_NONBLOCK
    );
  }

  async close(): Promise<void> {
    if (this.fd !== null) {
      const fd = this.fd;
      this.fd = null;
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close errors
      }
    }
  }

  async writePacket(pkt: Uint8Array): Promise<void> {
    if (this.fd === null) throw i18nError('errors.hidrawNotOpen');
    const frame = pkt.length === PACKET_SIZE ? pkt : pkt.subarray(0, PACKET_SIZE);
    let offset = 0;
    const deadline = Date.now() + 500;
    while (offset < frame.length) {
      try {
        const written = fs.writeSync(this.fd, frame, offset, frame.length - offset);
        if (written <= 0) throw i18nError('errors.hidrawWriteInterrupted');
        offset += written;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if ((code === 'EAGAIN' || code === 'EWOULDBLOCK') && Date.now() < deadline) {
          await delay(2);
          continue;
        }
        throw err;
      }
    }
  }

  async readPacket(timeoutMs = 500): Promise<Uint8Array> {
    if (this.fd === null) throw i18nError('errors.hidrawNotOpen');
    const buf = Buffer.alloc(PACKET_SIZE);
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      try {
        const bytesRead = fs.readSync(this.fd, buf, 0, PACKET_SIZE, null);
        if (bytesRead > 0) {
          // hidraw restituisce il Report ID come primo byte quando il dispositivo usa Report ID != 0
          if (bytesRead === PACKET_SIZE) {
            return new Uint8Array(buf);
          }
          if (bytesRead === PACKET_SIZE - 1) {
            const padded = new Uint8Array(PACKET_SIZE);
            padded[0] = REPORT_ID;
            padded.set(buf.subarray(0, PACKET_SIZE - 1), 1);
            return padded;
          }
          return new Uint8Array(buf);
        }
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === 'EAGAIN' || code === 'EWOULDBLOCK') {
          await delay(2);
          continue;
        }
        throw err;
      }
      await delay(2);
    }

    throw i18nError('errors.hidReadTimeout', { ms: timeoutMs, path: this.devicePath });
  }
}

/**
 * Simulatore completo di una tastiera Endorfy in memoria:
 * risponde ai pacchetti binari da 64 byte con checksum reale per modalità Demo e test.
 */
export class VirtualKeyboardTransport implements IHidTransport {
  readonly mode = 'demo' as const;
  readonly devicePath: string;
  private opened = false;
  private pendingResponses: Uint8Array[] = [];

  public readonly keyCount: number;
  public readonly macroMaxBytes: number;
  public readonly deviceInfo: Uint8Array;
  public readonly defaultKeyMatrix: Uint8Array;
  public readonly activeKeyMatrix: Uint8Array;
  public readonly ledMap: Uint8Array;
  public readonly settingsMemory: Uint8Array;
  public readonly customLedMemory: Uint8Array;
  public liveRgbFrame: Uint8Array;
  public macroTableMemory: Uint8Array;
  public txCount = 0;
  /** Quante volte è stato ricevuto ogni opcode (per i test di sincronizzazione). */
  public readonly opCounts: Record<number, number> = {};

  constructor(public readonly model: KeyboardModelSpec) {
    this.devicePath = `demo://${model.internalName} (3299:${model.pid.toString(16).padStart(4, '0')})`;
    const layout = getLayoutForModel(model);
    const keyIndices = layout.keys.map((k) => k.keyIndex);
    if (model.hasVolumeWheel) {
      for (const wi of [19, 20, 104]) {
        if (!keyIndices.includes(wi)) keyIndices.push(wi);
      }
    }
    this.keyCount = Math.min(126, keyIndices.length);
    this.macroMaxBytes = 32 * 128; // 4096 bytes (devInfo[6] = 32)

    // 34-byte DeviceInfo (opcode 0x03)
    this.deviceInfo = new Uint8Array(DEVICE_INFO_SIZE);
    this.deviceInfo[0] = 0x01;
    this.deviceInfo[1] = 0x03; // fw major/minor simulato
    this.deviceInfo[2] = model.pid & 0xff;
    this.deviceInfo[3] = (model.pid >> 8) & 0xff;
    this.deviceInfo[4] = 0x03; // 3 profili hardware
    this.deviceInfo[5] = this.keyCount;
    this.deviceInfo[6] = this.macroMaxBytes >> 7; // 32 -> 4096 B

    // Costruisci matrice default reale dal layout e da TABLE_69ACD0
    this.defaultKeyMatrix = new Uint8Array(this.keyCount * 3);
    this.ledMap = new Uint8Array(this.keyCount);
    for (let hwIdx = 0; hwIdx < this.keyCount; hwIdx++) {
      const uiIdx = keyIndices[hwIdx];
      const tuple = KEY_MATRIX_TABLE[uiIdx] ?? [0x20, 0x00, 0x00];
      this.defaultKeyMatrix[hwIdx * 3] = tuple[0];
      this.defaultKeyMatrix[hwIdx * 3 + 1] = tuple[1];
      this.defaultKeyMatrix[hwIdx * 3 + 2] = tuple[2];
      this.ledMap[hwIdx] = hwIdx; // 1:1 led index in modalità demo
    }
    this.activeKeyMatrix = new Uint8Array(this.defaultKeyMatrix);

    // EEPROM dei profili letta da una Thock reale: tre blocchi a passo 0x40 (a 0xC0 inizia la
    // matrice dei tasti), tutti con le impostazioni di fabbrica — Corrugated, luminosità 5,
    // velocità 2, bianco — e con i byte mai programmati ancora a 0xFF (multicolore, canali RGB,
    // flag 1→F1). Anche il byte 0 vale 0 in tutti e tre.
    this.settingsMemory = new Uint8Array(3 * SETTINGS_SLOT_STRIDE);
    for (let slot = 0; slot < 3; slot++) {
      const base = slot * SETTINGS_SLOT_STRIDE;
      this.settingsMemory[base + 1] = 1; // Corrugated
      this.settingsMemory[base + 2] = 5; // luminosità massima
      this.settingsMemory[base + 3] = 2; // 4 - speed(2) = 2
      this.settingsMemory.set([0xff, 0xff, 0xff, 0xff], base + 5); // multicolore, R, G, B
      this.settingsMemory[base + 9] = 8;
      this.settingsMemory[base + 26] = 1;
      this.settingsMemory[base + 28] = 0xff;
    }

    // 5 gruppi Custom LED x 512 byte
    this.customLedMemory = new Uint8Array(5 * CUSTOM_LED_STRIDE);
    this.liveRgbFrame = new Uint8Array(this.keyCount * 3);
    this.macroTableMemory = new Uint8Array(this.macroMaxBytes);
  }

  isOpen(): boolean {
    return this.opened;
  }

  async open(): Promise<void> {
    this.opened = true;
  }

  async close(): Promise<void> {
    this.opened = false;
    this.pendingResponses = [];
  }

  async writePacket(pkt: Uint8Array): Promise<void> {
    if (!this.opened) throw i18nError('errors.demoNotConnected');
    if (!verifyPacketChecksum(pkt)) {
      this.pendingResponses.push(this.makeResponse(pkt[3], 0, 0, undefined, 0xff));
      return;
    }

    this.txCount++;
    const cmd = pkt[3];
    this.opCounts[cmd] = (this.opCounts[cmd] ?? 0) + 1;
    const len = pkt[4];
    const addr = pkt[5] | (pkt[6] << 8);
    const data = pkt.subarray(8, 8 + Math.min(len, MAX_CHUNK_SIZE));

    switch (cmd) {
      case OPCODES.BEGIN_TX:
      case OPCODES.END_TX:
      case OPCODES.WIRELESS_PING:
        this.pendingResponses.push(this.makeResponse(cmd, 0, addr));
        break;

      case OPCODES.GET_DEVICE_INFO: {
        const slice = this.deviceInfo.subarray(addr, addr + len);
        this.pendingResponses.push(this.makeResponse(cmd, slice.length, addr, slice));
        break;
      }

      case OPCODES.READ_SETTINGS: {
        const slice = this.settingsMemory.subarray(addr, addr + len);
        this.pendingResponses.push(this.makeResponse(cmd, slice.length, addr, slice));
        break;
      }

      case OPCODES.WRITE_SETTINGS: {
        if (addr + data.length <= this.settingsMemory.length) {
          this.settingsMemory.set(data, addr);
        }
        this.pendingResponses.push(this.makeResponse(cmd, len, addr));
        break;
      }

      case OPCODES.READ_KEY_MATRIX: {
        const slice = this.defaultKeyMatrix.subarray(addr, addr + len);
        this.pendingResponses.push(this.makeResponse(cmd, slice.length, addr, slice));
        break;
      }

      case OPCODES.WRITE_KEY_MATRIX: {
        const localAddr = addr & 0x1ff;
        if (localAddr + data.length <= this.activeKeyMatrix.length) {
          this.activeKeyMatrix.set(data, localAddr);
        }
        this.pendingResponses.push(this.makeResponse(cmd, len, addr));
        break;
      }

      case OPCODES.READ_LED_MAP: {
        const slice = this.ledMap.subarray(addr, addr + len);
        this.pendingResponses.push(this.makeResponse(cmd, slice.length, addr, slice));
        break;
      }

      case OPCODES.READ_CUSTOM_LED: {
        const slice = this.customLedMemory.subarray(addr, addr + len);
        this.pendingResponses.push(this.makeResponse(cmd, slice.length, addr, slice));
        break;
      }

      case OPCODES.WRITE_CUSTOM_LED: {
        if (addr + data.length <= this.customLedMemory.length) {
          this.customLedMemory.set(data, addr);
        }
        this.pendingResponses.push(this.makeResponse(cmd, len, addr));
        break;
      }

      case OPCODES.WRITE_LIVE_RGB: {
        if (addr + data.length <= this.liveRgbFrame.length) {
          this.liveRgbFrame.set(data, addr);
        }
        this.pendingResponses.push(this.makeResponse(cmd, len, addr));
        break;
      }

      case OPCODES.WRITE_MACRO_TABLE: {
        if (addr + data.length <= this.macroTableMemory.length) {
          this.macroTableMemory.set(data, addr);
        }
        this.pendingResponses.push(this.makeResponse(cmd, len, addr));
        break;
      }

      case OPCODES.READ_STATUS_1A: {
        const status = new Uint8Array([100, 0, 0, 0, 1, 0]);
        this.pendingResponses.push(this.makeResponse(cmd, Math.min(len, status.length), addr, status));
        break;
      }

      default:
        this.pendingResponses.push(this.makeResponse(cmd, 0, addr));
        break;
    }
  }

  async readPacket(): Promise<Uint8Array> {
    const next = this.pendingResponses.shift();
    if (!next) throw i18nError('errors.demoNoResponse');
    return next;
  }

  private makeResponse(
    opcode: number,
    chunkLen: number,
    address: number,
    payload?: Uint8Array,
    statusByte = 0x00
  ): Uint8Array {
    const pkt = buildPacket(opcode, chunkLen, address, payload);
    pkt[7] = statusByte;
    // Ricalcola checksum se statusByte != 0
    if (statusByte !== 0) {
      let sum = 0;
      for (let i = 3; i < PACKET_SIZE; i++) sum = (sum + pkt[i]) & 0xffff;
      pkt[1] = sum & 0xff;
      pkt[2] = (sum >> 8) & 0xff;
    }
    return pkt;
  }
}

export type ProtocolLogListener = (entry: ProtocolLogEntry) => void;

/**
 * Client protocollo Sonix/Eevision a transazioni multi-chunk.
 * Riproduce esattamente la logica dei 16 comandi (0x480020..0x482760).
 */
export class SonixHidClient {
  private logSeq = 1;
  /** Coda delle transazioni: un comando alla volta, anche con più richieste concorrenti. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    public readonly transport: IHidTransport,
    private readonly onLog?: ProtocolLogListener
  ) {}

  private emitLog(
    direction: ProtocolLogEntry['direction'],
    opcode: number | null,
    bytes: Uint8Array | null,
    summary: string
  ): void {
    if (!this.onLog) return;
    this.onLog({
      id: this.logSeq++,
      timestamp: Date.now(),
      direction,
      opcode,
      opcodeName: opcode !== null ? (OPCODE_NAMES[opcode] ?? `0x${opcode.toString(16)}`) : 'SYS',
      hex: bytes ? Buffer.from(bytes).toString('hex').match(/.{1,2}/g)?.join(' ') ?? '' : '',
      summary,
    });
  }

  private async sendRecv(
    opcode: number,
    chunkLen: number,
    address: number,
    payload?: Uint8Array
  ): Promise<Uint8Array> {
    const run = this.queue.then(
      () => this.sendRecvNow(opcode, chunkLen, address, payload),
      () => this.sendRecvNow(opcode, chunkLen, address, payload)
    );
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async sendRecvNow(
    opcode: number,
    chunkLen: number,
    address: number,
    payload?: Uint8Array
  ): Promise<Uint8Array> {
    const tx = buildPacket(opcode, chunkLen, address, payload);
    this.emitLog(
      'TX',
      opcode,
      tx,
      `cmd=0x${opcode.toString(16).padStart(2, '0')} len=${chunkLen} addr=0x${address.toString(16).padStart(4, '0')}`
    );
    await this.transport.writePacket(tx);

    // Come 0x47f310: fino a 2 tentativi di lettura finché rx[3] == tx[3]
    for (let attempt = 0; attempt < 2; attempt++) {
      const rx = await this.transport.readPacket(500);
      const parsed = parseResponse(rx, opcode);
      if (parsed.ok) {
        this.emitLog(
          'RX',
          opcode,
          rx,
          `OK status=0x${parsed.statusByte.toString(16).padStart(2, '0')} len=${parsed.chunkLen}`
        );
        return parsed.payload;
      }
      if (parsed.errorCode === -102 || parsed.errorCode === -103) {
        this.emitLog('ERR', opcode, rx, `ERR ${parsed.errorCode} status=0x${parsed.statusByte.toString(16)}`);
        throw i18nError('errors.firmwareError', { code: parsed.errorCode, opcode: opcode.toString(16) });
      }
    }
    throw i18nError('errors.unexpectedResponse', { opcode: opcode.toString(16) });
  }

  async beginTransaction(): Promise<void> {
    await this.sendRecv(OPCODES.BEGIN_TX, 0, 0);
  }

  async endTransaction(): Promise<void> {
    // 0x480230 chiama Sleep(10) prima di inviare opcode 0x02
    if (this.transport.mode === 'hardware') {
      await delay(10);
    }
    await this.sendRecv(OPCODES.END_TX, 0, 0);
  }

  /**
   * Esegue `fn` dentro BeginTx/EndTx e invia EndTx anche se `fn` fallisce: tra i due comandi la
   * tastiera resta in modalità configurazione e non invia più i tasti.
   */
  async withTransaction<T>(fn: () => Promise<T>): Promise<T> {
    await this.beginTransaction();
    let result: T;
    try {
      result = await fn();
    } catch (err) {
      try {
        await this.endTransaction();
      } catch {
        // l'errore originale è quello utile
      }
      throw err;
    }
    await this.endTransaction();
    return result;
  }

  async getDeviceInfo(): Promise<FirmwareDeviceInfo> {
    const raw = await this.readChunks(OPCODES.GET_DEVICE_INFO, DEVICE_INFO_SIZE, 0);
    return parseDeviceInfo(raw);
  }

  async readSettings(length: number, baseAddr: number): Promise<Uint8Array> {
    return this.readChunks(OPCODES.READ_SETTINGS, length, baseAddr);
  }

  async writeSettings(data: Uint8Array, baseAddr: number): Promise<void> {
    await this.writeChunks(OPCODES.WRITE_SETTINGS, data, baseAddr);
  }

  async readKeyMatrix(byteLength: number): Promise<Uint8Array> {
    return this.readChunks(OPCODES.READ_KEY_MATRIX, byteLength, 0);
  }

  async writeKeyMatrix(data: Uint8Array, profileIndex = 0): Promise<void> {
    const baseAddr = (profileIndex & 0x01) << 9;
    await this.writeChunks(OPCODES.WRITE_KEY_MATRIX, data, baseAddr);
  }

  async readLedMap(keyCount: number): Promise<Uint8Array> {
    return this.readChunks(OPCODES.READ_LED_MAP, keyCount, 0);
  }

  async readCustomLed(byteLength: number, groupIndex = 0): Promise<Uint8Array> {
    const baseAddr = groupIndex * CUSTOM_LED_STRIDE;
    return this.readChunks(OPCODES.READ_CUSTOM_LED, byteLength, baseAddr);
  }

  async writeCustomLed(data: Uint8Array, groupIndex = 0): Promise<void> {
    const baseAddr = groupIndex * CUSTOM_LED_STRIDE;
    await this.writeChunks(OPCODES.WRITE_CUSTOM_LED, data, baseAddr);
  }

  async writeMacroTable(data: Uint8Array): Promise<void> {
    await this.writeChunks(OPCODES.WRITE_MACRO_TABLE, data, 0);
  }

  async readStatus1A(): Promise<Uint8Array> {
    const payload = await this.sendRecv(OPCODES.READ_STATUS_1A, 6, 0);
    return payload.subarray(0, 6);
  }

  private async readChunks(opcode: number, totalLength: number, baseAddr: number): Promise<Uint8Array> {
    const out = new Uint8Array(totalLength);
    let offset = 0;
    while (offset < totalLength) {
      const chunkLen = Math.min(MAX_CHUNK_SIZE, totalLength - offset);
      const payload = await this.sendRecv(opcode, chunkLen, baseAddr + offset);
      out.set(payload.subarray(0, chunkLen), offset);
      offset += chunkLen;
    }
    return out;
  }

  private async writeChunks(
    opcode: number,
    data: Uint8Array,
    baseAddr: number
  ): Promise<void> {
    let offset = 0;
    while (offset < data.length) {
      const chunkLen = Math.min(MAX_CHUNK_SIZE, data.length - offset);
      const slice = data.subarray(offset, offset + chunkLen);
      await this.sendRecv(opcode, chunkLen, baseAddr + offset, slice);
      offset += chunkLen;
    }
  }
}
