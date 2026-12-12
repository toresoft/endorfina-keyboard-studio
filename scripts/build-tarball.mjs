// Archivio tar.gz con il binario portabile, la regola udev e lo script per installarla.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_NAME,
  copyInto,
  freshWorkDir,
  PACKAGING_DIR,
  RELEASE_DIR,
  renderTemplate,
  reportArtifact,
  requireBuildOutputs,
  stageElectronApp,
  UDEV_RULE_NAME,
  UDEV_RULE_SRC,
  VERSION,
} from './packaging/common.mjs';

requireBuildOutputs();

const baseName = `${APP_NAME}-${VERSION}-linux-x64`;
const workDir = freshWorkDir('.tarbuild');
const top = path.join(workDir, baseName);
stageElectronApp(path.join(top, 'app'));
renderTemplate('portable-launcher.sh', path.join(top, APP_NAME), { REL_BIN: `app/${APP_NAME}` }, 0o755);
copyInto(UDEV_RULE_SRC, path.join(top, 'udev', UDEV_RULE_NAME));
renderTemplate('install-udev.sh', path.join(top, 'install-udev.sh'), { UDEV_RULE_NAME }, 0o755);
copyInto(path.join(PACKAGING_DIR, `${APP_NAME}.svg`), path.join(top, `${APP_NAME}.svg`));

const out = path.join(RELEASE_DIR, `${baseName}.tar.gz`);
console.log('==> Creazione archivio tar.gz...');
execFileSync('tar', ['-czf', out, '--owner=0', '--group=0', '-C', workDir, baseName], { stdio: 'inherit' });
reportArtifact('Archivio binario creato', out);
fs.rmSync(workDir, { recursive: true, force: true });
