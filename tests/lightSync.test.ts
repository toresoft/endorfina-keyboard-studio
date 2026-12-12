import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ENDORFY_MODELS, LIGHT_MODES, MODEL_BY_PID } from '../src/shared/models';
import { getMaxBrightness, MAX_LED } from '../src/shared/animationTables';
import type { KeyVisual } from '../src/shared/types';
import { OPCODES, SETTINGS_SLOT_STRIDE } from '../src/electron/protocol/sonixProtocol';
import type { VirtualKeyboardTransport } from '../src/electron/hid/hidTransport';
import {
  CONFIG_DIR_NAME,
  KeyboardService,
  migrateLegacyStore,
  normalizeLightSettings,
} from '../src/electron/hid/keyboardService';
import { renderKeyColors } from '../src/renderer/utils/rgbEngine';

const THOCK = MODEL_BY_PID[0x00a2]!;
const FIVE_LEVEL_MODEL = ENDORFY_MODELS.find((m) => getMaxBrightness(m) === 4)!;

const tmpDirs: string[] = [];
function tmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endorfina-sync-test-'));
  tmpDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

async function connected(): Promise<{ service: KeyboardService; transport: VirtualKeyboardTransport }> {
  const service = new KeyboardService(tmpDir());
  await service.connectDemo(0x00a2);
  const transport = (service as unknown as { client: { transport: VirtualKeyboardTransport } })
    .client.transport;
  return { service, transport };
}

/** Copia del contatore degli opcode, per misurare cosa invia una singola operazione. */
const countsOf = (t: VirtualKeyboardTransport): Record<number, number> => ({ ...t.opCounts });
const delta = (before: Record<number, number>, t: VirtualKeyboardTransport, op: number): number =>
  (t.opCounts[op] ?? 0) - (before[op] ?? 0);

describe('Sincronizzazione della luce con la tastiera', () => {
  it('scrive le impostazioni sempre all\'indirizzo 0, anche per i profili 2 e 3', async () => {
    const { service, transport } = await connected();
    const factory = transport.settingsMemory.slice(SETTINGS_SLOT_STRIDE);
    let snap = service.getSnapshot();

    for (const profile of snap.store.profiles) {
      expect(profile.slotIndex).toBeGreaterThanOrEqual(0);
      snap = await service.selectProfile(profile.id);
      await service.updateLight({ mode: 3, multiColor: true, brightness: 4 });
      // Il blocco 0 contiene la modalità appena scelta, con buf[0] = 0
      expect(transport.settingsMemory[0]).toBe(0);
      expect(transport.settingsMemory[1]).toBe(3);
      expect(transport.settingsMemory[2]).toBe(4);
      // I blocchi 1 e 2 (0x40, 0x80) non vengono mai toccati
      expect(transport.settingsMemory.slice(SETTINGS_SLOT_STRIDE)).toEqual(factory);
    }
    expect(snap.store.profiles.map((p) => p.slotIndex)).toEqual([0, 1, 2]);
    await service.disconnect();
  });

  it('updateLight invia solo WriteSettings: niente mappa tasti né colori Custom fuori dalla modalità 20', async () => {
    const { service, transport } = await connected();
    await service.updateLight({ mode: 1 });
    const before = countsOf(transport);
    await service.updateLight({ mode: 3, speed: 4, direction: 1 });
    expect(delta(before, transport, OPCODES.WRITE_SETTINGS)).toBeGreaterThan(0);
    expect(delta(before, transport, OPCODES.WRITE_KEY_MATRIX)).toBe(0);
    expect(delta(before, transport, OPCODES.WRITE_CUSTOM_LED)).toBe(0);
    expect(delta(before, transport, OPCODES.WRITE_MACRO_TABLE)).toBe(0);
    await service.disconnect();
  });

  it('in modalità Custom (20) i colori per-tasto partono prima di WriteSettings', async () => {
    const { service, transport } = await connected();
    const before = countsOf(transport);
    const snap = await service.updateCustomKeyColors(0, { 44: { r: 255, g: 0, b: 0 } });
    expect(delta(before, transport, OPCODES.WRITE_CUSTOM_LED)).toBeGreaterThan(0);
    expect(delta(before, transport, OPCODES.WRITE_KEY_MATRIX)).toBe(0);
    expect(transport.settingsMemory[1]).toBe(20);

    const tx = snap.protocolLog.filter((e) => e.direction === 'TX');
    const lastCustom = tx.map((e) => e.opcode).lastIndexOf(OPCODES.WRITE_CUSTOM_LED);
    const lastSettings = tx.map((e) => e.opcode).lastIndexOf(OPCODES.WRITE_SETTINGS);
    expect(lastCustom).toBeGreaterThanOrEqual(0);
    expect(lastSettings).toBeGreaterThan(lastCustom);
    await service.disconnect();
  });
});

