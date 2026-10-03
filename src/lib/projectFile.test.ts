import { describe, expect, it } from 'vitest';
import type { CanvasProject } from '../types/canvas';
import type { ProjectData } from '../types/project';
import { createDefaultPattern } from './defaults';
import { createProjectFile, getTakenIds, parseProjectFile, projectFileName, remapForMerge } from './projectFile';

function counter(): () => string {
  let n = 0;
  return () => `gen-${++n}`;
}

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
  return { name: 'Lexus Launch', patterns: [a, b], canvases: [canvas], activePatternId: 'p2', activeCanvasId: 'c1' };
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
    expect(projectFileName('Lexus Launch')).toBe('Lexus_Launch.pixelmap');
    expect(projectFileName('a/b:c')).toBe('a_b_c.pixelmap');
    expect(projectFileName('   ')).toBe('project.pixelmap');
  });

  it('falls back to a default name when the file has none', () => {
    const { name: _name, ...rest } = createProjectFile(sampleProject());
    const result = parseProjectFile(JSON.stringify(rest), counter());
    expect(result.ok && result.project.name).toBe('Untitled project');
  });
});

describe('project file validation', () => {
  it('rejects broken and foreign files with a readable error', () => {
    for (const text of ['not json', '[]', '{"app":"other","version":1}', '{"app":"pixelmap-studio"}']) {
      const result = parseProjectFile(text, counter());
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.length).toBeGreaterThan(5);
    }
  });

  it('rejects files from a newer version', () => {
    const result = parseProjectFile('{"app":"pixelmap-studio","version":99,"patterns":[]}', counter());
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toContain('newer');
  });

  it('rejects a project without valid screens', () => {
    const result = parseProjectFile('{"app":"pixelmap-studio","version":1,"patterns":[1,"x"]}', counter());
    expect(result).toMatchObject({ ok: false });
  });

  it('repairs invalid fields with defaults and reports warnings', () => {
    const text = JSON.stringify({
      app: 'pixelmap-studio',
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
      app: 'pixelmap-studio',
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
    const merged = remapForMerge(incoming, getTakenIds({ patterns: [], canvases: [] }), counter());
    expect(merged.patterns.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(merged.canvases[0]?.id).toBe('c1');
  });
});
