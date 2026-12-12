import animationTablesRaw from './generated/animationTables.json';
import type { KeyboardModelSpec } from './types';

/** Famiglia di layout usata dal software originale per tabelle e percorsi di animazione. */
export type AnimationFamily = 'full' | '75' | '60';
export type BrightnessTable = 'thock' | 'k80';

/**
 * Tabelle di animazione estratte dalla sezione .data di Endorfy Wired Keyboards.exe
 * (indirizzi VA tra parentesi). 0xAA (170) indica una cella vuota.
 */
interface AnimationTables {
  source: string;
  palette192: number[]; // 0x68cf90: 192 colori RGB
  fade192: number[]; // 0x68d290
  breath128: number[]; // 0x68d4a0
  fade96: number[]; // 0x68d5d8
  rings: Record<AnimationFamily, number[]>; // 0x68da80 / 0x68d9f0 / 0x68d960: 12 anelli × 12 slot
  serpentine: Record<AnimationFamily, number[]>; // 0x68dc10 / 0x68db90 / 0x68db10: 126 posizioni, dal perimetro verso il centro
  grid: Record<AnimationFamily, number[]>; // 0x68de78 / 0x68dde0 / 0x68dd48: 23 colonne × 6 righe
  rainKeys: number[]; // 0x68dc90: 23 × 7 (0xFF = vuoto)
  rainAlpha: number[]; // 0x68d350: 23 × 6
  starsPerm: number[]; // 0x68d3e8: 111
  starsOrder: number[]; // 0x68d520: 111
  cartoonFrames: Record<AnimationFamily, number[]>; // 0x68cf00 / 0x68ce88 / 0x68ce10: 20 × 6 (0xFF = vuoto)
  cartoonPairs: Record<AnimationFamily, number[]>; // 0x68cdf0 / 0x68cdd0 / 0x68cdb0: 16 × 2
  brightnessScale: Record<BrightnessTable, number[]>; // 0x68dd34 (Thock) / 0x68e488 (Omnis)
  frameDelayTicks: number[][]; // 0x68e278: 32 righe da 15 byte, usati i primi 5 (velocità 0..4)
}

export const ANIMATION_TABLES = animationTablesRaw as unknown as AnimationTables;

/**
 * Durata di un "tick" del thread di animazione originale (0x4a5061). Il ciclo attende
 * WaitForSingleObject(hEvent, 1) e conta un tick quando GetTickCount avanza di più di 1 ms; né
 * l'eseguibile né le sue DLL importano timeBeginPeriod, quindi vale la risoluzione predefinita del
 * timer di Windows (64 Hz = 15,625 ms) e ogni iterazione del ciclo conta un tick.
 */
export const ANIMATION_TICK_MS = 15.625;
/** Numero di LED logici gestiti dal software originale (this+0x17dc, 170 × [R, G, B, scala]). */
export const MAX_LED = 0xaa;

/** PID per cui 0x4961eb copia la scala a 6 livelli [0, 30, 80, 135, 195, 255]; gli altri usano 5 livelli. */
const THOCK_PIDS = new Set([
  0x33, 0x76, 0x38, 0x93, 0x8d, 0x79, 0x7b, 0x9b, 0xa2, 0x95, 0x9a, 0xa1, 0x8c,
]);

export function getBrightnessTable(model: Pick<KeyboardModelSpec, 'pid'>): BrightnessTable {
  return THOCK_PIDS.has(model.pid) ? 'thock' : 'k80';
}

/** Massimo livello di luminosità accettato dal firmware: 5 per Thock, 4 per Omnis e TKL. */
export function getMaxBrightness(model: Pick<KeyboardModelSpec, 'pid'>): number {
  return ANIMATION_TABLES.brightnessScale[getBrightnessTable(model)].length - 1;
}

/** Fattore (0..255) con cui il firmware scala i canali RGB per un livello di luminosità. */
export function getBrightnessScale(
  model: Pick<KeyboardModelSpec, 'pid'>,
  level: number
): number {
  const table = ANIMATION_TABLES.brightnessScale[getBrightnessTable(model)];
  const index = Math.max(0, Math.min(table.length - 1, Math.round(level)));
  return table[index] ?? 0;
}

/** Switch sul PID usato dagli algoritmi di animazione (0x49acc0 e simili): 75%, 60% o Full-Size. */
export function getAnimationFamily(model: Pick<KeyboardModelSpec, 'formFactor'>): AnimationFamily {
  if (model.formFactor === '75%') return '75';
  if (model.formFactor === '60% Compact') return '60';
  return 'full';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Righe della tabella 0x68e278 usate dal thread di animazione (0x4a5061): la riga 15 * modo per
 * ogni modalità; quasi tutte valgono [10, 8, 5, 3, 1] tick, mentre Scan (16) e Speed (18) hanno
 * ritmo fisso ([3, 3, 3, 3, 3]).
 */
export function getFrameDelayTicks(mode: number, speed: number): number {
  const ticks = ANIMATION_TABLES.frameDelayTicks[mode]?.[clamp(Math.round(speed), 0, 4)] ?? 1;
  // Un delay di 0 fa avanzare un frame a ogni iterazione del thread: vale un tick.
  return Math.max(1, ticks);
}

export function getFrameIntervalMs(mode: number, speed: number): number {
  return getFrameDelayTicks(mode, speed) * ANIMATION_TICK_MS;
}
