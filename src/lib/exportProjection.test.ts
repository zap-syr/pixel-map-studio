import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SurfaceConfig } from '../types/surface';
import { createDefaultSurface } from './defaults';
import {
  downloadProjectorsPng,
  downloadSurfacesPng,
  getProjectorTargets,
  projectorFileName,
  surfaceFileName,
  uniqueProjectorFileNames,
  uniqueSurfaceFileNames,
} from './exportProjection';
import { recordingContext } from './testCanvas';

const stage = (overrides: Partial<SurfaceConfig> = {}) =>
  createDefaultSurface({ name: 'STAGE WALL', widthM: 25, heightM: 6, pxPerM: 1000 / 6, ...overrides });
const cyc = (overrides: Partial<SurfaceConfig> = {}) =>
  createDefaultSurface({ name: 'CYCLORAMA', widthM: 18, heightM: 4.5, mode: 'projectors', ...overrides });

describe('file names', () => {
  it('name a surface by its size in meters and pixels', () => {
    expect(surfaceFileName(stage(), 'metric')).toBe('Projection-STAGE_WALL-25x6m-4167x1000.png');
    expect(surfaceFileName(stage({ widthM: 6.5, heightM: 4, pxPerM: 100 }), 'metric')).toBe(
      'Projection-STAGE_WALL-6.5x4m-650x400.png',
    );
    expect(surfaceFileName(cyc(), 'metric')).toBe('Projection-CYCLORAMA-18x4.5m-4800x1200.png');
    expect(surfaceFileName(stage({ widthM: 10, heightM: 4, pxPerM: 100 }), 'imperial')).toBe(
      'Projection-STAGE_WALL-32ft10inx13ft1in-1000x400.png',
    );
  });

  it('name a projector by surface, projector and resolution', () => {
    expect(projectorFileName({ surface: cyc(), index: 0 })).toBe('Projection-CYCLORAMA-PJ1-1920x1200.png');
    const named = cyc({ name: ' ', projectorNames: { 2: 'Front / left' } });
    expect(projectorFileName({ surface: named, index: 2 })).toBe('Projection-surface-Front_left-1920x1200.png');
  });

  it('number duplicates, also when they differ only in letter case', () => {
    expect(uniqueSurfaceFileNames([stage(), stage({ name: 'Stage Wall' })], 'metric')).toEqual([
      'Projection-STAGE_WALL-25x6m-4167x1000.png',
      'Projection-Stage_Wall-25x6m-4167x1000-2.png',
    ]);
    const targets = [
      { surface: cyc({ projectorNames: { 0: 'A', 1: 'a' } }), index: 0 },
      { surface: cyc({ projectorNames: { 0: 'A', 1: 'a' } }), index: 1 },
    ];
    expect(uniqueProjectorFileNames(targets)).toEqual([
      'Projection-CYCLORAMA-A-1920x1200.png',
      'Projection-CYCLORAMA-a-1920x1200-2.png',
    ]);
  });

  it('lists the projectors of split surfaces only', () => {
    const targets = getProjectorTargets([stage(), cyc(), cyc({ across: 2, down: 2 })]);
    expect(targets.map((t) => t.index)).toEqual([0, 1, 2, 0, 1, 2, 3]);
  });
});

/** Just enough of the DOM for an export; records the downloads and the canvases. */
function fakeDocument() {
  const downloads: string[] = [];
  const canvases: Array<{ width: number; height: number }> = [];
  vi.stubGlobal('document', {
    createElement(tag: string) {
      if (tag === 'canvas') {
        const rec = recordingContext();
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => rec.ctx,
          toBlob: (done: (blob: Blob) => void) => done(new Blob(['png'])),
        };
        canvases.push(canvas);
        return canvas;
      }
      const link = { href: '', download: '', click: () => downloads.push(link.download), remove: () => undefined };
      return link;
    },
    body: { appendChild: () => undefined },
  });
  return { downloads, canvases };
}

describe('batch export', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('goes on after a surface that is too large, and frees the canvases', async () => {
    const { downloads, canvases } = fakeDocument();
    const progress: number[] = [];
    const huge = stage({ name: 'HUGE', pxPerM: 1000 });
    await expect(downloadSurfacesPng([huge, stage()], 'metric', (done) => progress.push(done))).rejects.toThrow(
      /HUGE.*cannot exceed 16384 px \(got 25000x6000\)/,
    );
    expect(downloads).toEqual(['Projection-STAGE_WALL-25x6m-4167x1000.png']);
    expect(progress).toEqual([1, 2]);
    expect(canvases.map((c) => [c.width, c.height])).toEqual([[0, 0]]);
  });

  it('exports the projectors of a surface that is too large as a whole', async () => {
    const { downloads } = fakeDocument();
    const huge = cyc({ across: 8, down: 1, projectorRes: 'uhd', widthM: 100 });
    await expect(downloadSurfacesPng([huge], 'metric')).rejects.toThrow(/cannot exceed/);
    await downloadProjectorsPng(getProjectorTargets([huge]).slice(0, 2), 'metric');
    expect(downloads).toEqual(['Projection-CYCLORAMA-PJ1-3840x2160.png', 'Projection-CYCLORAMA-PJ2-3840x2160.png']);
  });
});
