import { describe, expect, it } from 'vitest';
import { isSlowPng } from './pdfImages';
import { encodeRgbPng } from './rgbPng';

describe('encodeRgbPng', () => {
  it('writes an RGB PNG that decodes to the same colors', async () => {
    // 2 x 2: red, green / blue, gray; the second row checks the difference filter including wrap around
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 128, 128, 128, 255]);
    const bytes = new Uint8Array(await (await encodeRgbPng(rgba, 2, 2)).arrayBuffer());
    const view = new DataView(bytes.buffer);
    expect([...bytes.slice(1, 4)]).toEqual([80, 78, 71]);
    expect([view.getUint32(16), view.getUint32(20), bytes[24], bytes[25]]).toEqual([2, 2, 8, 2]);
    expect(isSlowPng(`data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`)).toBe(false);

    const length = view.getUint32(33);
    const stream = new Blob([bytes.slice(41, 41 + length)]).stream().pipeThrough(new DecompressionStream('deflate'));
    const raw = new Uint8Array(await new Response(stream).arrayBuffer());
    expect([...raw]).toEqual([2, 255, 0, 0, 0, 255, 0, 2, 1, 0, 255, 128, 129, 128]);
  });

  it('ends with the standard IEND chunk and its checksum', async () => {
    const bytes = new Uint8Array(await (await encodeRgbPng(new Uint8ClampedArray(4), 1, 1)).arrayBuffer());
    expect([...bytes.slice(-12)]).toEqual([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  });
});
