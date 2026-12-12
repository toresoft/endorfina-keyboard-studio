import {
  ANIMATION_TABLES,
  getFrameIntervalMs,
  MAX_LED,
  type AnimationFamily,
  type BrightnessTable,
} from './animationTables';
import type { RgbColor } from './types';

type RgbTriple = [number, number, number];

const GRID_COLUMNS = 23;
const GRID_ROWS = 6;
const SERPENTINE_LENGTH = 126;
const EMPTY_CELL = 0xaa;
const MSVC_RAND_MULT = 214013;
const MSVC_RAND_INC = 2531011;

/** Costanti della modalità Cartoon (0x4a2c20 full, 0x4a30a0 75%, 0x4a3520 60%). */
const CARTOON_CONSTANTS: Record<AnimationFamily, { waitKey: number; seedKey: number; endKey: number }> = {
  full: { waitKey: 72, seedKey: 52, endKey: 124 },
  '75': { waitKey: 72, seedKey: 50, endKey: 105 },
  '60': { waitKey: 72, seedKey: 69, endKey: 115 },
};

/** Indici nella palette dei 4 colori fissi di Surmount (jump table 0x49cb88). */
const SURMOUNT_PALETTE_INDEX = [0xae, 0x19, 0x46, 0x5f];

export interface AnimatorParams {
  mode: number;
  brightness: number;
  speed: number;
  direction: number;
  multiColor: boolean;
  color: RgbColor;
  zzccMode: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Avanza la fase di una palette (0x4be7c0): con fx != 0 cresce di `step` e riparte da 0 al
 * raggiungimento di `max`, con fx == 0 decresce e riparte da `max - step`.
 */
function stepPhase(fx: number, max: number, current: number, step: number): number {
  if (fx !== 0) {
    const next = (current + step) & 0xff;
    return next >= max ? 0 : next;
  }
  const next = (current - step) & 0xff;
  return next >= max ? (max - step) & 0xff : next;
}

/**
 * Simulatore dell'anteprima luminosa di CEevisionKeyboardDevice: replica lo stato (this+0x18a8,
 * this+0x2898, this+0x18b0, this+0x195a, this+0x28f5, this+0x2899..0x28de) e i metodi della
 * vtable 0x6a2c50 per le modalità 1..18 e 20, in modo che l'anteprima corrisponda all'effetto
 * calcolato dal software ufficiale.
 */
export class LightAnimator {
  readonly family: AnimationFamily;

  /** Buffer LED this+0x17dc: per ogni tasto [R, G, B, scala di luminosità]. */
  readonly led = new Uint8Array(MAX_LED * 4);

  private params: AnimatorParams;
  private scaleTable: number[];
  private serpentine: number[];
  private rings: number[];
  private grid: number[];
  private cartoon = CARTOON_CONSTANTS.full;
  private frame = 0; // this+0x18a8
  private divider = 0; // this+0x2898
  private alpha = new Uint8Array(MAX_LED); // this+0x18b0
  private colorIdx = new Uint8Array(MAX_LED); // this+0x195a
  private keyState = new Uint8Array(MAX_LED); // this+0x28f5
  private masks = [
    new Uint8Array(GRID_COLUMNS), // this+0x2899: si sposta a sinistra, i bit scendono
    new Uint8Array(GRID_COLUMNS), // this+0x28b0: si sposta a destra, i bit scendono
    new Uint8Array(GRID_COLUMNS), // this+0x28c7: si sposta a destra, i bit salgono
    new Uint8Array(GRID_COLUMNS), // this+0x28de: si sposta a sinistra, i bit salgono
  ];
  private rngState = 1;
  private customColors: Record<number, RgbColor> = {};
  private nextFrameAt: number | null = null;
  private frameCount = 0;

  constructor(family: AnimationFamily, params: AnimatorParams, brightnessTable: BrightnessTable) {
    this.family = family;
    this.cartoon = CARTOON_CONSTANTS[family];
    this.serpentine = ANIMATION_TABLES.serpentine[family];
    this.rings = ANIMATION_TABLES.rings[family];
    this.grid = ANIMATION_TABLES.grid[family];
    this.scaleTable = ANIMATION_TABLES.brightnessScale[brightnessTable];
    this.params = { ...params };
    this.resetForMode();
  }

