/** The project of a first start, which is also what "New project" gives (pure apart from the random ids). */
import type { CanvasProject } from '../types/canvas';
import { DEFAULT_PROJECT_NAME, type ProjectData } from '../types/project';
import { createDefaultCover } from './customPages';
import { createDefaultPattern, createDefaultSurface } from './defaults';
import { randomId } from './id';
import { contentKey, type ProjectContent } from './projectChanges';

export function createCanvas(index: number, id: string = randomId()): CanvasProject {
  return { id, name: `Canvas ${index}`, items: [] };
}

export function createNewProject(ids: { pattern?: string; canvas?: string; surface?: string } = {}): ProjectData {
  const pattern = createDefaultPattern(ids.pattern ? { id: ids.pattern } : {});
  const canvas = createCanvas(1, ids.canvas);
  const surface = createDefaultSurface(ids.surface ? { id: ids.surface } : {});
  return {
    name: DEFAULT_PROJECT_NAME,
    patterns: [pattern],
    screenGroups: [],
    screenOrder: [{ type: 'screen', id: pattern.id }],
    canvases: [canvas],
    activePatternId: pattern.id,
    activeCanvasId: canvas.id,
    surfaces: [surface],
    activeSurfaceId: surface.id,
    cover: createDefaultCover(),
    customPages: [],
  };
}

/** Nothing was done to this project since it was created: it equals a new one apart from the ids. */
export function isNewProject(content: ProjectContent): boolean {
  const ids = {
    pattern: content.patterns[0]?.id,
    canvas: content.canvases[0]?.id,
    surface: content.surfaces[0]?.id,
  };
  return contentKey(createNewProject(ids)) === contentKey(content);
}
