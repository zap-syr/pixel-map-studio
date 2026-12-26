import { describe, expect, it } from 'vitest';
import type { OutputMap } from '../types/outputMap';
import { drawOutput, getOutputExportPlan, outputFileName, uniqueOutputFileNames } from './exportOutputs';
import { IMAG_L, IMAG_R, MAIN, SCREENS, fhd, rotatedMap, screen, slice, uhd } from './outputMap/testFixtures';
import { recordingContext } from './testCanvas';

const map = (id: string, name: string, outputs = [fhd(1), uhd(2)]): OutputMap => ({ id, name, outputs });

describe('getOutputExportPlan', () => {
  const maps = [map('a', 'Arena'), map('e', 'Empty', []), map('b', 'Club', [fhd(1)])];
  const plan = (checked: string[], activeId = 'a') => {
    const { targets, label, reason } = getOutputExportPlan(maps, new Set(checked), activeId);
    return [targets.map((t) => `${t.map.id}/${t.output.name}`), label, reason];
  };

  it('takes every output of the checked maps, or of the active one, and names the maps', () => {
    expect(plan([])).toEqual([['a/OUT 1', 'a/OUT 2'], 'Export Arena', undefined]);
    expect(plan(['b', 'a'])).toEqual([['a/OUT 1', 'a/OUT 2', 'b/OUT 1'], 'Export 2 maps', undefined]);
  });

  it('says why there is nothing to export', () => {
    expect(plan([], 'e')).toEqual([[], 'Export Empty', 'Add outputs to the map first']);
    expect(getOutputExportPlan([], new Set(), '')).toEqual({
      targets: [],
      label: 'Export map',
      reason: 'There is no output map yet',
    });
  });
});

describe('output file names', () => {
  it('are Output-{map}-{output}-{WxH}.png', () => {
    expect(outputFileName({ map: map('a', 'Map 1'), output: uhd(2) })).toBe('Output-Map_1-OUT_2-3840x2160.png');
    // Spaces as in the names of screens
    const spaced = { ...fhd(1), name: ' Left  side LED ' };
    expect(outputFileName({ map: map('a', 'Main stage'), output: spaced })).toBe(
      'Output-Main_stage-Left_side_LED-1920x1080.png',
    );
    const blank = { ...fhd(1), name: ' / ' };
    expect(outputFileName({ map: map('a', ''), output: blank })).toBe('Output-map-_-1920x1080.png');
  });

  it('keep the output, size and suffix of long names through the cut of the desktop', () => {
    // Three and two bytes of UTF-8 per character
    const target = { map: map('a', '\u6F22'.repeat(200)), output: { ...fhd(1), name: '\u0416'.repeat(200) } };
    const [first, second] = uniqueOutputFileNames([target, target]);
    expect(first).toBe(`Output-${'\u6F22'.repeat(40)}-${'\u0416'.repeat(40)}-1920x1080.png`);
    expect(second).toBe(`Output-${'\u6F22'.repeat(40)}-${'\u0416'.repeat(40)}-1920x1080-2.png`);
    // electron/fileNames.ts takes 240 bytes before the extension
    expect(new TextEncoder().encode(second!.slice(0, -4)).length).toBeLessThanOrEqual(240);
  });

  it('get a suffix when two maps and outputs are named alike', () => {
    const targets = [map('a', 'Wall'), map('b', 'WALL')].map((m) => ({ map: m, output: fhd(1) }));
    expect(uniqueOutputFileNames(targets)).toEqual([
      'Output-Wall-OUT_1-1920x1080.png',
      'Output-WALL-OUT_1-1920x1080-2.png',
    ]);
  });
});

/** Every canvas made for a slice, with the calls made on it. */
function tiles() {
  const made: Array<{ width: number; height: number; rec: ReturnType<typeof recordingContext> }> = [];
  const create = (width: number, height: number) => {
    const rec = recordingContext();
    made.push({ width, height, rec });
    return { canvas: { width, height } as HTMLCanvasElement, ctx: rec.ctx };
  };
  return { made, create };
}

