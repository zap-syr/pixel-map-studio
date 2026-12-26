// What must hold for any screen on paper, tried on many random projects and on the ones that once failed. The
// drawings run on a context that only measures text, so no canvas is needed.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createControllerSetup, createDataRouting, createPowerRouting, createScreenCabling, createSupplySetup,
} from '../../lib/cabling/defaults';
import { drawStage, type Drawn, type StageScene } from '../../lib/cabling/draw';
import { getCablingPngScene } from '../../lib/cabling/exportCabling';
import { isInWindow, type StageLayout } from '../../lib/cabling/layout';
import { getDrawingFrame, PRINT_COLORS } from '../../lib/cabling/print';
import { getScreenCablingState } from '../../lib/cabling/screenState';
import { columns, makeScreen, RUBY } from '../../lib/cabling/testScreens';
import { panelKey } from '../../lib/panels';
import type { CablingMode, CablingSetup, PanelKey, RouteSettings } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { loadFont } from '../pdfFont';
import { cablingSheets, planCablingPage } from './cabling';
import { AREA, type Measure, type PageItem, type Sheet } from './sheet';

/** The widths of the font that the PDF is printed in. */
let measure: Measure;
beforeAll(async () => {
  measure = (await loadFont()).measure;
});

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const meets = (a: Rect, b: Rect) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.01 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.01;

/** What a drawing leaves on the context that a test looks at. */
interface Trace {
  sizes: number[];
  texts: string[];
  /** Where the panel numbers stand. */
  numbers: Rect[];
  /** Whether a line was stroked across a number after the number was written, so that it covers it. */
  crossed: boolean;
}

/** A context that draws nothing, measures text about as wide as the font does and notes what a test asks about. */
function fakeContext(trace: Trace): CanvasRenderingContext2D {
  const state: Record<string, unknown> = { font: '10px x' };
  const fontSize = () => Number(/([\d.]+)px/.exec(String(state.font))![1]);
  const measureText = (text: string) => ({ width: text.length * fontSize() * 0.62 });
  let path: Rect[] = [];
  let at = { x: 0, y: 0 };
  const calls: Record<string, unknown> = {
    measureText,
    fillText: (text: string, x: number, y: number) => {
      if (/^\d+,\d+$/.test(text)) {
        trace.numbers.push({ x, y: y - fontSize() * 0.75, width: measureText(text).width, height: fontSize() * 0.75 });
      } else if (String(state.font).startsWith('600')) {
        trace.sizes.push(fontSize());
        trace.texts.push(text);
      }
    },
    beginPath: () => void (path = []),
    moveTo: (x: number, y: number) => void (at = { x, y }),
    // The box of a segment: cables run along the grid
    lineTo: (x: number, y: number) => {
      path.push({ x: Math.min(at.x, x), y: Math.min(at.y, y), width: Math.abs(x - at.x), height: Math.abs(y - at.y) });
      at = { x, y };
    },
    stroke: () => {
      const half = Number(state.lineWidth ?? 1) / 2;
      const wide = path.map((s) => ({ x: s.x - half, y: s.y - half, width: s.width + 2 * half, height: s.height + 2 * half }));
      if (wide.some((s) => trace.numbers.some((n) => meets(s, n)))) trace.crossed = true;
    },
  };
  return new Proxy(state, {
    get: (target, key: string) => calls[key] ?? (key in target ? target[key] : () => {}),
  }) as unknown as CanvasRenderingContext2D;
}

