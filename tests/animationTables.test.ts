import { describe, expect, it } from 'vitest';
import {
  ANIMATION_TABLES,
  ANIMATION_TICK_MS,
  MAX_LED,
  getAnimationFamily,
  getBrightnessScale,
  getBrightnessTable,
  getFrameDelayTicks,
  getFrameIntervalMs,
  getMaxBrightness,
} from '../src/shared/animationTables';
import { DEFAULT_MODEL, ENDORFY_MODELS, LIGHT_MODES, MODEL_BY_PID } from '../src/shared/models';

const { fade96, fade192, breath128, palette192 } = ANIMATION_TABLES;

describe('Tabelle di animazione estratte dal software originale', () => {
  it('palette192, fade96, fade192 e breath128 hanno le dimensioni e le forme attese', () => {
    expect(palette192).toHaveLength(192 * 3);

    // fade96: triangolo simmetrico da 22 a 255 e ritorno
    expect(fade96).toHaveLength(96);
    expect(fade96[0]).toBe(22);
    expect(fade96[47]).toBe(255);
    expect(fade96[48]).toBe(255);
    expect(fade96[95]).toBe(22);
    for (let i = 0; i <= 47; i++) {
      expect(fade96[i]).toBe(fade96[95 - i]);
      if (i > 0) expect(fade96[i]).toBeGreaterThanOrEqual(fade96[i - 1]);
    }

    // fade192: attacco rapido fino a 255 (indice 24), poi discesa morbida fino a 0 (indice 88) e zeri
    expect(fade192).toHaveLength(192);
    for (let i = 0; i < 24; i++) expect(fade192[i + 1]).toBeGreaterThan(fade192[i]);
    for (let i = 24; i < 88; i++) expect(fade192[i + 1]).toBeLessThanOrEqual(fade192[i]);
    expect(fade192[0]).toBe(0);
    expect(fade192[12]).toBe(120);
    expect(fade192[24]).toBe(255);
    expect(fade192[36]).toBe(176);
    expect(fade192[60]).toBe(57);
    expect(fade192[88]).toBe(0);
    expect(fade192.slice(88).every((v) => v === 0)).toBe(true);

    // breath128: 0 → 255 → 0, simmetrico
    expect(breath128).toHaveLength(128);
    expect(breath128[0]).toBe(0);
    expect(breath128[63]).toBe(255);
    expect(breath128[64]).toBe(255);
    expect(breath128[127]).toBe(0);
    for (let i = 0; i < 128; i++) expect(breath128[i]).toBe(breath128[127 - i]);
    for (let i = 0; i < 63; i++) expect(breath128[i + 1]).toBeGreaterThan(breath128[i]);
  });

  it('serpentina, griglia e anelli esistono per le tre famiglie di layout', () => {
    for (const family of ['full', '75', '60'] as const) {
      const path = ANIMATION_TABLES.serpentine[family];
      expect(path).toHaveLength(126);
      // Le posizioni oltre i tasti disponibili sono riempite con 0xAA
      expect(path.filter((k) => k === 0xaa).length).toBeGreaterThan(0);
      expect(ANIMATION_TABLES.grid[family]).toHaveLength(23 * 6);
      expect(ANIMATION_TABLES.rings[family]).toHaveLength(12 * 12);
      expect(ANIMATION_TABLES.cartoonFrames[family]).toHaveLength(20 * 6);
      expect(ANIMATION_TABLES.cartoonPairs[family]).toHaveLength(16 * 2);
    }
    // Full-Size: percorso dal perimetro verso il centro, 107 tasti distinti
    const path = ANIMATION_TABLES.serpentine.full.filter((k) => k !== 0xaa);
    expect(path).toHaveLength(107);
    expect(new Set(path).size).toBe(107);
    expect(path.slice(0, 16)).toEqual([15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
  });

  it('stelle, pioggia e tempi dei fotogrammi hanno le dimensioni originali', () => {
    expect(ANIMATION_TABLES.starsPerm).toHaveLength(111);
    // starsPerm è una permutazione di 0..110, come richiede rand() % 111
    expect([...ANIMATION_TABLES.starsPerm].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 111 }, (_, i) => i)
    );
    expect(ANIMATION_TABLES.starsOrder).toHaveLength(111);
    expect(ANIMATION_TABLES.rainKeys).toHaveLength(23 * 7);
    expect(ANIMATION_TABLES.rainAlpha).toHaveLength(23 * 6);
    expect(ANIMATION_TABLES.frameDelayTicks).toHaveLength(32);
  });

  it('la scala di luminosità ha 6 livelli (massimo 5) su Thock e 5 (massimo 4) su TKL e Omnis', () => {
    expect(ANIMATION_TABLES.brightnessScale.thock).toEqual([0, 30, 80, 135, 195, 255]);
    expect(ANIMATION_TABLES.brightnessScale.k80).toEqual([0, 80, 135, 195, 255]);
    for (const model of ENDORFY_MODELS) {
      const sixLevels =
        model.family === 'K87' || model.family === 'K90' || model.family === 'K89';
      expect(getMaxBrightness(model)).toBe(sixLevels ? 5 : 4);
      expect(getBrightnessTable(model)).toBe(sixLevels ? 'thock' : 'k80');
    }
    expect(getMaxBrightness(DEFAULT_MODEL)).toBe(5);
    expect(getMaxBrightness(MODEL_BY_PID[0x0012])).toBe(4);

    // getBrightnessScale limita il livello alla tabella del modello
    expect(getBrightnessScale(DEFAULT_MODEL, 5)).toBe(255);
    expect(getBrightnessScale(DEFAULT_MODEL, 4)).toBe(195);
    expect(getBrightnessScale(DEFAULT_MODEL, 0)).toBe(0);
    expect(getBrightnessScale(DEFAULT_MODEL, 9)).toBe(255);
    expect(getBrightnessScale(DEFAULT_MODEL, -1)).toBe(0);
    expect(getBrightnessScale(MODEL_BY_PID[0x0012], 5)).toBe(255);
    expect(getBrightnessScale(MODEL_BY_PID[0x0012], 4)).toBe(255);
  });

  it('ogni modalità usa le righe originali della tabella dei tempi (0x68e278)', () => {
    expect(ANIMATION_TICK_MS).toBe(15.625);
    expect(MAX_LED).toBe(170);
    for (const mode of LIGHT_MODES) {
      const fixedRate = mode.id === 16 || mode.id === 18;
      for (let speed = 0; speed <= 4; speed++) {
        expect(getFrameDelayTicks(mode.id, speed)).toBe(fixedRate ? 3 : [10, 8, 5, 3, 1][speed]);
      }
    }
    // Velocità fuori range e modalità senza riga: valori limitati, mai 0 tick
    expect(getFrameDelayTicks(1, 9)).toBe(1);
    expect(getFrameDelayTicks(1, -3)).toBe(10);
    expect(getFrameDelayTicks(99, 0)).toBe(1);
    expect(getFrameDelayTicks(31, 0)).toBe(1);

    // A ogni velocità l'intervallo è i tick della riga per la durata di un tick
    for (const mode of LIGHT_MODES) {
      for (let speed = 0; speed <= 4; speed++) {
        expect(getFrameIntervalMs(mode.id, speed)).toBeCloseTo(
          getFrameDelayTicks(mode.id, speed) * 15.625,
          6
        );
      }
    }
    expect(getFrameIntervalMs(1, 0)).toBeCloseTo(156.25, 6);
    expect(getFrameIntervalMs(1, 4)).toBeCloseTo(15.625, 6);
    // Scansione e Velocità non dipendono dalla velocità scelta
    expect(getFrameIntervalMs(16, 0)).toBeCloseTo(46.875, 6);
    expect(getFrameIntervalMs(16, 4)).toBeCloseTo(46.875, 6);
    expect(getFrameIntervalMs(18, 0)).toBeCloseTo(46.875, 6);
    expect(getFrameIntervalMs(18, 4)).toBeCloseTo(46.875, 6);
  });

  it('la famiglia di animazione dipende dal form factor', () => {
    expect(getAnimationFamily(DEFAULT_MODEL)).toBe('full');
    expect(getAnimationFamily(MODEL_BY_PID[0x0038])).toBe('75'); // Thock 75%
    expect(getAnimationFamily(MODEL_BY_PID[0x0033])).toBe('60'); // Thock Compact 60%
    expect(getAnimationFamily(MODEL_BY_PID[0x0041])).toBe('full'); // Thock TKL
    expect(getAnimationFamily(MODEL_BY_PID[0x0012])).toBe('full'); // Omnis
  });
});
