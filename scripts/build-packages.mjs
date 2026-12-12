// Crea tutti i pacchetti di release in release/ e il file SHA256SUMS.
// Uso: node scripts/build-packages.mjs [rpm] [deb] [appimage] [tarball]  (default: tutti)
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APP_NAME, RELEASE_DIR, ROOT, VERSION } from './packaging/common.mjs';

const ALL = ['rpm', 'deb', 'appimage', 'tarball'];
const formats = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ALL;
for (const f of formats) {
  if (!ALL.includes(f)) {
    console.error(`Formato sconosciuto: ${f} (validi: ${ALL.join(', ')})`);
    process.exit(1);
  }
}

fs.mkdirSync(RELEASE_DIR, { recursive: true });
for (const f of formats) {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', `build-${f}.mjs`)], { stdio: 'inherit' });
}

// Checksum dei soli artefatti di questa versione
const artifacts = fs
  .readdirSync(RELEASE_DIR)
  .filter((f) => f.includes(VERSION) && f.startsWith(APP_NAME) && !f.startsWith('.'))
  .sort();
const sums = artifacts.map((f) => {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(RELEASE_DIR, f))).digest('hex');
  return `${hash}  ${f}`;
});
fs.writeFileSync(path.join(RELEASE_DIR, 'SHA256SUMS'), sums.join('\n') + '\n', 'utf8');
console.log(`\n✓ SHA256SUMS:\n${sums.join('\n')}`);
