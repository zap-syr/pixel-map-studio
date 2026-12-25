import { describe, expect, it } from 'vitest';
import type { CanvasProject } from '../types/canvas';
import { BASE_FILE_VERSION, PROJECT_FILE_VERSION, type ProjectData } from '../types/project';
import {
  createCablingSetup, createControllerSetup, createDataRouting, createPanelPower, createPowerRouting,
  createScreenCabling, createSupplySetup,
} from './cabling/defaults';
import { createDefaultCover } from './customPages';
import { createDefaultPattern } from './defaults';
import {
  createAutosaveFile, createProjectFile, getTakenIds, parseProjectFile, projectFileName, remapForMerge,
} from './projectFile';

function counter(): () => string {
  let n = 0;
  return () => `gen-${++n}`;
}

/** A project that holds no id yet. */
const NOTHING = {
  patterns: [],
  screenGroups: [],
  canvases: [],
  surfaces: [],
  outputMaps: [], cabling: createCablingSetup(),
  cover: createDefaultCover(),
  customPages: [],
};

function sampleProject(): ProjectData {
  const a = createDefaultPattern({ id: 'p1', screenName: 'A', cols: 4, rows: 2, removedPanels: ['1,2'] });
  const b = createDefaultPattern({ id: 'p2', screenName: 'B', colorTheme: 'magenta' });
  const canvas: CanvasProject = {
    id: 'c1',
    name: 'Main',
    items: [
      { id: 'i1', patternId: 'p1', x: 0, y: 0 },
      { id: 'i2', patternId: 'p2', x: 768, y: -20 },
    ],
  };
  return {
    name: 'Lexus Launch',
    patterns: [a, b],
    screenGroups: [],
    screenOrder: [{ type: 'screen', id: 'p1' }, { type: 'screen', id: 'p2' }],
    canvases: [canvas],
    activePatternId: 'p2',
    activeCanvasId: 'c1',
    surfaces: [],
    activeSurfaceId: '',
    outputMaps: [], cabling: createCablingSetup(),
    activeOutputMapId: '',
    cover: createDefaultCover(),
    customPages: [],
  };
}

describe('project file round trip', () => {
  it('imports exactly what was exported', () => {
    const data = sampleProject();
    const text = JSON.stringify(createProjectFile(data));
    const result = parseProjectFile(text, counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project).toEqual(data);
    expect(result.warnings).toEqual([]);
  });

  it('names the file after the project, with the project extension', () => {
    expect(projectFileName('Lexus Launch')).toBe('Lexus_Launch.smstudio');
    expect(projectFileName('a/b:c')).toBe('a_b_c.smstudio');
    expect(projectFileName('   ')).toBe('project.smstudio');
  });

  it('falls back to a default name when the file has none', () => {
    const { name: _name, ...rest } = createProjectFile(sampleProject());
    const result = parseProjectFile(JSON.stringify(rest), counter());
    expect(result.ok && result.project.name).toBe('Untitled project');
  });
});

describe('the version of a project file with cabling', () => {
  const withCabling = (cabling: Partial<ProjectData['cabling']>) => ({
    ...sampleProject(),
    cabling: { ...createCablingSetup(), ...cabling },
  });
  const versionOf = (data: ProjectData) => createProjectFile(data).version;

  it('stays the base one for defaults, left over entries included', () => {
    expect(versionOf(sampleProject())).toBe(BASE_FILE_VERSION);
    expect(versionOf(withCabling({ screens: { p1: createScreenCabling() } }))).toBe(BASE_FILE_VERSION);
    // The entry of a screen that is gone is not written at all
    const gone = createScreenCabling({ data: createDataRouting() });
    expect(versionOf(withCabling({ screens: { gone } }))).toBe(BASE_FILE_VERSION);
  });

  it('is raised by a controller, a supply or anything of a screen', () => {
    const changed = [
      { controller: createControllerSetup({ family: 'novastar-mx' }) },
      { supply: createSupplySetup({ breakerA: 32 }) },
      { screens: { p1: createScreenCabling({ data: createDataRouting() }) } },
      { screens: { p1: createScreenCabling({ power: createPowerRouting() }) } },
      { screens: { p1: createScreenCabling({ panelPower: createPanelPower({ maxW: 200 }) }) } },
    ];
    for (const cabling of changed) expect(versionOf(withCabling(cabling))).toBe(PROJECT_FILE_VERSION);
  });

  it('stays the base one in the autosave', () => {
    const data = withCabling({ screens: { p1: createScreenCabling({ data: createDataRouting() }) } });
    expect(createAutosaveFile(data).version).toBe(BASE_FILE_VERSION);
  });
});