  get framesComputed(): number {
    return this.frameCount;
  }

  setBrightnessTable(table: BrightnessTable): void {
    this.scaleTable = ANIMATION_TABLES.brightnessScale[table];
  }

  /**
   * Applica i parametri correnti come SetLightInfo (0x4970f0): lo stato viene riportato
   * all'inizializzazione solo quando cambia la modalità oppure in modalità Custom (20).
   */
  setParams(next: Partial<AnimatorParams>): void {
    const previousMode = this.params.mode;
    this.params = { ...this.params, ...next };
    if (this.params.mode !== previousMode || this.params.mode === 20) {
      this.resetForMode();
    }
  }

  /** Colori per-tasto del gruppo Custom: sostituiscono quelli del buffer LED (0x49d3b0). */
  setCustomColors(colors: Record<number, RgbColor>): void {
    if (colors === this.customColors) return;
    this.customColors = colors;
    if (this.params.mode !== 20) return;
    this.led.fill(0);
    this.applyCustomColors();
  }

  /** Evento tasto (vt+0x300 → 0x49b270): le modalità reattive reagiscono solo alla pressione. */
  keyDown(keyIndex: number): void {
    if (keyIndex < 0 || keyIndex >= MAX_LED) return;
    switch (this.params.mode) {
      case 7:
        this.keyState[keyIndex] = 1; // 0x4a23d0
        this.alpha[keyIndex] = 255;
        this.colorIdx[keyIndex] = this.rand() % 192;
        break;
      case 8:
        this.seedRipple(keyIndex); // 0x49e1b0
        break;
      case 9:
        this.seedTraverse(keyIndex); // 0x49ce10
        break;
      default:
        break;
    }
  }

  keyUp(keyIndex: number): void {
    if (this.params.mode === 7 && keyIndex >= 0 && keyIndex < MAX_LED) {
      this.keyState[keyIndex] = 2;
      this.alpha[keyIndex] = 255;
      this.colorIdx[keyIndex] = this.rand() % 192;
    }
  }

  /** Esegue i frame scaduti fino a `nowMs`, con il ritmo del thread originale. */
  advance(nowMs: number): number {
    if (this.nextFrameAt === null) this.nextFrameAt = nowMs;
    const interval = getFrameIntervalMs(this.params.mode, this.params.speed);
    let steps = 0;
    while (this.nextFrameAt <= nowMs && steps < 64) {
      this.stepFrame();
      this.nextFrameAt += interval;
      steps++;
    }
    if (this.nextFrameAt <= nowMs) {
      // Troppi frame persi (finestra in background): riparte da adesso senza accumulare.
      this.nextFrameAt = nowMs + interval;
    }
    return steps;
  }

  /** Un frame della modalità corrente (metodo della vtable selezionato dal thread 0x4a5061). */
  stepFrame(): void {
    if (this.params.mode !== 20) {
      // Nel buffer originale i tasti non toccati da una modalità terrebbero colori stantii:
      // qui ripartono spenti, come i LED che il firmware non accende.
      this.led.fill(0);
    }
    const bright = this.brightnessScale();
    const rgb: RgbTriple = [
      this.params.color.r & 0xff,
      this.params.color.g & 0xff,
      this.params.color.b & 0xff,
    ];

    switch (this.params.mode) {
      case 1:
        this.stepCorrugated(rgb, bright);
        break;
      case 2:
        this.stepCloud(rgb, bright);
        break;
      case 3:
        this.stepSerpentine(rgb, bright);
        break;
      case 4:
        this.stepSpectrum(bright);
        break;
      case 5:
        this.stepBreath(rgb, bright);
        break;
      case 6:
        this.stepNormal(rgb, bright);
        break;
      case 7:
        this.stepReaction(rgb, bright);
        break;
      case 8:
        this.stepRipples(rgb, bright);
        break;
      case 9:
        this.stepTraverse(rgb, bright);
        break;
      case 10:
        this.stepStars(rgb, bright);
        break;
      case 11:
        this.stepFlowers(bright);
        break;
      case 12:
        this.stepRoll(bright);
        break;
      case 13:
        this.stepWave(rgb, bright);
        break;
      case 14:
        this.stepCartoon(rgb, bright);
        break;
      case 15:
        this.stepRain(rgb, bright);
        break;
      case 16:
        this.stepScan(rgb, bright);
        break;
      case 17:
        this.stepSurmount(bright);
        break;
      case 18:
        this.stepSpeed(bright);
        break;
      case 20:
        for (let i = 0; i < MAX_LED; i++) this.led[i * 4 + 3] = bright; // 0x49d4d0
        break;
      default:
        break;
    }
    this.frameCount++;
  }

