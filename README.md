# endorfina Keyboard Studio (Electron / Linux)

Software companion per Linux, scritto in **Electron + React + TypeScript**, che ripropone le funzioni del software ufficiale per le tastiere cablate **Endorfy** (`VID 0x3299`). Il protocollo USB HID Sonix/Eevision (`Usage Page 0xFF1C`, `Usage 0x0092`, `Report ID 0x04`) è stato ricostruito tramite reverse engineering.

> endorfina Keyboard Studio è un progetto indipendente e non ufficiale: non è affiliato a Endorfy né approvato da esso. I nomi dei modelli di tastiera servono solo a indicarne la compatibilità.

## Funzionalità implementate

- **Tutti i 35 modelli di tastiere cablate Endorfy (VID `0x3299`)** e tutti i **28 layout fisici** (Full-Size, TKL, 75%, Compact 60%, ISO IT/DE/FR/UK/CZ/NORDIC/ANSI US), inclusa la **rotella volume** (`key_19`, `key_104`, `key_20`).
- **Driver USB HID Linux nativo in puro Node.js** (`/dev/hidraw*` + parsing del Report Descriptor in `/sys/class/hidraw`): nessuna compilazione C++ richiesta.
- **Modalità Demo Virtuale completa**: simula in memoria tutti gli opcode del firmware (`0x01`, `0x02`, `0x03`, `0x05`, `0x06`, `0x07`, `0x09`, `0x0A`, `0x0B`, `0x12`, `0x15`, `0x1A`, `0x1B`) per testare ogni funzione anche senza permessi root o senza hardware collegato.
- **Illuminazione RGB**: le **19 modalità** del firmware (1..18 e 20), luminosità (`0..5`, `0..4` su Omnis e Thock TKL), velocità (`0..4`), direzione, multicolore, 16 colori predefiniti, editor per-tasto **Custom LED (`0x0B`)** con drag-paint su 5 gruppi e **anteprima animata** che ricalcola gli effetti del firmware (`src/shared/lightAnimator.ts`).
- **Mappatura Tasti (`0x09`)**: combinazioni tastiera con modificatori e cattura live, 11 scorciatoie Office (`0x20, 0x10, usage`), pulsanti Mouse, DPI, 18 controlli Multimedia Consumer HID, comandi Sistema, Macro (`0x70`/`0x71`) e disabilitazione tasto.
- **Editor Macro (`0x15`)**: registratore live con ritardi reali o fissi, codifica binaria `0x55AA`, indicatore uso flash, import/export JSON e compatibilità con i file `.mac` del software ufficiale.
- **Impostazioni di sistema & Dual Function 60% (`0x05`/`0x06`)**: Polling Rate `1000/500/250/125 Hz`, N-Key / 6-Key Rollover, Win Lock, scambio WASD↔Frecce, `Key1ToF1`, `KeyYToPrint`, `KeyWToLeft`, `AltRToLeft`.
- **Inspector live del protocollo HID**: visualizza ogni pacchetto binario da 64 byte TX/RX in tempo reale.
- **Lingua e tema**: interfaccia in italiano, inglese e cinese semplificato, tema chiaro/scuro che segue il sistema operativo (vedi sotto).

## Lingua e tema

In **Impostazioni → Lingua e tema** si sceglie:

- **Lingua**: *Sistema* (default) usa la prima lingua supportata tra quelle preferite dal sistema (`app.getPreferredSystemLanguages()`, cioè `LANGUAGE`/`LANG` su Linux); se nessuna è supportata si usa l'inglese. Oppure *Italiano* / *English* / *简体中文*. Tutte le varianti di cinese di sistema (`zh-CN`, `zh-TW`, `zh-Hant`…) usano il cinese semplificato, l'unico disponibile.
- **Tema**: *Sistema* (default) segue il tema chiaro/scuro dell'OS anche mentre l'app è aperta (su GNOME: Impostazioni → Aspetto). Oppure *Chiaro* / *Scuro*. La tastiera virtuale resta scura in entrambi i temi, perché i colori dei LED si leggano.

Le preferenze sono salvate nello store dell'app (`~/.config/endorfina-keyboard-studio/store.json`, campo `preferences`). I nomi di profili e macro già creati non vengono tradotti.

### Aggiungere una lingua

