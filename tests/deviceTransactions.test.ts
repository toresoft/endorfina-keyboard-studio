import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { OPCODES } from '../src/electron/protocol/sonixProtocol';
import type { VirtualKeyboardTransport } from '../src/electron/hid/hidTransport';
import { KeyboardService } from '../src/electron/hid/keyboardService';
import { installGracefulQuit } from '../src/electron/gracefulQuit';

/**
 * Se il programma si ferma tra BeginTx (0x01) ed EndTx (0x02) la tastiera resta in modalità
 * configurazione e smette di inviare i tasti finché non viene ricollegata.
 */

const tmpDirs: string[] = [];
function tmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endorfina-tx-test-'));
  tmpDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

interface Harness {
  service: KeyboardService;
  transport: VirtualKeyboardTransport;
  /** Opcode inviati alla tastiera, in ordine. */
  sent: number[];
  /** Fa fallire il prossimo pacchetto con questo opcode. */
  failNext: (opcode: number) => void;
}

async function connected(): Promise<Harness> {
  const service = new KeyboardService(tmpDir());
  await service.connectDemo(0x00a2);
  const transport = (service as unknown as { client: { transport: VirtualKeyboardTransport } })
    .client.transport;
  const sent: number[] = [];
  let failOpcode: number | null = null;
  const original = transport.writePacket.bind(transport);
  transport.writePacket = async (pkt: Uint8Array) => {
    if (pkt[3] === failOpcode) {
      failOpcode = null;
      throw new Error('EIO');
    }
    sent.push(pkt[3]);
    return original(pkt);
  };
  return { service, transport, sent, failNext: (op) => (failOpcode = op) };
}

/** true se ogni BeginTx è seguito dal suo EndTx. */
function transactionsClosed(sent: number[]): boolean {
  let open = 0;
  for (const op of sent) {
    if (op === OPCODES.BEGIN_TX) open++;
    if (op === OPCODES.END_TX) open = Math.max(0, open - 1);
  }
  return open === 0;
}

describe('transazioni con la tastiera', () => {
  it('se la scrittura delle impostazioni fallisce, la transazione viene comunque chiusa', async () => {
    const { service, sent, failNext } = await connected();
    sent.length = 0;
    failNext(OPCODES.WRITE_SETTINGS);
    const snap = await service.updateLight({ brightness: 3 });
    expect(snap.connection.lastError).not.toBeNull();
    expect(sent).toContain(OPCODES.BEGIN_TX);
    expect(transactionsClosed(sent)).toBe(true);
  });

  it('se la scrittura della mappa tasti fallisce, la transazione viene comunque chiusa', async () => {
    const { service, sent, failNext } = await connected();
    sent.length = 0;
    failNext(OPCODES.WRITE_KEY_MATRIX);
    await service.syncActiveProfileToDevice();
    expect(transactionsClosed(sent)).toBe(true);
  });

  it('shutdown aspetta le scritture in corso e poi chiude il dispositivo', async () => {
    const { service, transport, sent } = await connected();
    sent.length = 0;
    const pending = service.updateLight({ brightness: 2 });
    await service.shutdown(2000);
    expect(transactionsClosed(sent)).toBe(true);
    expect(sent).toContain(OPCODES.WRITE_SETTINGS);
    expect(transport.isOpen()).toBe(false);
    await pending;
  });
});

describe('chiusura dell\'applicazione', () => {
  /** Finto `app` di Electron: emette before-quit con un evento annullabile. */
  class FakeApp extends EventEmitter {
    quitCalls = 0;
    exited = false;
    quit(): void {
      this.quitCalls++;
      let prevented = false;
      this.emit('before-quit', { preventDefault: () => (prevented = true) });
      if (!prevented) this.exited = true;
    }
  }

  it('alla prima richiesta di uscita blocca la chiusura, aspetta lo shutdown e poi esce', async () => {
    const app = new FakeApp();
    let release!: () => void;
    const shutdownDone = new Promise<void>((r) => (release = r));
    let shutdownCalls = 0;
    installGracefulQuit(app, async () => {
      shutdownCalls++;
      await shutdownDone;
    });

    app.quit();
    expect(app.exited).toBe(false);
    expect(shutdownCalls).toBe(1);

    // Una seconda richiesta mentre lo shutdown è in corso non lo rilancia
    app.quit();
    expect(shutdownCalls).toBe(1);
    expect(app.exited).toBe(false);

    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(app.exited).toBe(true);
  });

  it('esce comunque se lo shutdown fallisce', async () => {
    const app = new FakeApp();
    installGracefulQuit(app, async () => {
      throw new Error('EIO');
    });
    app.quit();
    await new Promise((r) => setTimeout(r, 0));
    expect(app.exited).toBe(true);
  });
});
