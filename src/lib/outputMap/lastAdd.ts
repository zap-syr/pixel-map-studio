// What "Add outputs" was last used with. Kept on this computer: not part of the project or its history.
import { isObject, readNumber } from '../fileFields';
import {
  DEFAULT_OUTPUT_COUNT,
  DEFAULT_OUTPUT_SIZE,
  DEFAULT_REFRESH_HZ,
  MAX_OUTPUTS,
  MAX_OUTPUT_SIDE,
  MAX_REFRESH_HZ,
  MIN_OUTPUT_SIDE,
  MIN_REFRESH_HZ,
  type AddOutputsRequest,
} from './formats';

export const LAST_ADD_STORAGE_KEY = 'pixelmap-studio:add-outputs';

/** The stored request; a missing or broken value gives the default. */
export function parseLastAdd(value: unknown): AddOutputsRequest {
  const raw = isObject(value) ? value : {};
  const width = readNumber(raw.width, MIN_OUTPUT_SIDE, MAX_OUTPUT_SIDE, true);
  const height = readNumber(raw.height, MIN_OUTPUT_SIDE, MAX_OUTPUT_SIDE, true);
  // A size with one broken side is no size at all
  const size = width !== null && height !== null ? { width, height } : DEFAULT_OUTPUT_SIZE;
  return {
    count: readNumber(raw.count, 1, MAX_OUTPUTS, true) ?? DEFAULT_OUTPUT_COUNT,
    ...size,
    refreshHz: readNumber(raw.refreshHz, MIN_REFRESH_HZ, MAX_REFRESH_HZ, false) ?? DEFAULT_REFRESH_HZ,
  };
}

export function loadLastAdd(): AddOutputsRequest {
  try {
    const text = localStorage.getItem(LAST_ADD_STORAGE_KEY);
    return parseLastAdd(text ? JSON.parse(text) : null);
  } catch {
    // Storage unavailable or not JSON
    return parseLastAdd(null);
  }
}

export function saveLastAdd({ count, width, height, refreshHz }: AddOutputsRequest): void {
  try {
    localStorage.setItem(LAST_ADD_STORAGE_KEY, JSON.stringify({ count, width, height, refreshHz }));
  } catch {
    // Remembering is a convenience only
  }
}
