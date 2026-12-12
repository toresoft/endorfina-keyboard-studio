// Pacchetto RPM (Fedora / RHEL) con regole udev, tramite rpmbuild e packaging/<app>.spec.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_NAME,
  copyInto,
  fail,
  freshWorkDir,
  PACKAGING_DIR,
  RELEASE_DIR,
  renderTemplate,
  reportArtifact,
  requireBuildOutputs,
  stageElectronApp,
  UDEV_RULE_NAME,
  UDEV_RULE_SRC,
  verifyUdevRule,
  VERSION,
} from './packaging/common.mjs';

const LIB_DIR = '/usr/lib64';

requireBuildOutputs();
verifyUdevRule();

const workDir = freshWorkDir('.rpmbuild');
for (const sub of ['BUILD', 'BUILDROOT', 'RPMS', 'SOURCES', 'SPECS', 'SRPMS']) {
  fs.mkdirSync(path.join(workDir, sub), { recursive: true });
}
const stageDir = path.join(workDir, 'STAGE');
stageElectronApp(path.join(stageDir, 'app'));
renderTemplate(`${APP_NAME}.sh`, path.join(stageDir, `${APP_NAME}.sh`), { APP_DIR: `${LIB_DIR}/${APP_NAME}` }, 0o755);
for (const ext of ['desktop', 'svg']) {
  copyInto(path.join(PACKAGING_DIR, `${APP_NAME}.${ext}`), path.join(stageDir, `${APP_NAME}.${ext}`));
}
copyInto(UDEV_RULE_SRC, path.join(stageDir, UDEV_RULE_NAME));

console.log('==> Compilazione pacchetto RPM con rpmbuild...');
execFileSync(
  'rpmbuild',
  [
    '-bb',
    path.join(PACKAGING_DIR, `${APP_NAME}.spec`),
    '--define', `_topdir ${workDir}`,
    '--define', `app_version ${VERSION}`,
    '--define', `stage_dir ${stageDir}`,
    // Valori espliciti: rpmbuild su Debian/Ubuntu (CI) non ha le macro di Fedora per questi percorsi
    '--define', `_libdir ${LIB_DIR}`,
    '--define', '_udevrulesdir /usr/lib/udev/rules.d',
  ],
  { stdio: 'inherit' }
);

const rpmsArchDir = path.join(workDir, 'RPMS', 'x86_64');
const generated = fs.readdirSync(rpmsArchDir).filter((f) => f.endsWith('.rpm')).sort();
if (generated.length === 0) fail(`nessun file .rpm trovato in ${rpmsArchDir}`);
for (const rpmFile of generated) {
  const dst = path.join(RELEASE_DIR, rpmFile);
  fs.copyFileSync(path.join(rpmsArchDir, rpmFile), dst);
  reportArtifact('Pacchetto RPM creato', dst);
}
fs.rmSync(workDir, { recursive: true, force: true });