/** Draws a scene as the print does and says what is wrong with its labels: nothing, hopefully. */
function labelFaults(scene: StageScene, layout: StageLayout, scale: number): { faults: string[]; drawn: Drawn } {
  const trace: Trace = { sizes: [], texts: [], numbers: [], crossed: false };
  const { sizes, texts, numbers } = trace;
  const { size, view } = getDrawingFrame(scene, layout, scale);
  const drawn = drawStage(fakeContext(trace), scene, layout, view, size, PRINT_COLORS);
  const inPart = (key: string) => !scene.window || isInWindow(layout, scene.window, key as `${number},${number}`);
  const faults: string[] = [];
  scene.chains.forEach((chain, i) => {
    if (!chain.panels.some(inPart)) return;
    const has = (end: boolean) => drawn.boxes.some((box) => box.chain === i && box.end === end);
    const ends = chain.endLabel !== null && inPart(chain.panels.at(-1)!);
    // Also where a part has only the end of a chain: the backup label alone does not say which port it is
    if (!has(false)) faults.push(`no start label on ${chain.label}`);
    if (ends && !has(true)) faults.push(`no end label on ${chain.label}`);
    // A picture has no list beside it to say the rest of a name
    if (!scene.paper!.brief && !texts.join(' ').includes(chain.label)) faults.push(`not named in full: ${chain.label}`);
  });
  drawn.boxes.forEach((a, i) => {
    if (a.x < 0 || a.y < 0 || a.x + a.width > size.width || a.y + a.height > size.height) faults.push('label cut');
    for (const b of drawn.boxes.slice(i + 1)) if (meets(a, b)) faults.push(`labels overlap: ${a.chain} and ${b.chain}`);
    if (numbers.some((n) => meets(a, n))) faults.push(`label on a panel number: ${a.chain}`);
  });
  if (trace.crossed) faults.push('line over a panel number');
  // Three quarters of the full size is the smallest that can be read
  if (sizes.some((s) => s < 8.9)) faults.push(`text of ${Math.min(...sizes).toFixed(1)} px`);
  return { faults, drawn };
}

/** Everything wrong with the pages of one screen in one mode. */
function pageFaults(screens: PatternConfig[], cabling: CablingSetup, screen: PatternConfig, mode: CablingMode) {
  const plan = planCablingPage(screens, cabling, screen, mode, 'metric');
  const faults: string[] = [];
  const images = new Map<string, { dataUrl: string; width: number; height: number }>();
  for (const { section, drawings } of plan.sections) {
    const own = new Set(section.chains.flatMap((i) => plan.state.chains[i]!.panels));
    if (section.unit === null || section.unit === 0) for (const key of plan.state.unconnected) own.add(key);
    for (const { id, window, scene, layout, scale } of drawings) {
      if (![...own].some((key) => isInWindow(layout, window, key))) faults.push('a part without own chains');
      const { faults: found, drawn } = labelFaults(scene, layout, scale);
      faults.push(...found);
      const { grid } = getDrawingFrame(scene, layout, scale);
      const { top, bottom, left, right } = drawn.beyond;
      images.set(id, { dataUrl: 'data:x', width: grid.width + left + right, height: grid.height + top + bottom });
    }
  }
  const sheets = cablingSheets(measure, plan, images);
  for (const sheet of sheets) faults.push(...sheetFaults(sheet));
  const said = (sheet: Sheet) => sheet.items.flatMap((i) => (i.kind === 'text' ? [i.text] : []));
  // The first sheet of every section, by its title
  const firsts = new Map<string, Sheet>();
  for (const sheet of sheets) {
    const title = said(sheet).find((t) => / - (Data|Power) cabling/.test(t))!;
    if (!firsts.has(title)) firsts.set(title, sheet);
  }
  // A section marks every error that names its unit; the first one also those of the whole screen, which name no
  // unit of these pages or the chains without a port
  const units = plan.sections.map(({ section }) => section.unit);
  const errors = plan.state.messages.filter((m) => m.tone === 'error');
  [...firsts].forEach(([title, sheet], at) => {
    const own = errors.filter(
      (m) =>
        m.units?.includes(units[at]!) ||
        (at === 0 && (m.units?.includes(0) || !m.units?.some((u) => units.includes(u)))),
    ).length;
    const marked = Number(said(sheet).map((t) => /(\d+) ERRORS?/.exec(t)).find(Boolean)?.[1] ?? 0);
    if (marked !== own) faults.push(`${title}: marks ${marked} errors of ${own}`);
    const mark = said(sheet).some((t) => /\d+ (ERROR|WARNING)S?/.test(t));
    if (mark && !said(sheet).some((t) => /^(Error|Warning):$|see the next page/.test(t))) {
      faults.push(`${title}: a mark without a line`);
    }
  });
  // Whoever reads the first sheet of the screen learns of panels without a cable and of the ports that are missing
  if (sheets.length > 0) {
    const opening = said(sheets[0]!).join(' ');
    if (plan.state.unconnected.length > 0 && !/Not connected:|not connected/.test(opening)) {
      faults.push('loose panels are not said on the first sheet');
    }
    const short = errors.find((m) => m.id.startsWith('no-ports'));
    if (short && !opening.includes(short.text.slice(0, 20)) && !/errors?\b.*see the next page/.test(opening)) {
      faults.push('the lack of ports is not said on the first sheet');
    }
  }
  // A drawing is on every first page and is never too small to read
  if (plan.sections.length > 0 && !sheets[0]!.items.some((i) => i.kind === 'image')) faults.push('no drawing first');
  for (const item of sheets.flatMap((s) => s.items)) {
    if (item.kind !== 'image') continue;
    const image = images.get(item.key)!;
    const least = 0.8 * Math.min(0.7, AREA.w / image.width);
    if (!(item.box.w >= image.width * least - 0.01 && item.box.h >= image.height * least - 0.01)) {
      faults.push(`drawing of ${Math.round(item.box.w)} x ${Math.round(item.box.h)}`);
    }
  }
  return { faults, sheets };
}

