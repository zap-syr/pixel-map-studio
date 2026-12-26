import { describe, expect, it, vi } from 'vitest';
import {
  BUILT_IN_PANEL_PRESETS, MAX_PRESETS, describeImport, dropPresetSource, formatPresetPower, formatPresetRow,
  matchPanelPreset, parsePresets, serializePresets,
} from '../lib/cabling/panelPresets';
import { RUBY } from '../lib/cabling/testScreens';
import { hasSaveFailure } from '../lib/saveFailures';
import { PANEL_PRESETS_KEY, createPanelPresetStore } from './panelPresetStore';

const { preset: _, ...power } = RUBY;

function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}
const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const names = (store: ReturnType<typeof createPanelPresetStore>) => store.list().map((p) => p.name);

describe('what the list says', () => {
  it('names the maximum of a preset', () => {
    const none = { ...power, maxW: null };
    expect([formatPresetPower(power), formatPresetPower(none)]).toEqual(['210 W', 'no max power']);
    expect([formatPresetRow(power), formatPresetRow(none)]).toEqual(['210 W max', 'no max power']);
  });

  it('says why a file was not imported', () => {
    expect(describeImport('panels.json', { ok: false, error: 'it is not valid JSON' })).toEqual({
      kind: 'error',
      text: 'panels.json was not imported: it is not valid JSON. Your presets did not change.',
    });
  });

  it('says what an import brought and what it did not', () => {
    const say = (added: number, full = 0, warnings: string[] = []) =>
      describeImport('p.json', { ok: true, added, full, warnings }).text;
    expect(say(1)).toBe('1 preset imported.');
    expect(say(0)).toBe('Nothing to import: these presets are in the list already.');
    expect(say(0, 2)).toBe('Nothing was imported. 2 presets did not fit: the list holds 500.');
    expect(say(2, 0, ['First.', 'Second.', 'Third.'])).toBe('2 presets imported. First. 2 more warnings.');
    expect(describeImport('p.json', { ok: true, added: 2, full: 0, unsaved: true, warnings: [] })).toEqual({
      kind: 'error',
      text: '2 presets imported. Not saved: they last until the app closes.',
    });
  });
});

describe('built-in presets', () => {
  it('all have a maximum power, a source and ids of their own', () => {
    expect(new Set(BUILT_IN_PANEL_PRESETS.map((p) => p.id)).size).toBe(BUILT_IN_PANEL_PRESETS.length);
    for (const preset of BUILT_IN_PANEL_PRESETS) {
      expect(preset.power.maxW).toBeGreaterThan(0);
      expect(preset.power.source).not.toBe('');
      expect(preset.power.source.length).toBeLessThanOrEqual(100);
      // As a preset file would hold them, nothing is out of range
      const read = parsePresets(serializePresets([preset]), ids());
      expect(read).toMatchObject({ ok: true, warnings: [] });
    }
  });

  it('match the values that are a copy of them', () => {
    const ruby = BUILT_IN_PANEL_PRESETS.find((p) => p.name === 'ROE Ruby RB2.6F')!;
    expect(matchPanelPreset({ ...ruby.power, preset: ruby.name }, BUILT_IN_PANEL_PRESETS)).toBe(ruby);
    expect(matchPanelPreset({ ...ruby.power, preset: ruby.name, maxW: 1 }, BUILT_IN_PANEL_PRESETS)).toBeNull();
    expect(matchPanelPreset({ ...ruby.power, preset: '' }, BUILT_IN_PANEL_PRESETS)).toBeNull();
  });
});

describe('the source of a preset', () => {
  const drop = (patch: Parameters<typeof dropPresetSource>[1], panel = RUBY) =>
    dropPresetSource(panel, patch, BUILT_IN_PANEL_PRESETS);

  it('goes with the change of a figure it speaks of', () => {
    for (const patch of [{ maxW: 200 }, { avgW: null }, { weightKg: 7 }, { makerChain230: 12 }, { makerChain120: 6 }]) {
      expect(drop(patch), JSON.stringify(patch)).toEqual({ ...patch, source: '' });
    }
    // Also when the name of the preset is gone already
    expect(drop({ maxW: 200 }, { ...RUBY, preset: '', connectorA: 20 })).toEqual({ maxW: 200, source: '' });
  });

  it('stays for other changes and when it was typed by the user', () => {
    for (const patch of [{ maxW: 210 }, { connectorA: 20 }, { powerFactor: 0.9 }, { source: 'Measured' }]) {
      expect(drop(patch), JSON.stringify(patch)).toBe(patch);
    }
    const patch = { maxW: 200 };
    expect(drop(patch, { ...RUBY, source: 'Measured on site' })).toBe(patch);
  });
});