describe('project file validation', () => {
  it('rejects broken and foreign files with a readable error', () => {
    for (const text of ['not json', '[]', '{"app":"other","version":1}', '{"app":"screenmap-studio"}']) {
      const result = parseProjectFile(text, counter());
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.length).toBeGreaterThan(5);
    }
  });

  it('accepts a file of the former name of the app and refuses a foreign one', () => {
    const file = createProjectFile(sampleProject());
    expect(file.app).toBe('screenmap-studio');
    const former = parseProjectFile(JSON.stringify({ ...file, app: 'pixelmap-studio' }), counter());
    expect(former).toMatchObject({ ok: true, warnings: [] });
    const foreign = parseProjectFile(JSON.stringify({ ...file, app: 'other-studio' }), counter());
    expect(foreign).toEqual({ ok: false, error: 'This is not a ScreenMap Studio project file.' });
  });

  it('rejects files from a newer version', () => {
    const result = parseProjectFile('{"app":"screenmap-studio","version":99,"patterns":[]}', counter());
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toContain('newer');
  });

  it('rejects a project without valid screens', () => {
    const result = parseProjectFile('{"app":"screenmap-studio","version":1,"patterns":[1,"x"]}', counter());
    expect(result).toMatchObject({ ok: false });
  });

  it('repairs invalid fields with defaults and reports warnings', () => {
    const text = JSON.stringify({
      app: 'screenmap-studio',
      version: 1,
      patterns: [{ id: 'p1', screenName: 'X', cols: -5, rows: 3, panelResX: 'big', colorTheme: 'nope', removedPanels: ['1,1', '9,9', 5] }],
      canvases: [],
    });
    const result = parseProjectFile(text, counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const p = result.project.patterns[0];
    expect(p).toMatchObject({ id: 'p1', rows: 3, cols: 20, panelResX: 192, colorTheme: 'green' });
    expect(p?.removedPanels).toEqual(['1,1']);
    expect(result.warnings).toHaveLength(1);
    expect(result.project.canvases).toHaveLength(1);
  });

  it('regenerates duplicate ids and skips canvas items that point to missing screens', () => {
    const text = JSON.stringify({
      app: 'screenmap-studio',
      version: 1,
      patterns: [{ id: 'same', screenName: 'A' }, { id: 'same', screenName: 'B' }],
      canvases: [
        {
          id: 'c',
          name: 'C',
          items: [
            { id: 'i', patternId: 'same', x: 1.4, y: 2 },
            { id: 'i', patternId: 'ghost', x: 0, y: 0 },
            { id: 'j', patternId: 'same', x: 5, y: 5 },
          ],
        },
      ],
    });
    const result = parseProjectFile(text, counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ids = result.project.patterns.map((p) => p.id);
    expect(new Set(ids).size).toBe(2);
    // The ghost reference and the second placement of the same screen are skipped, coordinates are integers
    expect(result.project.canvases[0]?.items).toEqual([{ id: 'i', patternId: 'same', x: 1, y: 2 }]);
    expect(result.warnings.some((w) => w.includes('2 invalid item'))).toBe(true);
  });

  it('falls back to the first screen and canvas when the active ids are unknown', () => {
    const data = sampleProject();
    const text = JSON.stringify({ ...createProjectFile(data), activePatternId: 'zzz', activeCanvasId: 'zzz' });
    const result = parseProjectFile(text, counter());
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.project).toMatchObject({ activePatternId: 'p1', activeCanvasId: 'c1' });
  });
});

