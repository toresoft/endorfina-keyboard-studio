import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL,
  ENDORFY_MODELS,
  getLayoutForModel,
  LIGHT_MODE_BY_ID,
  MODEL_BY_PID,
  PRESET_ASSIGNMENTS,
  VOLUME_WHEEL_KEYS,
} from '../src/shared/models';
import {
  buildHardwareKeyMaps,
  buildPacket,
  computePacketChecksum,
  decodePerKeyRgbBuffer,
  decodeProfileSettings,
  encodeKeyMatrixAndMacros,
  encodeMacroEvent,
  encodeMacroTable,
  encodePerKeyRgbBuffer,
  encodeProfileSettings,
  OPCODES,
  PACKET_SIZE,
  parseDeviceInfo,
  parseResponse,
  REPORT_ID,
  SETTINGS_SIZE,
  verifyPacketChecksum,
} from '../src/electron/protocol/sonixProtocol';
import {
  parseHidReportDescriptor,
  SonixHidClient,
  VirtualKeyboardTransport,
} from '../src/electron/hid/hidTransport';
import {
  createDefaultProfile,
  KeyboardService,
} from '../src/electron/hid/keyboardService';
import type { MacroDefinition } from '../src/shared/types';

describe('Protocollo binario Sonix/Eevision delle tastiere Endorfy (VID 0x3299)', () => {
  it('costruisce e valida pacchetti da 64 byte con checksum u16 LE su byte 3..63', () => {
    const payload = new Uint8Array([0x11, 0x22, 0x33, 0x44]);
    const pkt = buildPacket(OPCODES.WRITE_SETTINGS, payload.length, 0x001f, payload);

    expect(pkt.length).toBe(PACKET_SIZE);
    expect(pkt[0]).toBe(REPORT_ID);
    expect(pkt[3]).toBe(0x06);
    expect(pkt[4]).toBe(4);
    expect(pkt[5]).toBe(0x1f);
    expect(pkt[6]).toBe(0x00);
    expect(pkt[7]).toBe(0x00);
    expect(Array.from(pkt.subarray(8, 12))).toEqual([0x11, 0x22, 0x33, 0x44]);

    const expectedSum = computePacketChecksum(pkt);
    expect(pkt[1] | (pkt[2] << 8)).toBe(expectedSum);
    expect(verifyPacketChecksum(pkt)).toBe(true);

    // Corrompere un byte invalida il checksum
    pkt[10] ^= 0xff;
    expect(verifyPacketChecksum(pkt)).toBe(false);
  });

  it('interpreta correttamente gli stati di risposta 0x00, 0xFF (-102) e 0xFE (-103)', () => {
    const okPkt = buildPacket(OPCODES.READ_SETTINGS, 2, 0, new Uint8Array([0xaa, 0xbb]));
    const parsedOk = parseResponse(okPkt, OPCODES.READ_SETTINGS);
    expect(parsedOk.ok).toBe(true);
    expect(parsedOk.errorCode).toBe(0);
    expect(Array.from(parsedOk.payload.subarray(0, 2))).toEqual([0xaa, 0xbb]);

    const err102 = buildPacket(OPCODES.READ_SETTINGS, 0, 0);
    err102[7] = 0xff;
    expect(parseResponse(err102, OPCODES.READ_SETTINGS)).toMatchObject({
      ok: false,
      errorCode: -102,
    });

    const err103 = buildPacket(OPCODES.READ_SETTINGS, 0, 0);
    err103[7] = 0xfe;
    expect(parseResponse(err103, OPCODES.READ_SETTINGS)).toMatchObject({
      ok: false,
      errorCode: -103,
    });

    expect(parseResponse(okPkt, OPCODES.BEGIN_TX).ok).toBe(false);
  });

  it('decodifica DeviceInfo (34 byte) con keyCount = [5] e macroMaxBytes = [6] * 128', () => {
    const raw = new Uint8Array(34);
    raw[5] = 108;
    raw[6] = 32;
    const info = parseDeviceInfo(raw);
    expect(info.keyCount).toBe(108);
    expect(info.macroMaxBytes).toBe(4096);
  });

  it('codifica e decodifica fedelmente il blocco Settings da 31 byte (0x1F)', () => {
    const profile = createDefaultProfile('Test', 2);
    profile.light = {
      ...profile.light,
      mode: 4,
      brightness: 3,
      speed: 1, // su cavo: 4 - 1 = 3
      direction: 1,
      multiColor: false,
      color: { r: 0x12, g: 0x34, b: 0x56 },
      zzccMode: 1,
    };
    profile.system = {
      pollingRate: 2, // 250 Hz
      nKeyRollover: false,
      winLock: true,
      wasdSwap: true,
    };
    profile.dualFunction = {
      key1ToF1: true,
      keyYToPrint: true,
      keyWToLeft: true,
      altRToLeft: true,
    };

    // Anche per il profilo 3 (slotIndex 2) il blocco ha buf[0] = 0, come in tutti i 38 call site
    // dell'originale: il firmware lo applica al profilo attivo
    expect(profile.slotIndex).toBe(2);
    const encoded = encodeProfileSettings(profile.light, profile.system, profile.dualFunction, 5);
    expect(encoded.length).toBe(SETTINGS_SIZE);
    expect(encoded[0]).toBe(0);
    expect(encoded[1]).toBe(4);
    expect(encoded[2]).toBe(3);
    expect(encoded[3]).toBe(3); // 4 - speed(1)
    expect(encoded[4]).toBe(1);
    expect(encoded[5]).toBe(0);
    expect(Array.from(encoded.subarray(6, 9))).toEqual([0x12, 0x34, 0x56]);
    expect(encoded[18]).toBe(1);
    expect(encoded[19]).toBe(1);
    expect(encoded[20]).toBe(0);
    expect(encoded[21]).toBe(1);
    expect(encoded[22]).toBe(2);
    expect(encoded[25]).toBe(0);
    expect(encoded[28]).toBe(1);
    expect(encoded[29]).toBe(1);
    expect(encoded[30]).toBe(1);

    const decoded = decodeProfileSettings(encoded, 5);
    expect(decoded.slotIndex).toBe(0);
    expect(decoded.light.mode).toBe(4);
    expect(decoded.light.brightness).toBe(3);
    expect(decoded.light.speed).toBe(1);
    expect(decoded.light.direction).toBe(1);
    expect(decoded.light.multiColor).toBe(false);
    expect(decoded.light.color).toEqual({ r: 0x12, g: 0x34, b: 0x56 });
    expect(decoded.system).toEqual(profile.system);
    expect(decoded.dualFunction).toEqual(profile.dualFunction);

    // Verifica mappatura modo Audio (29) / Shadow (30) -> 0xFE su cavo
    const audioBuf = encodeProfileSettings(
      { ...profile.light, mode: 29 },
      profile.system,
      profile.dualFunction,
      5
    );
    expect(audioBuf[1]).toBe(0xfe);

    // La luminosità è limitata al massimo del modello (4 su TKL/Omnis)
    const tkl = encodeProfileSettings({ ...profile.light, brightness: 5 }, profile.system, profile.dualFunction, 4);
    expect(tkl[2]).toBe(4);
    expect(decodeProfileSettings(encoded, 2).light.brightness).toBe(2);
  });

  it('codifica eventi e tabella binaria macro (0x55AA) rispettando il formato 0x44b6e0', () => {
    const evBytes = encodeMacroEvent({
      id: '1',
      kind: 'key',
      action: 'down',
      button: 0x16,
      delayMs: 0x012c, // 300 ms
    });
    expect(Array.from(evBytes)).toEqual([0x2c, 0x01, 0x8a, 0x16]);

    const macros: MacroDefinition[] = [
      {
        id: 'm1',
        name: 'Macro A',
        events: [
          { id: 'e1', kind: 'modifier', action: 'down', button: 0x01, delayMs: 10 },
          { id: 'e2', kind: 'key', action: 'down', button: 0x06, delayMs: 20 },
          { id: 'e3', kind: 'key', action: 'up', button: 0x06, delayMs: 15 },
          { id: 'e4', kind: 'modifier', action: 'up', button: 0x01, delayMs: 5 },
        ],
        createdAt: 0,
        updatedAt: 0,
      },
    ];

    const table = encodeMacroTable(macros, 4096);
    expect(table.overflowBytes).toBe(0);
    // 16 header + 2 offset + 4 macro header + 4*4 eventi = 38 byte
    expect(table.totalBytes).toBe(38);
    expect(table.buffer[0]).toBe(0xaa);
    expect(table.buffer[1]).toBe(0x55);
    expect(table.buffer[2] | (table.buffer[3] << 8)).toBe(38);
    expect(table.buffer[4] | (table.buffer[5] << 8)).toBe(1);
    // Primo offset = 16 + 2 = 18
    expect(table.buffer[16] | (table.buffer[17] << 8)).toBe(18);
    // Header macro 0: 4 eventi
    expect(table.buffer[18] | (table.buffer[19] << 8)).toBe(4);
    // Primo evento: delay=10, type=0x09|0x80=0x89, btn=0x01
    expect(Array.from(table.buffer.subarray(22, 26))).toEqual([10, 0, 0x89, 0x01]);

    // Verifica rilevamento overflow
    const overflow = encodeMacroTable(macros, 30);
    expect(overflow.overflowBytes).toBe(8);
  });

  it('codifica KeyMatrix con rimappature Office (b1=0x10), rotella volume e compattazione macro', () => {
    const transport = new VirtualKeyboardTransport(DEFAULT_MODEL);
    const maps = buildHardwareKeyMaps(
      transport.defaultKeyMatrix,
      transport.ledMap,
      transport.keyCount
    );

    // Verifica presenza rotella volume (19/104/20) e tasto W (44)
    expect(maps.uiToHw.has(44)).toBe(true);
    for (const wk of VOLUME_WHEEL_KEYS) {
      expect(maps.uiToHw.has(wk.keyIndex)).toBe(true);
    }
    const wheelPushKey = VOLUME_WHEEL_KEYS.find((k) => k.role === 'push')!.keyIndex;
    expect(wheelPushKey).toBe(104);

    const officeCopy = PRESET_ASSIGNMENTS.find((p) => p.id === 'office_copy');
    expect(officeCopy?.tuple).toEqual([0x20, 0x10, 0x06]);

    const profile = createDefaultProfile('Combo', 0);
    profile.keyOverrides[44] = [0x20, 0x10, 0x06]; // W -> Office Copy
    profile.macroBindings[wheelPushKey] = {
      macroId: 'm2',
      stopMode: 'toggle',
      repeatCount: 1,
    };
    profile.macroBindings[0] = {
      macroId: 'm1',
      stopMode: 'fixed-count',
      repeatCount: 5,
    };

    const macros: MacroDefinition[] = [
      { id: 'm1', name: 'M1', events: [], createdAt: 0, updatedAt: 0 },
      { id: 'm2', name: 'M2', events: [], createdAt: 0, updatedAt: 0 },
    ];

    const { keyMatrix, usedMacros } = encodeKeyMatrixAndMacros(
      profile,
      macros,
      transport.defaultKeyMatrix,
      maps,
      transport.keyCount
    );

    const hwW = maps.uiToHw.get(44)!;
    expect(Array.from(keyMatrix.subarray(hwW * 3, hwW * 3 + 3))).toEqual([0x20, 0x10, 0x06]);

    expect(usedMacros.map((m) => m.id)).toEqual(['m1', 'm2']);

    const hwEsc = maps.uiToHw.get(0)!;
    // fixed-count -> opcode 0x71, compactIdx 0, repeatCount 5
    expect(Array.from(keyMatrix.subarray(hwEsc * 3, hwEsc * 3 + 3))).toEqual([0x71, 0, 5]);

    const hwWheelPush = maps.uiToHw.get(wheelPushKey)!;
    // toggle -> opcode 0x70, compactIdx 1, modeCode 2
    expect(Array.from(keyMatrix.subarray(hwWheelPush * 3, hwWheelPush * 3 + 3))).toEqual([
      0x70, 1, 2,
    ]);
  });

  it('codifica e decodifica i colori Custom Per-Key LED con scaling di luminosità', () => {
    const transport = new VirtualKeyboardTransport(DEFAULT_MODEL);
    const maps = buildHardwareKeyMaps(
      transport.defaultKeyMatrix,
      transport.ledMap,
      transport.keyCount
    );
    const colors = {
      44: { r: 255, g: 128, b: 64 },
      64: { r: 10, g: 200, b: 250 },
    };

    const full = encodePerKeyRgbBuffer(colors, maps, transport.keyCount, 255);
    const decoded = decodePerKeyRgbBuffer(full, maps);
    // (255 * 255) >> 8 = 254, (128 * 255) >> 8 = 127
    expect(decoded[44]).toEqual({ r: 254, g: 127, b: 63 });
    expect(decoded[64]).toEqual({ r: 9, g: 199, b: 249 });
  });

  it('riconosce il HID Report Descriptor vendor Endorfy (0xFF1C:0x0092, Report ID 0x04)', () => {
    // Usage Page (0xFF1C) = 06 1C FF | Usage (0x0092) = 09 92 | Report ID (0x04) = 85 04
    const vendorDesc = new Uint8Array([0x06, 0x1c, 0xff, 0x09, 0x92, 0xa1, 0x01, 0x85, 0x04]);
    const parsedVendor = parseHidReportDescriptor(vendorDesc);
    expect(parsedVendor.isVendorEndorfy).toBe(true);
    expect(parsedVendor.usagePage).toBe(0xff1c);
    expect(parsedVendor.usage).toBe(0x0092);
    expect(parsedVendor.reportIds).toContain(0x04);

    // Tastiera HID standard (Usage Page 0x01, Usage 0x06)
    const stdKbDesc = new Uint8Array([0x05, 0x01, 0x09, 0x06, 0xa1, 0x01]);
    const parsedStd = parseHidReportDescriptor(stdKbDesc);
    expect(parsedStd.isVendorEndorfy).toBe(false);
  });

  it('esegue un round-trip completo su VirtualKeyboardTransport e KeyboardService', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'endorfina-test-'));
    try {
      const service = new KeyboardService(tmpDir);
      const snap = await service.connectDemo(0x00a2);
      expect(snap.connection.connected).toBe(true);
      expect(snap.connection.mode).toBe('demo');
      expect(snap.connection.model.pid).toBe(0x00a2);
      expect(snap.connection.firmwareInfo?.keyCount).toBeGreaterThan(100);

      // Aggiorna luce, sistema, rimappa tasto, importa macro .mac e sincronizza
      await service.updateLight({ mode: 6, multiColor: false, color: { r: 0, g: 255, b: 128 } });
      await service.updateSystem({ pollingRate: 1, winLock: true });
      await service.assignKey(44, [0x20, 0x01, 0x06], null);

      const legacyMac = JSON.stringify({
        Name: 'Legacy Test',
        Events: [
          { Action: 'down', Button: 4, Delay: '25', Type: 10 },
          { Action: 'up', Button: 4, Delay: '25', Type: 10 },
        ],
      });
      const afterImport = await service.importMacroJson(legacyMac);
      const imported = afterImport.store.macros.find((m) => m.name === 'Legacy Test');
      expect(imported?.events.length).toBe(2);

      // Rilettura da EEPROM virtuale deve conservare i parametri scritti
      const afterRead = await service.readSettingsFromDevice();
      const active = afterRead.store.profiles.find(
        (p) => p.id === afterRead.store.activeProfileId
      )!;
      expect(active.light.mode).toBe(6);
      expect(active.light.color).toEqual({ r: 0, g: 255, b: 128 });
      expect(active.system.pollingRate).toBe(1);
      expect(active.system.winLock).toBe(true);
      expect(afterRead.protocolLog.length).toBeGreaterThan(0);

      await service.disconnect();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('non blocca mai la scelta del colore quando si cambia modalità luce con multiColor attivo', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'endorfina-color-test-'));
    try {
      expect(LIGHT_MODE_BY_ID[6].supportsColor).toBe(true);
      expect(LIGHT_MODE_BY_ID[6].supportsMultiColor).toBe(true);

      const service = new KeyboardService(tmpDir);
      await service.connectDemo(0x00a2);

      // Attiva RGB multicolore su Onda Arcobaleno (1), poi passa a Statico (6)
      await service.updateLight({ mode: 1, multiColor: true });
      await service.updateLight({ mode: 6 });

      // Scegliere un colore disattiva automaticamente multiColor anche senza passarlo esplicitamente
      const snap = await service.updateLight({ color: { r: 10, g: 20, b: 30 } });
      const active = snap.store.profiles.find((p) => p.id === snap.store.activeProfileId)!;
      expect(active.light.mode).toBe(6);
      expect(active.light.multiColor).toBe(false);
      expect(active.light.color).toEqual({ r: 10, g: 20, b: 30 });

      await service.disconnect();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('valida tutti i 35 modelli del catalogo e i rispettivi layout fisici', async () => {
    expect(ENDORFY_MODELS.length).toBe(35);
    expect(MODEL_BY_PID[0x0056]?.panelIndex).toBe(0); // K82_BLACKDE verificato da 0x496795
    expect(MODEL_BY_PID[0x00a2]?.hasVolumeWheel).toBe(true); // Thock IT reale

    for (const model of ENDORFY_MODELS) {
      const layout = getLayoutForModel(model);
      expect(layout.keys.length).toBeGreaterThanOrEqual(61);
      const transport = new VirtualKeyboardTransport(model);
      await transport.open();
      const client = new SonixHidClient(transport);
      await client.beginTransaction();
      const info = await client.getDeviceInfo();
      await client.endTransaction();
      expect(info.keyCount).toBe(transport.keyCount);
      await transport.close();
    }
  });
});
