import { describe, expect, it } from 'vitest';
import { detectImageType, readImageAsDataUrl } from './imageFile';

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

describe('readImageAsDataUrl', () => {
  it('rejects a WebP that was renamed to .png', async () => {
    const file = new File([new Uint8Array(WEBP)], 'logo.png', { type: 'image/png' });
    await expect(readImageAsDataUrl(file)).rejects.toThrow('Only PNG and JPEG images are supported.');
  });
});
