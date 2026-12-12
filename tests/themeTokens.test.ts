import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = fs.readFileSync(new URL('../src/renderer/styles.css', import.meta.url), 'utf8');

/** Corpo del primo blocco che inizia con `opener`, contando le graffe. */
function block(source: string, opener: string): { body: string; start: number; end: number } {
  const start = source.indexOf(opener);
  if (start < 0) throw new Error(`blocco non trovato: ${opener}`);
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) {
      return { body: source.slice(source.indexOf('{', start) + 1, i), start, end: i + 1 };
    }
  }
  throw new Error(`blocco non chiuso: ${opener}`);
}

const defined = (body: string): Set<string> =>
  new Set([...body.matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]));

const darkBlock = block(css, ':root {');
const lightBlock = block(css, '@media (prefers-color-scheme: light)');
const dark = defined(darkBlock.body);
const light = defined(lightBlock.body);
/** Token che non dipendono dal tema: misure, oppure la tastiera virtuale che resta scura. */
const isThemeIndependent = (name: string): boolean => /^(radius-|kb-)/.test(name);

describe('token del tema', () => {
  it('ogni var(--x) usata è definita in :root', () => {
    const used = new Set([...css.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]));
    for (const name of used) expect(dark.has(name), name).toBe(true);
  });

  it('ogni token di colore ha un valore anche nella palette chiara, e solo quelli', () => {
    for (const name of dark) {
      expect(light.has(name), name).toBe(!isThemeIndependent(name));
    }
    for (const name of light) expect(dark.has(name), name).toBe(true);
  });

  it('nessun colore letterale fuori dai blocchi palette', () => {
    const rest = css.slice(0, darkBlock.start) + css.slice(darkBlock.end, lightBlock.start) + css.slice(lightBlock.end);
    expect(rest.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi)).toBeNull();
  });

  it('il colore scuro di sfondo coincide con quello della finestra Electron', () => {
    const main = fs.readFileSync(new URL('../src/electron/main.ts', import.meta.url), 'utf8');
    const bg = (body: string) => /--bg-root:\s*(#[0-9a-f]{6})/i.exec(body)?.[1]?.toLowerCase();
    expect(main).toContain(`dark: '${bg(darkBlock.body)}'`);
    expect(main).toContain(`light: '${bg(lightBlock.body)}'`);
  });
});

describe('contrasto della palette chiara (WCAG AA, testo normale ≥ 4.5)', () => {
  const hex = (body: string, name: string): string =>
    new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(body)![1];
  const lum = (h: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(h.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string): number => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const backgrounds = ['bg-root', 'bg-surface', 'bg-elevated', 'bg-card'];

  it.each(['text-primary', 'text-secondary', 'text-muted', 'info-text', 'accent-text'])(
    '%s è leggibile su tutti gli sfondi chiari',
    (fg) => {
      for (const bg of backgrounds) {
        expect(ratio(hex(lightBlock.body, fg), hex(lightBlock.body, bg)), `${fg} su ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  );
});
