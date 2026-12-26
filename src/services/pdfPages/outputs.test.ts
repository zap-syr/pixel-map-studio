import { describe, expect, it } from 'vitest';
import { IMAG_L, MAIN, SCREENS, fhd, mapOf, overviewMap, rotatedMap, screen, slice, uhd, warningsMap } from '../../lib/outputMap/testFixtures';
import type { PdfExportOptions } from '../../types/pdf';
import { createDefaultPdfMetadata, planPdfPages, validatePdfOptions } from '../pdfLayout';
import { getDrawingBounds, getOutputDrawing } from './outputDrawing';
import { countOutputPages, outputSheets, planOutputPages } from './outputs';
import { AREA, COLORS, type Measure, type Sheet } from './sheet';

const measure: Measure = (text, size) => text.length * size * 0.5;

const textsOf = (sheet: Sheet | undefined) =>
  (sheet?.items ?? []).flatMap((i) => (i.kind === 'text' ? [i.text] : []));
const svgOf = (sheet: Sheet | undefined) => sheet?.items.find((i) => i.kind === 'svg');
/** The lowest point of anything on the page. */
const bottomOf = (sheet: Sheet) =>
  Math.max(
    ...sheet.items.map((i) => {
      if (i.kind === 'text') return i.y;
      if (i.kind === 'line') return Math.max(i.y1, i.y2);
      return i.box.y + i.box.h;
    }),
  );

/** One output with `count` slices of one panel each. */
function manySlices(count: number) {
  const slices = Array.from({ length: count }, (_, i) =>
    slice(`s${i}`, MAIN, { col: (i % 40) + 1, row: Math.floor(i / 40) + 1, cols: 1, rows: 1, x: (i % 20) * 192, y: Math.floor(i / 20) * 192 }),
  );
  return mapOf(uhd(1, slices));
}

