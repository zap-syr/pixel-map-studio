/** File names that come from the renderer are never trusted as paths. */

// Characters Windows does not allow in names, and the separators of both systems
const BAD_CHARS = /[<>:"/\\|?*]/g;
/** Device names of Windows: they cannot be files, with or without an extension. */
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
/** In bytes of UTF-8: macOS allows 255 of them, Windows 255 characters. */
const MAX_BYTES = 240;

/** The extensions the app saves. */
export const SAVE_TYPES: Readonly<Record<string, string>> = {
  png: 'PNG image',
  pdf: 'PDF document',
  smstudio: 'ScreenMap Studio project',
  json: 'Panel presets',
};

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase();
}

function replaceControlChars(text: string): string {
  return Array.from(text, (char) => (char.charCodeAt(0) < 32 ? '_' : char)).join('');
}

/** The start of the text that fits, without half a character at the end. */
function cutToBytes(text: string, maxBytes: number): string {
  let bytes = 0;
  let end = 0;
  for (const char of text) {
    bytes += Buffer.byteLength(char);
    if (bytes > maxBytes) break;
    end += char.length;
  }
  return text.slice(0, end);
}

/** A plain file name with one of the saved extensions, or null when nothing usable was given. */
export function cleanFileName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const extension = extensionOf(value);
  if (!Object.hasOwn(SAVE_TYPES, extension)) return null;
  const name = replaceControlChars(value.slice(0, -(extension.length + 1))).replace(BAD_CHARS, '_');
  let base = cutToBytes(name, MAX_BYTES)
    // Windows drops trailing dots and spaces; leading dots would hide the file or climb a folder
    .replace(/^[. ]+|[. ]+$/g, '');
  if (!base) base = 'file';
  if (RESERVED.test(base)) base = `_${base}`;
  return `${base}.${extension}`;
}
