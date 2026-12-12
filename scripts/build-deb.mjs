// Pacchetto .deb (Debian / Ubuntu) con regole udev, tramite dpkg-deb.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_NAME,
  copyInto,
  freshWorkDir,
  PACKAGING_DIR,
  pkg,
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

const APP_DIR = `/usr/lib/${APP_NAME}`;
// Librerie richieste dal runtime Electron (i pacchetti *t64 di Ubuntu 24.04 forniscono questi nomi)
const DEPENDS = [
  'libgtk-3-0',
  'libnotify4',
  'libnss3',
  'libxss1',
  'libxtst6',
  'xdg-utils',
  'libatspi2.0-0',
  'libuuid1',
  'libsecret-1-0',
  'libgbm1',
  'libasound2',
  'libxkbcommon0',
  'udev',
];

requireBuildOutputs();
verifyUdevRule();

const workDir = freshWorkDir('.debbuild');
const root = path.join(workDir, 'pkg');
stageElectronApp(path.join(root, APP_DIR));
// Il sandbox di Chromium richiede chrome-sandbox setuid root (proprietario root via --root-owner-group)
fs.chmodSync(path.join(root, APP_DIR, 'chrome-sandbox'), 0o4755);

renderTemplate(`${APP_NAME}.sh`, path.join(root, 'usr/bin', APP_NAME), { APP_DIR }, 0o755);
copyInto(path.join(PACKAGING_DIR, `${APP_NAME}.desktop`), path.join(root, 'usr/share/applications', `${APP_NAME}.desktop`));
copyInto(path.join(PACKAGING_DIR, `${APP_NAME}.svg`), path.join(root, 'usr/share/icons/hicolor/scalable/apps', `${APP_NAME}.svg`));
copyInto(UDEV_RULE_SRC, path.join(root, 'usr/lib/udev/rules.d', UDEV_RULE_NAME));

const installedSizeKb = Math.ceil(
  Number(execFileSync('du', ['-sk', '--exclude=DEBIAN', root], { encoding: 'utf8' }).split('\t')[0])
);
const control = [
  `Package: ${APP_NAME}`,
  `Version: ${VERSION}`,
  'Section: utils',
  'Priority: optional',
  'Architecture: amd64',
  `Installed-Size: ${installedSizeKb}`,
  `Depends: ${DEPENDS.join(', ')}`,
  'Maintainer: endorfina Keyboard Studio <noreply@users.noreply.github.com>',
  `Description: ${pkg.description}`,
  ' Configura illuminazione RGB, mappatura tasti, macro e profili delle tastiere',
  ' cablate Endorfy (VID 0x3299). Installa le regole udev per l\'accesso senza root.',
  ' Progetto indipendente e non ufficiale, non affiliato a Endorfy.',
  '',
].join('\n');
fs.mkdirSync(path.join(root, 'DEBIAN'), { recursive: true });
fs.writeFileSync(path.join(root, 'DEBIAN', 'control'), control, 'utf8');
for (const script of ['postinst', 'postrm']) {
  copyInto(path.join(PACKAGING_DIR, 'deb', script), path.join(root, 'DEBIAN', script), 0o755);
}

const out = path.join(RELEASE_DIR, `${APP_NAME}_${VERSION}_amd64.deb`);
console.log('==> Compilazione pacchetto .deb con dpkg-deb...');
execFileSync('dpkg-deb', ['--build', '--root-owner-group', '-Zxz', root, out], { stdio: 'inherit' });
reportArtifact('Pacchetto DEB creato', out);
fs.rmSync(workDir, { recursive: true, force: true });