describe('drawOutput', () => {
  const draw = (output: OutputMap['outputs'][number], transparent = false) => {
    const main = recordingContext();
    const { made, create } = tiles();
    drawOutput(main.ctx, output, SCREENS, { transparent }, create);
    const args = (name: string) => main.calls.filter((c) => c.name === name).map((c) => c.args);
    return { main, made, args };
  };

  it('fills black first, unless the background is transparent', () => {
    expect(draw(fhd(1)).args('fillRect')).toEqual([[0, 0, 1920, 1080]]);
    expect(draw(fhd(1), true).args('fillRect')).toEqual([]);
  });

  it('draws each screen upright and moves its slice into place without smoothing', () => {
    const { made, args, main } = draw(rotatedMap().outputs[0]!);
    expect(made.map((t) => [t.width, t.height])).toEqual([
      [800, 1000],
      [800, 1000],
    ]);
    // IMAG R at 800, 0, turned by 90 degrees: its top edge is at the right
    expect(args('transform')).toEqual([
      [1, 0, 0, 1, 0, 0],
      [0, 1, -1, 0, 1800, 0],
    ]);
    expect(args('drawImage').map((a) => a.slice(1))).toEqual([
      [0, 0, 800, 1000, 0, 0, 800, 1000],
      [0, 0, 800, 1000, 0, 0, 800, 1000],
    ]);
    expect(main.values('imageSmoothingEnabled')).toEqual([false, false]);
  });

  it('copies the visible part from the whole screen, drawn once for all its slices', () => {
    // The right half of MAIN, 600 px beyond the left edge and far beyond the right one, and a second slice of it
    const output = fhd(1, [
      slice('a', MAIN, { col: 21, cols: 20, x: -600, y: 100 }),
      slice('b', MAIN, { cols: 1, rows: 1, x: 0, y: 0 }),
    ]);
    const { made, args } = draw(output);
    expect(made.map((t) => [t.width, t.height])).toEqual([[7680, 1920]]);
    // 20 columns of 192 px are 3840 px into the screen, plus the 600 px that are cut off
    expect(args('drawImage')[0]!.slice(1)).toEqual([4440, 0, 1920, 980, 4440, 0, 1920, 980]);
  });

  it('draws only the part of a screen too large for a canvas', () => {
    const huge = screen('huge', 200, 1, 192);
    const output = fhd(1, [slice('a', huge, { x: -1000 })]);
    const main = recordingContext();
    const { made, create } = tiles();
    drawOutput(main.ctx, output, [huge], { transparent: true }, create);
    expect(made.map((t) => [t.width, t.height])).toEqual([[1920, 192]]);
    expect(made[0]!.rec.calls[0]).toEqual({ name: 'translate', args: [-1000, -0] });
    expect(main.calls.find((c) => c.name === 'drawImage')!.args.slice(1, 5)).toEqual([0, 0, 1920, 192]);
  });

  it('lets the canvas of a screen go after its last slice', () => {
    const output = fhd(1, [slice('a', IMAG_L), slice('b', IMAG_L, { x: 800 }), slice('c', IMAG_R, { x: 100 })]);
    const canvases: HTMLCanvasElement[] = [];
    const widthsBefore: number[][] = [];
    drawOutput(recordingContext().ctx, output, SCREENS, { transparent: true }, (width, height) => {
      widthsBefore.push(canvases.map((c) => c.width));
      const canvas = { width, height } as HTMLCanvasElement;
      canvases.push(canvas);
      return { canvas, ctx: recordingContext().ctx };
    });
    // IMAG L is drawn once and is gone before IMAG R is drawn
    expect(widthsBefore).toEqual([[], [0]]);
    expect(canvases.map((c) => c.width)).toEqual([0, 0]);
  });

  it('leaves out a slice that is wholly outside', () => {
    const output = fhd(1, [slice('a', MAIN, { x: 5000 })]);
    expect(draw(output).made).toEqual([]);
  });
});
