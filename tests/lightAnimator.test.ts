import { describe, expect, it } from 'vitest';
import {
  ANIMATION_TABLES,
  MAX_LED,
  type AnimationFamily,
  type BrightnessTable,
} from '../src/shared/animationTables';
import { LightAnimator, type AnimatorParams } from '../src/shared/lightAnimator';
import type { RgbColor } from '../src/shared/types';

const RED: RgbColor = { r: 255, g: 0, b: 0 };
const GREEN: RgbColor = { r: 0, g: 255, b: 0 };

type Triple = [number, number, number];

/** Valore della scia appena accesa: la dissolvenza porta 255 a 215 e (255 * 215) >> 8 = 214. */
const FRESH = 214;

function make(
  mode: number,
  overrides: Partial<AnimatorParams> = {},
  family: AnimationFamily = 'full',
  brightness: BrightnessTable = 'thock'
): LightAnimator {
  return new LightAnimator(
    family,
    {
      mode,
      brightness: 5,
      speed: 2,
      direction: 0,
      multiColor: false,
      color: RED,
      zzccMode: 0,
      ...overrides,
    },
    brightness
  );
}

function run(a: LightAnimator, frames: number): void {
  for (let i = 0; i < frames; i++) a.stepFrame();
}

const scaleOf = (a: LightAnimator, key: number): number => a.led[key * 4 + 3];
const tintOf = (a: LightAnimator, key: number): Triple => [
  a.led[key * 4],
  a.led[key * 4 + 1],
  a.led[key * 4 + 2],
];

/** Indici dei tasti accesi, in ordine crescente. */
function lit(a: LightAnimator): number[] {
  const out: number[] = [];
  for (let i = 0; i < MAX_LED; i++) if (a.led[i * 4 + 3] > 0) out.push(i);
  return out;
}

/** Celle "colonna,riga" accese in questo fotogramma, in ordine di lettura. */
function freshCells(a: LightAnimator, grid: number[] = ANIMATION_TABLES.grid.full): string[] {
  const cells: string[] = [];
  for (let col = 0; col < 23; col++) {
    for (let row = 0; row < 6; row++) {
      const key = grid[col * 6 + row];
      if (key !== undefined && key < MAX_LED && a.led[key * 4 + 3] === FRESH) {
        cells.push(`${col},${row}`);
      }
    }
  }
  return cells;
}

const gridKey = (col: number, row: number): number => ANIMATION_TABLES.grid.full[col * 6 + row];
const palette = (index: number): Triple => {
  const p = ANIMATION_TABLES.palette192;
  return [p[index * 3], p[index * 3 + 1], p[index * 3 + 2]];
};
const mod = (n: number, m: number): number => ((n % m) + m) % m;

/** Primi valori di rand() del runtime MSVC con seme 1: 41, 18467, 6334, 26500, ... */
function msvcRandSequence(count: number): number[] {
  let state = 1;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 214013) + 2531011) >>> 0;
    out.push((state >>> 16) & 0x7fff);
  }
  return out;
}

const SERPENTINE_PATH = ANIMATION_TABLES.serpentine.full.filter((k) => k !== 0xaa);

