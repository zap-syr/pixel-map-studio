/**
 * Minimal PNG encoder without an alpha channel. Browsers write RGBA even for an opaque canvas, and pdfmake
 * then decodes, splits and recompresses the image in JS; an RGB PNG goes into the PDF as it is.
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** "Up" filter: each row is stored as the difference to the row above, which suits flat test patterns. */
const FILTER_UP = 2;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = (CRC_TABLE[(crc ^ bytes[i]!) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Length, type, data and checksum. */
function chunk(type: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** The filtered scanlines of the RGB image, the alpha bytes of `rgba` are dropped. */
function filterRows(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array<ArrayBuffer> {
  const stride = width * 3 + 1;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    let to = y * stride;
    out[to++] = FILTER_UP;
    let from = y * width * 4;
    for (let x = 0; x < width; x++, from += 4) {
      for (let c = 0; c < 3; c++) {
        // The typed array wraps the difference to a byte
        out[to++] = rgba[from + c]! - (y > 0 ? rgba[from + c - width * 4]! : 0);
      }
    }
  }
  return out;
}

/** Encodes opaque RGBA pixels (as from `getImageData`) as an 8 bit RGB PNG. */
export async function encodeRgbPng(rgba: Uint8ClampedArray, width: number, height: number): Promise<Blob> {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  // Bit depth 8, color type 2 (RGB), default compression and filter, not interlaced
  header.set([8, 2, 0, 0, 0], 8);

  // Native zlib stream, compressed off the main thread
  const compressed = new Blob([filterRows(rgba, width, height)]).stream().pipeThrough(new CompressionStream('deflate'));
  const data = new Uint8Array(await new Response(compressed).arrayBuffer());

  return new Blob([new Uint8Array(SIGNATURE), chunk('IHDR', header), chunk('IDAT', data), chunk('IEND', new Uint8Array(0))], {
    type: 'image/png',
  });
}
