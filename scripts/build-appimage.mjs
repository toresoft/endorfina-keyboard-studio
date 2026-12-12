// AppImage portabile, tramite appimagetool (percorso in APPIMAGETOOL, altrimenti nel PATH).
// L'AppImage non può installare le regole udev: l'app mostra come farlo in "Hardware & HID".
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
  VERSION,
} from './packaging/common.mjs';

requireBuildOutputs();

const workDir = freshWorkDir('.appimagebuild');
const appDir = path.join(workDir, `${APP_NAME}.AppDir`);
const relBin = `usr/lib/${APP_NAME}/${APP_NAME}`;
stageElectronApp(path.join(appDir, 'usr/lib', APP_NAME));
renderTemplate('portable-launcher.sh', path.join(appDir, 'AppRun'), { REL_BIN: relBin }, 0o755);
copyInto(path.join(PACKAGING_DIR, `${APP_NAME}.desktop`), path.join(appDir, `${APP_NAME}.desktop`));
copyInto(path.join(PACKAGING_DIR, `${APP_NAME}.svg`), path.join(appDir, `${APP_NAME}.svg`));
fs.symlinkSync(`${APP_NAME}.svg`, path.join(appDir, '.DirIcon'));

const out = path.join(RELEASE_DIR, `${APP_NAME}-${VERSION}-x86_64.AppImage`);
const tool = process.env.APPIMAGETOOL || 'appimagetool';
console.log(`==> Compilazione AppImage con ${tool}...`);
execFileSync(tool, [appDir, out], {
  stdio: 'inherit',
  // APPIMAGE_EXTRACT_AND_RUN: appimagetool è a sua volta un'AppImage e in CI/container manca FUSE
  env: { ...process.env, ARCH: 'x86_64', APPIMAGE_EXTRACT_AND_RUN: '1' },
});
fs.chmodSync(out, 0o755);
reportArtifact('AppImage creata', out);
fs.rmSync(workDir, { recursive: true, force: true });