describe('Simulatore dell\'anteprima: metodi della vtable 0x6a2c50', () => {
  it('Serpentina in multicolore: tutto il percorso acceso, con le tinte che scorrono con passo 5', () => {
    const path = SERPENTINE_PATH;
    expect(path).toHaveLength(107);

    // "Orario" (Fx = 1): il contatore parte da 1 e cresce a ogni fotogramma
    const clockwise = make(3, { multiColor: true, direction: 1 });
    clockwise.stepFrame();
    expect(lit(clockwise)).toEqual([...path].sort((x, y) => x - y));
    for (let i = 0; i < path.length; i++) {
      expect(scaleOf(clockwise, path[i])).toBe(255);
      expect(tintOf(clockwise, path[i])).toEqual(palette(mod(1 + 5 * i, 192)));
    }
    clockwise.stepFrame();
    for (const i of [0, 1, 40, 106]) {
      expect(tintOf(clockwise, path[i])).toEqual(palette(mod(2 + 5 * i, 192)));
    }

    // "Antiorario" (Fx = 0): il contatore parte da 191 e decresce
    const anticlockwise = make(3, { multiColor: true, direction: 0 });
    anticlockwise.stepFrame();
    for (const i of [0, 1, 40, 106]) {
      expect(tintOf(anticlockwise, path[i])).toEqual(palette(mod(191 + 5 * i, 192)));
    }
    anticlockwise.stepFrame();
    for (const i of [0, 1, 40, 106]) {
      expect(tintOf(anticlockwise, path[i])).toEqual(palette(mod(190 + 5 * i, 192)));
    }
  });

  it('Serpentina in colore unico: impulsi di fade96 che percorrono la spirale', () => {
    const path = SERPENTINE_PATH;
    const fade = ANIMATION_TABLES.fade96;
    const a = make(3, { multiColor: false, direction: 1 });
    a.stepFrame();
    for (const i of [0, 1, 2, 9, 40, 106]) {
      expect(scaleOf(a, path[i])).toBe((fade[mod(1 + 5 * i, 96)] * 255) >> 8);
      expect(tintOf(a, path[i])).toEqual([255, 0, 0]);
    }
    // I tasti fuori dal percorso restano spenti
    expect(lit(a)).toHaveLength(107);
    expect(scaleOf(a, 20)).toBe(0); // la cella (3, 5) non fa parte della spirale Full-Size

    // La luminosità riduce la scala PWM, non la tinta
    const dim = make(3, { multiColor: false, direction: 1, brightness: 3 });
    dim.stepFrame();
    for (const i of [0, 40]) {
      expect(scaleOf(dim, path[i])).toBe((fade[mod(1 + 5 * i, 96)] * 135) >> 8);
    }
  });

  it("Ondulato: bande verticali con passo 7; 'Sinistra → Destra' le sposta verso destra", () => {
    // Prima cella con un tasto reale di ogni colonna (le celle vuote valgono 0xAA)
    const columnTints = (a: LightAnimator): Triple[] =>
      Array.from({ length: 23 }, (_, col) => {
        const row = [0, 1, 2, 3, 4, 5].find((r) => gridKey(col, r) < MAX_LED);
        return row === undefined ? [-1, -1, -1] : tintOf(a, gridKey(col, row));
      });

    const toRight = make(1, { multiColor: true, direction: 0 });
    toRight.stepFrame();
    const before = columnTints(toRight);
    expect(before[0]).toEqual(palette(0));
    expect(before[2]).toEqual(palette(14)); // Esc
    expect(scaleOf(toRight, 0)).toBe(255);
    run(toRight, 7);
    const afterSeven = columnTints(toRight);
    for (let col = 1; col < 23; col++) {
      expect(afterSeven[col]).toEqual(before[col - 1]);
    }

    const toLeft = make(1, { multiColor: true, direction: 1 });
    toLeft.stepFrame();
    const beforeLeft = columnTints(toLeft);
    expect(beforeLeft[0]).toEqual(palette(2));
    run(toLeft, 7);
    const afterSevenLeft = columnTints(toLeft);
    for (let col = 0; col < 22; col++) {
      expect(afterSevenLeft[col]).toEqual(beforeLeft[col + 1]);
    }

    // In colore unico le bande hanno l'intensità di fade96
    const mono = make(1, { multiColor: false, direction: 0 });
    mono.stepFrame();
    expect(lit(mono)).toHaveLength(132);
    expect(scaleOf(mono, 0)).toBe(68); // fade96[14] = 69 sulla colonna di Esc
    expect(scaleOf(mono, 1)).toBe(98);
    expect(tintOf(mono, 0)).toEqual([255, 0, 0]);
    // Tutte le celle di una colonna hanno la stessa intensità
    for (let row = 0; row < 6; row++) {
      const key = gridKey(2, row);
      if (key < 0xaa) expect(scaleOf(mono, key)).toBe(68);
    }
  });

  it('Nuvola: passo 2 sulla palette in multicolore, fade192 con passo 7 in colore unico', () => {
    const multi = make(2, { multiColor: true, direction: 0 });
    multi.stepFrame();
    // p = (191 + 2 * colonna) mod 192: colonna 2 (Esc) → 3, colonna 3 (F1) → 5
    expect(tintOf(multi, 0)).toEqual(palette(3));
    expect(tintOf(multi, 1)).toEqual(palette(5));

    const mono = make(2, { multiColor: false, direction: 0 });
    mono.stepFrame();
    // p = (127 + 7 * colonna) mod 128: le colonne il cui valore di fade192 è 0 restano spente
    expect(lit(mono).length).toBeLessThan(132);
    expect(scaleOf(mono, 0)).toBe(129); // fade192[13] = 130
    expect(scaleOf(mono, 1)).toBe(190); // fade192[20] = 191
  });

  it('Spettro: tutta la tastiera cambia colore insieme', () => {
    const forward = make(4, { direction: 1 });
    forward.stepFrame();
    for (const key of [0, 50, 108, 169]) {
      expect(tintOf(forward, key)).toEqual(palette(1));
      expect(scaleOf(forward, key)).toBe(255);
    }
    forward.stepFrame();
    expect(tintOf(forward, 75)).toEqual(palette(2));

    const backward = make(4, { direction: 0 });
    backward.stepFrame();
    expect(tintOf(backward, 75)).toEqual(palette(191));
  });

  it("Respiro: da spenta a piena intensità e ritorno, con la curva breath128", () => {
    const a = make(5);
    a.stepFrame();
    expect(lit(a)).toHaveLength(0); // breath128[1] = 1 → (1 * 255) >> 8 = 0
    a.stepFrame();
    expect(scaleOf(a, 0)).toBe(1);
    run(a, 62); // fotogramma 64
    expect(scaleOf(a, 0)).toBe(254);
    expect(scaleOf(a, gridKey(9, 3))).toBe(254);
    expect(lit(a)).toHaveLength(132);
    run(a, 64); // fotogramma 128
    expect(lit(a)).toHaveLength(0);

    // In multicolore ogni colonna ha la sua tinta fissa
    const multi = make(5, { multiColor: true });
    run(multi, 63);
    expect(tintOf(multi, 0)).toEqual(palette(14));
    expect(tintOf(multi, gridKey(9, 2))).toEqual(palette(63));
  });

  it('Statico: colore unico fisso; in multicolore 12 anelli concentrici', () => {
    const mono = make(6, { color: GREEN });
    run(mono, 5);
    expect(lit(mono)).toHaveLength(MAX_LED);
    expect(tintOf(mono, 44)).toEqual([0, 255, 0]);
    expect(scaleOf(mono, 44)).toBe(255);

    const off = make(6, { brightness: 0 });
    off.stepFrame();
    expect(lit(off)).toHaveLength(0);

    const rings = make(6, { multiColor: true });
    const path = new Set(ANIMATION_TABLES.serpentine.full);
    rings.stepFrame();
    const first = Array.from(rings.led);
    const litKeys = lit(rings);
    expect(litKeys.length).toBeGreaterThan(60);
    for (const key of litKeys) {
      // 0x49d650: entrano solo i tasti del percorso serpentina Full-Size
      expect(path.has(key)).toBe(true);
      expect(scaleOf(rings, key)).toBe(255);
    }
    // Anello 0 = tasto 51 da solo; le tinte degli anelli sono a passi di 12 a partire da 150
    const ringTable = ANIMATION_TABLES.rings.full;
    expect(ringTable[0]).toBe(51);
    expect(tintOf(rings, 51)).toEqual(palette(138));
    for (const key of ringTable.slice(12, 18)) {
      if (path.has(key)) expect(tintOf(rings, key)).toEqual(palette(126));
    }
    rings.stepFrame();
    expect(Array.from(rings.led)).toEqual(first);
  });

  it('Reattivo: il tasto si accende alla pressione e sfuma al rilascio', () => {
    const a = make(7);
    run(a, 10);
    expect(lit(a)).toHaveLength(0);
    a.keyDown(50);
    a.stepFrame();
    expect(lit(a)).toEqual([50]);
    expect(scaleOf(a, 50)).toBe(254);
    expect(tintOf(a, 50)).toEqual([255, 0, 0]);
    a.keyUp(50);
    a.stepFrame();
    expect(scaleOf(a, 50)).toBe(249);
    run(a, 49);
    expect(scaleOf(a, 50)).toBe(4);
    a.stepFrame();
    expect(lit(a)).toHaveLength(0);
  });

  it('Increspature: quattro scie partono dal tasto premuto; senza pressione nulla si accende', () => {
    const idle = make(8);
    run(idle, 10);
    expect(lit(idle)).toHaveLength(0);

    const a = make(8);
    a.keyDown(50); // I, cella (9, 2)
    a.stepFrame();
    expect(freshCells(a)).toEqual(['9,2']);
    a.stepFrame();
    expect(freshCells(a)).toEqual(['8,2', '9,1', '9,3', '10,2']);
    a.stepFrame();
    expect(freshCells(a)).toEqual([
      '7,2', '8,1', '8,3', '9,0', '9,4', '10,1', '10,3', '11,2',
    ]);
  });

  it('Attraversamento: la riga luminosa si allarga a sinistra e a destra, per ogni famiglia', () => {
    for (const family of ['full', '75', '60'] as const) {
      const grid = ANIMATION_TABLES.grid[family];
      // Il seme usa la griglia Full-Size anche sui layout 75% e 60% (0x49ce10): il tasto I sta
      // nella cella (9, 2), che su Thock è I, sul 75% è O e sul 60% è L
      const a = make(9, {}, family);
      a.keyDown(50);
      a.stepFrame();
      expect(lit(a)).toEqual([grid[9 * 6 + 2]]);
      expect(freshCells(a, grid)).toEqual(['9,2']);
      a.stepFrame();
      expect(freshCells(a, grid)).toEqual(['8,2', '10,2']);
      expect(scaleOf(a, grid[9 * 6 + 2])).toBe(174);
      a.stepFrame();
      expect(freshCells(a, grid)).toEqual(['7,2', '11,2']);
    }
  });

  it('Stelle: sei tasti casuali per fotogramma, con il secondo rand() sempre consumato', () => {
    const rand = msvcRandSequence(12);
    expect(rand.slice(0, 6)).toEqual([41, 18467, 6334, 26500, 19169, 15724]);
    const { starsOrder, starsPerm } = ANIMATION_TABLES;
    // 0x49c810: per ognuna delle sei stelle un rand() sceglie il tasto e il successivo la tinta
    const expectedKeys = [0, 1, 2, 3, 4, 5].map((k) => starsOrder[starsPerm[rand[2 * k] % 111]]);
    const expectedTints = [0, 1, 2, 3, 4, 5].map((k) => rand[2 * k + 1] % 192);
    expect(expectedKeys).toEqual([106, 118, 45, 9, 114, 66]);
    expect(expectedTints).toEqual([35, 4, 172, 174, 80, 113]);

    const multi = make(10, { multiColor: true });
    multi.stepFrame();
    expect(lit(multi)).toEqual([...expectedKeys].sort((x, y) => x - y));
    expectedKeys.forEach((key, k) => {
      expect(scaleOf(multi, key)).toBe(FRESH);
      expect(tintOf(multi, key)).toEqual(palette(expectedTints[k]));
    });

    // In colore unico la sequenza dei tasti è la stessa: la tinta viene estratta comunque
    const mono = make(10, { multiColor: false });
    mono.stepFrame();
    expect(lit(mono)).toEqual([...expectedKeys].sort((x, y) => x - y));
    expect(tintOf(mono, expectedKeys[0])).toEqual([255, 0, 0]);
  });

  it('Fiori: mosaico di tinte che scorrono tutte insieme lungo la palette', () => {
    const a = make(11);
    a.stepFrame();
    expect(lit(a)).toHaveLength(MAX_LED);
    expect(scaleOf(a, 75)).toBe(255);
    // Gradiente iniziale con passo 33 (33, 66, 99, 132, 165, 6, ...), poi +1 a ogni fotogramma;
    // il gradiente ha periodo 64, quindi il tasto 169 ha la tinta del tasto 41 (42 + 1)
    expect(tintOf(a, 0)).toEqual(palette(34));
    expect(tintOf(a, 1)).toEqual(palette(67));
    expect(tintOf(a, 3)).toEqual(palette(133));
    expect(tintOf(a, 5)).toEqual(palette(7));
    expect(tintOf(a, 169)).toEqual(palette(43));
    a.stepFrame();
    expect(tintOf(a, 0)).toEqual(palette(35));
  });

  it("Rotolamento: bande orizzontali con passo 24; 'Alto → Basso' le sposta verso il basso", () => {
    const rowTints = (a: LightAnimator): Triple[] =>
      Array.from({ length: 6 }, (_, row) => tintOf(a, gridKey(2, row)));

    const downward = make(12, { direction: 0 });
    downward.stepFrame();
    const before = rowTints(downward);
    expect(before[0]).toEqual(palette(0));
    expect(before[1]).toEqual(palette(24));
    expect(before[5]).toEqual(palette(120));
    run(downward, 24);
    const after = rowTints(downward);
    for (let row = 1; row < 6; row++) {
      expect(after[row]).toEqual(before[row - 1]);
    }

    const upward = make(12, { direction: 1 });
    upward.stepFrame();
    expect(rowTints(upward)[0]).toEqual(palette(2));
  });

  it('Onda: dopo quattro fotogrammi spenti le ali si aprono dal basso e salgono fino alla riga dei tasti funzione', () => {
    const a = make(13);
    for (let f = 1; f <= 4; f++) {
      a.stepFrame();
      expect(lit(a)).toHaveLength(0);
    }
    a.stepFrame(); // 5
    expect(lit(a)).toEqual([129]);
    expect(scaleOf(a, 129)).toBe(FRESH);

    // Il vertice sale di una riga ogni due fotogrammi lungo la colonna 9 (M, K, I, 8, F6)
    for (let k = 0; k <= 5; k++) {
      if (k > 0) run(a, 2);
      expect(scaleOf(a, gridKey(9, 5 - k))).toBe(FRESH);
    }
    expect(gridKey(9, 0)).toBe(6); // F6

    // Le ali si allargano lungo il bordo inferiore e raggiungono i lati estremi
    run(a, 2); // 17
    expect(freshCells(a)).toContain('8,0'); // F5
    expect(freshCells(a)).toContain('10,0'); // F7
    expect(freshCells(a)).toContain('15,5'); // RCtrl

    // Il seme si rinnova da solo: la colonna centrale si riaccende in alto e l'onda non si spegne più
    run(a, 21); // 38
    a.stepFrame(); // 39
    expect(scaleOf(a, 6)).toBe(FRESH); // F6
    let darkFrames = 0;
    for (let f = 40; f <= 600; f++) {
      a.stepFrame();
      if (lit(a).length === 0) darkFrames++;
    }
    expect(darkFrames).toBe(0);
  });

  it("Scansione: onda diagonale dall'angolo superiore sinistro che attraversa la tastiera e rimbalza", () => {
    const a = make(16);
    a.stepFrame();
    expect(lit(a)).toHaveLength(0);
    a.stepFrame();
    expect(freshCells(a)).toEqual(['1,1', '2,0']); // backslash ed Esc
    run(a, 5); // 7
    expect(freshCells(a)).toEqual(['0,5', '2,5', '3,4', '4,3', '5,2', '6,1', '7,0']);
    run(a, 20); // 27
    expect(freshCells(a)).toEqual(['22,5']); // angolo inferiore destro

    let darkFrames = 0;
    let snapshot: number[] | null = null;
    for (let f = 28; f <= 300; f++) {
      a.stepFrame();
      if (lit(a).length === 0) darkFrames++;
      if (f === 160) snapshot = Array.from(a.led);
      if (f === 268) {
        // Ciclo completo di andata e ritorno: 108 fotogrammi
        expect(Array.from(a.led)).toEqual(snapshot);
      }
    }
    expect(darkFrames).toBe(0);
  });

  it('Cartoon: i tasti si accendono in sequenza secondo la tabella dei fotogrammi', () => {
    const a = make(14);
    a.stepFrame();
    expect(lit(a)).toEqual([0, 118]); // Esc ed Enter del tastierino
    expect(scaleOf(a, 0)).toBe(FRESH);
    a.stepFrame();
    expect(lit(a)).toEqual([0, 1, 117, 118]);
    expect(scaleOf(a, 1)).toBe(FRESH);
    expect(scaleOf(a, 0)).toBe(174);
  });

  it('Pioggia: le gocce lungo la spirale si ravvivano e poi svaniscono', () => {
    const a = make(15);
    const path = new Set(ANIMATION_TABLES.serpentine.full);
    a.stepFrame();
    for (const [key, expected] of [
      [1, 2],
      [3, 19],
      [4, 199],
      [5, 254],
      [7, 60],
      [8, 169],
    ] as const) {
      expect(scaleOf(a, key)).toBe(expected);
    }
    for (const key of lit(a)) expect(path.has(key)).toBe(true);
    a.stepFrame();
    for (const [key, expected] of [
      [1, 1],
      [3, 15],
      [4, 187],
      [5, 240],
    ] as const) {
      expect(scaleOf(a, key)).toBe(expected);
    }
  });

  it('Surmount: colore unico fisso, uno dei quattro della palette', () => {
    for (const [zzccMode, index] of [0xae, 0x19, 0x46, 0x5f].entries()) {
      const a = make(17, { zzccMode });
      a.stepFrame();
      expect(lit(a)).toHaveLength(MAX_LED);
      expect(tintOf(a, 75)).toEqual(palette(index));
      expect(scaleOf(a, 75)).toBe(255);
    }
    // Fuori range vale la prima variante
    const clamped = make(17, { zzccMode: 9 });
    clamped.stepFrame();
    expect(tintOf(clamped, 75)).toEqual(palette(0xae));
  });

  it("Velocità: 12 anelli concentrici; 'Dall'interno → Esterno' sposta le tinte verso l'esterno", () => {
    const firstOfRing = ANIMATION_TABLES.rings.full.filter((_, i) => i % 12 === 0);
    const ringTints = (a: LightAnimator): Triple[] =>
      firstOfRing.map((key) => (key === 0xaa ? [0, 0, 0] : tintOf(a, key)));

    const outward = make(18, { direction: 0 });
    outward.stepFrame();
    const before = ringTints(outward);
    expect(before[0]).toEqual(palette(6));
    expect(before[1]).toEqual(palette(13));
    run(outward, 7);
    const after = ringTints(outward);
    for (let ring = 1; ring < 12; ring++) {
      if (firstOfRing[ring] !== 0xaa && firstOfRing[ring - 1] !== 0xaa) {
        expect(after[ring]).toEqual(before[ring - 1]);
      }
    }

    const inward = make(18, { direction: 1 });
    inward.stepFrame();
    expect(ringTints(inward)[0]).toEqual(palette(8));
  });

  it('Personalizzato: colori per-tasto scalati con la luminosità, senza azzerare i colori', () => {
    const a = make(20);
    a.setCustomColors({ 44: { r: 255, g: 0, b: 0 }, 50: { r: 0, g: 255, b: 0 } });
    a.stepFrame();
    expect(tintOf(a, 44)).toEqual([255, 0, 0]);
    expect(tintOf(a, 50)).toEqual([0, 255, 0]);
    expect(scaleOf(a, 44)).toBe(255);
    expect(scaleOf(a, 51)).toBe(255); // 0x49d4d0: la scala si applica a tutti i LED
    expect(a.led[51 * 4]).toBe(0);

    // Cambiare solo la luminosità non perde i colori
    a.setParams({ brightness: 2 });
    a.stepFrame();
    expect(tintOf(a, 44)).toEqual([255, 0, 0]);
    expect(scaleOf(a, 44)).toBe(80);

    // Un gruppo senza colori: 0x49d4d0 applica comunque la scala a tutti i LED, ma con RGB a 0
    a.setCustomColors({});
    a.stepFrame();
    for (let key = 0; key < MAX_LED; key++) expect(tintOf(a, key)).toEqual([0, 0, 0]);
  });

  it("Ogni fotogramma riparte spento e i tasti non toccati dalla modalità restano spenti", () => {
    // Si passa da una modalità che accende tutto a una che ne accende solo una parte
    const a = make(6);
    run(a, 3);
    expect(lit(a)).toHaveLength(MAX_LED);
    a.setParams({ mode: 3, multiColor: true, direction: 1 });
    a.stepFrame();
    expect(lit(a)).toHaveLength(107);

    // Con luminosità 0 tutte le modalità restano spente
    for (let mode = 1; mode <= 18; mode++) {
      const off = make(mode, { brightness: 0, multiColor: true });
      run(off, 6);
      expect(lit(off)).toHaveLength(0);
    }
  });

  it("advance esegue i fotogrammi scaduti con il ritmo del thread originale", () => {
    const slow = make(1, { speed: 0 }); // 10 tick = 156,25 ms
    expect(slow.advance(0)).toBe(1);
    expect(slow.advance(1000)).toBe(6);
    expect(slow.framesComputed).toBe(7);

    const fast = make(1, { speed: 4 }); // 1 tick = 15,625 ms
    expect(fast.advance(0)).toBe(1);
    expect(fast.advance(100)).toBe(6);

    // Scansione ha ritmo fisso quale che sia la velocità: 3 tick = 46,875 ms
    const scan = make(16, { speed: 0 });
    expect(scan.advance(0)).toBe(1);
    expect(scan.advance(100)).toBe(2);
  });

  it('Usa le tabelle della famiglia di layout del modello', () => {
    const a = make(13, {}, '75');
    run(a, 5);
    // Sulla griglia 75% la cella (9, 5) è AltGr (109), non il tasto virtuale 129
    expect(lit(a)).toEqual([109]);

    const b = make(1, { multiColor: true, direction: 1 }, '60');
    b.stepFrame();
    for (let col = 0; col < 23; col++) {
      const key = ANIMATION_TABLES.grid['60'][col * 6];
      if (key !== 0xaa) expect(tintOf(b, key)).toEqual(palette(mod(2 + 7 * col, 192)));
    }
  });
});
