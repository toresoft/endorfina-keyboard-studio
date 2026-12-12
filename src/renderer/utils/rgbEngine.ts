import { MAX_LED } from '../../shared/animationTables';
import type { KeyVisual, RgbColor } from '../../shared/types';

export function rgbToHex(c: RgbColor): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
}

export function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

const LED_OFF: RgbColor = { r: 0, g: 0, b: 0 };

/** Fattore con cui la scala PWM (0..255) viene mostrata a schermo: duty^(1/2.2). */
const DISPLAY_SCALE = Float32Array.from({ length: 256 }, (_, scale) =>
  Math.pow(scale / 255, 1 / 2.2)
);

/**
 * Converte il buffer LED del simulatore (per ogni tasto [R, G, B, scala]) nel colore mostrato.
 * Sulla tastiera la scala è il duty PWM e la luce dei LED ne cresce in modo quasi lineare, mentre
 * la luminosità di uno schermo cresce circa con il quadrato del valore: con il semplice prodotto
 * `canale * scala >> 8` del software originale le scie e i livelli bassi apparirebbero molto più
 * spenti di come li mostra la tastiera. La scala viene quindi compensata con la gamma, così a
 * schermo si vede lo stesso rapporto di luminosità percepita dei LED. A piena scala il colore
 * mostrato è identico a quello inviato alla tastiera.
 */
export function renderKeyColors(keys: KeyVisual[], led: Uint8Array): Record<number, RgbColor> {
  const out: Record<number, RgbColor> = {};
  for (const key of keys) {
    const index = key.keyIndex;
    if (index < 0 || index >= MAX_LED) continue;
    const offset = index * 4;
    const scale = led[offset + 3];
    if (scale === 0) {
      out[index] = LED_OFF;
      continue;
    }
    const factor = DISPLAY_SCALE[scale];
    out[index] = {
      r: Math.min(255, Math.round(led[offset] * factor)),
      g: Math.min(255, Math.round(led[offset + 1] * factor)),
      b: Math.min(255, Math.round(led[offset + 2] * factor)),
    };
  }
  return out;
}