describe('outputSheets', () => {
  const sheets = outputSheets(measure, rotatedMap(), SCREENS);

  it('gives every output a page with its figures, drawing and table', () => {
    expect(outputSheets(measure, overviewMap(), SCREENS)).toHaveLength(3);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toMatchObject({ title: 'Output map', framed: true });
    expect(textsOf(sheets[0])).toEqual(
      expect.arrayContaining([
        'Map 1 - OUT 3',
        'Output resolution',
        '1920 x 1080 px',
        '60 Hz',
        '77% of the output',
        'IMAG R',
        '4 x 5, columns 1-4, rows 1-5',
        '800, 0, 1000, 800',
        '90 clockwise',
      ]),
    );
  });

  it('draws the output as on the board: 480 x 270 pt for Full HD, centered', () => {
    const svg = svgOf(sheets[0]);
    expect(svg?.kind === 'svg' && svg.box).toEqual({ x: AREA.x + (AREA.w - 480) / 2, y: AREA.y + 70, w: 480, h: 270 });
  });

  it('marks the errors and lists them, and prints the page all the same', () => {
    const pages = outputSheets(measure, warningsMap(), SCREENS);
    expect(pages).toHaveLength(3);
    const second = textsOf(pages[1]);
    expect(second.some((t) => /^\d ERRORS?/.test(t))).toBe(true);
    expect(second).toContain('Error:');
    expect(pages[1]!.items.some((i) => i.kind === 'rect' && i.stroke === COLORS.error)).toBe(true);
    // A clean map has no mark
    expect(textsOf(sheets[0]).some((t) => /ERROR|WARNING/.test(t))).toBe(false);
  });

  it('prints an output without slices and says so', () => {
    const [page] = outputSheets(measure, mapOf(fhd(1)), SCREENS);
    expect(textsOf(page)).toContain('No screen is placed in this output.');
    expect(textsOf(page)).not.toContain('No');
  });

  it('continues a long table with its header and whose it is, inside the page', () => {
    const map = manySlices(60);
    const pages = outputSheets(measure, map, SCREENS);
    expect(pages.length).toBe(countOutputPages(map, SCREENS));
    expect(pages.length).toBeGreaterThan(2);
    expect(textsOf(pages[1])).toEqual(expect.arrayContaining(['Map 1 - OUT 1 - slices (continued)', 'No']));
    const numbers = pages.flatMap(textsOf).filter((t) => /^\d+, \d+, 192, 192$/.test(t));
    // Source and destination of every slice, none lost between the pages
    expect(numbers).toHaveLength(120);
    for (const page of pages) expect(bottomOf(page)).toBeLessThanOrEqual(AREA.y + AREA.h);
  });

  it('keeps everything inside the page for any number of rows', () => {
    for (let count = 1; count <= 45; count++) {
      const map = manySlices(count);
      const pages = outputSheets(measure, map, SCREENS);
      expect(pages.length).toBe(countOutputPages(map, SCREENS));
      for (const page of pages) expect(bottomOf(page)).toBeLessThanOrEqual(AREA.y + AREA.h);
    }
  });

  it('counts the checks it has no room for', () => {
    // Every pair overlaps by another width
    const slices = [1, 2, 4, 8, 16, 32].map((x, i) => slice(`s${i}`, IMAG_L, { x }));
    const [page] = planOutputPages(mapOf(fhd(1, slices)), [IMAG_L]);
    expect(page!.notes.filter((n) => n.lead === 'Error:')).toHaveLength(5);
    expect(page!.notes.at(-1)!.text).toBe('10 more are not listed.');
  });

  it('merges equal check lines', () => {
    const slices = Array.from({ length: 3 }, (_, i) => slice(`s${i}`, IMAG_L, { x: i }));
    const [page] = planOutputPages(mapOf(fhd(1, slices)), [IMAG_L]);
    const errors = page!.notes.filter((n) => n.lead === 'Error:').map((n) => n.text);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/799 x 1000 px \(x2\)$/);
    expect(errors[1]).not.toContain('(x');
  });

  it('starts a continued table with several rows, however many check lines are above it', () => {
    for (let count = 8; count <= 45; count++) {
      const map = manySlices(count);
      // Slices beyond the output: an error each, so the notes are at their longest
      map.outputs[0]!.slices.forEach((s, i) => (s.x = 3840 + i));
      for (const { chunks, fits } of planOutputPages(map, SCREENS)) {
        if (!fits) expect(chunks[0]).toBeGreaterThanOrEqual(4);
      }
      for (const page of outputSheets(measure, map, SCREENS)) {
        expect(bottomOf(page)).toBeLessThanOrEqual(AREA.y + AREA.h);
      }
    }
  });

  it('keeps both names in the title, however long they are', () => {
    const map = mapOf({ ...fhd(1), name: 'Output '.repeat(30) });
    const [page] = outputSheets(measure, { ...map, name: 'Festival '.repeat(30) }, SCREENS);
    const title = textsOf(page)[0]!;
    expect(title).toMatch(/^Festival .*\.\.\. - Output .*\.\.\.$/);
    expect(measure(title, 22, true)).toBeLessThanOrEqual(AREA.w);
  });

  it('says in one line what the drawing leaves out', () => {
    const note = 'Thick edge: top of the screen.';
    expect(textsOf(sheets[0]).some((t) => t.includes(note))).toBe(false);
    const [page] = outputSheets(measure, manySlices(2), SCREENS);
    expect(textsOf(page)).toContain(note);
    // Panels too close together for a number each
    const dots = screen('d', 20, 20, 16);
    const block = Array.from({ length: 36 }, (_, i) =>
      slice(`b${i}`, dots, { col: (i % 6) + 1, row: Math.floor(i / 6) + 1, cols: 1, rows: 1, x: 500 + (i % 6) * 16, y: 500 + Math.floor(i / 6) * 16 }),
    );
    const [crowded] = outputSheets(measure, mapOf(uhd(1, block)), [dots]);
    expect(textsOf(crowded)).toContain(`${note} Slices without a number: see the table.`);
  });
});