  // === Inizializzazione ===

  /**
   * Reset (0x49abf0) seguito dall'init della modalità (jump table 0x497648): frame, contatore,
   * intensità, tinte, stato dei tasti e le quattro maschere vengono azzerati, poi la modalità
   * semina il proprio stato iniziale.
   */
  private resetForMode(): void {
    this.frame = 0;
    this.divider = 0;
    this.alpha.fill(0);
    this.colorIdx.fill(0);
    this.keyState.fill(0);
    for (const mask of this.masks) mask.fill(0);
    this.nextFrameAt = null;

    switch (this.params.mode) {
      case 13:
        this.initWave();
        break;
      case 15:
        this.initRain();
        break;
      case 16:
        this.initScan();
        break;
      case 20:
        this.led.fill(0);
        this.applyCustomColors();
        break;
      default:
        this.initFlowers();
        break;
    }
  }

  private applyCustomColors(): void {
    for (const [keyStr, color] of Object.entries(this.customColors)) {
      const key = Number(keyStr);
      if (key < 0 || key >= MAX_LED) continue;
      const offset = key * 4;
      this.led[offset] = color.r & 0xff;
      this.led[offset + 1] = color.g & 0xff;
      this.led[offset + 2] = color.b & 0xff;
    }
  }

  /** 0x4a2620: gradiente di palette con passo 33. */
  private initFlowers(): void {
    let c = 0;
    for (let i = 0; i < MAX_LED; i++) {
      c = (c + 0x21) & 0xff;
      if (c > 192) c -= 192;
      this.colorIdx[i] = c;
    }
  }

  /** 0x4a27e0: seme sulla colonna 9, riga 6. */
  private initWave(): void {
    for (const mask of this.masks) mask[9] |= 0x40;
    this.divider = 0;
  }

  /** 0x49dd50: seme sulla colonna 1, riga 0. */
  private initScan(): void {
    for (const mask of this.masks) mask[1] |= 0x01;
  }

  /** 0x49cba0: gocce già distribuite sulle colonne con fasi sfasate. */
  private initRain(): void {
    for (let col = 0; col < GRID_COLUMNS; col++) {
      for (let slot = 0; slot < 7; slot++) {
        const key = ANIMATION_TABLES.rainKeys[col * 7 + slot];
        if (key === 0xff) continue;
        this.alpha[key] = ANIMATION_TABLES.rainAlpha[col * 6 + slot] ?? 0;
        this.colorIdx[key] = (col * 7) & 0xff;
      }
    }
  }

  // === Helper condivisi ===

  private brightnessScale(): number {
    const table = this.scaleTable;
    return table[clamp(Math.round(this.params.brightness), 0, table.length - 1)] ?? 0;
  }

  /** rand() del runtime MSVC: sequenza deterministica, come nel software originale. */
  private rand(): number {
    this.rngState = (Math.imul(this.rngState, MSVC_RAND_MULT) + MSVC_RAND_INC) >>> 0;
    return (this.rngState >>> 16) & 0x7fff;
  }

  private paletteAt(index: number): RgbTriple {
    const pal = ANIMATION_TABLES.palette192;
    const offset = index * 3;
    return [pal[offset] ?? 0, pal[offset + 1] ?? 0, pal[offset + 2] ?? 0];
  }

  private setLed(key: number, rgb: RgbTriple, scale: number): void {
    const offset = key * 4;
    this.led[offset] = rgb[0];
    this.led[offset + 1] = rgb[1];
    this.led[offset + 2] = rgb[2];
    this.led[offset + 3] = scale;
  }

