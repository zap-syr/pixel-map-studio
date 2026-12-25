import { describe, expect, it } from 'vitest';
import type { CanvasProject } from '../types/canvas';
import { createDefaultPattern } from './defaults';
import { canvasFileName, getCanvasExportPlan, getCanvasExportSize, uniqueCanvasFileNames } from './exportCanvas';

const pattern = createDefaultPattern({ id: 'p', cols: 2, rows: 1, panelResX: 100, panelResY: 50 });

function canvas(id: string, name: string, items: CanvasProject['items'] = []): CanvasProject {
  return { id, name, items };
}

const withScreen = (id: string, name: string) => canvas(id, name, [{ id: `i-${id}`, patternId: 'p', x: 0, y: 0 }]);

describe('getCanvasExportSize', () => {
  it('is the total resolution of the placed screens, null for an empty canvas', () => {
    expect(getCanvasExportSize(withScreen('a', 'A'), [pattern])).toEqual({ width: 200, height: 50 });
    expect(getCanvasExportSize(canvas('b', 'B'), [pattern])).toBeNull();
  });
});

describe('getCanvasExportPlan', () => {
  const list = [withScreen('a', 'Wall'), canvas('e', 'Empty'), withScreen('b', 'Side'), canvas('f', 'Blank')];
  const plan = (checked: string[], activeId = 'a') => {
    const { targets, label } = getCanvasExportPlan(list, [pattern], new Set(checked), activeId);
    return [targets.map((c) => c.id), label];
  };

  it('skips empty canvases and does not count them', () => {
    expect(plan(['a', 'e', 'b'])).toEqual([['a', 'b'], 'Export 2 canvases']);
    expect(plan(['e', 'b'])).toEqual([['b'], 'Export Side']);
  });

  it('takes the active canvas when none is checked', () => {
    expect(plan([], 'b')).toEqual([['b'], 'Export Side']);
  });

  it('has no target when everything picked is empty, and still names it', () => {
    expect(plan([], 'e')).toEqual([[], 'Export Empty']);
    expect(plan(['f'])).toEqual([[], 'Export Blank']);
    expect(plan(['e', 'f'])).toEqual([[], 'Export 2 canvases']);
  });
});

describe('uniqueCanvasFileNames', () => {
  it('names files Grid-{name}-{WxH}.png', () => {
    expect(uniqueCanvasFileNames([withScreen('a', 'Main wall')], [pattern])).toEqual(['Grid-Main_wall-200x50.png']);
    expect(canvasFileName(withScreen('a', 'Main wall'), 200, 50)).toBe('Grid-Main_wall-200x50.png');
  });

  it('adds a numeric suffix to repeated names', () => {
    const names = uniqueCanvasFileNames(
      [withScreen('a', 'Wall'), withScreen('b', 'Wall'), withScreen('c', 'Other'), withScreen('d', 'Wall')],
      [pattern],
    );
    expect(names).toEqual(['Grid-Wall-200x50.png', 'Grid-Wall-200x50-2.png', 'Grid-Other-200x50.png', 'Grid-Wall-200x50-3.png']);
  });

  it('treats names that differ only in letter case as repeated', () => {
    const names = uniqueCanvasFileNames([withScreen('a', 'Wall'), withScreen('b', 'WALL')], [pattern]);
    expect(names).toEqual(['Grid-Wall-200x50.png', 'Grid-WALL-200x50-2.png']);
  });

  it('gives no name twice where a template leaves a suffix of its own in the way', () => {
    const named = { template: '{name}', project: '', date: '' };
    const names = (...screens: string[]) =>
      uniqueCanvasFileNames(screens.map((name, i) => withScreen(String(i), name)), [pattern], named);
    expect(names('A', 'A', 'A-2')).toEqual(['A.png', 'A-2.png', 'A-2-2.png']);
    expect(names('A-2', 'a', 'A', 'A')).toEqual(['A-2.png', 'a.png', 'A-3.png', 'A-4.png']);
  });
});