const PNG_URL = 'data:image/png;base64,iVBORw0KGgo=';

/** A screen as saved before the pattern element toggles existed (plus any extra fields). */
function oldPattern(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    screenName: id.toUpperCase(),
    cols: 4,
    rows: 2,
    panelResX: 192,
    panelResY: 192,
    physicalWidthMm: 500,
    physicalHeightMm: 500,
    colorTheme: 'green',
    removedPanels: [],
    ...extra,
  };
}

function fileWith(patterns: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ app: 'screenmap-studio', version: 1, patterns, canvases: [], ...extra });
}

describe('pattern element fields', () => {
  it('round trips toggles and the custom logo', () => {
    const data = sampleProject();
    data.patterns[0] = createDefaultPattern({
      id: 'p1',
      screenName: 'A',
      showDiagonals: false,
      showColorBars: false,
      showLogo: true,
      customLogoUrl: PNG_URL,
    });
    const result = parseProjectFile(JSON.stringify(createProjectFile(data)), counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.patterns[0]).toMatchObject({
      showDiagonals: false,
      showColorBars: false,
      showLogo: true,
      customLogoUrl: PNG_URL,
    });
    expect(result.warnings).toEqual([]);
  });

  it('loads an older file without the new fields with defaults and no warnings', () => {
    const result = parseProjectFile(fileWith([oldPattern('p1')]), counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.patterns[0]).toMatchObject({
      showDiagonals: true,
      showCornerCircles: true,
      showCenterCircle: true,
      showPanelNumbers: true,
      showScreenName: true,
      showColorBars: true,
      showLogo: true,
    });
    expect(result.project.patterns[0]?.customLogoUrl).toBeUndefined();
    expect(result.project.screenGroups).toEqual([]);
    expect(result.project.screenOrder).toEqual([{ type: 'screen', id: 'p1' }]);
    expect(result.warnings).toEqual([]);
  });

  it('resets toggles of the wrong type with a warning', () => {
    const result = parseProjectFile(fileWith([oldPattern('p1', { showLogo: 'yes', showDiagonals: false })]), counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.patterns[0]).toMatchObject({ showLogo: true, showDiagonals: false });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('showLogo');
  });

  it('accepts only small PNG and JPEG data URLs as the custom logo', () => {
    const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const bad = [
      'https://example.com/logo.png',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:image/png;base64,not base64!',
      'data:text/html;base64,PGI+',
      `data:image/png;base64,${'A'.repeat(1_600_000)}`,
      42,
    ];
    const good = parseProjectFile(fileWith([oldPattern('p1', { customLogoUrl: jpeg })]), counter());
    expect(good.ok && good.project.patterns[0]?.customLogoUrl).toBe(jpeg);

    for (const value of bad) {
      const result = parseProjectFile(fileWith([oldPattern('p1', { customLogoUrl: value })]), counter());
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.project.patterns[0]?.customLogoUrl).toBeUndefined();
      expect(result.warnings.some((w) => w.includes('customLogoUrl'))).toBe(true);
    }
    // null means "no custom logo" and is not a problem
    const none = parseProjectFile(fileWith([oldPattern('p1', { customLogoUrl: null })]), counter());
    expect(none.ok && none.warnings).toEqual([]);
  });

  it('keeps the logo file name only together with a valid logo', () => {
    const named = parseProjectFile(
      fileWith([oldPattern('p1', { customLogoUrl: PNG_URL, customLogoName: '  brand.png ' })]),
      counter(),
    );
    expect(named.ok && named.project.patterns[0]?.customLogoName).toBe('brand.png');
    expect(named.ok && named.warnings).toEqual([]);

    const orphan = parseProjectFile(fileWith([oldPattern('p1', { customLogoName: 'brand.png' })]), counter());
    expect(orphan.ok && orphan.project.patterns[0]?.customLogoName).toBeUndefined();

    const blank = parseProjectFile(fileWith([oldPattern('p1', { customLogoUrl: PNG_URL, customLogoName: '  ' })]), counter());
    expect(blank.ok && blank.project.patterns[0]?.customLogoName).toBeUndefined();

    const wrongType = parseProjectFile(fileWith([oldPattern('p1', { customLogoUrl: PNG_URL, customLogoName: 5 })]), counter());
    expect(wrongType.ok).toBe(true);
    if (!wrongType.ok) return;
    expect(wrongType.project.patterns[0]?.customLogoName).toBeUndefined();
    expect(wrongType.warnings.some((w) => w.includes('customLogoName'))).toBe(true);

    const long = parseProjectFile(
      fileWith([oldPattern('p1', { customLogoUrl: PNG_URL, customLogoName: 'x'.repeat(500) })]),
      counter(),
    );
    expect(long.ok && long.project.patterns[0]?.customLogoName).toHaveLength(100);
  });

  it('round trips the logo file name', () => {
    const data = sampleProject();
    data.patterns[0] = createDefaultPattern({ id: 'p1', customLogoUrl: PNG_URL, customLogoName: 'brand.png' });
    const result = parseProjectFile(JSON.stringify(createProjectFile(data)), counter());
    expect(result.ok && result.project.patterns[0]?.customLogoName).toBe('brand.png');
  });
});

