import { describe, expect, it } from 'vitest';
import type { CanvasItem, CanvasProject } from '../types/canvas';
import { createDefaultCover } from './customPages';
import { createDefaultPattern } from './defaults';
import {
  captureCanvasDeletion,
  captureItemsDeletion,
  capturePictureDeletion,
  captureScreensDeletion,
  describeDeletion,
  type DeletableState,
  type Deletion,
} from './deletion';

const screen = (id: string) => createDefaultPattern({ id, screenName: id.toUpperCase() });
const item = (screenId: string, x = 0): CanvasItem => ({ id: `i${screenId}`, patternId: screenId, x, y: 0 });
const canvas = (id: string, ...items: CanvasItem[]): CanvasProject => ({ id, name: id, items });

function make(ids: string[], extra: Partial<DeletableState> = {}): DeletableState {
  return {
    patterns: ids.map(screen),
    activeId: ids[0] ?? '',
    canvases: [canvas('c1')],
    surfaces: [],
    activeSurfaceId: '',
    outputMaps: [],
    customPages: [],
    cover: createDefaultCover(),
    ...extra,
  };
}

const without = (state: DeletableState, ...ids: string[]): DeletableState => {
  const patterns = state.patterns.filter((p) => !ids.includes(p.id));
  return { ...state, patterns, activeId: ids.includes(state.activeId) ? (patterns[0]?.id ?? '') : state.activeId };
};

function record(deletion: Deletion | null): Deletion {
  if (!deletion) throw new Error('nothing was recorded');
  return deletion;
}

describe('what a deletion records', () => {
  it('records nothing when nothing was removed', () => {
    const s = make(['a', 'b']);
    expect(captureScreensDeletion(1, s, s)).toBeNull();
    expect(captureItemsDeletion(1, s, s)).toBeNull();
    expect(captureCanvasDeletion(1, s, s)).toBeNull();
    expect(capturePictureDeletion(1, s, s, null)).toBeNull();
  });

  it('records the list selection only when the deletion changed it', () => {
    const before = make(['a', 'b', 'c']);
    const selection = { selected: ['a', 'c'], anchorId: 'c' };
    const unchanged = record(captureScreensDeletion(1, before, without(before, 'b'), selection));
    const changed = record(captureScreensDeletion(1, before, without(before, 'c'), selection));
    expect(unchanged.kind === 'screens' && unchanged.listSelection).toBeNull();
    expect(changed.kind === 'screens' && changed.listSelection).toEqual(selection);
  });

  it('keeps the canvas and its tick, and the place of a picture', () => {
    const before = make(['a'], {
      canvases: [canvas('c1'), canvas('c2', item('a'))],
      cover: { ...createDefaultCover(), pictures: ['x', 'y'].map((id) => ({ id, dataUrl: 'data:x', width: 1, height: 1 })) },
    });
    const gone = { ...before, canvases: [canvas('c1')] };
    expect(captureCanvasDeletion(1, before, gone, true)).toMatchObject({ canvas: { id: 'c2' }, checked: true });
    const picture = { ...before, cover: { ...before.cover, pictures: before.cover.pictures.slice(0, 1) } };
    expect(capturePictureDeletion(1, before, picture, null)).toMatchObject({ holder: null, index: 1 });
  });
});

describe('toast text', () => {
  it('names one object and counts several', () => {
    const before = make(['a', 'b', 'c']);
    const one = record(captureScreensDeletion(1, before, without(before, 'b')));
    const two = record(captureScreensDeletion(2, before, without(before, 'b', 'c')));
    expect(describeDeletion(one)).toEqual({ before: 'Deleted "', name: 'B', after: '"' });
    expect(describeDeletion(two).before).toBe('Deleted 2 screens');
  });

  it('counts screens taken off a canvas', () => {
    const before = make(['a', 'b'], { canvases: [canvas('c1', item('a'), item('b'))] });
    const after = { ...before, canvases: [canvas('c1')] };
    expect(describeDeletion(record(captureItemsDeletion(1, before, after)))).toEqual({
      before: 'Removed 2 screens from the canvas',
      name: '',
      after: '',
    });
  });

  it('calls an unnamed object Untitled', () => {
    const before = make(['a'], { canvases: [canvas('c1'), { ...canvas('c2'), name: '' }] });
    const after = { ...before, canvases: [canvas('c1')] };
    expect(describeDeletion(record(captureCanvasDeletion(1, before, after))).name).toBe('Untitled');
  });
});