  /** `(canale * scala) >> 8` con shift aritmetico, come in tutti i metodi di animazione. */
  private scaled(channel: number, factor: number): number {
    return (channel * factor) >> 8;
  }

  /** Disintegrazione della scia (0x4be890): le soglie sono test sui bit del valore. */
  private decayAlpha(index: number, mode: number): void {
    let a = this.alpha[index];
    if (mode === 0) {
      if (a & 0x80) a -= 0x28;
      else if (a & 0x40) a -= 0x1e;
      else if (a & 0x20) a -= 0x0f;
      else if (a > 0x10) a -= 0x08;
      else if (a !== 0) a -= 1;
    } else if (mode === 29) {
      if (a & 0x90) a -= 0x2d;
      else if (a & 0x80) a -= 0x28;
      else if (a & 0x70) a -= 0x23;
      else if (a & 0x60) a -= 0x1e;
      else if (a & 0x50) a -= 0x19;
      else if (a & 0x40) a -= 0x14;
      else if (a & 0x20) a -= 0x0a;
      else if (a > 0x10) a -= 0x05;
      else if (a !== 0) a -= 1;
    } else {
      if (a & 0x80) a -= 0x28;
      else if (a & 0x40) a -= 0x1e;
      else if (a & 0x20) a -= 0x0a;
      else if (a > 0x10) a -= 0x08;
      else if (a !== 0) a -= 1;
    }
    this.alpha[index] = a;
  }

  /**
   * 0x49acc0: accende i tasti corrispondenti ai bit attivi delle quattro maschere e, in
   * multicolore, assegna una tinta casuale a ciascuno.
   */
  private lightMasks(): void {
    const [m0, m1, m2, m3] = this.masks;
    const multiColor = this.params.multiColor;
    for (let col = 0; col < GRID_COLUMNS; col++) {
      const bits = m0[col] | m1[col] | m2[col] | m3[col];
      for (let row = 0; row < GRID_ROWS; row++) {
        if (!(bits & (1 << row))) continue;
        const key = this.grid[col * GRID_ROWS + row];
        if (key === undefined || key >= EMPTY_CELL) continue;
        this.alpha[key] = 255;
        if (multiColor) this.colorIdx[key] = this.rand() % 192;
      }
    }
  }

  /** 0x49ae60: ogni maschera si allontana di una colonna dal seme e scende o sale di una riga. */
  private propagate(): void {
    const [m0, m1, m2, m3] = this.masks;
    m0[0] >>= 1;
    m3[0] <<= 1;
    for (let col = 1; col < GRID_COLUMNS; col++) {
      m0[col - 1] |= m0[col];
      m0[col] >>= 1;
      m3[col - 1] |= m3[col];
      m3[col] <<= 1;
    }
    m1[GRID_COLUMNS - 1] >>= 1;
    m2[GRID_COLUMNS - 1] <<= 1;
    for (let col = GRID_COLUMNS - 2; col >= 0; col--) {
      m1[col + 1] |= m1[col];
      m1[col] >>= 1;
      m2[col + 1] |= m2[col];
      m2[col] <<= 1;
    }
  }

  /** 0x49b080 (Traverse): le colonne si allontanano dal sesto restando sulla stessa riga. */
  private propagateTraverse(): void {
    const [m0, m1, m2, m3] = this.masks;
    m0[0] = 0;
    m3[0] = 0;
    for (let col = 1; col < GRID_COLUMNS; col++) {
      m0[col] = 0;
      m3[col - 1] |= m3[col];
      m3[col] = 0;
    }
    m1[GRID_COLUMNS - 1] = 0;
    m2[GRID_COLUMNS - 1] = 0;
    for (let col = GRID_COLUMNS - 2; col >= 0; col--) {
      m1[col + 1] |= m1[col];
      m1[col] = 0;
      m2[col] = 0;
    }
  }

