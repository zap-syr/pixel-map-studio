import { afterEach, describe, expect, it, vi } from 'vitest';
import { DONE_VISIBLE_MS, dismissCanvasExportError, getCanvasExportState, runCanvasExport } from './canvasExportStore';

afterEach(() => {
  vi.useRealTimers();
});

describe('runCanvasExport', () => {
  it('says "Done" in the desktop app, where the files are written by then', async () => {
    vi.stubGlobal('window', { screenmapDesktop: {} });
    await runCanvasExport('batch', async () => {});
    expect(getCanvasExportState().progress).toBe('Done');
    vi.unstubAllGlobals();
  });

  it('says that downloads have started, keeps that for a moment and then clears it', async () => {
    vi.useFakeTimers();
    await runCanvasExport('batch', async (setProgress) => {
      setProgress('Saving 1 / 2...');
      expect(getCanvasExportState()).toEqual({ job: 'batch', progress: 'Saving 1 / 2...', error: null });
    });
    expect(getCanvasExportState()).toEqual({ job: null, progress: 'Downloads started', error: null });
    vi.advanceTimersByTime(DONE_VISIBLE_MS + 1);
    expect(getCanvasExportState()).toEqual({ job: null, progress: null, error: null });
  });

  it('holds the label of the job only while it runs', async () => {
    await runCanvasExport(
      'single',
      async (setProgress) => {
        setProgress('Rendering...');
        expect(getCanvasExportState().label).toBe('Export GRID 1');
      },
      'Export GRID 1',
    );
    expect(getCanvasExportState().label).toBeUndefined();
  });

  it('refuses a second export while one is running', async () => {
    let release: () => void = () => {};
    const first = runCanvasExport(
      'batch',
      () => new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const work = vi.fn(async () => {});
    expect(await runCanvasExport('single', work)).toBe(false);
    expect(await runCanvasExport('batch', work)).toBe(false);
    expect(work).not.toHaveBeenCalled();
    release();
    expect(await first).toBe(true);
    expect(getCanvasExportState().job).toBeNull();
  });

  it('keeps the error until the next export starts', async () => {
    vi.useFakeTimers();
    await runCanvasExport('single', async () => {
      throw new Error('Canvas is too large');
    });
    expect(getCanvasExportState()).toEqual({ job: null, progress: null, error: 'Canvas is too large' });
    await runCanvasExport('single', async () => {});
    expect(getCanvasExportState()).toEqual({ job: null, progress: null, error: null });
  });

  it('clears a dismissed error', async () => {
    await runCanvasExport('single', async () => {
      throw new Error('Canvas is too large');
    });
    dismissCanvasExportError();
    expect(getCanvasExportState()).toEqual({ job: null, progress: null, error: null });
  });
});