describe('Normalizzazione delle impostazioni luce e migrazione dello store', () => {
  it('il vecchio "Spento" (24) diventa Statico con luminosità 0; le modalità ignote Statico', () => {
    const off = normalizeLightSettings({ mode: 24, brightness: 5 }, THOCK);
    expect(off.mode).toBe(6);
    expect(off.brightness).toBe(0);

    const unknown = normalizeLightSettings({ mode: 99, brightness: 3 }, THOCK);
    expect(unknown.mode).toBe(6);
    expect(unknown.brightness).toBe(3);

    // La luminosità viene limitata al massimo del modello
    expect(normalizeLightSettings({ brightness: 5 }, THOCK).brightness).toBe(5);
    expect(normalizeLightSettings({ brightness: 5 }, FIVE_LEVEL_MODEL).brightness).toBe(4);
    expect(normalizeLightSettings({ zzccMode: 9, customGroup: -1 }, THOCK)).toMatchObject({
      zzccMode: 3,
      customGroup: 0,
    });
  });

  function writeLegacyStore(dir: string, pid: number, version: number | undefined): void {
    const seed = new KeyboardService(dir).getSnapshot().store;
    const legacy = JSON.parse(JSON.stringify(seed)) as Record<string, unknown> & {
      profiles: Array<{ light: { brightness: number; mode: number } }>;
    };
    if (version === undefined) delete legacy.version;
    else legacy.version = version;
    legacy.selectedModelPid = pid;
    legacy.profiles[0].light.brightness = 4;
    legacy.profiles[1].light.brightness = 2;
    legacy.profiles[2].light.mode = 24;
    fs.writeFileSync(path.join(dir, 'store.json'), JSON.stringify(legacy), 'utf8');
  }

  it('versione 1: la luminosità 4 diventa 5 solo sui modelli a 6 livelli', () => {
    const thockDir = tmpDir();
    writeLegacyStore(thockDir, THOCK.pid, 1);
    const thock = new KeyboardService(thockDir).getSnapshot().store;
    expect(thock.version).toBe(3);
    expect(thock.profiles.map((p) => p.light.brightness)).toEqual([5, 2, 0]);
    expect(thock.profiles[2].light.mode).toBe(6);
    // La migrazione viene salvata su disco
    expect(JSON.parse(fs.readFileSync(path.join(thockDir, 'store.json'), 'utf8')).version).toBe(3);

    const tklDir = tmpDir();
    writeLegacyStore(tklDir, FIVE_LEVEL_MODEL.pid, undefined);
    const tkl = new KeyboardService(tklDir).getSnapshot().store;
    expect(tkl.profiles.map((p) => p.light.brightness)).toEqual([4, 2, 0]);

    // Uno store già alla versione 2 non viene toccato
    const currentDir = tmpDir();
    writeLegacyStore(currentDir, THOCK.pid, 2);
    const current = new KeyboardService(currentDir).getSnapshot().store;
    expect(current.profiles[0].light.brightness).toBe(4);
  });
});

