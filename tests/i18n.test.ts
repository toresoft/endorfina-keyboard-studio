import { describe, expect, it } from 'vitest';
import {
  createTranslator,
  i18nError,
  localizeErrorMessage,
  resolveLocale,
  SUPPORTED_LOCALES,
  toIntlTag,
  translate,
  type LanguagePreference,
  type Locale,
  type MessageKey,
} from '../src/shared/i18n';
import {
  describeAssignment,
  DIRECTION_OPTIONS,
  LIGHT_MODES,
  lightModeDescriptionKey,
  lightModeNameKey,
  PRESET_ASSIGNMENTS,
  VOLUME_WHEEL_KEYS,
} from '../src/shared/models';
import { it as itCatalog } from '../src/shared/i18n/catalogs/it';
import { en as enCatalog } from '../src/shared/i18n/catalogs/en';
import { zh as zhCatalog } from '../src/shared/i18n/catalogs/zh';

function flatten(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = `${prefix}${k}`;
    if (typeof v === 'string') out[key] = v;
    else Object.assign(out, flatten(v as Record<string, unknown>, `${key}.`));
  }
  return out;
}

function placeholders(s: string): string[] {
  return [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe('i18n — translate', () => {
  it('traduce una chiave in entrambe le lingue', () => {
    expect(translate('it', 'nav.lighting')).toBe('Illuminazione RGB');
    expect(translate('en', 'nav.lighting')).toBe('RGB Lighting');
    expect(translate('zh', 'nav.lighting')).toBe('RGB 灯光');
  });

  it('interpola i segnaposto', () => {
    expect(translate('it', 'toast.profileExported', { path: '/tmp/a.json' })).toBe(
      'Profilo esportato in /tmp/a.json'
    );
  });

  it('lascia visibile un segnaposto senza valore e non lancia', () => {
    expect(translate('it', 'toast.profileExported')).toContain('{path}');
  });

  it('restituisce la chiave se manca', () => {
    expect(translate('en', 'non.esiste' as MessageKey)).toBe('non.esiste');
  });

  it('createTranslator restituisce una funzione legata alla lingua', () => {
    const t = createTranslator('en');
    expect(t('nav.lighting')).toBe('RGB Lighting');
  });

  it('toIntlTag mappa le lingue su tag BCP 47', () => {
    expect(toIntlTag('it')).toBe('it-IT');
    expect(toIntlTag('en')).toBe('en-GB');
    expect(toIntlTag('zh')).toBe('zh-CN');
  });
});

describe('i18n — resolveLocale', () => {
  it.each([
    ['system', ['it-IT', 'en-US'], 'it'],
    ['system', ['de-DE', 'en-US'], 'en'],
    ['system', ['pt-BR'], 'en'],
    ['system', [], 'en'],
    ['system', ['C', 'POSIX'], 'en'],
    ['system', ['it_IT.UTF-8'], 'it'],
    ['it', ['en-US'], 'it'],
    ['en', ['it-IT'], 'en'],
    ['system', ['zh-CN', 'en-US'], 'zh'],
    ['system', ['zh_CN.UTF-8'], 'zh'],
    ['system', ['zh-Hans-CN'], 'zh'],
    ['system', ['zh-TW'], 'zh'],
    ['zh', ['it-IT'], 'zh'],
  ])('resolveLocale(%s, %j) = %s', (pref, sys, exp) => {
    expect(resolveLocale(pref as LanguagePreference, sys)).toBe(exp);
  });
});

describe('i18n — cataloghi', () => {
  const base = flatten(itCatalog as unknown as Record<string, unknown>);
  const catalogs: Record<string, Record<string, string>> = {
    en: flatten(enCatalog as unknown as Record<string, unknown>),
    zh: flatten(zhCatalog as unknown as Record<string, unknown>),
  };

  it('SUPPORTED_LOCALES contiene it, en e zh', () => {
    expect([...SUPPORTED_LOCALES].sort()).toEqual(['en', 'it', 'zh']);
  });

  it('ogni lingua supportata ha un catalogo verificato qui', () => {
    expect(Object.keys(catalogs).sort()).toEqual(SUPPORTED_LOCALES.filter((l) => l !== 'it').sort());
  });

  it('il cinese è davvero tradotto (nessun testo identico all\'inglese, salvo sigle e codici)', () => {
    const untranslated = Object.keys(base).filter(
      (k) => catalogs.zh[k] === catalogs.en[k] && /[a-z]{3,}/.test(catalogs.en[k].replace(/\{\w+\}/g, ''))
    );
    expect(untranslated).toEqual([]);
  });

  it('ogni catalogo ha le stesse chiavi del base, non vuote e con gli stessi segnaposto', () => {
    for (const [loc, cat] of Object.entries(catalogs)) {
      expect(Object.keys(cat).sort(), loc).toEqual(Object.keys(base).sort());
      for (const k of Object.keys(base)) {
        expect(cat[k].trim(), `${loc}:${k}`).not.toBe('');
        expect(placeholders(cat[k]), `${loc}:${k}`).toEqual(placeholders(base[k]));
      }
    }
  });
});

describe('i18n — errori localizzati', () => {
  const t = createTranslator('en');

  it('traduce un errore incapsulato da ipcRenderer.invoke', () => {
    const raw =
      "Error invoking remote method 'endorfina:import-profile-file': Error: i18n:errors.invalidProfileJson";
    expect(localizeErrorMessage(raw, t)).toBe(t('errors.invalidProfileJson'));
  });

  it('passa i parametri', () => {
    const msg = localizeErrorMessage(i18nError('errors.macroTooLarge', { size: 5000, max: 4096 }).message, t);
    expect(msg).toContain('4096');
    expect(msg).toContain('5000');
  });

  it('lascia invariati gli errori non localizzati (es. errori HID del SO)', () => {
    expect(localizeErrorMessage('EACCES: permission denied', t)).toBe('EACCES: permission denied');
  });

  it('toglie il prefisso di Electron anche dagli errori non localizzati', () => {
    expect(
      localizeErrorMessage("Error invoking remote method 'endorfina:sync-device': Error: EIO", t)
    ).toBe('EIO');
  });

  it('parametri JSON corrotti non fanno lanciare', () => {
    expect(() => localizeErrorMessage('i18n:errors.macroTooLarge|{rotto', t)).not.toThrow();
  });
});

describe('i18n — dati dei modelli', () => {
  const missing = (loc: Locale, key: string): boolean => translate(loc, key as MessageKey) === key;

  it('ogni modalità luce ha nome e descrizione in tutte le lingue', () => {
    for (const loc of SUPPORTED_LOCALES) {
      for (const m of LIGHT_MODES) {
        expect(missing(loc, lightModeNameKey(m.id)), `${loc}:${m.id}`).toBe(false);
        expect(missing(loc, lightModeDescriptionKey(m.id)), `${loc}:${m.id}`).toBe(false);
      }
    }
  });

  it('ogni labelKey di PRESET_ASSIGNMENTS, DIRECTION_OPTIONS e VOLUME_WHEEL_KEYS esiste nel catalogo', () => {
    const keys = [
      ...PRESET_ASSIGNMENTS.map((p) => p.labelKey),
      ...Object.values(DIRECTION_OPTIONS).flatMap((opts) => opts.map((o) => o.labelKey)),
      ...VOLUME_WHEEL_KEYS.map((w) => w.labelKey),
    ];
    for (const loc of SUPPORTED_LOCALES) {
      for (const k of keys) expect(missing(loc, k), `${loc}:${k}`).toBe(false);
    }
  });

  it('describeAssignment usa la lingua del traduttore', () => {
    const tEn = createTranslator('en');
    const tIt = createTranslator('it');
    expect(describeAssignment([0x20, 0x00, 0x00], tEn)).toBe('Disabled');
    expect(describeAssignment([0x20, 0x00, 0x00], tIt)).toBe('Disabilitato');
    expect(describeAssignment([0x20, 0x10, 0x06], tEn)).toBe('Copy (Ctrl+C)');
    expect(describeAssignment([0x70, 0x02, 0x00], tEn)).toBe('Macro #3');
    expect(describeAssignment([0x70, 0x02, 0x00], tEn, 'Boss')).toBe('Macro: Boss');
    expect(describeAssignment([0x20, 0x03, 0x04], tEn)).toBe('LCtrl+LShift+A');
  });
});
