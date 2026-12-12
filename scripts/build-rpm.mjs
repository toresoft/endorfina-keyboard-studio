import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const APP_NAME = pkg.name;
// Le regole valgono per tutti i modelli, quindi il file non prende il nome dall'app
const UDEV_RULE_NAME = '70-endorfina-keyboards.rules';

const electronDistDir = path.join(ROOT, 'node_modules', 'electron', 'dist');
const electronBin = path.join(electronDistDir, 'electron');
if (!fs.existsSync(electronBin)) {
  console.error(`Errore: runtime Electron non trovato in ${electronBin}`);
  process.exit(1);
}

const distDir = path.join(ROOT, 'dist');
const distElectronDir = path.join(ROOT, 'dist-electron');
if (!fs.existsSync(distDir) || !fs.existsSync(distElectronDir)) {
  console.error('Errore: esegui prima `npm run build` per generare dist/ e dist-electron/.');
  process.exit(1);
}

// Verifica sintattica delle regole udev se udevadm è disponibile
const udevRuleSrc = path.join(ROOT, 'udev', UDEV_RULE_NAME);
try {
  execFileSync('udevadm', ['verify', udevRuleSrc], { stdio: 'inherit' });
} catch {
  console.warn('Avviso: impossibile eseguire `udevadm verify`, procedo comunque.');
}

const releaseDir = path.join(ROOT, 'release');
const workDir = path.join(releaseDir, '.rpmbuild');
const stageDir = path.join(workDir, 'STAGE');
const appStageDir = path.join(stageDir, 'app');

fs.rmSync(workDir, { recursive: true, force: true });
for (const sub of ['BUILD', 'BUILDROOT', 'RPMS', 'SOURCES', 'SPECS', 'SRPMS', 'STAGE/app']) {
  fs.mkdirSync(path.join(workDir, sub), { recursive: true });
}

console.log(`==> Preparazione bundle Electron v${fs.readFileSync(path.join(electronDistDir, 'version'), 'utf8').trim()}...`);
fs.cpSync(electronDistDir, appStageDir, { recursive: true });

// Rinomina il binario principale e rimuovi default_app.asar
fs.renameSync(path.join(appStageDir, 'electron'), path.join(appStageDir, APP_NAME));
const defaultAsar = path.join(appStageDir, 'resources', 'default_app.asar');
if (fs.existsSync(defaultAsar)) {
  fs.rmSync(defaultAsar, { force: true });
}

// Copia l'app compilata in resources/app/ (nessuna dipendenza npm esterna richiesta a runtime)
const resourcesAppDir = path.join(appStageDir, 'resources', 'app');
fs.mkdirSync(resourcesAppDir, { recursive: true });
fs.cpSync(distDir, path.join(resourcesAppDir, 'dist'), { recursive: true });
fs.cpSync(distElectronDir, path.join(resourcesAppDir, 'dist-electron'), { recursive: true });

const runtimePkg = {
  name: pkg.name,
  version: pkg.version,
  description: pkg.description,
  main: pkg.main,
};
fs.writeFileSync(
  path.join(resourcesAppDir, 'package.json'),
  JSON.stringify(runtimePkg, null, 2) + '\n',
  'utf8'
);

// Copia asset packaging e regole udev nello stage
for (const ext of ['sh', 'desktop', 'svg']) {
  fs.copyFileSync(path.join(ROOT, 'packaging', `${APP_NAME}.${ext}`), path.join(stageDir, `${APP_NAME}.${ext}`));
}
fs.copyFileSync(udevRuleSrc, path.join(stageDir, UDEV_RULE_NAME));

const specPath = path.join(ROOT, 'packaging', `${APP_NAME}.spec`);

console.log('==> Compilazione pacchetto RPM con rpmbuild...');
execFileSync(
  'rpmbuild',
  [
    '-bb',
    specPath,
    '--define', `_topdir ${workDir}`,
    '--define', `app_version ${VERSION}`,
    '--define', `stage_dir ${stageDir}`,
  ],
  { stdio: 'inherit' }
);

// Individua l'RPM generato e copialo in release/
const rpmsArchDir = path.join(workDir, 'RPMS', 'x86_64');
const generated = fs
  .readdirSync(rpmsArchDir)
  .filter((f) => f.endsWith('.rpm'))
  .sort();

if (generated.length === 0) {
  console.error('Errore: nessun file .rpm trovato in', rpmsArchDir);
  process.exit(1);
}

for (const rpmFile of generated) {
  const src = path.join(rpmsArchDir, rpmFile);
  const dst = path.join(releaseDir, rpmFile);
  fs.copyFileSync(src, dst);
  const sizeMb = (fs.statSync(dst).size / (1024 * 1024)).toFixed(1);
  console.log(`\n✓ Pacchetto RPM creato: ${dst} (${sizeMb} MiB)`);
}

// Pulisci la directory temporanea di build
fs.rmSync(workDir, { recursive: true, force: true });
