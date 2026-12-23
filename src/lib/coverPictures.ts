/**
 * The uploaded pictures of the PDF, of the cover and of the custom pages: reading a file, scaling it to print
 * size (once, when it is added) and the operations on a list of pictures.
 */
import type { CoverPicture } from '../types/pdf';
import { blobToDataUrl, checkImageFile } from './imageFile';
import { encodeRgbPng } from './rgbPng';

const MAX_PICTURE_FILE_BYTES = 20 * 1024 * 1024;

/** A full A3 page is covered at about 200 dpi; no side gets longer than the last value. */
const PRINT_W = 3500;
const PRINT_H = 2475;
const MAX_SIDE = 5000;
/** The long side of a page picture, as much as an A3 page takes (see getPrintImageSide). */
const PAGE_MAX_SIDE = 3500;
/** An opaque lossless picture larger than this is stored as JPEG, so the PDF stays reasonably small. */
const MAX_PNG_BYTES = 3 * 1024 * 1024;
const JPEG_QUALITY = 0.92;

interface Size {
  width: number;
  height: number;
}

const scaled = (width: number, height: number, scale: number): Size => ({
  width: Math.max(1, Math.round(width * scale)),
  height: Math.max(1, Math.round(height * scale)),
});

/** The size a cover picture is stored at: never enlarged, and still large enough to fill the page when cropped. */
export function getCoverPictureSize(width: number, height: number): Size {
  return scaled(width, height, Math.min(1, Math.max(PRINT_W / width, PRINT_H / height), MAX_SIDE / Math.max(width, height)));
}

/** The size a page picture is stored at: never enlarged. */
export function getPagePictureSize(width: number, height: number): Size {
  return scaled(width, height, Math.min(1, PAGE_MAX_SIDE / Math.max(width, height)));
}

export function addPictures<T>(list: readonly T[], added: readonly T[], max: number): T[] {
  return [...list, ...added.slice(0, Math.max(0, max - list.length))];
}

export function removePicture<T extends { id: string }>(list: readonly T[], id: string): T[] {
  return list.filter((p) => p.id !== id);
}

/** Swaps the picture with its neighbor; nothing happens at either end. */
export function movePicture<T extends { id: string }>(list: readonly T[], id: string, step: -1 | 1): T[] {
  const from = list.findIndex((p) => p.id === id);
  const next = [...list];
  const a = next[from];
  const b = next[from + step];
  if (a && b) {
    next[from] = b;
    next[from + step] = a;
  }
  return next;
}

/** A replaced picture keeps its place. */
export function replacePicture<T extends { id: string }>(list: readonly T[], id: string, picture: T): T[] {
  return list.map((p) => (p.id === id ? picture : p));
}

function hasTransparency(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) return true;
  return false;
}

/**
 * The picture at the stored size as a data URL. PNG stays PNG, so the edges of a mask stay clean; with `alpha`
 * its transparency is kept, without it the picture is flattened on white.
 */
async function encode(bitmap: ImageBitmap, type: string, { width, height }: Size, alpha: boolean): Promise<string> {
  const canvas = document.createElement('canvas');
  try {
    canvas.width = width;
    canvas.height = height;
    const png = type === 'image/png';
    const keepAlpha = alpha && png;
    const ctx = canvas.getContext('2d', { alpha: keepAlpha, willReadFrequently: true });
    if (!ctx) throw new Error('The image could not be processed.');
    if (!keepAlpha) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);

    if (png) {
      const { data } = ctx.getImageData(0, 0, width, height);
      if (keepAlpha && hasTransparency(data)) return canvas.toDataURL('image/png');
      if (typeof CompressionStream !== 'undefined') {
        const encoded = await encodeRgbPng(data, width, height);
        if (encoded.size <= MAX_PNG_BYTES) return await blobToDataUrl(encoded);
      }
    }
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Reads a PNG or JPEG file and keeps the orientation of its EXIF data; `handle` gets the decoded picture. */
async function readPicture<T>(file: File, handle: (bitmap: ImageBitmap, type: string) => Promise<T>): Promise<T> {
  const image = await checkImageFile(file, MAX_PICTURE_FILE_BYTES);
  const bitmap = await createImageBitmap(image);
  try {
    return await handle(bitmap, image.type);
  } finally {
    bitmap.close();
  }
}

/** A cover picture: scaled to print size on white. */
export function loadCoverPicture(file: File): Promise<CoverPicture> {
  return readPicture(file, async (bitmap, type) => {
    const size = getCoverPictureSize(bitmap.width, bitmap.height);
    return { id: crypto.randomUUID(), dataUrl: await encode(bitmap, type, size, false), ...size };
  });
}

/** A picture of a custom page: its data at print size with transparency, and the size of the original file. */
export function loadPageFile(file: File) {
  return readPicture(file, async (bitmap, type) => ({
    id: crypto.randomUUID(),
    fileName: file.name,
    width: bitmap.width,
    height: bitmap.height,
    dataUrl: await encode(bitmap, type, getPagePictureSize(bitmap.width, bitmap.height), true),
  }));
}
