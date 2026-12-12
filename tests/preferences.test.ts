import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { KeyboardService } from '../src/electron/hid/keyboardService';

const tmpDirs: string[] = [];
function tmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endorfina-prefs-test-'));
  tmpDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** Store v2 come lo scriveva la versione 1.1.0: nessun campo preferences. */
function writeV2Store(dir: string, extra: Record<string, unknown> = {}): string {
  const seed = new KeyboardService(tmpDir()).getSnapshot().store;
  const v2 = {
    version: 2,
    selectedModelPid: seed.selectedModelPid,
    activeProfileId: seed.profiles[1].id,
    profiles: seed.profiles.slice(0, 2),
    macros: seed.macros,
    ...extra,
  };
  const storePath = path.join(dir, 'store.json');
  fs.writeFileSync(storePath, JSON.stringify(v2), 'utf8');
  return storePath;
}

describe('preferenze applicazione', () => {
  it('uno store v2 senza preferences si carica con i default e conserva i profili', () => {
    const dir = tmpDir();
    const storePath = writeV2Store(dir);
    const svc = new KeyboardService(dir);
    expect(svc.getPreferences()).toEqual({ language: 'system', theme: 'system' });
    const { store } = svc.getSnapshot();
    expect(store.profiles).toHaveLength(2);
    expect(store.macros).toHaveLength(1);
    expect(store.activeProfileId).toBe(store.profiles[1].id);
    expect(JSON.parse(fs.readFileSync(storePath, 'utf8')).version).toBe(3);
  });

  it('valori non validi vengono riportati ai default', () => {
    const dir = tmpDir();
    writeV2Store(dir, { preferences: { language: 'klingon', theme: 'blue' } });
    expect(new KeyboardService(dir).getPreferences()).toEqual({
      language: 'system',
      theme: 'system',
    });
  });

  it('updatePreferences salva e sopravvive a un riavvio', async () => {
    const dir = tmpDir();
    const svc = new KeyboardService(dir);
    const snap = await svc.updatePreferences({ theme: 'dark' });
    expect(snap.store.preferences).toEqual({ language: 'system', theme: 'dark' });
    await svc.updatePreferences({ language: 'en' });
    expect(new KeyboardService(dir).getPreferences()).toEqual({ language: 'en', theme: 'dark' });
  });

  it('updatePreferences ignora valori non validi senza toccare gli altri', async () => {
    const svc = new KeyboardService(tmpDir());
    await svc.updatePreferences({ language: 'it' });
    await svc.updatePreferences({ theme: 'neon' as never });
    expect(svc.getPreferences()).toEqual({ language: 'it', theme: 'system' });
  });

  it('lo snapshot espone le lingue di sistema', () => {
    const svc = new KeyboardService(tmpDir(), ['en-US', 'it-IT']);
    expect(svc.getSnapshot().systemLanguages).toEqual(['en-US', 'it-IT']);
    svc.setSystemLanguages(['it-IT']);
    expect(svc.getSnapshot().systemLanguages).toEqual(['it-IT']);
  });

  it('il primo avvio crea profili e macro di esempio nella lingua di sistema', () => {
    const en = new KeyboardService(tmpDir(), ['en-US']).getSnapshot().store;
    expect(en.profiles[0].name).toBe('Profile 1 — Gaming');
    expect(en.macros[0].name).toBe('Quick Save (Ctrl+S)');
    const itStore = new KeyboardService(tmpDir(), ['it-IT']).getSnapshot().store;
    expect(itStore.profiles[0].name).toBe('Profilo 1 — Gaming');
  });
});
