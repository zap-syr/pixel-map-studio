import { describe, expect, it } from 'vitest';
import { AREA } from '../../services/pdfPages/sheet';
import { panelKey } from '../panels';
import { cablingFileNames, getCablingExportPlan, getCablingPngText } from './exportCabling';
import { getBlockRuns, getStageLayout, isInWindow } from './layout';
import {
  DRAWING_WIDTH, getCablingEntries, getPrintScene, getPrintSections, INLINE_HEIGHT, isReadable, splitWindow,
} from './print';
import { getScreenCablingState } from './screenState';
import { CENTER, IMAG_L, makeScreen, MX40, PROJECT, routed } from './testScreens';
import { formatNamesCut, formatSpan, PRINT_NOTICE } from './text';
import type { StageChain } from './view';

const HUGE = makeScreen('HUGE', 100, 60);

const allKeys = (cols: number, rows: number) =>
  Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => panelKey(r + 1, c + 1))).flat();

const chain = (panels: StageChain['panels'], unit?: number): StageChain => ({
  label: unit ? `P1-${unit}` : 'P1',
  endLabel: null,
  panels,
  color: 0,
  loose: !unit,
  endMark: false,
  level: 'ok',
  unit,
});

const wired = (screen: typeof HUGE, chains: StageChain[], unconnected: StageChain['panels'] = []) =>
  ({ screen, chains, unconnected });

describe('how large screens go on paper', () => {
  it('draws to the width of a page', () => {
    expect(DRAWING_WIDTH).toBe(AREA.w);
  });

  it('keeps a small screen on the page of its list', () => {
    const layout = getStageLayout(CENTER, true);
    expect(getPrintSections(layout, wired(CENTER, [chain(allKeys(18, 6))]), 1, 'metric')).toMatchObject([
      { unit: null, inline: true, windows: [{ fromCol: 1, toCol: 18, fromRow: 1, toRow: 6 }] },
    ]);
  });

  it('splits a screen that cannot be read on one page into parts that can', () => {
    const layout = getStageLayout(HUGE, true);
    const whole = { fromCol: 1, toCol: 100, fromRow: 1, toRow: 60 };
    expect(isReadable(whole, layout.cellHeight, INLINE_HEIGHT)).toBe(false);
    const parts = splitWindow(whole, layout.cellHeight);
    expect(parts.length).toBeGreaterThan(1);
    // Every panel is on exactly one part
    for (const key of allKeys(100, 60)) expect(parts.filter((p) => isInWindow(layout, p, key))).toHaveLength(1);
    const [section] = getPrintSections(layout, wired(HUGE, [chain(allKeys(100, 60))]), 1, 'metric');
    expect(section).toMatchObject({ inline: false, windows: parts });
  });

  it('has no page for a part that holds nothing', () => {
    const layout = getStageLayout(HUGE, false);
    const ends = [chain([panelKey(1, 1), panelKey(60, 100)])];
    const [section] = getPrintSections(layout, wired(HUGE, ends), 1, 'metric');
    expect(section!.windows).toHaveLength(2);
  });

  it('gives every unit its own section and grays the others', () => {
    const layout = getStageLayout(CENTER, true);
    const chains = [1, 2, undefined].map((unit, i) => chain([panelKey(1, i + 1)], unit));
    const sections = getPrintSections(layout, wired(CENTER, chains), 2, 'metric');
    expect(sections.map((s) => [s.unit, s.chains])).toEqual([[1, [0]], [2, [1]], [0, [2]]]);
    const scene = getPrintScene(
      { screen: CENTER, chains, unconnected: [] }, layout, sections[0]!, sections[0]!.windows[0]!, 'metric',
    );
    expect(scene.chains.map((c) => c.label)).toEqual(['P1-1']);
    expect(scene.elsewhere!.map((e) => e.label)).toEqual(['Unit B', 'No port']);
  });

  it('gives panels that nothing feeds to the section without a port, not to the units', () => {
    const layout = getStageLayout(HUGE, false);
    const chains = [chain([panelKey(1, 1)], 1), chain([panelKey(1, 2)], 2)];
    const sections = getPrintSections(layout, wired(HUGE, chains, [panelKey(60, 100)]), 2, 'metric');
    expect(sections.map((s) => [s.unit, s.chains.length])).toEqual([[1, 1], [2, 1], [0, 0]]);
    // A part far from its own chains would be a page about nothing of the unit
    for (const [i, section] of sections.slice(0, 2).entries()) {
      for (const part of section.windows) expect(isInWindow(layout, part, panelKey(1, i + 1))).toBe(true);
    }
    const last = sections[2]!;
    expect(last.windows.some((part) => isInWindow(layout, part, panelKey(60, 100)))).toBe(true);
  });

  it('puts one name on each block of another unit', () => {
    const layout = getStageLayout(CENTER, false);
    const block = (cols: number[]) => cols.flatMap((col) => [panelKey(1, col), panelKey(2, col)]);
    expect(getBlockRuns(layout, block([1, 2, 7, 8, 9]))).toEqual([
      { row: 1, from: 1, to: 2 },
      { row: 1, from: 7, to: 9 },
    ]);
  });
});

