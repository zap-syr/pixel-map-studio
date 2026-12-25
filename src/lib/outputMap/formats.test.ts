import { describe, expect, it } from 'vitest';
import { getCanvasLimitError } from '../calc';
import {
  addOutputs,
  clampOutputSide,
  clampRefreshHz,
  createOutputMap,
  getOutputFormat,
  MAX_OUTPUT_SIDE,
  MAX_OUTPUTS,
  MIN_OUTPUT_SIDE,
  OUTPUT_FORMATS,
} from './formats';
import { counter, mapOf, output } from './testFixtures';

const uhdRequest = { count: 2, width: 3840, height: 2160, refreshHz: 60 };

describe('output formats', () => {
  it('has the presets of board 2 and calls the rest custom', () => {
    expect(OUTPUT_FORMATS.map((f) => `${f.label} ${f.width} x ${f.height}`)).toEqual([
      'Full HD 1920 x 1080',
      'WUXGA 1920 x 1200',
      'UHD 3840 x 2160',
      'DCI 4K 4096 x 2160',
    ]);
    expect(getOutputFormat({ width: 4096, height: 2160 })).toBe('dci4k');
    expect(getOutputFormat({ width: 2560, height: 1600 })).toBe('custom');
  });

  it('keeps custom sizes within what a browser canvas can draw', () => {
    expect(clampOutputSide(0)).toBe(MIN_OUTPUT_SIDE);
    expect(clampOutputSide(1e9)).toBe(MAX_OUTPUT_SIDE);
    expect(clampOutputSide(Number.NaN)).toBe(MIN_OUTPUT_SIDE);
    expect(clampOutputSide(1920.4)).toBe(1920);
    expect(getCanvasLimitError(MAX_OUTPUT_SIDE, MAX_OUTPUT_SIDE)).toBeNull();
    expect(clampRefreshHz(59.94)).toBe(59.94);
    expect(clampRefreshHz(0)).toBe(1);
  });
});

describe('addOutputs', () => {
  it('adds several outputs at once, numbered from 1', () => {
    const map = addOutputs(createOutputMap([], counter()), uhdRequest, counter('o'));
    expect(map.name).toBe('Map 1');
    expect(map.outputs.map((o) => [o.id, o.name, o.width, o.height, o.refreshHz])).toEqual([
      ['o-1', 'OUT 1', 3840, 2160, 60],
      ['o-2', 'OUT 2', 3840, 2160, 60],
    ]);
    expect(createOutputMap(['Map 1']).name).toBe('Map 2');
  });

  it('takes the first free numbers', () => {
    const map = addOutputs(mapOf(output(2, 1920, 1080)), { ...uhdRequest, count: 2 }, counter());
    expect(map.outputs.map((o) => o.name)).toEqual(['OUT 2', 'OUT 1', 'OUT 3']);
  });

  it('stops at the limit and ignores an empty request', () => {
    const full = addOutputs(mapOf(), { ...uhdRequest, count: 1000 }, counter());
    expect(full.outputs).toHaveLength(MAX_OUTPUTS);
    expect(addOutputs(full, uhdRequest)).toBe(full);
    const empty = mapOf();
    expect(addOutputs(empty, { ...uhdRequest, count: 0 })).toBe(empty);
    expect(addOutputs(empty, { ...uhdRequest, count: Number.NaN })).toBe(empty);
  });

  it('survives a JSON round trip', () => {
    const map = addOutputs(mapOf(), uhdRequest, counter());
    expect(JSON.parse(JSON.stringify(map))).toEqual(map);
  });
});
