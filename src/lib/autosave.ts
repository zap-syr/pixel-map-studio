import type { DocumentRef } from '../types/desktop';
import { BASE_FILE_VERSION, type ProjectData } from '../types/project';
import { getProjectFileVersion } from './projectFile';
import { isLeftBehind } from './saveStep';

/** localStorage key of the autosaved project. It keeps the former name of the app, so no saved work is lost. */
export const AUTOSAVE_KEY = 'pixelmap-studio:project';

export type AutosaveResult = { ok: true } | { ok: false; reason: string };

/**
 * The file of the project as the autosave holds it. 1.1.0 restores this autosave without what is newer than its
 * file version and would then save over the file unasked, so the file of such a project is kept where that app
 * does not look: it asks where to save.
 */
export function bindAutosaveFile(
  data: ProjectData,
  file: DocumentRef | undefined,
): { file: DocumentRef | undefined } | { newerFile: DocumentRef | undefined } {
  return getProjectFileVersion(data) > BASE_FILE_VERSION ? { newerFile: file } : { file };
}

/** Whether the autosave (already parsed) is of a new project that is still as it was created. */
export const readAsNew = (raw: unknown): boolean => hasProp(raw, 'asNew') && raw.asNew === true;

/**
 * What the autosave (already parsed) holds beside the project, so both always come from the same tab. `savedKey` is
 * the content key of the last save to a file (see lib/projectChanges.ts), null when there is none, as in an autosave
 * of 1.0.0. `file` is the file of the project (see bindAutosaveFile), which only the desktop app stores; it is
 * `unchecked` until it was read again, and `outdated` where it was found not to hold `savedKey` before.
 *
 * `bound` is what the desktop app noted apart from the autosave as the file of the project. Where the autosave
 * names another one, it is older than a Save as, Open or New, and Save must not write that file unasked.
 */
export function readSavedState(raw: unknown, bound?: { id: string | null } | null): {
  savedKey: string | null;
  file: DocumentRef | undefined;
  unchecked?: DocumentRef;
  outdated?: DocumentRef;
} {
  const savedKey = hasProp(raw, 'savedKey') && typeof raw.savedKey === 'string' ? raw.savedKey : null;
  const file = hasProp(raw, 'newerFile') ? raw.newerFile : hasProp(raw, 'file') ? raw.file : undefined;
  if (
    !hasProp(file, 'id') ||
    typeof file.id !== 'string' ||
    !hasProp(file, 'name') ||
    typeof file.name !== 'string' ||
    !hasProp(file, 'revision') ||
    typeof file.revision !== 'string'
  ) {
    return { savedKey, file: undefined };
  }
  const repaired = isLeftBehind(file.id, bound) || (hasProp(file, 'repaired') && file.repaired === true);
  const ref = { id: file.id, name: file.name, revision: file.revision, ...(repaired && { repaired }) };
  const outdated = hasProp(raw, 'outdated') && raw.outdated === true;
  return { savedKey, file: ref, unchecked: ref, ...(outdated && { outdated: ref }) };
}

/**
 * Whether this start is the first to find the autosave older than the file the app was on, as after a killed
 * process: that is worth a word. Later autosaves carry the mark already.
 */
export function isNewlyLeftBehind(raw: unknown, bound: { id: string | null } | null | undefined): boolean {
  const { file } = readSavedState(raw);
  return file !== undefined && !file.repaired && isLeftBehind(file.id, bound);
}

export const RESTORED_NOTICE =
  'The app did not close properly. An earlier state of the project was restored, so Save will ask where to save.';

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
