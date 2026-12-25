import { describe, expect, it } from 'vitest';
import { createCablingSetup } from '../lib/cabling/defaults';
import { describeDeletion } from '../lib/deletion';
import { createNewProject } from '../lib/newProject';
import { MAX_MAP_SLICES, MAX_OUTPUT_MAPS, countSlices } from '../lib/outputMap/formats';
import { MAIN, IMAG_L, IMAG_R, SCREENS, overviewMap } from '../lib/outputMap/testFixtures';
import { createDefaultCover } from '../lib/customPages';
import type { OutputMap } from '../types/outputMap';
import { projectReducer, type ProjectAction, type ProjectState } from './projectReducer';

function open(maps: OutputMap[] = [overviewMap()]): ProjectState {
  const project = createNewProject();
  const empty = { history: { past: [], future: [], open: null }, savedKey: null } as unknown as ProjectState;
  return projectReducer(empty, {
    type: 'project/replace',
    project: {
      ...project,
      patterns: SCREENS,
      screenOrder: SCREENS.map((p) => ({ type: 'screen' as const, id: p.id })),
      activePatternId: MAIN.id,
      outputMaps: maps,
      activeOutputMapId: maps[0]?.id ?? '',
    },
  });
}

const run = (state: ProjectState, ...actions: ProjectAction[]) => actions.reduce(projectReducer, state);
const map = (s: ProjectState) => s.outputMaps.find((m) => m.id === s.activeOutputMapId)!;
const slices = (s: ProjectState) => map(s).outputs.flatMap((o) => o.slices);
const find = (s: ProjectState, id: string) => slices(s).find((slice) => slice.id === id)!;
const undo = (s: ProjectState) => run(s, { type: 'history/undo' });
const redo = (s: ProjectState) => run(s, { type: 'history/redo' });

