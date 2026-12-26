/**
 * The user's own panel presets. They belong to the computer, not to a project: a project keeps a copy of the
 * values it uses, so nothing here changes screens that are set up. The Settings window edits them.
 */
import { useSyncExternalStore } from 'react';
import { isNameOrCopy } from '../lib/copyName';
import { randomId } from '../lib/id';
import { reportSave } from '../lib/saveFailures';
import {
  BUILT_IN_PANEL_PRESETS, MAX_PRESETS, parsePresets, serializePresets, uniquePresetName,
} from '../lib/cabling/panelPresets';
import type { PanelPowerPreset } from '../types/cabling';

export const PANEL_PRESETS_KEY = 'screenmap.panelPresets';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** Own presets never take these: the lists of Cabling hold both. */
const BUILT_IN_NAMES = BUILT_IN_PANEL_PRESETS.map((p) => p.name);

export type ImportResult =
  // `full`: presets of the file that found no room in the list. `first`: the id of the first added one
  | { ok: true; added: number; full: number; first?: string; unsaved?: boolean; warnings: string[] }
  | { ok: false; error: string };

export function createPanelPresetStore(storage: () => Storage, newId = randomId) {
  const load = (): PanelPowerPreset[] => {
    try {
      const text = storage().getItem(PANEL_PRESETS_KEY);
      const read = text === null ? null : parsePresets(text, newId);
      return read?.ok ? read.presets : [];
    } catch {
      return [];
    }
  };
  let presets: readonly PanelPowerPreset[] | null = null;
  // Storage may be unavailable (private mode, quota): the presets then last as long as the page, which is said
  let unsaved = false;
  const listeners = new Set<() => void>();
  // Read on first use: nothing is touched by the import of the module
  const list = (): readonly PanelPowerPreset[] => (presets ??= load());

  const set = (next: readonly PanelPowerPreset[]) => {
    presets = next;
    try {
      storage().setItem(PANEL_PRESETS_KEY, serializePresets(next));
      unsaved = false;
    } catch {
      unsaved = true;
    }
    reportSave('presets', !unsaved);
    listeners.forEach((listener) => listener());
  };

  const taken = (own: readonly PanelPowerPreset[]) => [...BUILT_IN_NAMES, ...own.map((p) => p.name)];
  const names = (except?: string) => taken(list().filter((p) => p.id !== except));

  return {
    list,
    /** The last change did not reach the storage. */
    unsaved: () => unsaved,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Another tab or window has written: what is stored is newer. */
    reload(): void {
      presets = load();
      unsaved = false;
      reportSave('presets', true);
      listeners.forEach((listener) => listener());
    },
    /** Returns the id of the new preset. A name that is taken gets a copy number. */
    add(name: string, power: PanelPowerPreset['power']): string {
      const id = newId();
      set([...list(), { id, name: uniquePresetName(name, names()), power: { ...power } }]);
      return id;
    },
    update(id: string, name: string, power: PanelPowerPreset['power']): void {
      if (!list().some((p) => p.id === id)) return;
      const next = { id, name: uniquePresetName(name, names(id)), power: { ...power } };
      set(list().map((p) => (p.id === id ? next : p)));
    },
    /** The copy stands after its source; null when there is no such preset. */
    duplicate(id: string): string | null {
      const index = list().findIndex((p) => p.id === id);
      const source = list()[index];
      if (!source) return null;
      const copy = { id: newId(), name: uniquePresetName(source.name, names()), power: { ...source.power } };
      set(list().toSpliced(index + 1, 0, copy));
      return copy.id;
    },
    remove(id: string): void {
      if (list().some((p) => p.id === id)) set(list().filter((p) => p.id !== id));
    },
    /** Puts a removed preset back where it was, to take the removal back. */
    restore(preset: PanelPowerPreset, index: number): void {
      if (list().some((p) => p.id === preset.id)) return;
      set(list().toSpliced(index, 0, { ...preset, name: uniquePresetName(preset.name, names()) }));
    },
    /** All presets, or those with the given ids, as the text of a preset file. */
    exportText(ids?: readonly string[]): string {
      return serializePresets(ids ? list().filter((p) => ids.includes(p.id)) : list());
    },
    /** Adds the presets of a file. One that is there already with the same values is not added twice. */
    importText(text: string): ImportResult {
      const read = parsePresets(text, newId);
      if (!read.ok) return read;
      const before = list();
      const next = [...before];
      let added = 0;
      let full = read.over;
      let first: string | undefined;
      for (const { name, power } of read.presets) {
        // Imported before, it may have got a copy number. Against the list as it was: two alike in one file stay two
        const known = before.some(
          (p) => isNameOrCopy(p.name, name) && JSON.stringify(p.power) === JSON.stringify(power),
        );
        if (known) continue;
        if (next.length >= MAX_PRESETS) {
          full++;
          continue;
        }
        const id = newId();
        next.push({ id, name: uniquePresetName(name, taken(next)), power });
        first ??= id;
        added++;
      }
      if (added > 0) set(next);
      return { ok: true, added, full, first, unsaved: added > 0 && unsaved, warnings: read.warnings };
    },
  };
}

export const panelPresetStore = createPanelPresetStore(() => localStorage);

if (typeof window !== 'undefined') {
  window.addEventListener?.('storage', (e) => {
    if (e.key === PANEL_PRESETS_KEY) panelPresetStore.reload();
  });
}

export function usePanelPresets(): readonly PanelPowerPreset[] {
  return useSyncExternalStore(panelPresetStore.subscribe, panelPresetStore.list);
}

export function usePresetsUnsaved(): boolean {
  return useSyncExternalStore(panelPresetStore.subscribe, panelPresetStore.unsaved);
}
