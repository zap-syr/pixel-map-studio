import { describe, expect, it } from 'vitest';
import { NOTICE_MAX_LENGTH } from '../types/pdf';
import { DEFAULT_NOTICE } from './pdfLayout';
import { createDefaultPdfSettings, sanitizePdfSettings } from './pdfSettings';

describe('sanitizePdfSettings', () => {
  it('has defaults for the cover, the test pictures and the title block', () => {
    expect(createDefaultPdfSettings('X')).toMatchObject({
      includeCover: false,
      coverKind: 'title',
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
      includeCover: true,
      coverKind: 'full',
      linkText: '',
      linkUrl: 'https://example.com',
      metadata: { client: 'Client', notice: '' },
    });
    expect(settings).toMatchObject({
      includeCover: true,
      coverKind: 'full',
      linkText: '',
      linkUrl: 'https://example.com',
      metadata: { client: 'Client', notice: '' },
    });
    const broken = sanitizePdfSettings({
      includeCover: 'yes',
      coverKind: 'poster',
      linkText: 5,
      linkUrl: null,
      metadata: { client: {}, notice: 7 },
    });
    expect(broken).toEqual(createDefaultPdfSettings());
    const long = sanitizePdfSettings({ metadata: { notice: 'x'.repeat(1000) } });
    expect(long.metadata.notice).toHaveLength(NOTICE_MAX_LENGTH);
  });
});
