/** The project of the mockup boards and helpers to build output maps; for tests only. */
import type { MediaOutput, OutputMap, OutputSlice } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { createDefaultPattern } from '../defaults';
import type { IdFactory } from '../fileFields';

export function screen(
  id: string,
  cols: number,
  rows: number,
  panel = 192,
  overrides: Partial<PatternConfig> = {},
): PatternConfig {
  return createDefaultPattern({ id, screenName: id, cols, rows, panelResX: panel, panelResY: panel, ...overrides });
}

/** 7680 x 1920, 3456 x 1152 and two 800 x 1000 screens. */
export const MAIN = screen('MAIN', 40, 10);
export const CENTER = screen('CENTER', 18, 6);
export const IMAG_L = screen('IMAG L', 4, 5, 200);
export const IMAG_R = screen('IMAG R', 4, 5, 200);
export const SCREENS = [MAIN, CENTER, IMAG_L, IMAG_R];

export function counter(prefix = 'id'): IdFactory {
  let n = 0;
  return () => `${prefix}-${++n}`;
}

export function slice(id: string, pattern: PatternConfig, overrides: Partial<OutputSlice> = {}): OutputSlice {
  return {
    id,
    patternId: pattern.id,
    col: 1,
    row: 1,
    cols: pattern.cols,
    rows: pattern.rows,
    x: 0,
    y: 0,
    rotation: 0,
    grid: { cols: pattern.cols, rows: pattern.rows },
    ...overrides,
  };
}

export function output(n: number, width: number, height: number, slices: OutputSlice[] = []): MediaOutput {
  return { id: `out-${n}`, name: `OUT ${n}`, width, height, refreshHz: 60, slices };
}

export const uhd = (n: number, slices?: OutputSlice[]) => output(n, 3840, 2160, slices);
export const fhd = (n: number, slices?: OutputSlice[]) => output(n, 1920, 1080, slices);

export function mapOf(...outputs: MediaOutput[]): OutputMap {
  return { id: 'map', name: 'Map 1', outputs };
}

/** Board 1: MAIN halved over two UHD outputs, the IMAG screens on a Full HD one. */
export function overviewMap(): OutputMap {
  return mapOf(
    uhd(1, [slice('a', MAIN, { cols: 20 })]),
    uhd(2, [slice('b', MAIN, { col: 21, cols: 20 })]),
    fhd(3, [slice('l', IMAG_L), slice('r', IMAG_R, { x: 1120 })]),
  );
}

/** Board 5: every kind of check at once. */
export function warningsMap(): OutputMap {
  return mapOf(
    uhd(1, [slice('a', MAIN, { cols: 20 })]),
    uhd(2, [slice('b', MAIN, { col: 20, cols: 19, x: 384 })]),
    // IMAG R was placed when it had 6 rows
    fhd(3, [slice('l', IMAG_L), slice('r', IMAG_R, { x: 600, rows: 6, grid: { cols: 4, rows: 6 } })]),
  );
}

/** Board 3 and 6: IMAG R turned by 90 degrees next to IMAG L. */
export function rotatedMap(): OutputMap {
  return mapOf(fhd(3, [slice('l', IMAG_L), slice('r', IMAG_R, { x: 800, rotation: 90 })]));
}
