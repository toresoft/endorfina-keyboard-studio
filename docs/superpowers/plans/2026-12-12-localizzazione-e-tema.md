# Localizzazione multilingua e tema chiaro/scuro da OS — Piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rendere l'interfaccia di endorfina Keyboard Studio traducibile (italiano + inglese, struttura pronta per altre lingue) e far seguire al tema grafico la preferenza chiaro/scuro del sistema operativo, con override manuale.

**Architecture:** Un modulo i18n condiviso e senza dipendenze (`src/shared/i18n/`) con cataloghi TypeScript tipizzati: la lingua base `it` definisce le chiavi, le altre lingue sono costrette dal compilatore ad avere la stessa forma. Le preferenze (`language`, `theme`) vivono nello store persistito del main process; il main imposta `nativeTheme.themeSource`, così il `prefers-color-scheme` del renderer riflette OS o override senza logica nel renderer, e il CSS passa da colori fissi a token semantici con una palette chiara in `@media (prefers-color-scheme: light)`.

**Tech Stack:** Electron 35 (`nativeTheme`, `app.getPreferredSystemLanguages()`), React 19, TypeScript 5.8, Vite 6, Vitest 3 (ambiente `node`).

**Spec:** nessun documento di spec separato: i requisiti vengono dalla richiesta dell'utente del 2026-12-12 ("localizzazione per diverse lingue" + "tema grafico in base all'OS") e dalle decisioni elencate sotto.

## Decisioni prese (da confermare in review)

- **Lingue iniziali:** `it` (base, testi attuali) ed `en`. Il polacco (`pl`, mercato Endorfy) si aggiunge in seguito creando un solo file catalogo.
- **Nessuna libreria i18n** (niente i18next/react-intl): ~400 stringhe, nessuna esigenza di plurali ICU; un `t(key, params)` tipizzato basta e non aggiunge dipendenze all'RPM.
- **Lingua "di sistema":** primo elemento di `app.getPreferredSystemLanguages()` che inizia con una lingua supportata; se nessuno corrisponde → `en`.
- **"Tema in base all'OS" = chiaro/scuro seguendo l'OS**, con preferenza `system | light | dark` (default `system`). Il colore d'accento resta l'arancio Endorfy: `systemPreferences.getAccentColor()` non esiste su Linux.
- **La tastiera virtuale (scocca e keycap) resta scura in entrambi i temi**, perché i LED siano leggibili; cambia solo il "chrome" dell'app.
- **I dati dell'utente non si traducono:** nomi di profili/macro già salvati (es. "Salva Rapido (Ctrl+S)") restano come sono; si traducono solo i nomi dati ai *nuovi* profili e macro predefiniti.
- **Il progetto non è un repository git:** al posto di ogni "Commit" c'è un checkpoint `npm run typecheck && npm test`.

## Global Constraints

- Comandi sempre con il prefisso PATH di fnm (vedi memoria host): `npm run typecheck`, `npm test`, `npm run build:rpm`.
- Nessuna nuova dipendenza npm con addon nativi (sull'host non c'è gcc).
- Nessuna stringa visibile all'utente scritta direttamente nei `.tsx` o nei dialog del main dopo il Task 5: passa sempre da `t()`.
- Nessun colore esadecimale/`rgba()` in `styles.css` fuori dai blocchi palette dopo il Task 6 (eccezioni: colori dei LED calcolati a runtime in `KeyboardCanvas.tsx`).
- `STORE_VERSION` passa da `2` a `3`; uno store v2 esistente deve caricarsi senza perdere profili né macro.
- CSP di `index.html` invariata (niente script inline).

## Review Focus