1. Copia `src/shared/i18n/catalogs/en.ts` in un nuovo file (es. `pl.ts`, `export const pl: Messages = { … }`) e traduci i testi, lasciando invariati i segnaposto `{nome}`.
2. In `src/shared/i18n/index.ts` aggiungi il codice a `Locale`, `SUPPORTED_LOCALES`, `CATALOGS` e `INTL_TAGS`.
3. Aggiungi il nome della lingua in `LANGUAGE_NAMES` (`src/renderer/components/AppPreferencesCard.tsx`).

Il compilatore TypeScript segnala ogni chiave mancante, e `tests/i18n.test.ts` verifica che ogni catalogo abbia le stesse chiavi e gli stessi segnaposto di quello italiano.

## Pacchetto RPM (Fedora / RHEL) con regole `udev` incluse

È possibile generare un pacchetto `.rpm` completo che installa automaticamente l'applicazione, il launcher `/usr/bin/endorfina-keyboard-studio`, la voce di menu desktop, l'icona e le regole `udev` in `/usr/lib/udev/rules.d/70-endorfina-keyboards.rules` (ricaricando `udevadm` in `%post` e `%postun`):

```bash
npm run build:rpm
sudo dnf install ./release/endorfina-keyboard-studio-*.rpm
```

Dalla versione 1.1.0 il pacchetto si chiama `endorfina-keyboard-studio` e sostituisce nelle installazioni precedenti il pacchetto `endorfy-keyboard-studio`. I profili salvati nella cartella `~/.config/endorfy-keyboard-studio` vengono copiati automaticamente in `~/.config/endorfina-keyboard-studio` al primo avvio; la cartella precedente non viene modificata né rimossa.

## Altri formati: DEB, AppImage e binario portabile

| Formato | Comando | Regole `udev` |
|---|---|---|
| `.rpm` (Fedora/RHEL) | `npm run build:rpm` | installate automaticamente |
| `.deb` (Debian/Ubuntu) | `npm run build:deb` | installate automaticamente |
| `.AppImage` | `npm run build:appimage` | da installare a mano (vedi sotto) |
| `.tar.gz` portabile | `npm run build:tarball` | `sudo ./install-udev.sh` incluso nell'archivio |

`npm run build:packages` genera tutti i formati in `release/` insieme a `SHA256SUMS`. Per l'AppImage serve `appimagetool` nel `PATH` (o nella variabile `APPIMAGETOOL`), per il DEB `dpkg-deb`, per l'RPM `rpmbuild`.

```bash
# DEB
sudo apt install ./release/endorfina-keyboard-studio_*_amd64.deb
# AppImage
chmod +x release/endorfina-keyboard-studio-*-x86_64.AppImage && ./release/endorfina-keyboard-studio-*-x86_64.AppImage
# Binario portabile
tar -xzf release/endorfina-keyboard-studio-*-linux-x64.tar.gz
cd endorfina-keyboard-studio-*-linux-x64 && sudo ./install-udev.sh && ./endorfina-keyboard-studio
```

## Release automatiche (GitHub Actions)

Il workflow `.github/workflows/release.yml` parte a ogni push di un tag `v*` (es. `v1.2.1`): verifica che il tag corrisponda alla `version` di `package.json`, esegue typecheck e test, costruisce RPM, DEB, AppImage e `.tar.gz` su Ubuntu 24.04 e pubblica una GitHub Release con tutti i file e `SHA256SUMS`. Si può avviare anche a mano da *Actions → Release → Run workflow*: in quel caso produce solo gli artifact del job, senza creare la release.

```bash
npm version patch --no-git-tag-version   # aggiorna package.json
git commit -am "Release 1.2.1" && git tag v1.2.1
git push origin main --follow-tags
```

## Permessi USB manuali su Linux (`udev`)

Se avvii l'app dallo sorgente senza installare l'RPM, puoi copiare manualmente la regola inclusa in `udev/70-endorfina-keyboards.rules` (numerata `70-` affinché venga valutata prima di `73-seat-late.rules` per applicare `TAG+="uaccess"`):

```bash
sudo cp udev/70-endorfina-keyboards.rules /etc/udev/rules.d/
sudo udevadm control --reload-rules && sudo udevadm trigger --subsystem-match=hidraw --subsystem-match=usb
```

Poi clicca **Riscansiona → Connetti** nella scheda **Hardware & HID** (o scollega e ricollega la tastiera USB se necessario).

## Sviluppo, test e build

```bash
# Test unitari e integrazione sul protocollo binario
npm test

# Controllo TypeScript (renderer + processo Electron)
npm run typecheck

# Compilazione completa (dist/ + dist-electron/)
npm run build

# Avvio dell'applicazione Electron compilata
npm start

# Modalità sviluppo con Vite hot-reload
npm run dev
```
