const ALLOWED_TYPES = ['image/png', 'image/jpeg'];
export const MAX_IMAGE_BYTES = 1024 * 1024;

/** Reads a PNG or JPEG file (up to about 1 MB) as a data URL; rejects with a readable message otherwise. */
export function readImageAsDataUrl(file: File, maxBytes = MAX_IMAGE_BYTES): Promise<string> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return Promise.reject(new Error('Only PNG and JPEG images are supported.'));
  }
  if (file.size > maxBytes) {
    return Promise.reject(new Error(`The image is too large (limit ${Math.round(maxBytes / 1024)} KB).`));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The image file could not be read.'));
    reader.readAsDataURL(file);
  });
}
