// What must hold for any screen on paper, tried on many random projects and on the ones that once failed. The
// drawings run on a context that only measures text, so no canvas is needed.
import { describe, expect, it } from 'vitest';
import {
  createControllerSetup, createDataRouting, createPowerRouting, createScreenCabling, createSupplySetup,
} from '../../lib/cabling/defaults';
import { drawStage, type Drawn, type StageScene } from '../../lib/cabling/draw';
import { getCablingPngScene } from '../../lib/cabling/exportCabling';
import { isInWindow, type StageLayout } from '../../lib/cabling/layout';
import { PRINT_COLORS } from '../../lib/cabling/print';
import { getDrawingFrame } from '../../lib/cabling/printImage';
import { getScreenCablingState } from '../../lib/cabling/screenState';
import { makeScreen, RUBY } from '../../lib/cabling/testScreens';
import { panelKey } from '../../lib/panels';
import type { CablingMode, CablingSetup, RouteSettings } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { cablingSheets, planCablingPage } from './cabling';
import { AREA, type Sheet } from './sheet';

const measure = (text: string, size: number) => text.length * size * 0.5;

/** A context that draws nothing, measures text about as wide as the font does and keeps the bold text. */
function fakeContext(sizes: number[], texts: string[]): CanvasRenderingContext2D {
  const state: Record<string, unknown> = { font: '10px x' };
  const fontSize = () => Number(/([\d.]+)px/.exec(String(state.font))![1]);
  return new Proxy(state, {
    get(target, key: string) {
      if (key === 'measureText') return (text: string) => ({ width: text.length * fontSize() * 0.62 });
      if (key === 'fillText') {
        return (text: string) => void (String(state.font).startsWith('600') && (sizes.push(fontSize()), texts.push(text)));
      }
      return key in target ? target[key] : () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
}

/** Draws a scene as the print does and says what is wrong with its labels: nothing, hopefully. */
function labelFaults(scene: StageScene, layout: StageLayout, scale: number): { faults: string[]; drawn: Drawn } {
  const sizes: number[] = [];
  const texts: string[] = [];
  const { size, view } = getDrawingFrame(scene, layout, scale);
  const drawn = drawStage(fakeContext(sizes, texts), scene, layout, view, size, PRINT_COLORS);
  const inPart = (key: string) => !scene.window || isInWindow(layout, scene.window, key as `${number},${number}`);
  const faults: string[] = [];
  scene.chains.forEach((chain, i) => {
    if (!chain.panels.some(inPart)) return;
    const has = (end: boolean) => drawn.boxes.some((box) => box.chain === i && box.end === end);
    const starts = inPart(chain.panels[0]!);
    const ends = chain.endLabel !== null && inPart(chain.panels.at(-1)!);
    if ((starts || !ends) && !has(false)) faults.push(`no start label on ${chain.label}`);
    if (ends && !has(true)) faults.push(`no end label on ${chain.label}`);
    // A picture has no list beside it to say the rest of a name
    if (!scene.paper!.brief && !texts.join(' ').includes(chain.label)) faults.push(`not named in full: ${chain.label}`);
  });
  drawn.boxes.forEach((a, i) => {
    if (a.x < 0 || a.y < 0 || a.x + a.width > size.width || a.y + a.height > size.height) faults.push('label cut');
    for (const b of drawn.boxes.slice(i + 1)) {
      const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (across > 0.01 && down > 0.01) faults.push(`labels overlap: ${a.chain} and ${b.chain}`);
    }
  });
  // Three quarters of the full size is the smallest that can be read
  if (sizes.some((s) => s < 8.9)) faults.push(`text of ${Math.min(...sizes).toFixed(1)} px`);
  return { faults, drawn };
}

/** Everything wrong with the pages of one screen in one mode. */
function pageFaults(screens: PatternConfig[], cabling: CablingSetup, screen: PatternConfig, mode: CablingMode) {
  const plan = planCablingPage(screens, cabling, screen, mode);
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
  const errors = plan.state.messages.some((m) => m.tone === 'error');
  if (errors && plan.sections.length > 0 && !sheets[0]!.items.some((i) => i.kind === 'text' && i.text === 'Error:')) {
    faults.push('no error on the first sheet');
  }
  return { faults, sheets };
}

function sheetFaults(sheet: Sheet): string[] {
  const faults: string[] = [];
  const texts = sheet.items.flatMap((i) => (i.kind === 'text' ? [i] : []));
  if (!texts.some((t) => / - (Data|Power) cabling/.test(t.text) && t.y === AREA.y + 20)) faults.push('no title');
  if (!texts.some((t) => t.text === 'REAR VIEW')) faults.push('no view mark');
  const body = sheet.items.some((i) => (i.kind === 'image' ? true : i.kind === 'text' && i.y > AREA.y + 30));
  if (!body) faults.push('empty page');
  const listed = texts.some((t) => t.text === 'Port' || t.text === 'Circuit');
  if (!listed && !sheet.items.some((i) => i.kind === 'image')) faults.push('notes alone');
  for (const y of [AREA.y + 40.5, AREA.y + 56]) {
    const row = texts.filter((t) => t.y === y).sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i++) {
      const before = row[i - 1]!;
      if (row[i]!.x < before.x + measure(before.text, before.size)) faults.push(`figures overlap at ${before.text}`);
    }
  }
  for (const item of sheet.items) {
    const bottom = item.kind === 'text' ? item.y : item.kind === 'line' ? item.y2 : item.box.y + item.box.h;
    if (bottom > AREA.y + AREA.h + 0.5) faults.push('below the page');
  }
  return faults;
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
  const cabling: CablingSetup = {
    controller: createControllerSetup({ family: 'novastar-mx', backup: random() < 0.5, units: pick([1, 1, 2, 4, 8]) }),
    supply: createSupplySetup({ voltage: pick([230, 208, 120]), breakerA: pick([16, 32]) }),
    screens: {
      [screen.id]: createScreenCabling({
        panelPower: { ...RUBY, maxW: pick([80, 210, 600]) },
        data: createDataRouting({ settings }),
        power: createPowerRouting({ settings }),
      }),
    },
  };
  return { screen, cabling };
}

const MODES = ['data', 'power'] as const;

describe('the print of any screen', () => {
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
          const { scene, layout, scale } = getCablingPngScene(state, 'rear');
          faults.push(...labelFaults(scene, layout, scale).faults.map((f) => `PNG: ${f}`));
        }
        if (faults.length > 0) failed.push(`seed ${seed} ${mode}: ${[...new Set(faults)].slice(0, 4).join('; ')}`);
      }
    }
    expect(failed).toEqual([]);
    expect(drawn).toBeGreaterThan(500);
  }, 120_000);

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
      const { scene, layout, scale } = getCablingPngScene(state, 'front');
      expect(labelFaults(scene, layout, scale).faults).toEqual([]);
    }
  });
});