1. **Store v2 già installato sulla macchina dell'utente** → si carica con `preferences = { language: 'system', theme: 'system' }` e i profili restano intatti. Test nel Task 2.
2. **Locale di sistema non supportato o vuoto** (`de-DE`, `[]`, `C`, `POSIX`) → si ricade su `en`, nessun crash. Test nel Task 1.
3. **Chiave mancante o segnaposto `{x}` senza valore** → `t()` restituisce la chiave stessa o lascia `{x}` visibile, senza mai lanciare eccezioni (un'UI con una chiave grezza è meglio di uno schermo bianco). Test nel Task 1.
4. **Cambio del tema dell'OS con l'app aperta** (GNOME Impostazioni → Aspetto) con preferenza `system` → l'interfaccia cambia subito, compreso lo sfondo della finestra. Verifica manuale nel Task 7.
5. **Errori lanciati dal main con una chiave di traduzione e passati da `ipcRenderer.invoke`** (Electron li avvolge in "Error invoking remote method …") → il toast mostra il testo tradotto, non la chiave grezza né il prefisso di Electron. Test nel Task 4.

---

## Mappa dei file

| File | Responsabilità |
|---|---|
| `src/shared/i18n/catalogs/it.ts` (nuovo) | Catalogo base: definisce tutte le chiavi |
| `src/shared/i18n/catalogs/en.ts` (nuovo) | Traduzione inglese, forma imposta dal tipo `Messages` |
| `src/shared/i18n/index.ts` (nuovo) | `translate`, `createTranslator`, `resolveLocale`, `localizeErrorMessage`, tipi |
| `src/shared/types.ts` | `AppPreferences`, campo `preferences` in `PersistedAppStore`, `systemLanguages` in `AppSnapshot` |
| `src/electron/hid/keyboardService.ts` | Normalizzazione/migrazione preferenze, `updatePreferences`, errori come chiavi |
| `src/electron/main.ts` / `preload.ts` | `nativeTheme`, lingua di sistema, IPC `set-preferences`, dialog tradotti |
| `src/renderer/i18n/I18nProvider.tsx` (nuovo) | Context React + hook `useT()` / `useLocale()` |
| `src/renderer/components/AppPreferencesCard.tsx` (nuovo) | Selettori Lingua e Tema |
| `src/shared/models.ts` | Etichette sostituite da chiavi di traduzione |
| `src/renderer/**/*.tsx` | Migrazione delle stringhe a `t()` |
| `src/renderer/styles.css` | Token semantici + palette chiara |
| `tests/i18n.test.ts`, `tests/preferences.test.ts`, `tests/themeTokens.test.ts` (nuovi) | Test |

---

### Task 1: Nucleo i18n condiviso

**Files:**
- Create: `src/shared/i18n/index.ts`, `src/shared/i18n/catalogs/it.ts`, `src/shared/i18n/catalogs/en.ts`
- Test: `tests/i18n.test.ts`

**Interfaces:**
- Produces:
  - `type Locale = 'it' | 'en'`; `const SUPPORTED_LOCALES: readonly Locale[]`; `type LanguagePreference = 'system' | Locale`
  - `type MessageKey` = unione dei percorsi puntati delle foglie di `it` (es. `'nav.lighting'`)
  - `type Messages` = forma di `it` con foglie allargate a `string`
  - `translate(locale: Locale, key: MessageKey, params?: Record<string, string | number>): string`
  - `createTranslator(locale: Locale): (key: MessageKey, params?: Record<string, string | number>) => string`
  - `resolveLocale(pref: LanguagePreference, systemLanguages: readonly string[]): Locale`
  - `toIntlTag(locale: Locale): string` → `'it-IT'` / `'en-GB'`

- [ ] **Step 1: Scrivi i test che falliscono** in `tests/i18n.test.ts`

```ts
it('traduce una chiave in entrambe le lingue', () => {
  expect(translate('it', 'nav.lighting')).toBe('Illuminazione RGB');
  expect(translate('en', 'nav.lighting')).toBe('RGB Lighting');
});
it('interpola i segnaposto', () => {
  expect(translate('it', 'toast.profileExported', { path: '/tmp/a.json' }))
    .toBe('Profilo esportato in /tmp/a.json');
});
it('lascia visibile un segnaposto senza valore e non lancia', () => {
  expect(translate('it', 'toast.profileExported')).toContain('{path}');
});
it('restituisce la chiave se manca', () => {
  expect(translate('en', 'non.esiste' as MessageKey)).toBe('non.esiste');
});
it.each([
  ['system', ['it-IT', 'en-US'], 'it'],
  ['system', ['de-DE', 'en-US'], 'en'],
  ['system', ['pt-BR'], 'en'],
  ['system', [], 'en'],
  ['system', ['C', 'POSIX'], 'en'],
  ['it', ['en-US'], 'it'],
  ['en', ['it-IT'], 'en'],
])('resolveLocale(%s, %j) = %s', (pref, sys, exp) => {
  expect(resolveLocale(pref as LanguagePreference, sys)).toBe(exp);
});
it('ogni catalogo ha le stesse chiavi del base, non vuote e con gli stessi segnaposto', () => {
  // appiattisci it ed en; stesse chiavi; per ogni chiave en[k].trim() !== '';
  // l'insieme dei /\{(\w+)\}/g di en[k] è uguale a quello di it[k]
});
```

- [ ] **Step 2: Esegui e verifica che fallisca**
Run: `npx vitest run tests/i18n.test.ts` — Expected: FAIL (modulo `../src/shared/i18n` non trovato).

- [ ] **Step 3: Implementa i cataloghi e `index.ts`**
`it.ts` esporta `const it = { … } as const` con namespace di primo livello: `common`, `nav`, `connection`, `toast`, `errors`, `dialogs`, `profile`, `lighting`, `lightModes`, `directions`, `keymap`, `assignments`, `macro`, `settings`, `hardware`, `preferences`. In questo task servono solo le chiavi usate dai test più `preferences.*` e `nav.*`; le altre si aggiungono nei Task 4–5 mentre si migrano i componenti. `en.ts` è `export const en: Messages = { … }`. Tipi:

```ts
type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
type Paths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Paths<T[K], `${P}${K}.`>
}[keyof T & string];
export type Messages = Widen<typeof it>;
export type MessageKey = Paths<typeof it>;
```

`translate` risolve il percorso puntato, ricade su `it` e poi sulla chiave stessa; l'interpolazione sostituisce `{nome}` solo se `params` contiene `nome`.

- [ ] **Step 4: Esegui e verifica che passi**
Run: `npx vitest run tests/i18n.test.ts` — Expected: PASS.

- [ ] **Step 5: Checkpoint** — `npm run typecheck && npm test`: tutto verde (48 test esistenti + nuovi).

---

### Task 2: Preferenze persistite nello store (migrazione v2 → v3)

**Files:**
- Modify: `src/shared/types.ts:175-187`, `src/electron/hid/keyboardService.ts` (`STORE_VERSION` a riga 52, `normalizeStore` ~286, nuovo metodo pubblico)
- Test: `tests/preferences.test.ts`

**Interfaces:**
- Consumes: `LanguagePreference` dal Task 1.
- Produces:
  - `type ThemePreference = 'system' | 'light' | 'dark'`
  - `interface AppPreferences { language: LanguagePreference; theme: ThemePreference }`
  - `PersistedAppStore.preferences: AppPreferences`
  - `KeyboardService.updatePreferences(partial: Partial<AppPreferences>): Promise<AppSnapshot>`
  - `KeyboardService.getPreferences(): AppPreferences`

- [ ] **Step 1: Scrivi i test che falliscono** (stesso schema di `tests/lightSync.test.ts`: cartella temporanea passata a `KeyboardService`)

```ts
it('uno store v2 senza preferences si carica con i default e conserva i profili', () => {
  // scrivi store.json v2 con 2 profili e 1 macro, nessun campo preferences
  const svc = new KeyboardService(/* dir */);
  expect(svc.getPreferences()).toEqual({ language: 'system', theme: 'system' });
  expect(svc.getSnapshot().store.profiles).toHaveLength(2);
  expect(JSON.parse(fs.readFileSync(storePath, 'utf8')).version).toBe(3);
});
it('valori non validi vengono riportati ai default', () => {
  // preferences: { language: 'klingon', theme: 'blue' } → { 'system', 'system' }
});
it('updatePreferences salva e sopravvive a un riavvio', async () => {
  await svc.updatePreferences({ theme: 'dark' });
  expect(new KeyboardService(/* stessa dir */).getPreferences())
    .toEqual({ language: 'system', theme: 'dark' });
});
```

- [ ] **Step 2: Esegui e verifica che fallisca** — `npx vitest run tests/preferences.test.ts`: FAIL (`getPreferences` non esiste).

- [ ] **Step 3: Implementa** — porta `STORE_VERSION` a 3; in `normalizeStore` valida `preferences.language` contro `['system', ...SUPPORTED_LOCALES]` e `theme` contro `['system','light','dark']`, sostituendo i valori non validi con `'system'`; `updatePreferences` unisce, valida, chiama `saveStore()` e notifica i subscriber come gli altri metodi `update*`.

- [ ] **Step 4: Esegui e verifica che passi** — `npx vitest run tests/preferences.test.ts`: PASS.

- [ ] **Step 5: Checkpoint** — `npm run typecheck && npm test`.

---

### Task 3: Main process — tema nativo, lingua di sistema, IPC

**Files:**
- Modify: `src/electron/main.ts`, `src/electron/preload.ts`, `src/shared/types.ts` (`AppSnapshot`)

**Interfaces:**
- Consumes: `updatePreferences`/`getPreferences` (Task 2), `resolveLocale`, `createTranslator` (Task 1).
- Produces:
  - `AppSnapshot.systemLanguages: string[]` (impostato dal main dopo `app.whenReady()`)
  - IPC `endorfina:set-preferences` ↔ `endorfinaApi.setPreferences(partial: Partial<AppPreferences>): Promise<AppSnapshot>`
  - Costanti `WINDOW_BG = { dark: '#0b0e14', light: '#f4f6fa' }` in `main.ts`

- [ ] **Step 1: Applica il tema** — dopo `service.initialize()` e a ogni `updatePreferences`: `nativeTheme.themeSource = prefs.theme`. Su `nativeTheme.on('updated')` chiama `mainWindow.setBackgroundColor(WINDOW_BG[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'])`. In `createMainWindow` usa lo stesso valore al posto del `'#0b0e14'` fisso (evita il lampo scuro all'avvio in tema chiaro).
- [ ] **Step 2: Lingua di sistema** — il servizio riceve `app.getPreferredSystemLanguages()` tramite un setter (`service.setSystemLanguages(langs: string[])`), così il valore compare nello snapshot e i test del Task 2 non dipendono da Electron.
- [ ] **Step 3: Dialog tradotti** — nei quattro handler di export/import costruisci `const t = createTranslator(resolveLocale(prefs.language, systemLanguages))` e sostituisci titoli, nomi dei filtri e il `defaultPath` di fallback con chiavi `dialogs.*`. Il `title` di `BrowserWindow` resta "endorfina Keyboard Studio" (nome del prodotto).
- [ ] **Step 4: Esponi l'IPC** — handler `endorfina:set-preferences` → `service.updatePreferences(partial)`; aggiungi `setPreferences` a `EndorfinaBridgeApi` e all'oggetto `api`.
- [ ] **Step 5: Checkpoint** — `npm run typecheck && npm test`; poi `npm start`, imposta il tema di GNOME su chiaro e controlla da DevTools che `matchMedia('(prefers-color-scheme: light)').matches === true`.

---

### Task 4: Renderer — provider i18n, preferenze in UI, errori localizzati

**Files:**
- Create: `src/renderer/i18n/I18nProvider.tsx`, `src/renderer/components/AppPreferencesCard.tsx`
- Modify: `src/shared/i18n/index.ts` (aggiungi `localizeErrorMessage`), `src/electron/hid/keyboardService.ts` (righe 803, 900, 911 e i due `throw` a 407/412/581), `src/renderer/main.tsx`, `src/renderer/App.tsx`, `src/renderer/components/SettingsPanel.tsx`
- Test: `tests/i18n.test.ts`

**Interfaces:**
- Consumes: `AppSnapshot.systemLanguages`, `store.preferences`, `setPreferences` (Task 2–3).
- Produces:
  - `const I18N_ERROR_PREFIX = 'i18n:'`; `i18nError(key: MessageKey, params?: Record<string, string | number>): Error` (messaggio `i18n:<key>|<json params>`)
  - `localizeErrorMessage(raw: string, t: Translator): string`
  - `<I18nProvider locale={Locale}>`, `useT(): Translator`, `useLocale(): { locale: Locale; intlTag: string }`

- [ ] **Step 1: Scrivi i test che falliscono**

```ts
const t = createTranslator('en');
it('traduce un errore incapsulato da ipcRenderer.invoke', () => {
  const raw = "Error invoking remote method 'endorfina:import-profile-file': Error: i18n:errors.invalidProfileJson";
  expect(localizeErrorMessage(raw, t)).toBe(t('errors.invalidProfileJson'));
});
it('passa i parametri', () => {
  expect(localizeErrorMessage(i18nError('errors.macroTooLarge', { max: 4096 }).message, t)).toContain('4096');
});
it('lascia invariati gli errori non localizzati (es. errori HID del SO)', () => {
  expect(localizeErrorMessage('EACCES: permission denied', t)).toBe('EACCES: permission denied');
});
```

- [ ] **Step 2: Esegui e verifica che fallisca** — `npx vitest run tests/i18n.test.ts`: FAIL.
- [ ] **Step 3: Implementa** `i18nError`/`localizeErrorMessage` e sostituisci i `throw new Error('…italiano…')` del servizio con `throw i18nError('errors.…')`. `connection.lastError` resta il messaggio grezzo; il banner mostra `t('connection.hidError', { message })`.
- [ ] **Step 4: Esegui e verifica che passi** — PASS.
- [ ] **Step 5: Collega il provider** — in `App.tsx` calcola `locale = resolveLocale(snapshot.store.preferences.language, snapshot.systemLanguages)`, avvolgi l'albero in `<I18nProvider>`, imposta `document.documentElement.lang = locale` in un effect, usa `localizeErrorMessage` nel `catch` di `runAction`, sostituisci i due `toLocaleTimeString('it-IT')` (App.tsx:206, HardwarePanel.tsx:205) con `intlTag`. La schermata di caricamento (prima dello snapshot) usa `resolveLocale('system', navigator.languages)`.
- [ ] **Step 6: `AppPreferencesCard`** — prima card di `SettingsPanel`, titolo `t('preferences.title')`: due `<select>` (Lingua: Sistema / Italiano / English, ciascuna lingua scritta nella propria lingua; Tema: Sistema / Chiaro / Scuro) che chiamano `endorfinaApi.setPreferences`. Il toast in basso a destra (App.tsx:273) passa da colori inline alla classe `.toast`, che il Task 6 rende tematizzabile.
- [ ] **Step 7: Checkpoint** — `npm run typecheck && npm test`; `npm start`: cambiare lingua aggiorna sidebar e card all'istante, senza riavvio.

---

### Task 5: Migrazione delle stringhe (modelli + componenti)

**Files:**
- Modify: `src/shared/models.ts` (`LIGHT_MODES` 243-262, `DIRECTION_OPTIONS` 270-286, `PRESET_ASSIGNMENTS` 334+, `describeAssignment` 478), `src/electron/hid/keyboardService.ts` (nomi predefiniti a 145-179, 883, 891), tutti i componenti in `src/renderer/components/` e `App.tsx`, i cataloghi `it.ts`/`en.ts`
- Test: `tests/i18n.test.ts`, test esistenti

**Interfaces:**
- Consumes: `useT()` (Task 4), `MessageKey` (Task 1).
- Produces:
  - `LightModeSpec`: tolti `italianName` e `description`; nome e descrizione da `lightModes.m<id>.name` / `lightModes.m<id>.description`
  - `DIRECTION_OPTIONS[k][i].labelKey: MessageKey` al posto di `label`
  - `NamedAssignment.labelKey: MessageKey` al posto di `label`
  - `describeAssignment(tuple: KeyCodeTuple, t: Translator, macroName?: string): string`
  - `createDefaultProfile(name, slotIndex)` invariata; chi la chiama passa un nome già tradotto

- [ ] **Step 1: Scrivi i test che falliscono**

```ts
it('ogni modalità luce ha nome e descrizione in tutte le lingue', () => {
  for (const loc of SUPPORTED_LOCALES) for (const m of LIGHT_MODES) {
    expect(translate(loc, `lightModes.m${m.id}.name` as MessageKey)).not.toMatch(/^lightModes\./);
  }
});
it('ogni labelKey di PRESET_ASSIGNMENTS e DIRECTION_OPTIONS esiste nel catalogo', () => { /* stesso schema */ });
```

- [ ] **Step 2: Esegui e verifica che fallisca.**
- [ ] **Step 3: Migra `models.ts` e `keyboardService.ts`**, poi aggiorna i test esistenti che leggevano `italianName`/`label` (cerca con `grep -rn "italianName\|\.label" tests`).
- [ ] **Step 4: Migra i componenti uno per volta** in quest'ordine, rieseguendo `npm run typecheck` dopo ciascuno: `App.tsx`, `ProfileBar`, `LightingPanel`, `KeyboardCanvas` (tooltip), `KeymapPanel`, `MacroPanel`, `SettingsPanel`, `HardwarePanel`. Restano letterali le etichette dei tasti fisici (`k.label` dai layout generati), i nomi HID (`HID_USAGE_NAMES`), "VID/PID", "Hz" e il nome del prodotto.
- [ ] **Step 5: Controllo stringhe residue** — `grep -nE ">[^<{]*[a-zàèéìòù]{3,}[^<{]*<|'[A-Z][a-zàèéìòù]+ [a-zàèéìòù]+'" src/renderer -r` deve restituire solo i casi ammessi dello step 4.
- [ ] **Step 6: Checkpoint** — `npm run typecheck && npm test`; `npm start` in `en`: percorri tutte e 5 le schede, nessun testo italiano visibile.

---

### Task 6: Tema chiaro — token CSS e palette

**Files:**
- Modify: `src/renderer/styles.css`, `src/renderer/components/HardwarePanel.tsx:120` (`#fde68a` inline → classe)
- Test: `tests/themeTokens.test.ts`

**Interfaces:**
- Produces: token semantici aggiunti in `:root` accanto ai 20 esistenti: `--sidebar-bg`, `--topbar-bg`, `--hover-overlay`, `--on-accent`, `--accent-border`, `--accent-text`, `--toast-bg`, `--tone-{danger,warning,info,purple,success}-{bg,border,text}`, `--log-{tx,rx,ok,warn}`, `--kb-case-bg`, `--kb-case-border`, `--kb-key-bg`, `--kb-key-text`.

- [ ] **Step 1: Scrivi i test che falliscono** (leggono `styles.css` come testo)

```ts
it('ogni var(--x) usata è definita sia in :root sia nella palette chiara, oppure è solo strutturale', () => {
  // usate = /var\(--([\w-]+)/g; definite in `:root {` e nel blocco @media (prefers-color-scheme: light)
  // i token --radius-*, --shadow e quelli --kb-* devono stare solo in :root
});
it('nessun colore letterale fuori dai blocchi palette', () => {
  // rimuovi il blocco :root e il blocco @media light, poi
  // expect(rest.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi)).toBeNull();
});
```

- [ ] **Step 2: Esegui e verifica che fallisca** (oggi ci sono ~55 colori letterali fuori da `:root`).
- [ ] **Step 3: Tokenizza** — sostituisci ogni colore letterale con il token dello stesso valore (il tema scuro deve restare identico al pixel: confronta uno screenshot prima e dopo).
- [ ] **Step 4: Aggiungi la palette chiara** in `@media (prefers-color-scheme: light) { :root { … } }`: sfondi `#f4f6fa`/`#ffffff`/`#eef1f6`, bordi `#d5dbe6`/`#b9c3d4`, testo `#141a26`/`#4a5568`/`#718096`; accento `#ff6b1a` invariato, ma `--accent-text` diventa `#c2410c` per avere contrasto ≥ 4.5:1 su sfondo bianco; i `--tone-*-text` passano alle tonalità -700 di Tailwind. I token `--kb-*` non vengono ridefiniti (la tastiera resta scura).
- [ ] **Step 5: Esegui e verifica che passi.**
- [ ] **Step 6: Checkpoint** — `npm run typecheck && npm test`; `npm start` con preferenza Chiaro: controlla a occhio le 5 schede, i banner udev/errore, i badge e il log HID.

---

### Task 7: Packaging, documentazione e verifica su hardware

**Files:**
- Modify: `packaging/endorfina-keyboard-studio.desktop` (aggiungi `Comment[en]=` / `GenericName[en]=` accanto ai valori italiani), `README.md` (sezione "Lingua e tema" + come aggiungere una lingua: copia `en.ts`, aggiungi il codice a `SUPPORTED_LOCALES`, e il compilatore segnala le chiavi mancanti)

- [ ] **Step 1: Aggiorna `.desktop` e README.**
- [ ] **Step 2: Build** — `npm run build:rpm`: Expected: RPM generato in `release/` senza errori.
- [ ] **Step 3: Verifica manuale su Fedora** (con la 3299:00A2 collegata):
  - GNOME, preferenza Sistema: cambia Impostazioni → Aspetto da Scuro a Chiaro con l'app aperta → cambia subito, sfondo finestra compreso.
  - Preferenza Scuro con OS chiaro (e viceversa) → l'override vince; dopo un riavvio resta.
  - `LANGUAGE=en_US.UTF-8 endorfina-keyboard-studio` con preferenza Sistema → interfaccia in inglese; `LANGUAGE=de_DE.UTF-8` → inglese (fallback).
  - In inglese: export/import profilo e macro mostrano dialog in inglese; importare un JSON non valido mostra l'errore tradotto.
  - Sync di un profilo sulla tastiera funziona come prima (nessuna regressione HID).
- [ ] **Step 4: Checkpoint finale** — `npm run typecheck && npm test`, tutto verde.
