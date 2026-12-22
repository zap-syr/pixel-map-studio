// UI density mode. Switches CSS variables via data-density on <html> (see index.css).
// A UI switch comes in a later work package; for now the saved value is only applied at startup.
export type Density = 'comfortable' | 'compact'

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
  } catch {
    // Storage may be unavailable (private mode, quota); the mode just will not persist.
  }
}

export function applyDensity(density: Density, root: HTMLElement = document.documentElement): void {
  if (density === 'compact') root.setAttribute('data-density', 'compact')
  else root.removeAttribute('data-density')
}