describe('how the pages word it', () => {
  it('names the first chains of a long list and counts the others', () => {
    expect(formatNamesCut(['C1', 'C3', 'C5', 'C7', 'C9'], 3)).toBe('C1, C3, C5 and 2 more');
  });

  it('says one column or row in the singular', () => {
    expect(formatSpan('column', 12, 12, 40)).toBe('column 12 of 40');
    expect(formatSpan('row', 1, 9, 18)).toBe('rows 1 to 9 of 18');
  });
});

describe('what can be exported', () => {
  const cabling = routed([CENTER, IMAG_L], MX40);

  it('offers a row for every screen and mode with chains', () => {
    expect(getCablingEntries(PROJECT, cabling).map((e) => [e.id, e.label, e.meta])).toEqual([
      ['CENTER|data', 'CENTER - data', '9 ports'],
      // The controller of ten port pairs is full: the second chain of this screen is left without one
      ['IMAG L|data', 'IMAG L - data', '1 port, 1 without a port'],
    ]);
  });

  it('takes the checked screens that have chains, else the one on show', () => {
    const plan = getCablingExportPlan(PROJECT, cabling, 'data', [], 'CENTER');
    expect([plan.targets, plan.label, plan.reason]).toEqual([[CENTER], 'Export CENTER data', undefined]);
    const checked = getCablingExportPlan(PROJECT, cabling, 'data', ['MAIN', 'CENTER', 'IMAG L'], 'CENTER');
    expect([checked.targets, checked.label]).toEqual([[CENTER, IMAG_L], 'Export 2 screens data']);
    const none = getCablingExportPlan(PROJECT, cabling, 'power', [], 'CENTER');
    expect([none.targets, none.reason]).toEqual([[], 'This screen has no power routing yet']);
  });

  it('names a file after the screen, the mode and the side', () => {
    const twin = { ...CENTER, id: 'twin' };
    expect(cablingFileNames([CENTER, twin, IMAG_L], 'power', 'rear')).toEqual([
      'Cabling-CENTER-power-rear.png', 'Cabling-CENTER-power-rear-2.png', 'Cabling-IMAG_L-power-rear.png',
    ]);
  });

  it('says on the picture from which side it is seen', () => {
    const state = getScreenCablingState(PROJECT, cabling, CENTER, 'data');
    const front = getCablingPngText(state, 'data', 'front', 'metric');
    expect([front.title, front.view]).toEqual(['CENTER - Data cabling', 'FRONT VIEW']);
    expect(front.lines[0]!.text).toContain('row 1, column 1 is at the top left');
    expect(getCablingPngText(state, 'data', 'rear', 'metric').lines[0]!.text).toContain('at the top right');
    expect(front.lines.map((l) => l.text)).not.toContain(PRINT_NOTICE);
    const power = getScreenCablingState(PROJECT, cabling, CENTER, 'power');
    expect(getCablingPngText(power, 'power', 'front', 'metric').lines.map((l) => l.text)).toContain(PRINT_NOTICE);
  });
});