describe('output maps: the list', () => {
  it('adds a map named "Map N" and makes it active', () => {
    const s = run(open([]), { type: 'outputs/addMap', id: 'm1' }, { type: 'outputs/addMap', id: 'm2' });
    expect(s.outputMaps.map((m) => m.name)).toEqual(['Map 1', 'Map 2']);
    expect(s.activeOutputMapId).toBe('m2');
    expect(undo(s).activeOutputMapId).toBe('m1');
    expect(undo(undo(s)).outputMaps).toEqual([]);
  });

  it('duplicates a map right after its source with new ids all through', () => {
    const s = run(open(), { type: 'outputs/duplicateMap', sourceId: 'map', seed: 's' });
    expect(s.outputMaps.map((m) => m.name)).toEqual(['Map 1', 'Map 1 COPY']);
    expect(s.activeOutputMapId).toBe(s.outputMaps[1]?.id);
    const ids = s.outputMaps.flatMap((m) => [m.id, ...m.outputs.flatMap((o) => [o.id, ...o.slices.map((x) => x.id)])]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('holds no more maps than a file does, whether added, duplicated or added from a file', () => {
    const many = Array.from({ length: MAX_OUTPUT_MAPS }, (_, i) => ({ ...overviewMap(), id: `m${i}` }));
    const full = open(many);
    expect(run(full, { type: 'outputs/addMap', id: 'x' })).toBe(full);
    expect(run(full, { type: 'outputs/duplicateMap', sourceId: 'm0', seed: 's' })).toBe(full);
    const appended = run(open(many.slice(1)), {
      type: 'project/append',
      patterns: [],
      screenGroups: [],
      screenOrder: [],
      canvases: [],
      surfaces: [],
      outputMaps: [{ ...overviewMap(), id: 'first' }, { ...overviewMap(), id: 'over' }],
      cabling: createCablingSetup(),
      cover: createDefaultCover(),
      customPages: [],
    });
    expect(appended.outputMaps.map((m) => m.id).slice(-2)).toEqual([`m${MAX_OUTPUT_MAPS - 1}`, 'first']);
  });

  it('refuses what would put more slices on a map than a file keeps', () => {
    const map = overviewMap();
    const sample = map.outputs[0]!.slices[0]!;
    const count = MAX_MAP_SLICES - countSlices(map);
    map.outputs[0]!.slices.push(...Array.from({ length: count }, (_, i) => ({ ...sample, id: `x${i}` })));
    const full = open([map]);
    const split = { type: 'outputs/split', sliceId: 'a', split: { axis: 'column', after: 1 }, seed: 's' } as const;
    expect(run(full, split)).toBe(full);
    // What does not add slices still works
    expect(countSlices(run(full, { type: 'outputs/removeSlices', sliceIds: ['x0'] }).outputMaps[0]!)).toBe(
      MAX_MAP_SLICES - 1,
    );
    expect(run(full, { type: 'outputs/rotate', sliceIds: ['a'] })).not.toBe(full);
  });

  it('removes maps, the last one too, and brings one back with the undo', () => {
    const s = run(open(), { type: 'outputs/removeMap', id: 'map', checked: true });
    expect([s.outputMaps, s.activeOutputMapId]).toEqual([[], '']);
    expect(s.lastDeletion).toMatchObject({ kind: 'outputMap', checked: true });
    expect(describeDeletion(s.lastDeletion!).name).toBe('Map 1');
    expect(undo(s).outputMaps).toEqual([overviewMap()]);
  });

  it('keeps the selection to the active map', () => {
    let s = run(open(), { type: 'outputs/select', sliceIds: ['a', 'ghost'] });
    expect(s.selectedSliceIds).toEqual(['a']);
    expect(s.history.past).toEqual([]);
    s = run(s, { type: 'outputs/addMap', id: 'm2' });
    expect(s.selectedSliceIds).toEqual([]);
    expect(run(s, { type: 'outputs/select', sliceIds: ['a'] }).selectedSliceIds).toEqual([]);
  });
});

describe('output maps: outputs', () => {
  it('adds, changes, reorders and removes outputs', () => {
    let s = run(open([]), { type: 'outputs/addMap', id: 'm' });
    s = run(s, { type: 'outputs/addOutputs', request: { count: 2, width: 1920, height: 1080, refreshHz: 50 }, seed: 'o' });
    expect(map(s).outputs.map((o) => [o.name, o.width])).toEqual([
      ['OUT 1', 1920],
      ['OUT 2', 1920],
    ]);
    const [first, second] = map(s).outputs;
    s = run(s, { type: 'outputs/updateOutput', outputId: first!.id, patch: { name: ' LED ', width: 1 } });
    expect(map(s).outputs[0]).toMatchObject({ name: 'LED', width: 64 });
    const same = run(s, { type: 'outputs/updateOutput', outputId: first!.id, patch: { name: '' } });
    expect(same).toBe(s);
    s = run(s, { type: 'outputs/moveOutput', outputId: second!.id, step: -1 });
    expect(map(s).outputs.map((o) => o.name)).toEqual(['OUT 2', 'LED']);
    s = run(s, { type: 'outputs/removeOutput', outputId: second!.id });
    expect(map(s).outputs.map((o) => o.name)).toEqual(['LED']);
    expect(s.lastDeletion).toMatchObject({ kind: 'output', name: 'OUT 2' });
  });
});

describe('output maps: slices', () => {
  it('moves a dragged slice to another output and selects it', () => {
    const s = run(open(), { type: 'outputs/moveSlice', sliceId: 'l', outputId: 'out-1', x: 100, y: -20 });
    expect(map(s).outputs[0]?.slices.map((x) => x.id)).toEqual(['a', 'l']);
    expect(find(s, 'l')).toMatchObject({ x: 100, y: -20 });
    expect(s.selectedSliceIds).toEqual(['l']);
    expect(find(undo(s), 'l')).toMatchObject({ x: 0, y: 0 });
  });

  it('moves several slices by the same delta', () => {
    const s = run(open(), { type: 'outputs/moveSlices', sliceIds: ['l', 'r'], dx: 10, dy: 1 });
    expect([find(s, 'l').x, find(s, 'r').x, find(s, 'r').y]).toEqual([10, 1130, 1]);
    expect(run(s, { type: 'outputs/moveSlices', sliceIds: ['l'], dx: 0, dy: 0 })).toBe(s);
  });

  it('sets a typed position, one axis at a time, negative too', () => {
    let s = run(open(), { type: 'outputs/setPosition', sliceId: 'r', x: -5 });
    expect(find(s, 'r')).toMatchObject({ x: -5, y: 0 });
    s = run(s, { type: 'outputs/setPosition', sliceId: 'r', y: 7 });
    expect(find(s, 'r')).toMatchObject({ x: -5, y: 7 });
    expect(s.history.past).toHaveLength(2);
  });

  it('rotates, removes and takes a screen off the map', () => {
    let s = run(open(), { type: 'outputs/rotate', sliceIds: ['l', 'r'] });
    expect([find(s, 'l').rotation, find(s, 'r').rotation]).toEqual([90, 90]);
    s = run(s, { type: 'outputs/select', sliceIds: ['l', 'r'] }, { type: 'outputs/removeSlices', sliceIds: ['l', 'r'] });
    expect([slices(s).map((x) => x.id), s.selectedSliceIds]).toEqual([['a', 'b'], []]);
    expect(describeDeletion(s.lastDeletion!).before).toBe('Removed 2 slices from the outputs');
    expect(slices(undo(s))).toHaveLength(4);
    s = run(s, { type: 'outputs/removeScreen', patternId: MAIN.id });
    expect(slices(s)).toEqual([]);
  });

  it('splits a slice and selects the second part, in one step', () => {
    const s = run(open(), { type: 'outputs/split', sliceId: 'a', split: { axis: 'column', after: 10 }, seed: 's' });
    expect(slices(s)).toHaveLength(5);
    expect(s.selectedSliceIds).toEqual(['s-1']);
    expect(undo(s).outputMaps).toEqual([overviewMap()]);
  });

  it('adds, drops and auto places screens', () => {
    let s = run(open([]), { type: 'outputs/addMap', id: 'm' });
    s = run(s, { type: 'outputs/addOutputs', request: { count: 2, width: 3840, height: 2160, refreshHz: 60 }, seed: 'o' });
    const added = run(s, { type: 'outputs/addScreen', patternId: IMAG_L.id, seed: 'a' });
    expect(slices(added).map((x) => x.patternId)).toEqual([IMAG_L.id]);
    expect(added.selectedSliceIds).toEqual(slices(added).map((x) => x.id));

    const out = map(s).outputs[1]!;
    const dropped = run(s, {
      type: 'outputs/placeScreens',
      outputId: out.id,
      entries: [
        { patternId: IMAG_L.id, x: 0, y: 0 },
        { patternId: IMAG_R.id, x: 800, y: 0 },
      ],
      seed: 'd',
    });
    expect(map(dropped).outputs[1]?.slices.map((x) => [x.patternId, x.x])).toEqual([
      [IMAG_L.id, 0],
      [IMAG_R.id, 800],
    ]);
    expect(dropped.history.past.length).toBe(s.history.past.length + 1);

    const auto = run(s, { type: 'outputs/autoPlace', seed: 'p' });
    expect(slices(auto).length).toBeGreaterThan(0);
    expect(auto.history.past.length).toBe(s.history.past.length + 1);
  });

  it('accepts a changed grid in one step', () => {
    let s = run(open(), { type: 'update', id: MAIN.id, patch: { rows: 12 } });
    s = run(s, { type: 'outputs/acceptGrid', patternId: MAIN.id });
    expect(find(s, 'a').grid).toEqual({ cols: 40, rows: 12 });
    expect(find(undo(s), 'a').grid).toEqual({ cols: 40, rows: 10 });
    expect(run(s, { type: 'outputs/acceptGrid', patternId: MAIN.id })).toBe(s);
  });

  it('loses the slices of a deleted screen in the same step, and the undo brings them back', () => {
    const before = run(open(), { type: 'outputs/select', sliceIds: ['a'] });
    const s = run(before, { type: 'screens/remove', ids: [MAIN.id] });
    expect(slices(s).map((x) => x.id)).toEqual(['l', 'r']);
    expect(s.selectedSliceIds).toEqual([]);
    const back = undo(s);
    expect(back.outputMaps).toEqual([overviewMap()]);
    expect(back.selectedSliceIds).toEqual(['a']);
    expect(redo(back).outputMaps).toEqual(s.outputMaps);
  });
});

describe('output maps: added and replaced projects', () => {
  it('appends the maps of a file and keeps the active one', () => {
    const added = { ...overviewMap(), id: 'other', name: 'Other' };
    const append = (s: ProjectState) =>
      run(s, {
        type: 'project/append',
        patterns: [],
        screenGroups: [],
        screenOrder: [],
        canvases: [],
        surfaces: [],
        outputMaps: [added],
        cabling: createCablingSetup(),
        cover: createNewProject().cover,
        customPages: [],
      });
    expect(append(open()).activeOutputMapId).toBe('map');
    expect(append(open([])).activeOutputMapId).toBe('other');
  });
});