/** What a printed item covers; a text from the top of its capitals to under its baseline. */
function itemRect(item: PageItem): Rect | null {
  if (item.kind === 'line') return null;
  if (item.kind !== 'text') return { x: item.box.x, y: item.box.y, width: item.box.w, height: item.box.h };
  const width = measure(item.text, item.size, item.bold);
  return { x: item.x, y: item.y - item.size * 0.72, width, height: item.size * 0.92 };
}

function sheetFaults(sheet: Sheet): string[] {
  const faults: string[] = [];
  const texts = sheet.items.flatMap((i) => (i.kind === 'text' ? [i] : []));
  if (!texts.some((t) => / - (Data|Power) cabling/.test(t.text) && t.y === AREA.y + 20)) faults.push('no title');
  if (!texts.some((t) => t.text === 'REAR VIEW')) faults.push('no view mark');
  const body = sheet.items.some((i) => (i.kind === 'image' ? true : i.kind === 'text' && i.y > AREA.y + 30));
  if (!body) faults.push('empty page');
  for (const y of [AREA.y + 40.5, AREA.y + 56]) {
    const row = texts.filter((t) => t.y === y).sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i++) {
      const before = row[i - 1]!;
      if (row[i]!.x < before.x + measure(before.text, before.size, before.bold)) {
        faults.push(`figures overlap at ${before.text}`);
      }
    }
  }
  const covered: { rect: Rect; name: string }[] = [];
  for (const item of sheet.items) {
    const rect = itemRect(item);
    if (!rect) continue;
    const name = item.kind === 'text' ? item.text.slice(0, 30) : item.kind;
    const inside =
      rect.x >= AREA.x - 0.5 && rect.x + rect.width <= AREA.x + AREA.w + 0.5 &&
      rect.y >= AREA.y - 0.5 && rect.y + rect.height <= AREA.y + AREA.h + 2.5;
    if (!inside) faults.push(`outside of the frame: ${name}`);
    // Boxes hold texts of their own; only texts and pictures must keep apart
    if (item.kind === 'rect') continue;
    for (const other of covered) if (meets(rect, other.rect)) faults.push(`over each other: ${other.name} and ${name}`);
    covered.push({ rect, name });
  }
  return faults;
}

