import { describe, expect, it } from 'vitest';
import type { CanvasProject } from '../types/canvas';
import { createDefaultPattern } from './defaults';
import { canvasFileName, getCanvasExportSize, uniqueCanvasFileNames } from './exportCanvas';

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
});