describe('Cartella di configurazione e regola udev', () => {
  /** Righe effettive di una regola: senza vuoti né commenti. */
  const ruleLines = (text: string): string[] =>
    text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));

  it('la cartella di configurazione coincide con il nome dell\'app, da cui Electron ricava la userData', () => {
    const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(CONFIG_DIR_NAME).toBe(pkg.name);
  });

  it('copia lo store della cartella precedente al primo avvio, lasciando intatto l\'originale', () => {
    const legacyDir = tmpDir();
    const currentDir = tmpDir();
    const legacyPath = path.join(legacyDir, 'store.json');
    const currentPath = path.join(currentDir, 'store.json');
    fs.writeFileSync(legacyPath, '{"version":1,"profiles":[]}', 'utf8');

    expect(migrateLegacyStore(legacyPath, currentPath)).toBe(true);
    expect(fs.readFileSync(currentPath, 'utf8')).toBe('{"version":1,"profiles":[]}');
    expect(fs.readFileSync(legacyPath, 'utf8')).toBe('{"version":1,"profiles":[]}');
  });

  it('non sovrascrive uno store già presente e non crea nulla senza lo store precedente', () => {
    const legacyDir = tmpDir();
    const currentDir = tmpDir();
    const legacyPath = path.join(legacyDir, 'store.json');
    const currentPath = path.join(currentDir, 'store.json');

    // Senza store precedente non viene creato nulla
    expect(migrateLegacyStore(legacyPath, currentPath)).toBe(false);
    expect(fs.existsSync(currentPath)).toBe(false);

    // Con uno store già presente nella nuova cartella quello precedente viene ignorato
    fs.writeFileSync(legacyPath, 'precedente', 'utf8');
    fs.writeFileSync(currentPath, 'attuale', 'utf8');
    expect(migrateLegacyStore(legacyPath, currentPath)).toBe(false);
    expect(fs.readFileSync(currentPath, 'utf8')).toBe('attuale');
  });

  it('la regola mostrata dall\'app coincide con quella installata dal pacchetto RPM', () => {
    const packaged = fs.readFileSync(
      new URL('../udev/70-endorfina-keyboards.rules', import.meta.url),
      'utf8'
    );
    const shown = new KeyboardService(tmpDir()).getUdevRuleText();
    expect(ruleLines(shown)).toEqual(ruleLines(packaged));
  });
});

describe('Catalogo delle modalità luce', () => {
  const ids = (pred: (m: (typeof LIGHT_MODES)[number]) => boolean): number[] =>
    LIGHT_MODES.filter(pred).map((m) => m.id);

  it('contiene le 19 modalità 1..18 e 20', () => {
    expect(LIGHT_MODES.map((m) => m.id)).toEqual([...Array.from({ length: 18 }, (_, i) => i + 1), 20]);
  });

  it('direzione, multicolore e velocità rispecchiano il pannello dell\'originale (0x418fb1)', () => {
    expect(ids((m) => m.supportsDirection)).toEqual([1, 2, 3, 12, 18]);
    expect(ids((m) => !m.supportsMultiColor)).toEqual([4, 11, 12, 17, 18, 20]);
    for (const id of [16, 17, 18, 20]) {
      expect(LIGHT_MODES.find((m) => m.id === id)?.supportsSpeed).toBe(false);
    }
    // Le modalità a multicolore fisso non permettono di scegliere un colore
    for (const id of [4, 11, 12, 17, 18]) {
      expect(LIGHT_MODES.find((m) => m.id === id)?.supportsColor).toBe(false);
    }
  });
});

describe('renderKeyColors', () => {
  const key = (keyIndex: number): KeyVisual => ({ keyIndex, x: 0, y: 0, w: 1, h: 1, label: '' });

  it('a piena scala mostra il colore inviato, a scala 0 spento, ai livelli intermedi la gamma', () => {
    const led = new Uint8Array(MAX_LED * 4);
    led.set([255, 128, 10, 255], 1 * 4);
    led.set([255, 255, 255, 0], 2 * 4);
    led.set([200, 100, 0, 64], 3 * 4);

    const out = renderKeyColors([key(1), key(2), key(3), key(-1), key(MAX_LED)], led);
    expect(out[1]).toEqual({ r: 255, g: 128, b: 10 });
    expect(out[2]).toEqual({ r: 0, g: 0, b: 0 });
    const f = Math.pow(64 / 255, 1 / 2.2);
    expect(out[3]).toEqual({ r: Math.round(200 * f), g: Math.round(100 * f), b: 0 });
    // Più luminoso del prodotto lineare dell'originale, ma mai oltre il colore pieno
    expect(out[3].r).toBeGreaterThan((200 * 64) >> 8);
    expect(out[3].r).toBeLessThan(200);
    // Indici fuori dal buffer LED ignorati
    expect(Object.keys(out).map(Number).sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });
});