/** Cables made by hand: column snakes cut at random lengths, some of them left out. */
function handChains(screen: PatternConfig, random: () => number, max: number): PanelKey[][] {
  const removed = new Set(screen.removedPanels);
  const all = columns(screen.rows, Array.from({ length: screen.cols }, (_, i) => i + 1)).filter((k) => !removed.has(k));
  const chains: PanelKey[][] = [];
  for (let from = 0; from < all.length; ) {
    const length = 1 + Math.floor(random() * max);
    if (random() > 0.05) chains.push(all.slice(from, from + length));
    from += length;
  }
  return chains;
}

/** The same project for the same seed, so that a failure can be repeated. */
function randomProject(seed: number): { screen: PatternConfig; cabling: CablingSetup } {
  let state = seed * 2654435761;
  const random = () => {
    state = (Math.imul(state >>> 0, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const pick = <T,>(values: readonly T[]): T => values[Math.floor(random() * values.length)]!;
  const upTo = (max: number) => 1 + Math.floor(random() ** 1.6 * max);

  const [widthMm, heightMm] = pick([[500, 500], [500, 1000], [1000, 250], [600, 337.5], [250, 1000]] as const);
  const cols = upTo(60);
  const rows = upTo(36);
  const holes = random() < 0.3 ? random() * 0.15 : 0;
  const screen = makeScreen(pick(['A', 'CENTER', 'The back wall behind the band, left side of the stage']), cols, rows, {
    physicalWidthMm: widthMm,
    physicalHeightMm: heightMm,
    panelResX: pick([128, 192, 384]),
    removedPanels: Array.from({ length: cols * rows }, (_, i) => panelKey(Math.floor(i / cols) + 1, (i % cols) + 1))
      .filter(() => random() < holes),
  });
  const settings: RouteSettings = {
    direction: pick(['columns', 'rows']),
    pattern: pick(['snake', 'same']),
    corner: pick(['top-left', 'top-right', 'bottom-left', 'bottom-right']),
    keepWhole: random() < 0.7,
  };
  // A third of the plans are made by hand, some with chains far over their limit
  const hand = random() < 0.35;
  const max = hand ? pick([8, 16, 40]) : 0;
  const data = hand ? handChains(screen, random, max).map((panels) => ({ panels, port: null })) : [];
  const power = hand
    ? handChains(screen, random, max).map((panels) => ({ panels, circuit: null, phase: random() < 0.2 ? 0 : null }))
    : [];
  const cabling: CablingSetup = {
    controller: createControllerSetup({ family: 'novastar-mx', backup: random() < 0.5, units: pick([1, 1, 2, 4, 8]) }),
    supply: createSupplySetup({ voltage: pick([230, 208, 120]), breakerA: pick([10, 16, 32]) }),
    screens: {
      [screen.id]: createScreenCabling({
        panelPower: { ...RUBY, maxW: pick([80, 210, 600]) },
        data: createDataRouting({ settings, edited: hand, chains: data }),
        power: createPowerRouting({ settings, edited: hand, chains: power }),
      }),
    },
  };
  return { screen, cabling };
}

/** A wall wired by hand with `errors` overloaded cables among good ones. */
function overloaded(errors: number, units: number, mode: CablingMode): { screen: PatternConfig; cabling: CablingSetup } {
  const screen = makeScreen('WALL', 60, 40);
  const all = columns(screen.rows, Array.from({ length: screen.cols }, (_, i) => i + 1));
  const [good, bad] = mode === 'data' ? [8, 19] : [8, 10];
  const chains: PanelKey[][] = [];
  for (let from = 0; from < all.length; ) {
    // Different lengths, so that the errors cannot all be grouped into a few lines
    const length = chains.length < errors ? bad + (chains.length % 12) : good;
    chains.push(all.slice(from, from + length));
    from += length;
  }
  const cabling: CablingSetup = {
    controller: createControllerSetup({ family: 'novastar-mx', units }),
    supply: createSupplySetup({ breakerA: 10 }),
    screens: {
      [screen.id]: createScreenCabling({
        panelPower: RUBY,
        data: createDataRouting({ edited: true, chains: chains.map((panels) => ({ panels, port: null })) }),
        power: createPowerRouting({
          edited: true,
          chains: chains.map((panels) => ({ panels, circuit: null, phase: null })),
        }),
      }),
    },
  };
  return { screen, cabling };
}

const MODES = ['data', 'power'] as const;

describe('the print of any screen', () => {
  // More chains than one, two or eight controllers have ports, routed and drawn by hand
  it.each([1, 2, 8])('says on the first sheet what has no port, units: %d', (units) => {
    const failed: string[] = [];
    let short = 0;
    for (const [cols, rows] of [[32, 18], [50, 4], [64, 36], [90, 40], [120, 68]] as const) {
      for (const [backup, hand] of [[false, false], [true, false], [true, true]] as const) {
        const screen = makeScreen('WALL', cols, rows);
        // By hand: every column a chain, every third one left out
        const chains = Array.from({ length: cols }, (_, i) => ({ panels: columns(rows, [i + 1]), port: null }))
          .filter((_, i) => i % 3 !== 2);
        const cabling: CablingSetup = {
          controller: createControllerSetup({ family: 'novastar-mx', backup, units }),
          supply: createSupplySetup(),
          screens: {
            [screen.id]: createScreenCabling({
              panelPower: RUBY, data: createDataRouting({ edited: hand, chains: hand ? chains : [] }),
            }),
          },
        };
        const { faults } = pageFaults([screen], cabling, screen, 'data');
        if (faults.length > 0) failed.push(`${cols}x${rows} ${backup} ${hand}: ${[...new Set(faults)].join('; ')}`);
        const state = getScreenCablingState([screen], cabling, screen, 'data');
        if (state.messages.some((m) => m.id.startsWith('no-ports'))) short++;
      }
    }
    expect(failed).toEqual([]);
    expect(short).toBeGreaterThan(1);
  }, 120_000);

  // Found by chance: two lines of alerts missed the room under the drawing by a hair and the first sheet had the
  // mark alone
  it('says how many alerts there are where the drawing leaves them no room', () => {
    const screen = makeScreen('SCR1', 11, 10, {
      physicalWidthMm: 600, physicalHeightMm: 337.5, panelResX: 256, panelResY: 256,
    });
    // The circuits as they were wired by hand, each a run of one column: [column, first row, last row]
    const runs = [
      [7, 10, 10], [11, 5, 10], [10, 1, 5], [10, 10, 10], [9, 1, 10], [8, 9, 1], [8, 10, 10], [7, 9, 1], [11, 4, 1],
      [6, 1, 8], [6, 9, 9], [6, 10, 10], [5, 1, 1], [5, 2, 9], [5, 10, 10], [4, 1, 5], [4, 6, 9], [4, 10, 10],
      [3, 1, 9], [2, 10, 1], [1, 1, 9], [1, 10, 10],
    ] as const;
    const chains = runs.map(([col, from, to]) => ({
      panels: Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => panelKey(from + (to < from ? -i : i), col)),
      circuit: null,
      phase: null,
    }));
    const settings: RouteSettings = { direction: 'columns', pattern: 'same', corner: 'top-right', keepWhole: true };
    const cabling: CablingSetup = {
      controller: createControllerSetup({ family: 'novastar-mx' }),
      supply: createSupplySetup({ voltage: 208, loadPercent: 100 }),
      screens: {
        [screen.id]: createScreenCabling({
          panelPower: { ...RUBY, maxW: 320.5 },
          power: createPowerRouting({ settings, edited: true, chains }),
        }),
      },
    };
    const { faults, sheets } = pageFaults([screen], cabling, screen, 'power');
    expect([...new Set(faults)]).toEqual([]);
    expect(sheets[0]!.items.some((i) => i.kind === 'text' && /^2 errors.*, see the next page\.$/.test(i.text))).toBe(true);
  });

  // The sheets of one unit are handed to one person: all that concerns the unit has to be on them
  it('prints a finding with every unit it names and says what stands with the first one', () => {
    const screen = makeScreen('WALL', 12, 8);
    // Six columns on the ports of unit A and six on unit B
    const chains = Array.from({ length: 12 }, (_, i) => ({
      panels: columns(8, [i + 1]),
      port: { unit: i < 6 ? 1 : 2, port: (i % 6) + 1 },
    }));
    // A panel of unit B is run over by unit A as well
    chains[0]!.panels.push(panelKey(1, 12));
    const cabling: CablingSetup = {
      controller: createControllerSetup({ family: 'novastar-mx', units: 2 }),
      supply: createSupplySetup(),
      screens: {
        [screen.id]: createScreenCabling({ panelPower: RUBY, data: createDataRouting({ edited: true, chains }) }),
      },
    };
    const { faults, sheets } = pageFaults([screen], cabling, screen, 'data');
    expect([...new Set(faults)]).toEqual([]);
    for (const unit of ['A', 'B']) {
      const said = sheets
        .map((s) => s.items.flatMap((i) => (i.kind === 'text' ? [i.text] : [])).join(' '))
        .filter((text) => text.includes(`unit ${unit}`));
      expect(said.join(' ')).toContain('in two chains');
    }
  });
  it('names every chain, keeps every part to its own chains and every page under its title', () => {
    const failed: string[] = [];
    let drawn = 0;
    for (let seed = 1; seed <= 250; seed++) {
      const { screen, cabling } = randomProject(seed);
      for (const mode of MODES) {
        const { faults, sheets } = pageFaults([screen], cabling, screen, mode);
        drawn += sheets.length;
        const state = getScreenCablingState([screen], cabling, screen, mode);
        if (state.chains.length > 0) {
          const { scene, layout, scale } = getCablingPngScene(state, 'rear', 'metric');
          faults.push(...labelFaults(scene, layout, scale).faults.map((f) => `PNG: ${f}`));
        }
        if (faults.length > 0) failed.push(`seed ${seed} ${mode}: ${[...new Set(faults)].slice(0, 4).join('; ')}`);
      }
    }
    expect(failed).toEqual([]);
    expect(drawn).toBeGreaterThan(500);
  }, 120_000);

  it.each([0, 1, 10, 32, 80].flatMap((errors) => [1, 8].map((units) => [errors, units] as const)))(
    'keeps the drawing with %d overloaded cables, units: %d',
    (errors, units) => {
      for (const mode of MODES) {
        const { screen, cabling } = overloaded(errors, units, mode);
        const { faults, sheets } = pageFaults([screen], cabling, screen, mode);
        expect([...new Set(faults)]).toEqual([]);
        const said = sheets.flatMap((s) => s.items.flatMap((i) => (i.kind === 'text' ? [i.text] : []))).join(' ');
        const state = getScreenCablingState([screen], cabling, screen, mode);
        expect(state.messages.filter((m) => m.tone === 'error').length).toBeGreaterThanOrEqual(errors);
        // More than the first page holds: it says where the rest is
        if (errors >= 10) expect(said).toContain('see the next page');
      }
    },
  );

  it('keeps the error line under tall upright labels on both edges', () => {
    const screen = makeScreen('WALL', 5, 10, {
      physicalWidthMm: 600, physicalHeightMm: 337.5, removedPanels: [panelKey(1, 1), panelKey(3, 4), panelKey(6, 4)],
    });
    const settings: RouteSettings = { direction: 'columns', pattern: 'same', corner: 'bottom-right', keepWhole: false };
    const own = createScreenCabling({
      panelPower: { ...RUBY, maxW: 320.5, makerChain230: 17 },
      useMakerFigure: true,
      power: createPowerRouting({ settings }),
    });
    const cabling: CablingSetup = {
      controller: createControllerSetup({ family: 'novastar-mx' }),
      supply: createSupplySetup({ voltage: 208 }),
      screens: { [screen.id]: own },
    };
    // Changed by hand: the last panel is taken off the last circuit
    const auto = getScreenCablingState([screen], cabling, screen, 'power').chains;
    const chains = auto.map(({ panels }, i) => ({
      panels: i === auto.length - 1 ? panels.slice(0, -1) : panels, circuit: null, phase: null,
    }));
    cabling.screens[screen.id] = { ...own, power: createPowerRouting({ settings, edited: true, chains }) };
    expect(pageFaults([screen], cabling, screen, 'power').faults).toEqual([]);
  });

  // Every other cable over its limit: the names of the errors form no ranges
  it.each(MODES)('cuts a long line of names on the first page and lists all of them: %s', (mode) => {
    const screen = makeScreen('WALL', 70, 60);
    const all = columns(screen.rows, Array.from({ length: screen.cols }, (_, i) => i + 1));
    const chains: PanelKey[][] = [];
    for (let from = 0; from < all.length; ) {
      const length = chains.length % 2 === 0 && chains.length < 300 ? (mode === 'data' ? 19 : 10) : 8;
      chains.push(all.slice(from, from + length));
      from += length;
    }
    const cabling: CablingSetup = {
      controller: createControllerSetup({ family: 'novastar-mx', units: 26 }),
      supply: createSupplySetup({ breakerA: 10 }),
      screens: {
        [screen.id]: createScreenCabling({
          panelPower: RUBY,
          data: createDataRouting({ edited: true, chains: chains.map((panels) => ({ panels, port: null })) }),
          power: createPowerRouting({
            edited: true, chains: chains.map((panels) => ({ panels, circuit: null, phase: null })),
          }),
        }),
      },
    };
    const { faults, sheets } = pageFaults([screen], cabling, screen, mode);
    expect([...new Set(faults)]).toEqual([]);
    const said = sheets.flatMap((s) => s.items.flatMap((i) => (i.kind === 'text' ? [i.text] : []))).join(' ');
    if (mode === 'power') expect(said).toMatch(/C1, C3, [C\d, ]+ and \d+ more: above the limit/);
    for (const { group } of getScreenCablingState([screen], cabling, screen, mode).messages) {
      if (group) expect(said).toContain(group.name);
    }
  });

  it.each([
    ['40 x 20 with backup', makeScreen('WALL', 40, 20)],
    ['20 x 18 with backup', makeScreen('WALL', 20, 18)],
    ['flat panels', makeScreen('STRIP', 4, 8, { physicalWidthMm: 1000, physicalHeightMm: 250 })],
    ['one row', makeScreen('STRIP', 200, 1)],
    ['one column', makeScreen('STRIP', 1, 100)],
  ])('has nothing to report for %s', (_, screen) => {
    const cabling: CablingSetup = {
      controller: createControllerSetup({ family: 'novastar-mx', backup: true, units: 4 }),
      supply: createSupplySetup({ voltage: 208 }),
      screens: {
        [screen.id]: createScreenCabling({ panelPower: RUBY, data: createDataRouting(), power: createPowerRouting() }),
      },
    };
    for (const mode of MODES) {
      expect(pageFaults([screen], cabling, screen, mode).faults).toEqual([]);
      const state = getScreenCablingState([screen], cabling, screen, mode);
      const { scene, layout, scale } = getCablingPngScene(state, 'front', 'metric');
      expect(labelFaults(scene, layout, scale).faults).toEqual([]);
    }
  });
});
