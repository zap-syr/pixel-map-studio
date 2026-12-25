import { describe, expect, it } from 'vitest';
import { createNewProject } from '../newProject';
import { contentKey } from '../projectChanges';
import { createAutosaveFile, createProjectFile, getTakenIds, parseProjectValue, remapForMerge } from '../projectFile';
import { BASE_FILE_VERSION, PROJECT_FILE_VERSION, type ProjectData } from '../../types/project';
import { copyOutputMap, remapOutputMaps, getTakenOutputIds } from './file';
import { MAX_MAP_SLICES, MAX_OUTPUT_MAPS } from './formats';
import { MAX_OUTPUTS } from './formats';
import { counter, mapOf, overviewMap, SCREENS, slice, uhd, MAIN } from './testFixtures';

function project(overrides: Partial<ProjectData> = {}): ProjectData {
  return {
    ...createNewProject(),
    patterns: SCREENS,
    screenOrder: SCREENS.map((p) => ({ type: 'screen' as const, id: p.id })),
    canvases: [{ id: 'c1', name: 'Canvas 1', items: [] }],
    activePatternId: MAIN.id,
    activeCanvasId: 'c1',
    ...overrides,
  };
}

const read = (value: unknown) => {
  const result = parseProjectValue(value, counter('new'));
  if (!result.ok) throw new Error(result.error);
  return result;
};

/** The file of a project with one map, its JSON changed by `change`. */
function changed(change: (map: Record<string, any>) => void) {
  const file = JSON.parse(JSON.stringify(createProjectFile(project({ outputMaps: [overviewMap()] }))));
  change(file.outputMaps[0]);
  return read(file);
}

describe('output maps in a project file', () => {
  it('survive saving and reading, negative positions included', () => {
    const maps = [mapOf(uhd(1, [slice('a', MAIN, { x: -384, y: -10, cols: 20, rotation: 270 })]))];
    const data = project({ outputMaps: maps, activeOutputMapId: 'map' });
    const result = read(JSON.parse(JSON.stringify(createProjectFile(data))));
    expect(result.warnings).toEqual([]);
    expect(result.project.outputMaps).toEqual(maps);
    expect(result.project.activeOutputMapId).toBe('map');
    expect(contentKey(result.project)).toBe(contentKey(data));
  });

  it('are absent in an older file, which opens without a word', () => {
    const { outputMaps: _maps, activeOutputMapId: _active, ...old } = createProjectFile(project());
    const result = read(old);
    expect(result.warnings).toEqual([]);
    expect(result.project.outputMaps).toEqual([]);
    expect(result.project.activeOutputMapId).toBe('');
  });

  it('do not change the content key while there are none', () => {
    const data = project();
    const { outputMaps: _maps, ...without } = data;
    expect(contentKey(data)).toBe(contentKey({ ...without, outputMaps: [] }));
    expect(contentKey({ ...data, outputMaps: [overviewMap()] })).not.toBe(contentKey(data));
  });

  it('falls back to the first map when the active one is unknown', () => {
    const data = project({ outputMaps: [overviewMap()], activeOutputMapId: 'gone' });
    expect(read(createProjectFile(data)).project.activeOutputMapId).toBe('map');
  });

  it('skips slices of unknown screens and with bad numbers, with a warning each', () => {
    const result = changed((map) => {
      map.outputs[0].slices[0].patternId = 'ghost';
      map.outputs[1].slices[0].x = 'left';
      map.outputs[2].slices[0].rotation = 45;
      map.outputs[2].slices[1].cols = 0;
    });
    expect(result.project.outputMaps[0]?.outputs.flatMap((o) => o.slices)).toEqual([]);
    expect(result.warnings).toEqual([
      'Output map "Map 1", OUT 1: 1 slice of unknown screens skipped.',
      'Output map "Map 1", OUT 2: 1 invalid slice skipped.',
      'Output map "Map 1", OUT 3: 2 invalid slices skipped.',
    ]);
  });

  it('resets bad numbers of an output', () => {
    const result = changed((map) => {
      map.outputs[0].width = 1e9;
      map.outputs[0].height = null;
      map.outputs[0].refreshHz = -1;
    });
    expect(result.project.outputMaps[0]?.outputs[0]).toMatchObject({ width: 3840, height: 2160, refreshHz: 60 });
    expect(result.warnings).toEqual(['Output map "Map 1", OUT 1: invalid width, height, refreshHz reset to default.']);
  });

  it('keeps only as many outputs as a map may have', () => {
    const result = changed((map) => {
      map.outputs = Array.from({ length: MAX_OUTPUTS + 3 }, (_, i) => uhd(i + 1));
    });
    expect(result.project.outputMaps[0]?.outputs).toHaveLength(MAX_OUTPUTS);
    expect(result.warnings).toEqual([`Output map "Map 1": only the first ${MAX_OUTPUTS} outputs were kept.`]);
  });

  it('keeps only so many slices of a map and so many maps', () => {
    const many = changed((map) => {
      const [first] = map.outputs[0].slices;
      map.outputs[0].slices = Array.from({ length: MAX_MAP_SLICES + 2 }, () => ({ ...first }));
    });
    const outputs = many.project.outputMaps[0]!.outputs;
    expect(outputs.map((o) => o.slices.length)).toEqual([MAX_MAP_SLICES, 0, 0]);
    expect(many.warnings).toEqual([`Output map "Map 1": only the first ${MAX_MAP_SLICES} slices were kept.`]);

    const file = createProjectFile(project());
    const maps = Array.from({ length: MAX_OUTPUT_MAPS + 1 }, (_, i) => ({ ...mapOf(), id: `m${i}` }));
    const result = read({ ...file, outputMaps: maps });
    expect(result.project.outputMaps).toHaveLength(MAX_OUTPUT_MAPS);
    expect(result.warnings).toEqual([`Only the first ${MAX_OUTPUT_MAPS} output maps were kept.`]);
  });

  it('gives repeated ids new ones', () => {
    const result = changed((map) => {
      map.outputs[1].id = map.outputs[0].id;
      map.outputs[1].slices[0].id = map.outputs[0].slices[0].id;
    });
    const outputs = result.project.outputMaps[0]!.outputs;
    expect(new Set(outputs.map((o) => o.id)).size).toBe(3);
    expect(new Set(outputs.flatMap((o) => o.slices.map((s) => s.id))).size).toBe(4);
  });

  it('ignores a list that is not one, and entries that are not objects', () => {
    const file = createProjectFile(project());
    expect(read({ ...file, outputMaps: 'x' }).warnings).toEqual(['The list of output maps is invalid and was ignored.']);
    expect(read({ ...file, outputMaps: [4] }).warnings).toEqual(['An output map entry is not an object and was skipped.']);
    expect(changed((map) => map.outputs.push('x')).warnings).toEqual(['Output map "Map 1": 1 invalid output skipped.']);
  });
});

