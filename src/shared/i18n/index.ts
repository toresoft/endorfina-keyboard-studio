import { it } from './catalogs/it';
import { en } from './catalogs/en';
import { zh } from './catalogs/zh';

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
type Paths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Forma di ogni catalogo: quella del catalogo base italiano, con le foglie allargate a string. */
export type Messages = Widen<typeof it>;
/** Chiave di traduzione: percorso puntato di una foglia del catalogo base (es. 'nav.lighting'). */
export type MessageKey = Paths<typeof it>;
export type TranslateParams = Record<string, string | number>;
export type Translator = (key: MessageKey, params?: TranslateParams) => string;

export type Locale = 'it' | 'en' | 'zh';
export const SUPPORTED_LOCALES: readonly Locale[] = ['it', 'en', 'zh'];
export type LanguagePreference = 'system' | Locale;
export const LANGUAGE_PREFERENCES: readonly LanguagePreference[] = ['system', ...SUPPORTED_LOCALES];

/** Lingua usata quando quella di sistema non è supportata. */
export const FALLBACK_LOCALE: Locale = 'en';

const CATALOGS: Record<Locale, Messages> = { it, en, zh };
const INTL_TAGS: Record<Locale, string> = { it: 'it-IT', en: 'en-GB', zh: 'zh-CN' };

function lookup(catalog: Messages, key: string): string | undefined {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  );
}

/** Traduce una chiave; ricade sull'italiano e poi sulla chiave stessa, senza mai lanciare. */
export function translate(locale: Locale, key: MessageKey, params?: TranslateParams): string {
  const template = lookup(CATALOGS[locale] ?? CATALOGS.it, key) ?? lookup(CATALOGS.it, key) ?? key;
  return interpolate(template, params);
}

export function createTranslator(locale: Locale): Translator {
  return (key, params) => translate(locale, key, params);
}

export function isSupportedLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/** Risolve la preferenza: 'system' prende la prima lingua di sistema supportata, altrimenti FALLBACK_LOCALE. */
export function resolveLocale(pref: LanguagePreference, systemLanguages: readonly string[]): Locale {
  if (pref !== 'system' && isSupportedLocale(pref)) return pref;
  for (const tag of systemLanguages) {
    const primary = tag.toLowerCase().split(/[-_.@]/)[0];
    if (isSupportedLocale(primary)) return primary;
  }
  return FALLBACK_LOCALE;
}

export function toIntlTag(locale: Locale): string {
  return INTL_TAGS[locale];
}

/** Prefisso dei messaggi d'errore che portano una chiave di traduzione invece di un testo. */
export const I18N_ERROR_PREFIX = 'i18n:';

/**
 * Errore il cui messaggio è una chiave di traduzione (più i parametri in JSON): il main process
 * non conosce la lingua del renderer quando lancia, e Electron trasmette solo il messaggio.
 */
export function i18nError(key: MessageKey, params?: TranslateParams): Error {
  const suffix = params ? `|${JSON.stringify(params)}` : '';
  return new Error(`${I18N_ERROR_PREFIX}${key}${suffix}`);
}

const ELECTRON_IPC_PREFIX = /^Error invoking remote method '[^']*': (?:\w*Error: )?/;
const I18N_MESSAGE = /i18n:([\w.]+)(?:\|(.*))?$/s;

/** Testo da mostrare per un errore: traduce i messaggi i18nError e toglie il prefisso IPC di Electron. */
export function localizeErrorMessage(raw: string, t: Translator): string {
  const message = raw.replace(ELECTRON_IPC_PREFIX, '');
  const match = I18N_MESSAGE.exec(message);
  if (!match) return message;
  let params: TranslateParams | undefined;
  if (match[2]) {
    try {
      params = JSON.parse(match[2]) as TranslateParams;
    } catch {
      params = undefined;
    }
  }
  return t(match[1] as MessageKey, params);
}
