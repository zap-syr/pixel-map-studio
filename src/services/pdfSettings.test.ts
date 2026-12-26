import { afterAll, describe, expect, it, vi } from 'vitest';
import { hasSaveFailure } from '../lib/saveFailures';
import { NOTICE_MAX_LENGTH } from '../types/pdf';
import { DEFAULT_NOTICE } from './pdfLayout';
import {
  createDefaultPdfSettings, loadPdfSettings, sanitizePdfSettings, savePdfSettings, watchPdfSettings,
} from './pdfSettings';

describe('watchPdfSettings', () => {
  it('tells of what another tab has done to them, until it is stopped', () => {
    const target = new EventTarget();
    const listener = vi.fn();
    const stop = watchPdfSettings(listener, target);
    const write = (key: string | null) => target.dispatchEvent(Object.assign(new Event('storage'), { key }));
    write('pixelmap-studio:pdf-settings');
    write('pixelmap-studio:project');
    write(null);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    write(null);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('settings the storage does not take', () => {
  afterAll(() => vi.unstubAllGlobals());

  it('stay until the app closes, or until a write succeeds', () => {
    let full = true;
    let stored: string | null = null;
    vi.stubGlobal('localStorage', {
      getItem: () => stored,
      setItem: (_key: string, value: string) => {
        if (full) throw new Error('full');
        stored = value;
      },
    });
    const settings = createDefaultPdfSettings();
    const next = { ...settings, metadata: { ...settings.metadata, companyName: 'Rental' } };
    expect(savePdfSettings(next)).toBe(false);
    expect(loadPdfSettings().metadata.companyName).toBe('Rental');
    expect(hasSaveFailure()).toBe(true);
    full = false;
    expect(savePdfSettings(loadPdfSettings())).toBe(true);
    expect(stored).toContain('Rental');
    expect(hasSaveFailure()).toBe(false);
  });
});

describe('sanitizePdfSettings', () => {
  it('has defaults for the test pictures and the title block', () => {
    expect(createDefaultPdfSettings('X')).toMatchObject({
      linkText: 'Pixel Grids',
      linkUrl: '',
      metadata: { client: '', notice: DEFAULT_NOTICE },
    });
  });

  it('ignores the fields of the removed custom frame', () => {
    const stored = { paperSize: 'A3', frameMarginMm: 20, customFrameDataUrl: 'data:image/png;base64,AAAA' };
    const settings = sanitizePdfSettings(stored);
    expect(settings.paperSize).toBe('A3');
    expect(settings).not.toHaveProperty('customFrameDataUrl');
    expect(settings).not.toHaveProperty('frameMarginMm');
  });

  it('keeps valid values and replaces malformed ones', () => {
    const settings = sanitizePdfSettings({
      linkText: '',
      linkUrl: 'https://example.com',
      metadata: { client: 'Client', notice: '' },
    });
    expect(settings).toMatchObject({
      linkText: '',
      linkUrl: 'https://example.com',
      metadata: { client: 'Client', notice: '' },
    });
    // The cover moved into the project
    expect(sanitizePdfSettings({ includeCover: true })).not.toHaveProperty('includeCover');
    const broken = sanitizePdfSettings({
      linkText: 5,
      linkUrl: null,
      metadata: { client: {}, notice: 7 },
    });
    expect(broken).toEqual(createDefaultPdfSettings());
    const long = sanitizePdfSettings({ metadata: { notice: 'x'.repeat(1000) } });
    expect(long.metadata.notice).toHaveLength(NOTICE_MAX_LENGTH);
  });
});
