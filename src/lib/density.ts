// UI density mode. Switches CSS variables via data-density on <html> (see index.css).
// The saved value is applied at startup (main.tsx); the choice is in the View menu (store/viewStore.ts).
import type { Density } from '../types/app'
import { reportSave } from './saveFailures'

export type { Density }

// The former name of the app is kept in the key, so the saved choice stays
export const DENSITY_STORAGE_KEY = 'pixelmap.density'
export const DEFAULT_DENSITY: Density = 'comfortable'

export function parseDensity(value: unknown): Density {
  return value === 'compact' ? 'compact' : DEFAULT_DENSITY
}

export function loadDensity(): Density {
  try {
    return parseDensity(localStorage.getItem(DENSITY_STORAGE_KEY))
  } catch {
    return DEFAULT_DENSITY
  }
}

export function saveDensity(density: Density): void {
  try {
    localStorage.setItem(DENSITY_STORAGE_KEY, density)
    reportSave('density', true)
  } catch {
    // Storage may be unavailable (private mode, quota); the mode just will not persist.
    reportSave('density', false)
  }
}

export function applyDensity(density: Density, root: HTMLElement = document.documentElement): void {
  if (density === 'compact') root.setAttribute('data-density', 'compact')
  else root.removeAttribute('data-density')
}
