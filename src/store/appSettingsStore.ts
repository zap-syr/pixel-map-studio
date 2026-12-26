/**
 * The settings of the app as they are now, stored under one key. They live outside the project: no undo step, no
 * unsaved dot. Another tab or window writes the same key, so a change is put on top of what is stored, not of what
 * was read at the start.
 */
import { useSyncExternalStore } from 'react';
import { SETTINGS_VERSION, parseSettings, type AppSettings, type ScreenDefaults } from '../lib/appSettings';
import { createNewCabling } from '../lib/cabling/newProject';
import { reportSave } from '../lib/saveFailures';
import type { Units } from '../lib/units';
import type { CablingDefaults, CablingSetup, SupplySetup } from '../types/cabling';

export const SETTINGS_KEY = 'screenmap-studio:settings';

export interface SettingsPatch extends Partial<Omit<AppSettings, 'screen' | 'cabling'>> {
  screen?: Partial<ScreenDefaults>;
  cabling?: Partial<Omit<CablingDefaults, 'supply'>> & { supply?: Partial<SupplySetup> };
}

export interface SettingsState extends AppSettings {
  /** The logo did not fit in the storage: it lasts until the app closes. */
  logoUnsaved: boolean;
}

type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function createSettingsStore(storage: () => SettingsStorage | undefined) {
  let state: SettingsState | null = null;
  /** Whether the storage holds what the state says. */
  let synced = true;
  const listeners = new Set<() => void>();

  /** Null when nothing can be read: no storage, a blocked one, or a text that is no JSON. */
  const readStored = (): AppSettings | null => {
    try {
      const text = storage()?.getItem(SETTINGS_KEY);
      return text ? parseSettings(JSON.parse(text)) : null;
    } catch {
      return null;
    }
  };

  const write = (settings: AppSettings): boolean => {
    try {
      const target = storage();
      if (!target) return false;
      target.setItem(SETTINGS_KEY, JSON.stringify({ version: SETTINGS_VERSION, ...settings }));
      return true;
    } catch {
      return false;
    }
  };

  const set = (next: SettingsState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  const getState = (): SettingsState => {
    // Read at the first use, so that importing the module touches no storage
    state ??= { ...(readStored() ?? parseSettings(null)), logoUnsaved: false };
    return state;
  };

  return {
    getState,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    update(patch: SettingsPatch): void {
      const current = getState();
      // What could not be written is only in the state
      const base: AppSettings = (synced ? readStored() : null) ?? current;
      const screen = { ...base.screen, ...patch.screen };
      if (!screen.customLogoUrl) delete screen.customLogoUrl;
      if (!screen.customLogoUrl || !screen.customLogoName) delete screen.customLogoName;
      const next: AppSettings = {
        scroll: patch.scroll ?? base.scroll,
        snapping: patch.snapping ?? base.snapping,
        units: patch.units ?? base.units,
        screen,
        cabling: { ...base.cabling, ...patch.cabling, supply: { ...base.cabling.supply, ...patch.cabling?.supply } },
        pngName: patch.pngName ?? base.pngName,
        pdfName: patch.pdfName ?? base.pdfName,
      };
      synced = write(next);
      let logoUnsaved = false;
      if (!synced && screen.customLogoUrl) {
        // A logo too large for the storage must not keep the other settings from being stored
        const stored = readStored()?.screen;
        if (stored?.customLogoUrl !== screen.customLogoUrl) {
          const fallback = { ...screen };
          delete fallback.customLogoUrl;
          delete fallback.customLogoName;
          if (stored?.customLogoUrl) {
            fallback.customLogoUrl = stored.customLogoUrl;
            if (stored.customLogoName) fallback.customLogoName = stored.customLogoName;
          }
          logoUnsaved = write({ ...next, screen: fallback });
        }
      }
      // A logo that did not fit is said at the logo; with it left out, the rest is stored
      reportSave('app', synced || logoUnsaved);
      set({ ...next, logoUnsaved });
    },
    /** Another tab or window has written: what is stored is newer. */
    reload(): void {
      const stored = readStored();
      if (!stored) return;
      synced = true;
      reportSave('app', true);
      set({ ...stored, logoUnsaved: false });
    },
  };
}

export const appSettings = createSettingsStore(() => (typeof localStorage === 'undefined' ? undefined : localStorage));

if (typeof window !== 'undefined') {
  window.addEventListener?.('storage', (e) => {
    if (e.key === SETTINGS_KEY) appSettings.reload();
  });
}

export const useUnits = (): Units => useAppSettings().units;

/** The cabling a new project gets now. */
export const newProjectCabling = (): CablingSetup => createNewCabling(appSettings.getState().cabling);

export const useAppSettings = (): SettingsState => useSyncExternalStore(appSettings.subscribe, appSettings.getState);