describe('screen groups in the project file', () => {
  function grouped(): ProjectData {
    const data = sampleProject();
    const c = createDefaultPattern({ id: 'p3', screenName: 'C' });
    return {
      ...data,
      patterns: [data.patterns[1] ?? c, data.patterns[0] ?? c, c],
      screenGroups: [
        { id: 'g1', name: 'Wings', collapsed: true, screenIds: ['p1', 'p3'] },
        { id: 'g2', name: 'Empty', collapsed: false, screenIds: [] },
      ],
      screenOrder: [{ type: 'screen', id: 'p2' }, { type: 'group', id: 'g1' }, { type: 'group', id: 'g2' }],
    };
  }

  it('round trips groups, collapsed flags, empty groups and order', () => {
    const data = grouped();
    const result = parseProjectFile(JSON.stringify(createProjectFile(data)), counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.screenGroups).toEqual(data.screenGroups);
    expect(result.project.screenOrder).toEqual(data.screenOrder);
    expect(result.project.patterns.map((p) => p.id)).toEqual(['p2', 'p1', 'p3']);
    expect(result.warnings).toEqual([]);
  });

  it('puts the screens into list order even when the patterns array disagrees', () => {
    const data = grouped();
    const shuffled = { ...createProjectFile(data), patterns: [...data.patterns].reverse() };
    const result = parseProjectFile(JSON.stringify(shuffled), counter());
    expect(result.ok && result.project.patterns.map((p) => p.id)).toEqual(['p2', 'p1', 'p3']);
  });

  it('prunes unknown screens in groups, repairs the order and reports it', () => {
    const text = fileWith([oldPattern('p1'), oldPattern('p2')], {
      screenGroups: [
        { id: 'g1', name: 'G', collapsed: 'maybe', screenIds: ['p2', 'ghost', 7] },
        'junk',
        { id: 'g1', name: '', screenIds: ['p1'] },
      ],
      screenOrder: [{ type: 'screen', id: 'p2' }, { type: 'group', id: 'nope' }, { type: 'screen', id: 'ghost' }, 5],
    });
    const result = parseProjectFile(text, counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [g1, second] = result.project.screenGroups;
    expect(g1).toEqual({ id: 'g1', name: 'G', collapsed: false, screenIds: ['p2'] });
    // The duplicate group id got a new id, a default name, and p2 is already taken by the first group
    expect(second?.id).not.toBe('g1');
    expect(second?.name).toBe('Group 2');
    expect(second?.screenIds).toEqual(['p1']);
    // Every screen appears exactly once in the list
    const listed = [
      ...result.project.screenOrder.filter((e) => e.type === 'screen').map((e) => e.id),
      ...result.project.screenGroups.flatMap((g) => g.screenIds),
    ];
    expect(listed.sort()).toEqual(['p1', 'p2']);
    expect(result.warnings.some((w) => w.includes('unknown screen'))).toBe(true);
    expect(result.warnings.some((w) => w.includes('not an object'))).toBe(true);
  });

  it('ignores a malformed list of groups with a warning', () => {
    const result = parseProjectFile(fileWith([oldPattern('p1')], { screenGroups: 'x' }), counter());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.screenGroups).toEqual([]);
    expect(result.warnings).toHaveLength(1);
  });
});