describe('output drawing', () => {
  const slot = { x: 0, y: 0, w: 480, h: 270 };

  it('shows what sticks out of the output', () => {
    const output = fhd(1, [slice('a', IMAG_L, { x: -200, y: 200 })]);
    expect(getDrawingBounds(output, [IMAG_L])).toEqual({ x: -200, y: 0, width: 2120, height: 1200 });
    const { svg } = getOutputDrawing(measure, output, [IMAG_L], slot);
    expect(svg).toContain(`stroke="${COLORS.error}"`);
  });

  it('leaves removed panels to the hatching and escapes names', () => {
    const holed = screen('h', 2, 1, 200, { screenName: '<A & "B">', removedPanels: ['1,1'] });
    const { svg } = getOutputDrawing(measure, fhd(1, [slice('a', holed)]), [holed], slot);
    // One panel is filled, the other half of the slice is not
    expect(svg).toContain('<path d="M50 0h50v50h-50z" fill="rgb(');
    expect(svg).toContain('&lt;A');
    expect(svg).not.toContain('<A');
  });

  it('turns the words along a side that stands upright', () => {
    const { svg, wordsDropped } = getOutputDrawing(measure, rotatedMap().outputs[0]!, SCREENS, slot);
    expect(svg).toContain('rotate(90)');
    expect(svg.match(/screen top/g)).toHaveLength(2);
    expect(wordsDropped).toBe(false);
  });

  /** A slice turned by 90 degrees, `width` pt wide on paper, with a long screen name. */
  const turned = (width: number) => {
    // Turned, it is as high as the output, so 480 pt stand for 1920 px: 4 px are 1 pt
    const narrow = screen('n', 4, 1, 270, { panelResY: width * 4, screenName: 'A long screen name' });
    const output = fhd(1, [slice('a', narrow, { rotation: 90 })]);
    return getOutputDrawing(measure, output, [narrow], slot);
  };
  const namePart = /A long|A l/;

  it('keeps the words along a side, and drops them where there is no room', () => {
    const wide = turned(200);
    expect(wide.svg).toContain('screen top');
    expect(wide.svg).toMatch(namePart);
    expect(wide.wordsDropped).toBe(false);

    const none = turned(40);
    expect(none.svg).not.toContain('screen top');
    expect(none.wordsDropped).toBe(true);
    expect(none.svg).toContain('stroke-width="3.5"');
  });

  it('puts the number of a tiny slice beside it and keeps its edge', () => {
    const dot = screen('d', 1, 1, 16);
    const drawn = getOutputDrawing(measure, fhd(1, [slice('a', dot, { x: 100, y: 100 })]), [dot], slot);
    // The slice is 4 pt wide at 25, 25; the number stands to its right
    expect(drawn.svg).toContain('<text x="33.5" y="30"');
    expect(drawn.svg).toContain('stroke-width="2"');
    expect(drawn.wordsDropped).toBe(true);
    expect(drawn.numbersDropped).toBe(false);
  });

  it('hatches an overlap the other way', () => {
    const output = fhd(1, [slice('a', IMAG_L), slice('b', IMAG_L, { x: 400 })]);
    const { svg } = getOutputDrawing(measure, output, [IMAG_L], slot);
    expect(svg).toContain(`stroke="${COLORS.error}" stroke-width="1" fill="none"`);
  });
});

describe('output maps in the document plan', () => {
  const map = overviewMap();
  const options: PdfExportOptions = {
    layoutMode: 'single_per_page',
    selectedScreenIds: [],
    selectedCanvasIds: [],
    selectedCablingIds: [],
    selectedOutputMapIds: [map.id],
    selectedSurfaceIds: [],
    selectedPageIds: [],
    includeCover: false,
    coverKind: 'title',
    coverPictures: [],
    includeDeliverySpec: false,
    paperSize: 'A4',
    linkText: '',
    linkUrl: '',
    metadata: { ...createDefaultPdfMetadata('Arena'), drawnBy: 'Me' },
    units: 'metric',
  };

  it('takes the selected maps that have outputs', () => {
    const empty = { id: 'e', name: 'Empty', outputs: [] };
    const all = { ...options, selectedOutputMapIds: [map.id, 'e'] };
    expect(planPdfPages(all, SCREENS, [], [], [], [map, empty])).toEqual([{ kind: 'outputs', map }]);
    expect(planPdfPages({ ...options, selectedOutputMapIds: [] }, SCREENS, [], [], [], [map])).toEqual([]);
    expect(validatePdfOptions(options, SCREENS, [], [], [], [map])).toEqual([]);
    const nothing = ['Select at least one screen, canvas, cabling plan, output map, surface or custom page.'];
    expect(validatePdfOptions({ ...options, selectedOutputMapIds: [] }, SCREENS, [], [], [], [map])).toEqual(nothing);
    // The list always has the section, so the maps are named without any too
    expect(validatePdfOptions({ ...options, selectedOutputMapIds: [] }, SCREENS, [], [])).toEqual(nothing);
  });
});
