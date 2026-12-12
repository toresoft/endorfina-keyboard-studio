// Parti comuni a tutti i formati di pacchetto (rpm, deb, AppImage, tar.gz).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
export const APP_NAME = pkg.name;
export const VERSION = pkg.version;
export const RELEASE_DIR = path.join(ROOT, 'release');
export const PACKAGING_DIR = path.join(ROOT, 'packaging');
// Le regole valgono per tutti i modelli, quindi il file non prende il nome dall'app.
// Prefisso 70-: valutate prima di 73-seat-late.rules, così TAG+="uaccess" ha effetto.
export const UDEV_RULE_NAME = '70-endorfina-keyboards.rules';
export const UDEV_RULE_SRC = path.join(ROOT, 'udev', UDEV_RULE_NAME);

const electronDistDir = path.join(ROOT, 'node_modules', 'electron', 'dist');

/** Interrompe con un messaggio chiaro se mancano il runtime Electron o il build dell'app. */
export function requireBuildOutputs() {
  if (!fs.existsSync(path.join(electronDistDir, 'electron'))) {
    fail(`runtime Electron non trovato in ${electronDistDir} (esegui npm ci)`);
  }
  for (const dir of ['dist', 'dist-electron']) {
    if (!fs.existsSync(path.join(ROOT, dir))) fail('esegui prima `npm run build` per generare dist/ e dist-electron/.');
  }
}

export function fail(message) {
  console.error(`Errore: ${message}`);
  process.exit(1);
}

/** Verifica sintattica delle regole udev, se udevadm è disponibile. */
export function verifyUdevRule() {
  try {
    execFileSync('udevadm', ['verify', UDEV_RULE_SRC], { stdio: 'inherit' });
  } catch {
    console.warn('Avviso: impossibile eseguire `udevadm verify`, procedo comunque.');
  }
}

/**
 * Copia in `destDir` il runtime Electron con l'app in resources/app: binario rinominato in
 * APP_NAME, senza default_app.asar e senza dipendenze npm a runtime.
 */
export function stageElectronApp(destDir) {
  const electronVersion = fs.readFileSync(path.join(electronDistDir, 'version'), 'utf8').trim();
  console.log(`==> Preparazione bundle Electron v${electronVersion} in ${path.relative(ROOT, destDir)}...`);
  fs.mkdirSync(destDir, { recursive: true });
  fs.cpSync(electronDistDir, destDir, { recursive: true });
  fs.renameSync(path.join(destDir, 'electron'), path.join(destDir, APP_NAME));
  fs.rmSync(path.join(destDir, 'resources', 'default_app.asar'), { force: true });

  const resourcesAppDir = path.join(destDir, 'resources', 'app');
  fs.mkdirSync(resourcesAppDir, { recursive: true });
  fs.cpSync(path.join(ROOT, 'dist'), path.join(resourcesAppDir, 'dist'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'dist-electron'), path.join(resourcesAppDir, 'dist-electron'), { recursive: true });
  const runtimePkg = { name: pkg.name, version: pkg.version, description: pkg.description, main: pkg.main };
  fs.writeFileSync(path.join(resourcesAppDir, 'package.json'), JSON.stringify(runtimePkg, null, 2) + '\n', 'utf8');
}

/** Scrive un file dal modello in packaging/, sostituendo i segnaposto @CHIAVE@. */
export function renderTemplate(templateName, destPath, values, mode = 0o644) {
  let text = fs.readFileSync(path.join(PACKAGING_DIR, templateName), 'utf8');
  for (const [key, value] of Object.entries(values)) text = text.replaceAll(`@${key}@`, value);
  const leftover = text.match(/@[A-Z_]+@/);
  if (leftover) fail(`segnaposto ${leftover[0]} non sostituito in ${templateName}`);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, text, { mode });
  fs.chmodSync(destPath, mode);
}

export function copyInto(src, destPath, mode = 0o644) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(src, destPath);
  fs.chmodSync(destPath, mode);
}

/** Cartella di lavoro pulita sotto release/. */
export function freshWorkDir(name) {
  const dir = path.join(RELEASE_DIR, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function reportArtifact(label, filePath) {
  const sizeMb = (fs.statSync(filePath).size / (1024 * 1024)).toFixed(1);
  console.log(`\n✓ ${label}: ${path.relative(ROOT, filePath)} (${sizeMb} MiB)`);
}