describe('remapForMerge with screen groups', () => {
  it('gives conflicting group and screen ids new values and re-links the groups', () => {
    const incoming: ProjectData = {
      ...sampleProject(),
      screenGroups: [{ id: 'g1', name: 'G', collapsed: false, screenIds: ['p1'] }],
      screenOrder: [{ type: 'group', id: 'g1' }, { type: 'screen', id: 'p2' }],
    };
    const current: ProjectData = { ...incoming };
    const merged = remapForMerge(incoming, getTakenIds(current), counter());

    const newP1 = merged.patterns[0]?.id;
    const newG1 = merged.screenGroups[0]?.id;
    expect(newP1).not.toBe('p1');
    expect(newG1).not.toBe('g1');
    expect(merged.screenGroups[0]?.screenIds).toEqual([newP1]);
    expect(merged.screenOrder[0]).toEqual({ type: 'group', id: newG1 });
    expect(merged.screenOrder[1]).toEqual({ type: 'screen', id: merged.patterns[1]?.id });
  });

  it('keeps group ids that do not conflict', () => {
    const incoming: ProjectData = {
      ...sampleProject(),
      screenGroups: [{ id: 'g1', name: 'G', collapsed: false, screenIds: ['p1'] }],
      screenOrder: [{ type: 'group', id: 'g1' }, { type: 'screen', id: 'p2' }],
    };
    const merged = remapForMerge(incoming, getTakenIds(NOTHING), counter());
    expect(merged.screenGroups[0]?.id).toBe('g1');
    expect(merged.screenOrder).toEqual(incoming.screenOrder);
  });
});

describe('remapForMerge', () => {
  it('gives conflicting ids new values and re-links the canvas items', () => {
    const current = sampleProject();
    const incoming = sampleProject();
    const merged = remapForMerge(incoming, getTakenIds(current), counter());

    const patternIds = [...current.patterns, ...merged.patterns].map((p) => p.id);
    expect(new Set(patternIds).size).toBe(4);
    const canvasIds = [...current.canvases, ...merged.canvases].map((c) => c.id);
    expect(new Set(canvasIds).size).toBe(2);
    const itemIds = [...current.canvases, ...merged.canvases].flatMap((c) => c.items.map((i) => i.id));
    expect(new Set(itemIds).size).toBe(4);

    // Every item of the merged canvas points to one of the merged (renamed) screens
    const mergedPatternIds = new Set(merged.patterns.map((p) => p.id));
    for (const item of merged.canvases[0]?.items ?? []) expect(mergedPatternIds.has(item.patternId)).toBe(true);
  });

  it('keeps ids that do not conflict', () => {
    const incoming = sampleProject();
    const merged = remapForMerge(incoming, getTakenIds(NOTHING), counter());
    expect(merged.patterns.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(merged.canvases[0]?.id).toBe('c1');
  });
});
