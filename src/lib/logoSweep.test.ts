import { describe, expect, it } from 'vitest';
import { getPreviewPanelRes } from './calc';
import { createDefaultPattern } from './defaults';
import { drawPattern, type DrawPatternOptions } from './drawPattern';
import { getCenterStack, type Box } from './patternGeometry';
import { recordingContext } from './testCanvas';
import type { PatternConfig } from '../types/pattern';

/** Rounded up widths of bold Arial, as a share of the size; capitals for everything that is not listed. */
const CHAR_WIDTHS: Record<string, number> = { ',': 0.28, ':': 0.34, ' ': 0.28, x: 0.56 };
const width = (text: string, size: number) =>
  [...text].reduce((sum, c) => sum + size * (CHAR_WIDTHS[c] ?? (/\d/.test(c) ? 0.56 : 0.72)), 0);

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The boxes of the mark, its number and every text of a drawn pattern, read back from the drawing calls. */
function drawn(p: PatternConfig, options: DrawPatternOptions) {
  const rec = recordingContext();
  let size = 10;
  (rec.ctx as unknown as { measureText: (t: string) => { width: number } }).measureText = (text) => ({
    width: width(text, size),
  });
  // The size of the font is what the measuring above needs
  Object.defineProperty(rec.ctx, 'font', {
    set: (font: string) => {
      size = Number(/([\d.]+)px/.exec(font)?.[1]);
      // The context records the string too, under `set:font`
      rec.calls.push({ name: 'fontSize', args: [size] });
    },
  });
  drawPattern(rec.ctx, p, { offsetLabel: 'TL:16000,16000', ...options });

  let font = 10;
  let align = 'center';
  let translate: number[] = [];
  let mark: Box | null = null;
  let number: Box | null = null;
  const texts: Box[] = [];
  let nameSize = 0;
  const total = p.cols * p.panelResX;
  const totalH = p.rows * p.panelResY;
  for (const { name, args } of rec.calls) {
    if (name === 'fontSize') font = args[0] as number;
    if (name === 'set:textAlign') align = args[0] as string;
    if (name === 'translate' && !mark && (args[0] as number) >= 0) translate = args as number[];
    if (name === 'scale') {
      const k = args[0] as number;
      mark = { x: translate[0]!, y: translate[1]!, w: 48 * k, h: 53.54 * k };
    }
    if (name !== 'fillText') continue;
    const [text, x, y] = args as [string, number, number];
    const w = width(text, font);
    const left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
    if (/^\d+,\d+$/.test(text)) {
      if (align !== 'center') number = { x: left, y: y - font * 0.36, w, h: font * 0.72 };
    } else if (text === p.screenName) {
      nameSize = font;
      texts.push({ x: left, y: y - font / 2, w, h: font });
    } else if (text.startsWith('TL:')) texts.push({ x, y, w, h: font });
    else if (/^\d+x\d+$/.test(text)) texts.push({ x, y: y - font, w, h: font });
  }
  const bars = getCenterStack(total, totalH, true, true, nameSize).bars;
  return { mark: mark as Box | null, number: number as Box | null, texts: bars ? [...texts, bars] : texts };
}

const PANELS = [
  // Panel resolution and size in mm; unequal proportions in the last four
  [192, 192, 500, 500],
  [128, 128, 500, 500],
  [18, 18, 500, 500],
  [192, 384, 500, 1000],
  [384, 192, 1000, 500],
  [192, 192, 500, 1000],
  [192, 192, 1000, 500],
  [192, 192, 250, 1000],
  [192, 192, 1000, 250],
] as const;

describe('logo and number on every small and middle grid', () => {
  it('keep clear of the name, the bars, the stamp, the offset label and each other', () => {
    const failures: string[] = [];
    let logos = 0;
    for (const [panelResX, panelResY, physicalWidthMm, physicalHeightMm] of PANELS) {
      for (let cols = 1; cols <= 12; cols++) {
        for (let rows = 1; rows <= 8; rows++) {
          const real = createDefaultPattern({ cols, rows, panelResX, panelResY, physicalWidthMm, physicalHeightMm });
          const view = getPreviewPanelRes(real);
          const preview = { ...real, panelResX: view.x, panelResY: view.y };
          const stamp = `${cols * panelResX}x${rows * panelResY}`;
          for (const [kind, p, options] of [
            ['export', real, {}],
            ['preview', preview, { logoPlaceFrom: real, resolutionStamp: stamp }],
          ] as const) {
            const { mark, number, texts } = drawn(p, options);
            if (!mark) continue;
            logos++;
            const where = `${kind} ${panelResX}x${panelResY} ${physicalWidthMm}x${physicalHeightMm} mm, ${cols}x${rows}`;
            // Guards the reading itself: a box that is not a number would overlap nothing
            const sizes = [mark, ...texts].flatMap((b) => [b.x, b.y, b.w, b.h]);
            if (texts.length < 3 || !sizes.every(Number.isFinite)) failures.push(`${where}: unreadable`);
            if (!number || !Number.isFinite(number.x + number.y + number.w + number.h)) failures.push(`${where}: no number`);
            else {
              if (overlaps(number, mark)) failures.push(`${where}: number on the mark`);
              if (texts.some((t) => overlaps(number, t))) failures.push(`${where}: number under a text`);
            }
            if (texts.some((t) => overlaps(mark, t))) failures.push(`${where}: mark on a text`);
          }
        }
      }
    }
    expect(failures.slice(0, 20)).toEqual([]);
    expect(logos).toBeGreaterThan(1000);
  }, 60_000);
});