  /** 0x49e1b0: mette il tasto premuto nelle quattro maschere (colonna e riga del tasto). */
  private seedRipple(keyIndex: number): void {
    for (let col = 0; col < GRID_COLUMNS; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        if (this.grid[col * GRID_ROWS + row] !== keyIndex) continue;
        const bit = 1 << row;
        for (const mask of this.masks) mask[col] |= bit;
        return;
      }
    }
  }

  /**
   * 0x49ce10: come seedRipple ma sulla griglia Full-Size (per tutte le famiglie) e solo alla
   * pressione (type == 1).
   */
  private seedTraverse(keyIndex: number): void {
    const gridFull = ANIMATION_TABLES.grid.full;
    for (let col = 0; col < GRID_COLUMNS; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        if (gridFull[col * GRID_ROWS + row] !== keyIndex) continue;
        const bit = 1 << row;
        for (const mask of this.masks) mask[col] |= bit;
        return;
      }
    }
  }

  /** 0x49d650: il tasto è ammesso solo se appartiene al percorso serpentina Full-Size. */
  private ringFilter(value: number | undefined): number {
    if (value === undefined) return EMPTY_CELL;
    const path = ANIMATION_TABLES.serpentine.full;
    for (let i = 0; i < SERPENTINE_LENGTH; i++) {
      if (path[i] === value) return value;
    }
    return EMPTY_CELL;
  }

  /** Coda comune alle modalità a scia: disintegra ogni LED e poi lo disegna con la sua tinta. */
  private fadeAllAndDraw(mode: number, rgb: RgbTriple, bright: number): void {
    const multiColor = this.params.multiColor;
    for (let i = 0; i < MAX_LED; i++) {
      this.decayAlpha(i, mode);
      const alpha = this.alpha[i];
      const tint = multiColor ? this.paletteAt(this.colorIdx[i]) : rgb;
      this.setLed(i, tint, this.scaled(bright, alpha));
    }
  }

  // === Modalità ===

  /** 0x49b890: bande verticali con passo 7 sulla palette (o su fade96 in monocromatica). */
  private stepCorrugated(rgb: RgbTriple, bright: number): void {
    const multiColor = this.params.multiColor;
    const fx = this.params.direction;
    const fade = ANIMATION_TABLES.fade96;
    const max = multiColor ? 192 : 96;
    this.frame = stepPhase(fx, max, this.frame, 1);
    let p = this.frame + 1;
    if (p >= max) p -= max;

    for (let col = 0; col < GRID_COLUMNS; col++) {
      const tint = multiColor ? this.paletteAt(p) : rgb;
      const scale = multiColor ? bright : this.scaled(fade[p] ?? 0, bright);
      p += 7;
      if (p >= max) p -= max;
      for (let row = 0; row < GRID_ROWS; row++) {
        const key = this.grid[col * GRID_ROWS + row];
        if (key === undefined || key >= EMPTY_CELL) continue;
        this.setLed(key, tint, scale);
      }
    }
  }

  /** 0x49d900: come Corrugated ma con passo 2 (multicolore) o fade192 e passo 7 (monocromatica). */
  private stepCloud(rgb: RgbTriple, bright: number): void {
    const multiColor = this.params.multiColor;
    const fx = this.params.direction;
    const max = multiColor ? 192 : 128;
    this.frame = stepPhase(fx, max, this.frame, 1);
    let p = this.frame;

    for (let col = 0; col < GRID_COLUMNS; col++) {
      const tint = multiColor ? this.paletteAt(p) : rgb;
      const scale = multiColor ? bright : this.scaled(ANIMATION_TABLES.fade192[p] ?? 0, bright);
      p += multiColor ? 2 : 7;
      if (p >= max) p -= max;
      for (let row = 0; row < GRID_ROWS; row++) {
        const key = this.grid[col * GRID_ROWS + row];
        if (key === undefined || key >= EMPTY_CELL) continue;
        this.setLed(key, tint, scale);
      }
    }
  }

  /**
   * 0x49bf60 (峰回路转): una scia percorre il percorso che dalla riga superiore serpeggia verso il
   * centro; ogni tasto è sfasato di 5 posizioni rispetto al precedente.
   */
  private stepSerpentine(rgb: RgbTriple, bright: number): void {
    const multiColor = this.params.multiColor;
    const fx = this.params.direction;
    const max = multiColor ? 192 : 96;
    this.frame = stepPhase(fx, max, this.frame, 1);
    let p = this.frame;

    for (let i = 0; i < SERPENTINE_LENGTH; i++) {
      const key = this.serpentine[i];
      if (key === undefined || key >= EMPTY_CELL) continue;
      const tint = multiColor ? this.paletteAt(p) : rgb;
      const scale = multiColor ? bright : this.scaled(ANIMATION_TABLES.fade96[p] ?? 0, bright);
      this.setLed(key, tint, scale);
      p += 5;
      if (p >= max) p -= max;
    }
  }

  /** 0x4bd860: tutta la tastiera cicla insieme lungo la palette. */
  private stepSpectrum(bright: number): void {
    this.frame = stepPhase(this.params.direction, 192, this.frame, 1);
    const tint = this.paletteAt(this.frame);
    for (let i = 0; i < MAX_LED; i++) this.setLed(i, tint, bright);
  }

  /** 0x49b330: intensità che sale e scende (breath128); in multicolore ogni colonna ha la sua tinta. */
  private stepBreath(rgb: RgbTriple, bright: number): void {
    this.frame = (this.frame + 1) & 0xff;
    if (this.frame >= 128) this.frame = 0;
    const scale = this.scaled(ANIMATION_TABLES.breath128[this.frame] ?? 0, bright);
    const multiColor = this.params.multiColor;

    for (let col = 0; col < GRID_COLUMNS; col++) {
      const tint = multiColor ? this.paletteAt(col * 7) : rgb;
      for (let row = 0; row < GRID_ROWS; row++) {
        const key = this.grid[col * GRID_ROWS + row];
        if (key === undefined || key >= EMPTY_CELL) continue;
        this.setLed(key, tint, scale);
      }
    }
  }

  /** 0x49b580: colore unico, oppure 12 anelli concentrici con tinte a passi di 12. */
  private stepNormal(rgb: RgbTriple, bright: number): void {
    if (!this.params.multiColor) {
      for (let i = 0; i < MAX_LED; i++) this.setLed(i, rgb, bright);
      return;
    }
    let p = 150;
    for (let ring = 0; ring < 12; ring++) {
      p = (p - 12) & 0xff;
      if (p >= 192) p = 150;
      const tint = this.paletteAt(p);
      for (let slot = 0; slot < 12; slot++) {
        const key = this.ringFilter(this.rings[ring * 12 + slot]);
        if (key >= EMPTY_CELL) continue;
        this.setLed(key, tint, bright);
      }
    }
  }

  /** 0x4a2420: il tasto premuto sale rapidamente a piena intensità e sfuma al rilascio. */
  private stepReaction(rgb: RgbTriple, bright: number): void {
    const multiColor = this.params.multiColor;
    for (let i = 0; i < MAX_LED; i++) {
      const state = this.keyState[i];
      if (state === 1) {
        if (this.alpha[i] < 255) this.alpha[i] = Math.min(255, this.alpha[i] + 15);
      } else if (state === 2) {
        if (this.alpha[i] > 0) this.alpha[i] = Math.max(0, this.alpha[i] - 5);
      }
      const tint = multiColor ? this.paletteAt(this.colorIdx[i]) : rgb;
      this.setLed(i, tint, this.scaled(bright, this.alpha[i]));
    }
  }

  /** 0x49e580: quattro scie diagonali partono dal tasto premuto e le tinte scorrono sulla palette. */
  private stepRipples(rgb: RgbTriple, bright: number): void {
    this.lightMasks();
    this.propagate();
    for (let i = 0; i < MAX_LED; i++) {
      this.decayAlpha(i, this.params.mode);
      this.colorIdx[i] = stepPhase(1, 192, this.colorIdx[i], 7);
      const tint = this.params.multiColor ? this.paletteAt(this.colorIdx[i]) : rgb;
      this.setLed(i, tint, this.scaled(bright, this.alpha[i]));
    }
  }

  /** 0x49cf40: una riga luminosa si allarga a sinistra e a destra del tasto premuto. */
  private stepTraverse(rgb: RgbTriple, bright: number): void {
    this.lightMasks();
    this.propagateTraverse();
    this.fadeAllAndDraw(this.params.mode, rgb, bright);
  }

  /** 0x49c810: sei stelle casuali accese a ogni frame, con disintegrazione rapida (modo 10). */
  private stepStars(rgb: RgbTriple, bright: number): void {
    const { starsOrder, starsPerm } = ANIMATION_TABLES;
    for (let k = 0; k < 6; k++) {
      // L'originale estrae sempre anche la tinta, quale che sia il tasto scelto (0xAA = cella vuota)
      const key = starsOrder[starsPerm[this.rand() % 111] ?? 0] ?? EMPTY_CELL;
      const tint = this.rand() % 192;
      if (key >= MAX_LED) continue;
      this.colorIdx[key] = tint;
      this.alpha[key] = 255;
    }
    const multiColor = this.params.multiColor;
    for (let i = 0; i < MAX_LED; i++) {
      this.decayAlpha(i, 10);
      const tint = multiColor ? this.paletteAt(this.colorIdx[i]) : rgb;
      this.setLed(i, tint, this.scaled(bright, this.alpha[i]));
    }
  }

  /** 0x4a2690: mosaico di tinte che scorrono tutte insieme lungo la palette. */
  private stepFlowers(bright: number): void {
    for (let i = 0; i < MAX_LED; i++) {
      this.colorIdx[i] = (this.colorIdx[i] + 1) & 0xff;
      if (this.colorIdx[i] >= 192) this.colorIdx[i] = 0;
      this.setLed(i, this.paletteAt(this.colorIdx[i]), bright);
    }
  }

  /** 0x49bd10: bande orizzontali con passo 24 sulla palette. */
  private stepRoll(bright: number): void {
    this.frame = stepPhase(this.params.direction, 192, this.frame, 1);
    let p = this.frame + 1;
    if (p >= 192) p -= 192;

    for (let row = 0; row < GRID_ROWS; row++) {
      const tint = this.paletteAt(p);
      p += 24;
      if (p >= 192) p -= 192;
      for (let col = 0; col < GRID_COLUMNS; col++) {
        const key = this.grid[col * GRID_ROWS + row];
        if (key === undefined || key >= EMPTY_CELL) continue;
        this.setLed(key, tint, bright);
      }
    }
  }

  /**
   * 0x4a2890 (大鹏展翅): due ali a X si aprono dalla colonna centrale a frame alterni (dopo i due
   * frame iniziali di attesa). Il seme si rinnova da solo: quando sulla colonna centrale resta il
   * bit 0x01 oppure 0x40, tutte le maschere vengono ri-seminate e le ali battono all'infinito.
   */
  private stepWave(rgb: RgbTriple, bright: number): void {
    const [m0, m1, m2, m3] = this.masks;
    const bits = m0[9] | m1[9] | m2[9] | m3[9];
    if (bits === 1) {
      for (const mask of this.masks) mask[9] |= 1;
    } else if (bits === 0x40) {
      for (const mask of this.masks) mask[9] |= 0x40;
    }

    if (this.divider >= 2) {
      this.divider = 0;
      this.lightMasks();
      this.propagate();
    }
    this.divider = (this.divider + 1) & 0xff;

    this.fadeAllAndDraw(this.params.mode, rgb, bright);
  }

  /**
   * 0x4a2c20 (厚积薄发): tasti che si accendono in sequenza, poi a coppie, infine un'onda a X
   * dal tasto seme; al termine il ciclo riparte.
   */
  private stepCartoon(rgb: RgbTriple, bright: number): void {
    const multiColor = this.params.multiColor;
    const constants = this.cartoon;

    switch (this.divider) {
      case 0: {
        const frames = ANIMATION_TABLES.cartoonFrames[this.family];
        for (let r = 0; r < GRID_ROWS; r++) {
          const key = frames[this.frame * GRID_ROWS + r];
          if (key === undefined || key >= EMPTY_CELL) continue;
          this.alpha[key] = 255;
          if (multiColor) this.colorIdx[key] = this.rand() % 192;
        }
        this.frame++;
        if (this.frame >= 20) {
          this.frame = 0;
          this.divider++;
        }
        break;
      }
      case 1: {
        const pairs = ANIMATION_TABLES.cartoonPairs[this.family];
        if (this.frame < 31) {
          const k = this.frame & 0xf;
          for (const key of [pairs[k * 2], pairs[k * 2 + 1]]) {
            if (key === undefined || key >= EMPTY_CELL) continue;
            this.alpha[key] = 255;
            if (multiColor) this.colorIdx[key] = this.rand() % 192;
          }
          this.frame++;
        } else if (this.alpha[constants.waitKey] === 0) {
          this.divider++;
          this.frame = 0;
        }
        break;
      }
      case 2:
        this.seedRipple(constants.seedKey);
        this.divider++;
        break;
      case 3:
        this.lightMasks();
        this.propagate();
        if (this.alpha[constants.endKey] !== 0) this.divider++;
        break;
      case 4:
        if (this.alpha[constants.endKey] === 0) {
          this.divider = 0;
          this.frame = 0;
        }
        break;
      default:
        break;
    }

    this.fadeAllAndDraw(this.params.mode, rgb, bright);
  }

  /** 0x49cc40 (雨中漫步): le gocce lungo il percorso crescono di 2 e ricominciano da capo a 192. */
  private stepRain(rgb: RgbTriple, bright: number): void {
    const path = ANIMATION_TABLES.serpentine.full;
    const fade = ANIMATION_TABLES.fade192;
    const multiColor = this.params.multiColor;
    for (let i = 0; i < SERPENTINE_LENGTH; i++) {
      const key = path[i];
      if (key === undefined || key >= EMPTY_CELL) continue;
      this.alpha[key] = (this.alpha[key] + 2) & 0xff;
      if (this.alpha[key] >= 192) {
        this.alpha[key] = 0;
        this.colorIdx[key] = this.rand() % 192;
      }
      const tint = multiColor ? this.paletteAt(this.colorIdx[key]) : rgb;
      this.setLed(key, tint, this.scaled(fade[this.alpha[key]] ?? 0, bright));
    }
  }

  /**
   * 0x49de00: onda a X che parte dall'angolo superiore sinistro. Anche qui il seme si rinnova da
   * solo: la colonna 1 viene ri-seminata quando resta il solo bit 0x01 e la colonna 22 quando
   * resta il solo bit 0x40, quindi l'onda torna indietro e riparte senza spegnersi.
   */
  private stepScan(rgb: RgbTriple, bright: number): void {
    const [m0, m1, m2, m3] = this.masks;
    if ((m0[1] | m1[1] | m2[1] | m3[1]) === 1) {
      for (const mask of this.masks) mask[1] |= 1;
    }
    if ((m0[22] | m1[22] | m2[22] | m3[22]) === 0x40) {
      for (const mask of this.masks) mask[22] |= 0x40;
    }

    this.lightMasks();
    this.propagate();
    this.fadeAllAndDraw(this.params.mode, rgb, bright);
  }

  /** 0x49c9f0: colore unico scelto tra le 4 varianti ZZCC. */
  private stepSurmount(bright: number): void {
    this.frame = 0;
    const index =
      SURMOUNT_PALETTE_INDEX[this.params.zzccMode] ?? SURMOUNT_PALETTE_INDEX[0];
    const tint = this.paletteAt(index);
    for (let i = 0; i < MAX_LED; i++) this.setLed(i, tint, bright);
  }

  /** 0x49d6a0: 12 anelli concentrici, sfasati di 7 posizioni sulla palette. */
  private stepSpeed(bright: number): void {
    this.frame = stepPhase(this.params.direction, 192, this.frame, 1);
    let p = this.frame;
    for (let ring = 0; ring < 12; ring++) {
      p += 7;
      if (p >= 192) p -= 192;
      const tint = this.paletteAt(p);
      for (let slot = 0; slot < 12; slot++) {
        const key = this.ringFilter(this.rings[ring * 12 + slot]);
        if (key >= EMPTY_CELL) continue;
        this.setLed(key, tint, bright);
      }
    }
  }
}
