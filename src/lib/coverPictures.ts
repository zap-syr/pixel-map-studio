/**
 * The pictures of the PDF cover. They live in this module, so they survive closing the dialog; they are too
 * large for localStorage. Each one is scaled to print size once, when it is added.
 */
import { MAX_COVER_PICTURES, type CoverPicture } from '../types/pdf';
import { blobToDataUrl, checkImageFile } from './imageFile';
import { encodeRgbPng } from './rgbPng';

const MAX_COVER_FILE_BYTES = 20 * 1024 * 1024;

/** A full A3 page is covered at about 200 dpi; no side gets longer than the last value. */
const PRINT_W = 3500;
const PRINT_H = 2475;
const MAX_SIDE = 5000;
/** A lossless picture larger than this is stored as JPEG, so the PDF stays reasonably small. */
const MAX_PNG_BYTES = 3 * 1024 * 1024;
const JPEG_QUALITY = 0.92;

/** The size a picture is stored at: never enlarged, and still large enough to fill the page when cropped. */
export function getCoverPictureSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, Math.max(PRINT_W / width, PRINT_H / height), MAX_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function addPicture(list: readonly CoverPicture[], picture: CoverPicture): CoverPicture[] {
  return list.length < MAX_COVER_PICTURES ? [...list, picture] : [...list];
}

export function removePicture(list: readonly CoverPicture[], id: string): CoverPicture[] {
  return list.filter((p) => p.id !== id);
}

/** Swaps the picture with its neighbor; nothing happens at either end. */
export function movePicture(list: readonly CoverPicture[], id: string, step: -1 | 1): CoverPicture[] {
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
export function replacePicture(list: readonly CoverPicture[], id: string, picture: CoverPicture): CoverPicture[] {
  return list.map((p) => (p.id === id ? picture : p));
}

let pictures: readonly CoverPicture[] = [];
const listeners = new Set<() => void>();

export const coverPictureStore = {
  get: () => pictures,
  update(change: (list: readonly CoverPicture[]) => CoverPicture[]): void {
    pictures = change(pictures);
    for (const listener of [...listeners]) listener();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** Reads a PNG or JPEG file, scales it to print size on white and keeps the orientation of its EXIF data. */
export async function loadCoverPicture(file: File): Promise<CoverPicture> {
  const bitmap = await createImageBitmap(await checkImageFile(file, MAX_COVER_FILE_BYTES));
  const canvas = document.createElement('canvas');
  try {
    const { width, height } = getCoverPictureSize(bitmap.width, bitmap.height);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!ctx) throw new Error('The image could not be processed.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);

    let dataUrl = '';
    if (file.type === 'image/png' && typeof CompressionStream !== 'undefined') {
      const png = await encodeRgbPng(ctx.getImageData(0, 0, width, height).data, width, height);
      if (png.size <= MAX_PNG_BYTES) dataUrl = await blobToDataUrl(png);
    }
    dataUrl ||= canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    return { id: crypto.randomUUID(), dataUrl, width, height };
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
