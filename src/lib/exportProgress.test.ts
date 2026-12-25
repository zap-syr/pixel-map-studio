import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportSaving, savingText } from './exportProgress';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('savingText', () => {
  it('names the download in the web, where the browser saves the file', () => {
    expect(savingText(3, 10)).toBe('Downloading 3 / 10...');
  });

  it('says "Saving" in the desktop app', () => {
    vi.stubGlobal('window', { screenmapDesktop: {} });
    expect(savingText(3, 10)).toBe('Saving 3 / 10...');
  });
});

describe('reportSaving', () => {
  it('names the next file and nothing after the last one', () => {
    const setProgress = vi.fn();
    const report = reportSaving(setProgress);
    report(1, 2);
    report(2, 2);
    expect(setProgress.mock.calls).toEqual([['Downloading 2 / 2...']]);
  });
});
