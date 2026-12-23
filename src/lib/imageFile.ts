const ALLOWED_TYPES = ['image/png', 'image/jpeg'];
export const MAX_IMAGE_BYTES = 1024 * 1024;

const UNSUPPORTED = 'Only PNG and JPEG images are supported.';

const SIGNATURES: ReadonlyArray<{ type: string; bytes: readonly number[] }> = [
  { type: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
];

/** The type by the first bytes of a file; null when it is neither PNG nor JPEG. */
export function detectImageType(head: Uint8Array): string | null {
  return SIGNATURES.find((s) => s.bytes.every((byte, i) => head[i] === byte))?.type ?? null;
}

/** A damaged file can carry the right signature, so the content is also decoded. */
async function assertDecodable(file: Blob): Promise<void> {
  try {
    (await createImageBitmap(file)).close();
  } catch {
    throw new Error('The image file could not be read.');
  }
}

const formatLimit = (bytes: number) =>
  bytes > MAX_IMAGE_BYTES ? `${Math.round(bytes / MAX_IMAGE_BYTES)} MB` : `${Math.round(bytes / 1024)} KB`;

/**
 * A PNG or JPEG file up to `maxBytes` as a blob of its real type; rejects with a readable message otherwise.
 */
export async function checkImageFile(file: File, maxBytes: number): Promise<Blob> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error(UNSUPPORTED);
  }
  if (file.size > maxBytes) {
    throw new Error(`The image is too large (limit ${formatLimit(maxBytes)}).`);
  }
  // The file type comes from the extension: a renamed WebP would pass and then fail the PDF build
  const type = detectImageType(new Uint8Array(await file.slice(0, 8).arrayBuffer()));
  if (!type) throw new Error(UNSUPPORTED);
  const image = file.slice(0, file.size, type);
  await assertDecodable(image);
  return image;
}

/** Reads a PNG or JPEG file (up to about 1 MB) as a data URL; rejects with a readable message otherwise. */
export async function readImageAsDataUrl(file: File, maxBytes = MAX_IMAGE_BYTES): Promise<string> {
  const image = await checkImageFile(file, maxBytes);
  return blobToDataUrl(image);
}

export function blobToDataUrl(image: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The image file could not be read.'));
    reader.readAsDataURL(image);
  });
}