describe('panel preset store', () => {
  it('keeps the presets for the next start', () => {
    const storage = memory();
    const store = createPanelPresetStore(() => storage, ids());
    store.add('Ruby', power);
    expect(createPanelPresetStore(() => storage, ids()).list()).toEqual(store.list());
  });

  it('adds, renames, duplicates and removes with names of their own', () => {
    let calls = 0;
    const store = createPanelPresetStore(() => memory(), ids());
    store.subscribe(() => calls++);
    const first = store.add('Ruby', power);
    store.add('Ruby', power);
    store.add('  ', power);
    expect(names(store)).toEqual(['Ruby', 'Ruby COPY', 'Preset 1']);
    store.duplicate(first);
    expect(names(store)).toEqual(['Ruby', 'Ruby COPY 2', 'Ruby COPY', 'Preset 1']);
    store.update(first, 'Ruby COPY', { ...power, maxW: null });
    expect(names(store)[0]).toBe('Ruby COPY 3');
    expect(store.list()[0]!.power.maxW).toBeNull();
    store.remove(first);
    store.remove('gone');
    store.update('gone', 'x', power);
    expect(names(store)).toEqual(['Ruby COPY 2', 'Ruby COPY', 'Preset 1']);
    expect(calls).toBe(6);
  });

  it('exports what imports again, and does not add the same preset twice', () => {
    const store = createPanelPresetStore(() => memory(), ids());
    const id = store.add('Ruby', power);
    store.add('Empty', { ...power, maxW: null });
    const other = createPanelPresetStore(() => memory(), ids());
    expect(other.importText(store.exportText())).toMatchObject({ added: 2, full: 0, unsaved: false, warnings: [] });
    expect(other.importText(store.exportText())).toMatchObject({ added: 0, full: 0, warnings: [] });
    expect(other.list().map((p) => [p.name, p.power.maxW])).toEqual([['Ruby', 210], ['Empty', null]]);
    other.update(other.list()[0]!.id, 'Ruby', { ...power, maxW: 200 });
    expect(other.importText(store.exportText([id]))).toMatchObject({ added: 1 });
    expect(names(other)).toEqual(['Ruby', 'Empty', 'Ruby COPY']);
  });

  it('refuses other files and repairs broken entries', () => {
    const store = createPanelPresetStore(() => memory(), ids());
    const file = (extra: object) =>
      JSON.stringify({ app: 'screenmap-studio', type: 'panel-presets', version: 1, ...extra });
    for (const text of [
      'nonsense', '[]', '{"app":"screenmap-studio"}', file({ version: 2, presets: [] }), file({ presets: 5 }),
      file({ presets: [] }), file({ presets: [1, { maxW: 100 }] }),
    ]) {
      expect(store.importText(text)).toMatchObject({ ok: false });
    }
    expect(store.list()).toEqual([]);
    const broken = store.importText(file({ presets: [{ name: 'A', maxW: -1, powerFactor: 'x' }, null] }));
    expect(broken).toMatchObject({
      ok: true,
      added: 1,
      full: 0,
      warnings: ['Preset "A": invalid maxW, powerFactor reset to default.', 'A preset without a name was skipped.'],
    });
  });

  it('puts a removed preset back in its place, under a free name', () => {
    const store = createPanelPresetStore(() => memory(), ids());
    store.add('A', power);
    store.add('B', power);
    const removed = store.list()[0]!;
    store.remove(removed.id);
    store.restore(removed, 0);
    expect(names(store)).toEqual(['A', 'B']);
    // There already: nothing happens
    store.restore(removed, 0);
    expect(names(store)).toEqual(['A', 'B']);
    // Its name was taken meanwhile
    store.remove(removed.id);
    store.add('A', power);
    store.restore(removed, 0);
    expect(names(store)).toEqual(['A COPY', 'B', 'A']);
  });

  it('reads the storage again when another tab has written it', () => {
    const storage = memory();
    const store = createPanelPresetStore(() => storage, ids());
    const heard = vi.fn();
    store.subscribe(heard);
    expect(store.list()).toEqual([]);
    createPanelPresetStore(() => storage, ids()).add('Ruby', power);
    store.reload();
    expect(names(store)).toEqual(['Ruby']);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('counts what a full list could not take', () => {
    const store = createPanelPresetStore(() => memory(), ids());
    const text = serializePresets(
      Array.from({ length: MAX_PRESETS }, (_, i) => ({ id: `p${i}`, name: `P ${i}`, power })),
    );
    store.add('Own', power);
    expect(store.importText(text)).toMatchObject({ added: MAX_PRESETS - 1, full: 1, first: 'id2', warnings: [] });
    expect(store.list()).toHaveLength(MAX_PRESETS);
  });

  it('counts the entries past the longest list there can be', () => {
    const store = createPanelPresetStore(() => memory(), ids());
    const text = serializePresets(
      Array.from({ length: MAX_PRESETS + 3 }, (_, i) => ({ id: `p${i}`, name: `P ${i}`, power })),
    );
    expect(store.importText(text)).toMatchObject({ added: MAX_PRESETS, full: 3 });
  });

  it('never gives an own preset the name of a built-in one', () => {
    const store = createPanelPresetStore(() => memory(), ids());
    const { name } = BUILT_IN_PANEL_PRESETS[0]!;
    const id = store.add('Ruby', power);
    store.add(name, power);
    store.update(id, name, power);
    expect(names(store)).toEqual([`${name} COPY 2`, `${name} COPY`]);
    const other = createPanelPresetStore(() => memory(), ids());
    const text = serializePresets([{ id: 'a', name, power }]);
    expect(other.importText(text)).toMatchObject({ added: 1 });
    expect(names(other)).toEqual([`${name} COPY`]);
    // The same file again brings nothing
    expect(other.importText(text)).toMatchObject({ added: 0 });
  });

  it('knows a preset it has under a copy of the name, so a file brings nothing twice', () => {
    const store = createPanelPresetStore(() => memory(), ids());
    store.add('A', { ...power, maxW: 100 });
    const text = serializePresets([
      { id: 'a', name: 'A', power },
      { id: 'b', name: 'A COPY', power: { ...power, maxW: 300 } },
    ]);
    expect(store.importText(text)).toMatchObject({ added: 2 });
    expect(names(store)).toEqual(['A', 'A COPY', 'A COPY 2']);
    expect(store.importText(text)).toMatchObject({ added: 0 });
  });

  it('keeps two presets of one file that differ in the name only', () => {
    const store = createPanelPresetStore(() => memory(), ids());
    const text = serializePresets([
      { id: 'a', name: 'A COPY', power },
      { id: 'b', name: 'A', power },
    ]);
    expect(store.importText(text)).toMatchObject({ added: 2 });
    expect(store.importText(text)).toMatchObject({ added: 0 });
  });

  it('never rounds the panels per circuit of the maker', () => {
    const store = createPanelPresetStore(() => memory(), ids());
    const text = serializePresets([{ id: 'a', name: 'A', power: { ...power, makerChain230: 7.5, makerChain120: 0.6 } }]);
    expect(store.importText(text)).toMatchObject({
      warnings: ['Preset "A": invalid makerChain230, makerChain120 reset to default.'],
    });
    expect([store.list()[0]!.power.makerChain230, store.list()[0]!.power.makerChain120]).toEqual([null, null]);
  });

  it('says when the storage did not take a change, until it takes one again', () => {
    const storage = memory();
    let full = true;
    const store = createPanelPresetStore(
      () => ({
        getItem: storage.getItem,
        setItem: (key: string, value: string) => {
          if (full) throw new Error('full');
          storage.setItem(key, value);
        },
      }),
      ids(),
    );
    expect(store.unsaved()).toBe(false);
    const text = serializePresets([{ id: 'a', name: 'A', power }]);
    expect(store.importText(text)).toMatchObject({ added: 1, unsaved: true });
    expect(store.unsaved()).toBe(true);
    // The header of the settings says it too
    expect(hasSaveFailure()).toBe(true);
    full = false;
    store.add('B', power);
    expect(store.unsaved()).toBe(false);
    expect(hasSaveFailure()).toBe(false);
  });

  it('starts empty on a broken or blocked storage, and keeps presets for the page', () => {
    expect(createPanelPresetStore(() => memory({ [PANEL_PRESETS_KEY]: '{' }), ids()).list()).toEqual([]);
    const blocked = createPanelPresetStore(() => {
      throw new Error('blocked');
    }, ids());
    expect(blocked.list()).toEqual([]);
    blocked.add('Ruby', power);
    expect(names(blocked)).toEqual(['Ruby']);
  });
});
