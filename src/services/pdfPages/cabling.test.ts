import { describe, expect, it } from 'vitest';
import { getCablingEntries } from '../../lib/cabling/print';
import { getScreenCablingState } from '../../lib/cabling/screenState';
import {
  CENTER, CENTER_HOLES, IMAG_L, MAIN, makeScreen, MX40, PROJECT, routed, RUBY,
} from '../../lib/cabling/testScreens';
import {
  createControllerSetup, createDataRouting, createPowerRouting, createSupplySetup,
} from '../../lib/cabling/defaults';
import { formatInt, PRINT_NOTICE } from '../../lib/cabling/text';
import { formatKilowatts, formatLoadCell } from '../../lib/cabling/view';
import type { RenderedImage } from '../../lib/renderImages';
import { getScreenMetrics } from '../../lib/screenLabels';
import type { Units } from '../../lib/units';
import type { CablingMode, CablingSetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import type { PdfExportOptions } from '../../types/pdf';
import { createDefaultPdfMetadata, planPdfPages, validatePdfOptions } from '../pdfLayout';
import { cablingSheets, planCablingPage } from './cabling';
import { AREA, COLORS, type PageItem, type Sheet } from './sheet';

/** The routed screens with power circuits too. */
function powered(setup: CablingSetup): CablingSetup {
  const screens = Object.entries(setup.screens).map(([id, own]) => [id, { ...own, power: createPowerRouting() }]);
  return { ...setup, screens: Object.fromEntries(screens) };
}

const measure = (text: string, size: number) => text.length * size * 0.5;
/** About the size of a drawing of a small screen that shares its page with the list. */
const image: RenderedImage = { dataUrl: 'data:x', width: 640, height: 260 };

function sheetsOf(
  screen: PatternConfig,
  cabling: CablingSetup,
  mode: CablingMode,
  screens = [screen],
  units: Units = 'metric',
) {
  const plan = planCablingPage(screens, cabling, screen, mode, units);
  const images = new Map(plan.sections.flatMap((s) => s.drawings.map((d) => [d.id, image] as const)));
  return { plan, sheets: cablingSheets(measure, plan, images) };
}

const textsOf = (sheet: Sheet | undefined) =>
  (sheet?.items ?? []).flatMap((i) => (i.kind === 'text' ? [i.text] : []));
const allTexts = (sheets: readonly Sheet[]) => sheets.flatMap(textsOf);
/** All words of the pages as one string, so that wrapped notes can be searched. */
const words = (sheets: readonly Sheet[]) => allTexts(sheets).join(' ');

/** Rows of the two tables of a page set: the cells at one height in one of the two columns. */
function tableRows(sheets: readonly Sheet[]): string[][] {
  return sheets.flatMap((sheet) => {
    const rows = new Map<string, string[]>();
    for (const item of sheet.items) {
      if (item.kind !== 'text') continue;
      const column = item.x < AREA.x + AREA.w / 2 ? 0 : 1;
      const key = `${column}|${item.y}`;
      rows.set(key, [...(rows.get(key) ?? []), item.text]);
    }
    return [...rows.values()].filter((cells) => cells.length === 7);
  });
}

const inside = (items: readonly PageItem[]) =>
  items.every((i) => {
    const bottom = i.kind === 'text' ? i.y : i.kind === 'line' ? Math.max(i.y1, i.y2) : i.box.y + i.box.h;
    return bottom <= AREA.y + AREA.h + 0.5;
  });

describe('data cabling pages', () => {
  const cabling = routed([CENTER], MX40);
  const { plan, sheets } = sheetsOf(CENTER, cabling, 'data');
  const state = getScreenCablingState([CENTER], cabling, CENTER, 'data');

  it('lists every chain with the figures of the screen', () => {
    const rows = tableRows(sheets).filter((r) => r[0] !== 'Port');
    expect(rows).toEqual(state.chains.map((chain, i) => {
      const { panels, load } = state.dataResult.chains[i]!;
      return [
        chain.label, chain.endLabel!, `${panels.length}`, formatInt(load!.px), `${load!.percent}%`,
        panels[0]!, panels.at(-1)!,
      ];
    }));
  });

  it('shows the figures of the sidebar and says that it is seen from behind', () => {
    const [resolution, size] = getScreenMetrics(CENTER, 'metric');
    for (const text of ['CENTER - Data cabling', 'REAR VIEW', resolution!, size!, '18 x 6', '9 main, 9 backup']) {
      expect(allTexts(sheets)).toContain(text);
    }
    expect(words(sheets)).toContain('Seen from behind the screen');
    expect(words(sheets)).toContain('to the backup port (outlined label)');
    expect(words(sheets)).not.toContain(PRINT_NOTICE);
  });

  it('is one framed page with the drawing above the list', () => {
    expect(plan.sections.map((s) => [s.section.unit, s.section.inline, s.drawings.length])).toEqual([[null, true, 1]]);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toMatchObject({ title: 'Data cabling', framed: true });
    expect(sheets[0]!.items.filter((i) => i.kind === 'image')).toHaveLength(1);
    expect(inside(sheets[0]!.items)).toBe(true);
  });

  it('counts the jumpers over removed panels and says how long', () => {
    const holes = sheetsOf(CENTER_HOLES, routed([CENTER_HOLES], MX40), 'data');
    // The count before the length, so that it cannot read as a size
    expect(words(holes.sheets)).toMatch(/removed panels \(\d+ x [\d.]+ m/);
    const feet = sheetsOf(CENTER_HOLES, routed([CENTER_HOLES], MX40), 'data', undefined, 'imperial');
    expect(words(feet.sheets)).toMatch(/removed panels \(\d+ x \d+'/);
    expect(words(sheets)).not.toContain('removed panels (');
  });

  it('marks an overload and prints it anyway', () => {
    // 1G ports carry far less than a whole row of 40 panels of 192 x 192 px
    const chain = { panels: Array.from({ length: 40 }, (_, i) => `1,${i + 1}` as const), port: null };
    const manual = routed([MAIN], MX40, undefined, createDataRouting({ edited: true, chains: [chain] }));
    const result = sheetsOf(MAIN, manual, 'data');
    const load = result.plan.state.dataResult.chains[0]!.load!;
    expect(load.level).toBe('over');
    expect(allTexts(result.sheets)).toContain(`${load.percent}% OVER`);
    expect(words(result.sheets)).toContain('Error:');
  });

  it('prints one section per processor unit, each with its own list', () => {
    const big = makeScreen('WALL', 40, 20);
    const setup = routed([big], createControllerSetup({ family: 'novastar-mx', backup: true, units: 8 }));
    const result = sheetsOf(big, setup, 'data');
    const units = result.plan.state.data.result.units.length;
    expect(units).toBeGreaterThan(1);
    expect(result.plan.sections.map((s) => s.section.unit)).toEqual(
      Array.from({ length: units }, (_, i) => i + 1),
    );
    expect(allTexts(result.sheets)).toContain('WALL - Data cabling, unit A');
    expect(allTexts(result.sheets)).toContain('Columns on this unit');
    const listed = tableRows(result.sheets).filter((r) => r[0] !== 'Port');
    expect(listed).toHaveLength(result.plan.state.chains.length);
    for (const sheet of result.sheets) expect(inside(sheet.items)).toBe(true);
  });

  /** The words of each section, in the order of the pages. */
  const sectionWords = (sheets: readonly Sheet[]) => {
    const sections = new Map<string, string>();
    for (const sheet of sheets) {
      const title = textsOf(sheet).find((t) => / - Data cabling/.test(t))!;
      sections.set(title, `${sections.get(title) ?? ''} ${words([sheet])}`);
    }
    return [...sections.values()];
  };

  it('says on the sheets of a later unit that a message of the whole screen stands with the first one', () => {
    const big = makeScreen('WALL', 40, 20);
    const setup = routed([big], createControllerSetup({ family: 'novastar-mx', units: 8 }));
    const own = setup.screens[big.id]!;
    setup.screens[big.id] = { ...own, data: { ...own.data!, startUnit: 9 } };
    const [first, second] = sectionWords(sheetsOf(big, setup, 'data').sheets);
    const hint = '1 more message for the whole screen, see the first page of this screen.';
    expect(first).toContain('is not in the project');
    expect(first).not.toContain(hint);
    expect(second).toContain(hint);
    expect(second).not.toContain('is not in the project');
    expect(second).not.toContain('1 ERROR');
  });

  it('says on the first sheets what is not connected and why, and lists it with the chains without a port', () => {
    // 50 columns by hand on two units of 20 ports
    const wide = makeScreen('WALL', 50, 4);
    const chains = Array.from({ length: 50 }, (_, col) => ({
      panels: Array.from({ length: 4 }, (_, row) => `${row + 1},${col + 1}` as const),
      port: null,
    }));
    const setup = routed(
      [wide], createControllerSetup({ family: 'novastar-mx', units: 2 }), undefined,
      createDataRouting({ edited: true, chains }),
    );
    const [first, second, loose, ...more] = sectionWords(sheetsOf(wide, setup, 'data').sheets);
    expect(more).toEqual([]);
    expect(first).toContain('40 panels are not connected, see the no port pages.');
    expect(first).not.toContain('row,column');
    expect(first).toContain('1 ERROR');
    expect(second).toContain(
      '1 more message for the whole screen and 40 panels not connected, see the first page of this screen.',
    );
    expect(second).not.toContain('1 ERROR');
    expect(loose).toContain('WALL - Data cabling, no port');
    expect(loose).toContain('Not connected:');
    expect(loose).toContain('1 ERROR');
  });

  it('carries a long list on to further pages under a caption', () => {
    const tall = makeScreen('A SCREEN WITH A VERY LONG NAME THAT DOES NOT FIT THE TITLE OF A PAGE', 100, 60);
    const setup = routed([tall], createControllerSetup({ family: 'novastar-mx' }));
    const result = sheetsOf(tall, setup, 'data');
    const listed = tableRows(result.sheets).filter((r) => r[0] !== 'Port');
    expect(listed).toHaveLength(result.plan.state.chains.length);
    expect(allTexts(result.sheets).some((t) => t.endsWith(' - ports (continued)'))).toBe(true);
    for (const sheet of result.sheets) expect(inside(sheet.items)).toBe(true);
  });
});

describe('power cabling pages', () => {
  const cabling = powered(routed(PROJECT, MX40));
  const { plan, sheets } = sheetsOf(MAIN, cabling, 'power', PROJECT);
  const state = getScreenCablingState(PROJECT, cabling, MAIN, 'power');

  it('lists every circuit with the figures of the screen', () => {
    const rows = tableRows(sheets).filter((r) => r[0] !== 'Circuit');
    expect(rows.map((r) => [r[0], r[2], r[3], r[4], r[5], r[6]])).toEqual(
      state.powerResult.chains.map(({ circuit, panels, load }) => [
        `C${circuit}`, `${panels.length}`, formatInt(load!.watts), formatInt(load!.avgWatts!), load!.amps.toFixed(1),
        formatLoadCell(load),
      ]),
    );
  });

  it('shows the totals of the sidebar', () => {
    const totals = state.powerResult.totals!;
    expect(allTexts(sheets)).toContain(formatKilowatts(totals.maxW));
    expect(allTexts(sheets)).toContain(formatKilowatts(totals.avgW!));
    expect(allTexts(sheets)).toContain(`${formatInt(totals.btuPerHour)} BTU/h`);
    expect(allTexts(sheets)).toContain(`${formatInt(totals.weightKg!)} kg`);
  });

  it('prints pounds and feet for this computer set so, and no kg or meters', () => {
    const power = words(sheetsOf(MAIN, cabling, 'power', PROJECT, 'imperial').sheets);
    expect(power).toContain(`${formatInt(state.powerResult.totals!.weightKg! / 0.45359237)} lb`);
    expect(power).toContain('17.9 lb');
    const data = words(sheetsOf(CENTER_HOLES, routed([CENTER_HOLES], MX40), 'data', [CENTER_HOLES], 'imperial').sheets);
    expect(data).toContain('4\' 11"');
    for (const text of [power, data]) expect(text).not.toMatch(/\d (kg|m)\b/);
  });

  it('says that values of their own name no manufacturer source', () => {
    const note = 'No manufacturer source is named for the panel figures.';
    expect(words(sheets)).not.toContain(note);
    const own = Object.fromEntries(
      Object.entries(cabling.screens).map(([id, s]) => [id, { ...s, panelPower: { ...s.panelPower, preset: '', source: '' } }]),
    );
    const printed = words(sheetsOf(MAIN, { ...cabling, screens: own }, 'power', PROJECT).sheets);
    expect(printed).toContain('Not confirmed:');
    expect(printed.replace(/\s+/g, ' ')).toContain(note);
  });

  it('boxes the planning notice on every page and states what the figures assume', () => {
    expect(plan.sections).toHaveLength(1);
    const notice = PRINT_NOTICE.slice(0, 40);
    for (const sheet of sheets) expect(words([sheet])).toContain(notice);
    expect(words(sheets)).toContain('Supply:');
    expect(words(sheets)).toContain('210 W max');
  });

  it('names the screens that the project sum misses', () => {
    const partly: CablingSetup = {
      ...cabling,
      supply: createSupplySetup({ phases: 3 }),
      screens: {
        MAIN: cabling.screens.MAIN!,
        CENTER: { ...cabling.screens.CENTER!, panelPower: { ...RUBY, maxW: null } },
      },
    };
    const result = sheetsOf(MAIN, partly, 'power', PROJECT);
    expect(words(result.sheets)).toContain('Not all panels of CENTER, IMAG L and IMAG R are counted.');
  });
});

describe('what a sheet must say', () => {
  const textItems = (sheet: Sheet) => sheet.items.flatMap((i) => (i.kind === 'text' ? [i] : []));
  // A column by hand, so much over a port of a small controller, and the other panels left out
  const small = createControllerSetup({ family: 'novastar-mx', portPx: 100_000 });
  const overloaded = () => {
    const chain = { panels: Array.from({ length: 6 }, (_, i) => `${i + 1},1` as const), port: { unit: 1, port: 1 } };
    const setup = routed([CENTER], small, undefined, createDataRouting({ edited: true, chains: [chain] }));
    return sheetsOf(CENTER, setup, 'data');
  };

  it('puts errors and what is not connected on the first page, above the list, in bold', () => {
    const { sheets } = overloaded();
    const first = textItems(sheets[0]!);
    const head = first.find((t) => t.text === 'Port')!;
    for (const lead of ['Error:', 'Not connected:']) {
      const note = first.find((t) => t.text === lead)!;
      expect(note.y).toBeLessThan(head.y);
      expect(first.filter((t) => t.y === note.y).every((t) => t.bold && t.color === COLORS.text)).toBe(true);
    }
  });

  it('counts in its mark the lines it prints', () => {
    const { sheets } = overloaded();
    const count = (lead: string) => allTexts(sheets).filter((t) => t === lead).length;
    const mark = textsOf(sheets[0]).find((t) => /ERROR|WARNING/.test(t))!;
    expect(mark).toContain(`${count('Error:')} ERROR`);
    if (count('Warning:') > 0) expect(mark).toContain(`${count('Warning:')} WARNING`);
    else expect(mark).not.toContain('WARNING');
  });

  it('heads the columns of the panel numbers and explains only the marks that are drawn', () => {
    const { sheets } = sheetsOf(CENTER, routed([CENTER], MX40), 'data');
    expect(allTexts(sheets)).toEqual(expect.arrayContaining(['First (row,col)', 'Last (row,col)']));
    for (const absent of ['removed panels', 'not connected', 'another page', 'without a port', 'OVER']) {
      expect(words(sheets)).not.toContain(absent);
    }
    expect(words(overloaded().sheets)).toContain('OVER: above the limit.');
  });

  it('keeps a plan of nine circuits on one sheet', () => {
    const { sheets, plan } = sheetsOf(CENTER, powered(routed([CENTER], MX40)), 'power');
    expect(plan.state.chains).toHaveLength(9);
    expect(sheets).toHaveLength(1);
    expect(allTexts(sheets).filter((t) => t === 'Not confirmed:').length).toBeLessThanOrEqual(1);
  });

  it('names the currents by their lines, between two lines too', () => {
    const setup = { ...powered(routed([CENTER], MX40)), supply: createSupplySetup({ voltage: 208 }) };
    const { sheets } = sheetsOf(CENTER, setup, 'power');
    expect(allTexts(sheets)).toContain('Load per phase, L1 / L2 / L3');
    expect(allTexts(sheets)).toContain('L1-L2');
    expect(words(sheets)).toMatch(/L1 [\d.]+ A, L2 [\d.]+ A, L3 [\d.]+ A/);
  });

  it('keeps the end of a long name, which may be all that tells two screens apart', () => {
    const title = (side: string) => {
      const screen = makeScreen(`The back wall behind the band and the risers, far end of the hall, ${side} side`, 8, 4);
      return textsOf(sheetsOf(screen, routed([screen], MX40), 'data').sheets[0])[0];
    };
    expect(title('left')).toContain('left side - Data cabling');
    expect(title('right')).toContain('right side - Data cabling');
  });

  it('says on every page whose it is and from where it is seen', () => {
    const tall = makeScreen('WALL', 100, 60);
    const { sheets } = sheetsOf(tall, routed([tall], createControllerSetup({ family: 'novastar-mx' })), 'data');
    expect(sheets.length).toBeGreaterThan(2);
    for (const sheet of sheets) {
      expect(textsOf(sheet)).toContain('REAR VIEW');
      expect(textsOf(sheet).some((t) => t.startsWith('WALL - Data cabling'))).toBe(true);
    }
  });
});

describe('cabling plans in the document', () => {
  const cabling = powered(routed([CENTER, IMAG_L], MX40));
  const screens = [CENTER, IMAG_L];
  const options: PdfExportOptions = {
    layoutMode: 'single_per_page',
    selectedScreenIds: [],
    selectedCanvasIds: [],
    selectedCablingIds: getCablingEntries(screens, cabling).map((e) => e.id),
    selectedOutputMapIds: [],
    selectedSurfaceIds: [],
    selectedPageIds: [],
    includeCover: false,
    coverKind: 'title',
    coverPictures: [],
    includeDeliverySpec: false,
    paperSize: 'A3',
    linkText: '',
    linkUrl: '',
    metadata: { ...createDefaultPdfMetadata('Arena'), drawnBy: 'Me' },
    units: 'metric',
  };

  it('takes the selected plans, data before power for every screen', () => {
    const pages = planPdfPages(options, screens, [], [], [], [], cabling);
    expect(pages.map((p) => (p.kind === 'cabling' ? `${p.screen.id} ${p.mode}` : p.kind))).toEqual([
      'CENTER data', 'CENTER power', 'IMAG L data', 'IMAG L power',
    ]);
    expect(validatePdfOptions(options, screens, [], [], [], [], cabling)).toEqual([]);
    expect(planPdfPages({ ...options, selectedCablingIds: [] }, screens, [], [], [], [], cabling)).toEqual([]);
  });

  it('has no page without chains', () => {
    const none = { ...cabling, screens: {} };
    expect(getCablingEntries(screens, none)).toEqual([]);
    expect(planPdfPages(options, screens, [], [], [], [], none)).toEqual([]);
    expect(planCablingPage(screens, none, CENTER, 'data', 'metric').sections.length).toBeLessThanOrEqual(1);
  });

  it('keeps the figures of a panel without power out of the power list', () => {
    const bare: CablingSetup = {
      ...cabling,
      screens: { CENTER: { ...cabling.screens.CENTER!, panelPower: { ...RUBY, maxW: null } } },
    };
    expect(getCablingEntries(screens, bare).filter((e) => e.mode === 'power')).toEqual([]);
  });
});
