import { describe, expect, it } from 'vitest';
import type { ProjectData } from '../types/project';
import { SURFACE_ELEMENT_KEYS, type SurfaceConfig } from '../types/surface';
import { createCablingSetup } from './cabling/defaults';
import { createDefaultCover } from './customPages';
import { createDefaultPattern, createDefaultSurface } from './defaults';
import { createProjectFile, getTakenIds, parseProjectFile, remapForMerge } from './projectFile';

function counter(): () => string {
  let n = 0;
  return () => `gen-${++n}`;
}

function sample(surfaces: SurfaceConfig[]): ProjectData {
  const pattern = createDefaultPattern({ id: 'p1' });
  return {
    name: 'P',
    patterns: [pattern],
    screenGroups: [],
    screenOrder: [{ type: 'screen', id: 'p1' }],
    canvases: [{ id: 'c1', name: 'C', items: [] }],
    activePatternId: 'p1',
    activeCanvasId: 'c1',
    surfaces,
    activeSurfaceId: surfaces[surfaces.length - 1]?.id ?? '',
    outputMaps: [], cabling: createCablingSetup(),
    activeOutputMapId: '',
    cover: createDefaultCover(),
    customPages: [],
  };
}

/** A file whose surfaces are the given raw values. */
function parse(surfaces: unknown, extra: Record<string, unknown> = {}) {
  const file = { ...createProjectFile(sample([])), surfaces, ...extra };
  const result = parseProjectFile(JSON.stringify(file), counter());
  if (!result.ok) throw new Error(result.error);
  return result;
}

const valid = () => createDefaultSurface({ id: 's1', name: 'WALL' });

describe('surfaces in the project file', () => {
  it('round trips every field', () => {
    const data = sample([
      createDefaultSurface({ id: 's1', fit: 'density', pxPerM: 1000 / 6, showLogo: true }),
      createDefaultSurface({
        id: 's2',
        name: 'CYC',
        widthM: 18,
        heightM: 4.5,
        mode: 'projectors',
        gridChosen: true,
        across: 4,
        down: 2,
        projectorRes: 'custom',
        customW: 1400,
        customH: 1050,
        autoOverlap: false,
        overlap: 0.2,
        cellM: 0.5,
        origin: 'br',
        colorTheme: 'teal',
        projectorColors: false,
        blendRamps: false,
        blendCurve: 'steep',
        gamma: 2.4,
        throwRatio: 0.8,
        projectorNames: { 0: 'Left', 7: 'Right' },
        customLogoUrl: 'data:image/png;base64,iVBORw0KGgo=',
        customLogoName: 'brand.png',
      }),
    ]);
    const result = parseProjectFile(JSON.stringify(createProjectFile(data)), counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project).toEqual(data);
    expect(result.warnings).toEqual([]);
  });

  it('loads a file without surfaces silently', () => {
    const { surfaces: _surfaces, activeSurfaceId: _active, ...old } = createProjectFile(sample([]));
    const result = parseProjectFile(JSON.stringify(old), counter());
    expect(result).toMatchObject({ ok: true, warnings: [], project: { surfaces: [], activeSurfaceId: '' } });
  });

  it('ignores a list that is not one, and skips entries that are not objects', () => {
    expect(parse('x')).toMatchObject({ warnings: ['The list of surfaces is invalid and was ignored.'] });
    const { project, warnings } = parse([1, valid(), null]);
    expect(project.surfaces).toHaveLength(1);
    expect(warnings).toHaveLength(2);
  });

  it('resets each kind of invalid value with one warning per surface', () => {
    const invalid = {
      widthM: 0,
      heightM: 'tall',
      pxPerM: -1,
      mode: 'warp',
      fit: 3,
      across: 9,
      down: 0,
      projectorRes: '8k',
      customW: 10,
      customH: null,
      autoOverlap: 'yes',
      overlap: 0.6,
      gridChosen: 1,
      cellM: 20,
      origin: 'top',
      colorTheme: 'pink',
      projectorColors: null,
      showLogo: 'no',
      blendRamps: 0,
      blendCurve: 'soft',
      gamma: 5,
      throwRatio: 100,
      projectorNames: ['a', 5],
      customLogoUrl: 'http://example.com/a.png',
      customLogoName: 7,
    };
    const { project, warnings } = parse([{ ...valid(), ...invalid }]);
    expect(project.surfaces[0]).toEqual(valid());
    expect(warnings).toHaveLength(1);
    for (const key of Object.keys(invalid)) expect(warnings[0]).toContain(key);
  });

  it('fills missing fields with defaults; missing switches are not reported', () => {
    const { project, warnings } = parse([{ id: 's1', name: 'WALL' }]);
    expect(project.surfaces[0]).toEqual(valid());
    expect(warnings).toHaveLength(1);
    for (const key of SURFACE_ELEMENT_KEYS) expect(warnings[0]).not.toContain(key);
  });

  it('replaces duplicate ids and repairs the active surface', () => {
    const { project } = parse([valid(), valid()], { activeSurfaceId: 'ghost' });
    expect(project.surfaces[0]?.id).toBe('s1');
    expect(project.surfaces[1]?.id).not.toBe('s1');
    expect(project.activeSurfaceId).toBe('s1');
  });

  it('drops empty, default and stale projector names without a warning', () => {
    const { project, warnings } = parse([
      { ...valid(), across: 2, down: 1, projectorNames: { 0: ' ', 1: 'PJ 2', 2: 'Gone', x: 'No', '-1': 'No' } },
    ]);
    expect(project.surfaces[0]?.projectorNames).toEqual({});
    expect(warnings).toEqual([]);
  });

  it('gives surfaces with taken ids new ones when a project is added', () => {
    const current = sample([createDefaultSurface({ id: 's1' })]);
    const incoming = sample([createDefaultSurface({ id: 's1' }), createDefaultSurface({ id: 's2' })]);
    const merged = remapForMerge(incoming, getTakenIds(current), counter());
    expect(merged.surfaces.map((s) => s.id)).toEqual([expect.stringMatching(/^gen-/), 's2']);
  });
});