describe('the version of a project file', () => {
  const data = project({ outputMaps: [overviewMap()] });

  it('is raised only by a project an older app would lose something of', () => {
    expect(createProjectFile(project()).version).toBe(BASE_FILE_VERSION);
    expect(createProjectFile(data).version).toBe(PROJECT_FILE_VERSION);
    // A map without outputs is still something 1.1.0 would drop
    expect(createProjectFile(project({ outputMaps: [mapOf()] })).version).toBe(PROJECT_FILE_VERSION);
  });

  it('stays the base one in the autosave, whose output maps are read all the same', () => {
    const file = JSON.parse(JSON.stringify(createAutosaveFile(data)));
    expect(file.version).toBe(BASE_FILE_VERSION);
    const result = read(file);
    expect(result.warnings).toEqual([]);
    expect(result.project.outputMaps).toEqual(data.outputMaps);
  });

  it('is read up to the newest one only', () => {
    const result = parseProjectValue({ ...createProjectFile(data), version: PROJECT_FILE_VERSION + 1 }, counter('new'));
    expect(result).toEqual({
      ok: false,
      error: `The project was saved by a newer version of ScreenMap Studio (file version ${PROJECT_FILE_VERSION + 1}).`,
    });
  });
});

describe('ids of added and copied maps', () => {
  it('get new values where taken, and slices follow their screens', () => {
    const map = overviewMap();
    const merged = remapOutputMaps([map], getTakenOutputIds([map]), new Map([['MAIN', 'MAIN-2']]), counter('n'))[0]!;
    const before = map.outputs.flatMap((o) => [o.id, ...o.slices.map((s) => s.id)]);
    const after = merged.outputs.flatMap((o) => [o.id, ...o.slices.map((s) => s.id)]);
    expect(merged.id).not.toBe(map.id);
    expect(after.filter((id) => before.includes(id))).toEqual([]);
    expect(merged.outputs.flatMap((o) => o.slices.map((s) => s.patternId))).toEqual(['MAIN-2', 'MAIN-2', 'IMAG L', 'IMAG R']);
  });

  it('are kept where free', () => {
    const map = overviewMap();
    expect(remapOutputMaps([map], getTakenOutputIds([]), new Map(), counter('n'))).toEqual([map]);
  });

  it('come with the screens when a file is added to the project', () => {
    const data = project({ outputMaps: [overviewMap()] });
    const merged = remapForMerge(data, getTakenIds(data), counter('n'));
    const ids = new Set(merged.patterns.map((p) => p.id));
    const slices = merged.outputMaps[0]!.outputs.flatMap((o) => o.slices);
    expect(slices).toHaveLength(4);
    expect(slices.every((s) => ids.has(s.patternId))).toBe(true);
    expect(merged.outputMaps[0]?.id).not.toBe('map');
  });

  it('are all new in a copy', () => {
    const map = overviewMap();
    const copy = copyOutputMap(map, 'Map 1 COPY', counter('n'));
    expect(copy.name).toBe('Map 1 COPY');
    expect(copy.id).not.toBe(map.id);
    expect(copy.outputs.map((o) => o.name)).toEqual(map.outputs.map((o) => o.name));
    expect(copy.outputs[0]?.slices[0]).toEqual({ ...map.outputs[0]!.slices[0], id: copy.outputs[0]!.slices[0]!.id });
  });
});
