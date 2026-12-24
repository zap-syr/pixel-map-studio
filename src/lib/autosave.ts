import type { DocumentRef } from '../types/desktop';

/** localStorage key of the autosaved project. */
export const AUTOSAVE_KEY = 'pixelmap-studio:project';

export type AutosaveResult = { ok: true } | { ok: false; reason: string };

/**
 * The content key of the last save to a file (see lib/projectChanges.ts). The autosave holds it beside the
 * project, so both always come from the same tab. Null when there is none, as in an autosave of 1.0.0.
 */
export function readSavedKey(text: string): string | null {
  try {
    const raw: unknown = JSON.parse(text);
    return hasProp(raw, 'savedKey') && typeof raw.savedKey === 'string' ? raw.savedKey : null;
  } catch {
    return null;
  }
}

/** The file of the project, which the autosave of the desktop app holds beside it. */
export function readSavedFile(text: string): DocumentRef | undefined {
  try {
    const raw: unknown = JSON.parse(text);
    const file = hasProp(raw, 'file') ? raw.file : undefined;
    return hasProp(file, 'id') && typeof file.id === 'string' && hasProp(file, 'name') && typeof file.name === 'string'
      ? { id: file.id, name: file.name }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Hint shown with every autosave warning. */
export const AUTOSAVE_HINT = 'Changes are not stored in this browser. Save the project file to keep your work.';

export interface AutosaveWarningText {
  reason: string;
  hint: string;
}

/** The project is stored, but the pictures of the cover or the custom pages are not. */
export const PICTURE_WARNING: AutosaveWarningText = {
  reason: 'The pictures could not be stored in this browser',
  hint: 'They are gone after a reload. Save the project file to keep them.',
};

function hasProp<K extends string>(value: unknown, key: K): value is Record<K, unknown> {
  return typeof value === 'object' && value !== null && key in value;
}

/** Short reason for a failed autosave, from the error thrown by `localStorage.setItem` or by the serialization. */
export function describeAutosaveError(err: unknown): string {
  const name = hasProp(err, 'name') ? err.name : undefined;
  const code = hasProp(err, 'code') ? err.code : undefined;
  // 22 and 1014 are the legacy quota codes (WebKit/Blink and Firefox)
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014) {
    return 'The browser storage is full (large logo images take most of it)';
  }
  if (name === 'SecurityError') return 'The browser blocks site storage';
  if (err instanceof RangeError) return 'The project is too large to store';
  return 'The browser storage is not available';
}

/**
 * Writes the serialized project to the storage. Never throws: a failure (quota, blocked storage, a project
 * too large to serialize) comes back as a reason that the UI can show.
 */
export function tryAutosave(storage: Pick<Storage, 'setItem'>, key: string, serialize: () => string): AutosaveResult {
  try {
    storage.setItem(key, serialize());
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: describeAutosaveError(err) };
  }
}

/** The warning to show after an autosave attempt: the reason of a failure, null once an attempt succeeds. */
export function nextAutosaveWarning(result: AutosaveResult): string | null {
  return result.ok ? null : result.reason;
}
