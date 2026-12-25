import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectImageType, readImageAsDataUrl, scaleDownImage } from './imageFile';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
// "RIFF....WEBP"
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];

describe('detectImageType', () => {
  it('knows PNG and JPEG by their first bytes', () => {
    expect(detectImageType(new Uint8Array(PNG))).toBe('image/png');
    expect(detectImageType(new Uint8Array(JPEG))).toBe('image/jpeg');
    expect(detectImageType(new Uint8Array(WEBP))).toBeNull();
    expect(detectImageType(new Uint8Array(PNG.slice(0, 4)))).toBeNull();
    expect(detectImageType(new Uint8Array())).toBeNull();
  });
});

describe('scaleDownImage', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A picture of this size that the canvas writes with `bytes` characters of data. */
  function stub(width: number, height: number, bytes: number | ((width: number, height: number) => number)) {
    const toDataURL = vi.fn((type: string) => {
      const length = typeof bytes === 'number' ? bytes : bytes(canvas.width, canvas.height);
      return `data:${type};base64,${'s'.repeat(length)}`;
    });
    const drawImage = vi.fn();
    const canvas = { width: 0, height: 0, toDataURL, getContext: () => ({ drawImage }) };
    const createElement = vi.fn(() => canvas);
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        naturalWidth = width;
        naturalHeight = height;
        decode = () => Promise.resolve();
      },
    );
    vi.stubGlobal('document', { createElement });
    return { toDataURL, drawImage, createElement };
  }

  const original = (type: string) => `data:${type};base64,${'o'.repeat(100)}`;

  it('leaves a small picture as it is', async () => {
    const { createElement } = stub(512, 100, 1);
    expect(await scaleDownImage(original('image/png'), 512)).toBe(original('image/png'));
    expect(createElement).not.toHaveBeenCalled();
  });

  it('brings the longest side down and keeps the type', async () => {
    for (const type of ['image/png', 'image/jpeg']) {
      const { drawImage, toDataURL } = stub(1000, 2048, 10);
      expect(await scaleDownImage(original(type), 512)).toContain(`data:${type};base64,sss`);
      expect(drawImage.mock.calls[0]?.slice(1)).toEqual([0, 0, 250, 512]);
      expect(toDataURL.mock.calls[0]?.[0]).toBe(type);
    }
  });

  it('keeps the original where the scaled one is not smaller', async () => {
    stub(2048, 2048, 500);
    expect(await scaleDownImage(original('image/png'), 512)).toBe(original('image/png'));
  });

  it('scales a picture within the side further while its data is too long', async () => {
    // As noise does: the data is as long as the picture has pixels
    const { drawImage } = stub(500, 250, (width, height) => width * height);
    const url = `data:image/png;base64,${'o'.repeat(125_000)}`;
    const small = await scaleDownImage(url, 512, 60_000);
    expect(small.length).toBeLessThanOrEqual(60_000);
    expect(drawImage).toHaveBeenCalled();
    expect(await scaleDownImage(url, 512, 200_000)).toBe(url);
  });
});

describe('readImageAsDataUrl', () => {
  it('rejects a WebP that was renamed to .png', async () => {
    const file = new File([new Uint8Array(WEBP)], 'logo.png', { type: 'image/png' });
    await expect(readImageAsDataUrl(file)).rejects.toThrow('Only PNG and JPEG images are supported.');
  });
});
