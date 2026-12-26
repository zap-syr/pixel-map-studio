/** The project of a first start, which is also what "New project" gives (pure apart from the random ids). */
import type { CablingSetup } from '../types/cabling';
import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import { DEFAULT_PROJECT_NAME, type ProjectData } from '../types/project';
import { createCablingSetup } from './cabling/defaults';
import { createDefaultCover } from './customPages';
import { createDefaultPattern, createDefaultSurface } from './defaults';
import { randomId } from './id';
import { contentKey, type ProjectContent } from './projectChanges';
import { DEFAULT_UNITS, type Units } from './units';

export function createCanvas(index: number, id: string = randomId()): CanvasProject {
  return { id, name: `Canvas ${index}`, items: [] };
}

/** `screen`, `cabling` and `units`: what the settings give the screen, the cabling and the surface of a new project. */
export function createNewProject(
  ids: { pattern?: string; canvas?: string; surface?: string } = {},
  screen: Partial<PatternConfig> = {},
  cabling: CablingSetup = createCablingSetup(),
  units: Units = DEFAULT_UNITS,
): ProjectData {
  const pattern = createDefaultPattern(ids.pattern ? { ...screen, id: ids.pattern } : screen);
  const canvas = createCanvas(1, ids.canvas);
  const surface = createDefaultSurface(ids.surface ? { id: ids.surface } : {}, units);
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
    outputMaps: [],
    activeOutputMapId: '',
    cabling,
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
  // The units in use when it was created may have changed since
  const key = contentKey(content);
  return (['metric', 'imperial'] as const).some(
    (units) => contentKey(createNewProject(ids, {}, createCablingSetup(), units)) === key,
  );
}
