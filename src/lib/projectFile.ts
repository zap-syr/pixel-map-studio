import type { CanvasItem, CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import {
  BASE_FILE_VERSION,
  DEFAULT_PROJECT_NAME,
  LEGACY_APP_ID,
  PROJECT_APP_ID,
  PROJECT_FILE_EXTENSION,
  PROJECT_FILE_VERSION,
  type ProjectData,
  type ProjectFile,
} from '../types/project';
import type { ScreenGroup, ScreenLayout, ScreenOrderEntry } from '../types/screenGroup';
import type { BasedOn } from '../types/customPage';
import { createCablingSetup, createScreenCabling } from './cabling/defaults';
import { parseCabling, remapCabling, serializeCabling } from './cabling/file';
import { sanitizeCustomContent } from './customPageFile';
import { createDefaultPattern } from './defaults';
import { sanitizeFileNamePart } from './exportPng';
import {
  isObject,
  isThemeKey,
  readCustomLogo,
  readFlag,
  readNumber,
  readString,
  type IdFactory,
  type Json,
} from './fileFields';
import { randomId } from './id';
import { formatCount } from './names';
import { getTakenOutputIds, remapOutputMaps, sanitizeOutputMaps, type TakenOutputIds } from './outputMap/file';
import { pruneRemovedPanels } from './panels';
import { stableJson } from './projectChanges';
import { collectPictures } from './projectPictures';
import { normalizeLayout, sortByLayout } from './screenGroups';
import { sanitizeSurfaces } from './surfaceFile';

export type ParseResult =
  | { ok: true; project: ProjectData; warnings: string[] }
  | { ok: false; error: string };

/** Limits of the pattern fields; the number inputs of the Settings form use the same bounds. */
export const MAX_GRID = 1000;
export const MAX_PANEL_RES = 16384;
export const MAX_PANEL_MM = 100_000;
const MAX_COORD = 10_000_000;

/** File name of a project: the project name with the project extension. */
export function projectFileName(name: string): string {
  return `${sanitizeFileNamePart(name, 'project')}${PROJECT_FILE_EXTENSION}`;
}

/**
 * The version a project file is written as. An older app drops what it does not know at its next save, so a
 * project that holds such a part gets the newest version, which that app refuses. New parts are added here.
 */
export function getProjectFileVersion(data: ProjectData): number {
  return data.outputMaps.length > 0 || holdsCabling(data) ? PROJECT_FILE_VERSION : BASE_FILE_VERSION;
}

/** Defaults, also in the entry a screen keeps after all was taken back, are nothing that could be lost. */
function holdsCabling({ cabling, patterns }: ProjectData): boolean {
  const { screens, ...shared } = serializeCabling(cabling, patterns);
  const { screens: _screens, ...defaults } = createCablingSetup();
  const untouched = stableJson(createScreenCabling());
  return stableJson(shared) !== stableJson(defaults) || Object.values(screens).some((s) => stableJson(s) !== untouched);
}

/**
 * The autosave is always the base version: after a downgrade the older app still restores the project and loses
 * only the newer parts, instead of all of it.
 */
export function createAutosaveFile(data: ProjectData, now = new Date()): ProjectFile {
  return { ...createProjectFile(data, now), version: BASE_FILE_VERSION };
}

export function createProjectFile(data: ProjectData, now = new Date()): ProjectFile {
  return {
    app: PROJECT_APP_ID,
    version: getProjectFileVersion(data),
    savedAt: now.toISOString(),
    name: data.name,
    patterns: data.patterns,
    screenGroups: data.screenGroups,
    screenOrder: data.screenOrder,
    canvases: data.canvases,
    activePatternId: data.activePatternId,
    activeCanvasId: data.activeCanvasId,
    surfaces: data.surfaces,
    activeSurfaceId: data.activeSurfaceId,
    outputMaps: data.outputMaps,
    activeOutputMapId: data.activeOutputMapId,
    cabling: serializeCabling(data.cabling, data.patterns),
    cover: data.cover,
    customPages: data.customPages,
  };
}

/** Upgrades the raw content of an older file to the current format. Version 1 is the first one. */
export function migrateProjectFile(raw: Json): Json {
  return raw;
}

/** Validates one pattern; fields that are missing or out of range fall back to defaults. */
function sanitizePattern(raw: unknown, usedIds: Set<string>, newId: IdFactory, warnings: string[]): PatternConfig | null {
  if (!isObject(raw)) {
    warnings.push('A screen entry is not an object and was skipped.');
    return null;
  }
  const base = createDefaultPattern({ id: newId() });
  const reset: string[] = [];

  const num = (key: string, min: number, max: number, integer: boolean, fallback: number): number => {
    const v = readNumber(raw[key], min, max, integer);
    if (v === null) reset.push(key);
    return v ?? fallback;
  };

  const cols = num('cols', 1, MAX_GRID, true, base.cols);
  const rows = num('rows', 1, MAX_GRID, true, base.rows);
  const pattern: PatternConfig = {
    id: typeof raw.id === 'string' && raw.id !== '' && !usedIds.has(raw.id) ? raw.id : base.id,
    screenName: readString(raw.screenName, base.screenName),
    cols,
    rows,
    panelResX: num('panelResX', 1, MAX_PANEL_RES, true, base.panelResX),
    panelResY: num('panelResY', 1, MAX_PANEL_RES, true, base.panelResY),
    physicalWidthMm: num('physicalWidthMm', 0.001, MAX_PANEL_MM, false, base.physicalWidthMm),
    physicalHeightMm: num('physicalHeightMm', 0.001, MAX_PANEL_MM, false, base.physicalHeightMm),
    colorTheme: base.colorTheme,
    removedPanels: [],
    showDiagonals: readFlag(raw, 'showDiagonals', base.showDiagonals, reset),
    showCornerCircles: readFlag(raw, 'showCornerCircles', base.showCornerCircles, reset),
    showCenterCircle: readFlag(raw, 'showCenterCircle', base.showCenterCircle, reset),
    showPanelNumbers: readFlag(raw, 'showPanelNumbers', base.showPanelNumbers, reset),
    showScreenName: readFlag(raw, 'showScreenName', base.showScreenName, reset),
    showColorBars: readFlag(raw, 'showColorBars', base.showColorBars, reset),
    showLogo: readFlag(raw, 'showLogo', base.showLogo, reset),
  };
  if (isThemeKey(raw.colorTheme)) pattern.colorTheme = raw.colorTheme;
  else reset.push('colorTheme');
  if (Array.isArray(raw.removedPanels)) {
    pattern.removedPanels = pruneRemovedPanels(
      raw.removedPanels.filter((k): k is string => typeof k === 'string'),
      pattern,
    );
  }

  Object.assign(pattern, readCustomLogo(raw, reset));

  if (reset.length > 0) {
    warnings.push(`Screen "${pattern.screenName}": invalid ${reset.join(', ')} reset to default.`);
  }
  usedIds.add(pattern.id);
  return pattern;
}

/**
 * Validates the screen groups and the list order. Unknown screens are pruned, screens and groups
 * that are missing from the order are appended; files without groups give a flat list.
 */
function sanitizeScreenLayout(
  file: Json,
  patternIds: readonly string[],
  newId: IdFactory,
  warnings: string[],
): ScreenLayout {
  const known = new Set(patternIds);
  const groups: ScreenGroup[] = [];
  const usedGroupIds = new Set<string>();

  if (file.screenGroups !== undefined && !Array.isArray(file.screenGroups)) {
    warnings.push('The list of screen groups is invalid and was ignored.');
  }
  for (const raw of Array.isArray(file.screenGroups) ? file.screenGroups : []) {
    if (!isObject(raw)) {
      warnings.push('A screen group entry is not an object and was skipped.');
      continue;
    }
    const id = typeof raw.id === 'string' && raw.id !== '' && !usedGroupIds.has(raw.id) ? raw.id : newId();
    usedGroupIds.add(id);
    const rawIds = Array.isArray(raw.screenIds) ? raw.screenIds : [];
    const screenIds = rawIds.filter((sid): sid is string => typeof sid === 'string' && known.has(sid));
    const name = readString(raw.name, '').trim() || `Group ${groups.length + 1}`;
    if (screenIds.length < rawIds.length) {
      warnings.push(`Screen group "${name}": ${formatCount(rawIds.length - screenIds.length, 'unknown screen')} removed.`);
    }
    groups.push({ id, name, collapsed: raw.collapsed === true, screenIds });
  }

  const order: ScreenOrderEntry[] = [];
  for (const raw of Array.isArray(file.screenOrder) ? file.screenOrder : []) {
    if (isObject(raw) && (raw.type === 'screen' || raw.type === 'group') && typeof raw.id === 'string') {
      order.push({ type: raw.type, id: raw.id });
    }
  }
  return normalizeLayout(patternIds, { groups, order });
}

function sanitizeCanvas(
  raw: unknown,
  index: number,
  patternIds: ReadonlySet<string>,
  usedCanvasIds: Set<string>,
  usedItemIds: Set<string>,
  newId: IdFactory,
  warnings: string[],
): CanvasProject | null {
  if (!isObject(raw)) {
    warnings.push('A canvas entry is not an object and was skipped.');
    return null;
  }
  const canvas: CanvasProject = {
    id: typeof raw.id === 'string' && raw.id !== '' && !usedCanvasIds.has(raw.id) ? raw.id : newId(),
    name: readString(raw.name, `Canvas ${index + 1}`),
    items: [],
  };
  usedCanvasIds.add(canvas.id);

  const placed = new Set<string>();
  let skipped = 0;
  for (const rawItem of Array.isArray(raw.items) ? raw.items : []) {
    if (!isObject(rawItem)) {
      skipped++;
      continue;
    }
    const x = readNumber(rawItem.x, -MAX_COORD, MAX_COORD, true);
    const y = readNumber(rawItem.y, -MAX_COORD, MAX_COORD, true);
    const patternId = rawItem.patternId;
    // Each screen can be placed on a canvas only once
    if (x === null || y === null || typeof patternId !== 'string' || !patternIds.has(patternId) || placed.has(patternId)) {
      skipped++;
      continue;
    }
    placed.add(patternId);
    const id = typeof rawItem.id === 'string' && rawItem.id !== '' && !usedItemIds.has(rawItem.id) ? rawItem.id : newId();
    usedItemIds.add(id);
    canvas.items.push({ id, patternId, x, y } satisfies CanvasItem);
  }
  if (skipped > 0) warnings.push(`Canvas "${canvas.name}": ${formatCount(skipped, 'invalid item')} skipped.`);
  return canvas;
}

/**
 * Parses and validates the text of a project file. Anything that is not a ScreenMap Studio file
 * gives a readable error; recoverable problems are repaired and reported as warnings. `withoutData` is for the
 * autosave, which keeps the picture data elsewhere.
 */
export function parseProjectFile(
  text: string,
  newId: IdFactory = randomId,
  withoutData = false,
): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The file is not valid JSON.' };
  }
  return parseProjectValue(raw, newId, withoutData);
}

/** `parseProjectFile` for text that is parsed already, as the autosave is read for more than the project. */
export function parseProjectValue(
  raw: unknown,
  newId: IdFactory = randomId,
  withoutData = false,
): ParseResult {
  if (!isObject(raw) || (raw.app !== PROJECT_APP_ID && raw.app !== LEGACY_APP_ID)) {
    return { ok: false, error: 'This is not a ScreenMap Studio project file.' };
  }
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) {
    return { ok: false, error: 'The project file has no valid version.' };
  }
  if (raw.version > PROJECT_FILE_VERSION) {
    return {
      ok: false,
      error: `The project was saved by a newer version of ScreenMap Studio (file version ${raw.version}).`,
    };
  }
  const file = migrateProjectFile(raw);

  if (!Array.isArray(file.patterns)) return { ok: false, error: 'The project file has no list of screens.' };

  const warnings: string[] = [];
  const usedPatternIds = new Set<string>();
  const patterns: PatternConfig[] = [];
  for (const rawPattern of file.patterns) {
    const pattern = sanitizePattern(rawPattern, usedPatternIds, newId, warnings);
    if (pattern) patterns.push(pattern);
  }
  if (patterns.length === 0) return { ok: false, error: 'The project file contains no valid screens.' };

  // The list order of the file wins over the order of the patterns array
  const layout = sanitizeScreenLayout(file, patterns.map((p) => p.id), newId, warnings);
  const orderedPatterns = sortByLayout(patterns, layout);
  const firstPattern = orderedPatterns[0];
  if (!firstPattern) return { ok: false, error: 'The project file contains no valid screens.' };

  const usedCanvasIds = new Set<string>();
  const usedItemIds = new Set<string>();
  const canvases: CanvasProject[] = [];
  for (const [index, rawCanvas] of (Array.isArray(file.canvases) ? file.canvases : []).entries()) {
    const canvas = sanitizeCanvas(rawCanvas, index, usedPatternIds, usedCanvasIds, usedItemIds, newId, warnings);
    if (canvas) canvases.push(canvas);
  }
  if (canvases.length === 0) canvases.push({ id: newId(), name: 'Canvas 1', items: [] });

  const activePatternId =
    typeof file.activePatternId === 'string' && usedPatternIds.has(file.activePatternId)
      ? file.activePatternId
      : firstPattern.id;
  const activeCanvas =
    canvases.find((c) => c.id === file.activeCanvasId) ?? canvases[0];

  // May stay empty: the project state adds a default surface, adding a project adds none
  const surfaces = sanitizeSurfaces(file.surfaces, newId, warnings);
  const activeSurface = surfaces.find((s) => s.id === file.activeSurfaceId) ?? surfaces[0];

  const limits = { maxGrid: MAX_GRID, maxCoordinate: MAX_COORD };
  const outputMaps = sanitizeOutputMaps(file.outputMaps, orderedPatterns, limits, newId, warnings);
  const activeOutputMap = outputMaps.find((m) => m.id === file.activeOutputMapId) ?? outputMaps[0];

  const { cover, customPages } = sanitizeCustomContent(file, newId, warnings, withoutData);

  return {
    ok: true,
    project: {
      name: readString(file.name, DEFAULT_PROJECT_NAME).trim() || DEFAULT_PROJECT_NAME,
      patterns: orderedPatterns,
      screenGroups: layout.groups,
      screenOrder: layout.order,
      canvases,
      activePatternId,
      activeCanvasId: activeCanvas?.id ?? '',
      surfaces,
      activeSurfaceId: activeSurface?.id ?? '',
      outputMaps,
      activeOutputMapId: activeOutputMap?.id ?? '',
      cabling: parseCabling(file.cabling, orderedPatterns, warnings),
      cover,
      customPages,
    },
    warnings,
  };
}

/** Ids that are already taken in the current project. */
export interface TakenIds {
  patternIds: ReadonlySet<string>;
  groupIds: ReadonlySet<string>;
  canvasIds: ReadonlySet<string>;
  itemIds: ReadonlySet<string>;
  surfaceIds: ReadonlySet<string>;
  pageIds: ReadonlySet<string>;
  /** Data by picture id. */
  pictures: ReadonlyMap<string, string>;
  outputs: TakenOutputIds;
}

type MergeFields = Pick<
  ProjectData,
  | 'patterns' | 'screenGroups' | 'screenOrder' | 'canvases' | 'surfaces' | 'outputMaps' | 'cabling' | 'cover'
  | 'customPages'
>;

export function getTakenIds(data: Omit<MergeFields, 'screenOrder' | 'cabling'>): TakenIds {
  return {
    pageIds: new Set(data.customPages.map((p) => p.id)),
    pictures: collectPictures(data),
    surfaceIds: new Set(data.surfaces.map((s) => s.id)),
    patternIds: new Set(data.patterns.map((p) => p.id)),
    groupIds: new Set(data.screenGroups.map((g) => g.id)),
    canvasIds: new Set(data.canvases.map((c) => c.id)),
    itemIds: new Set(data.canvases.flatMap((c) => c.items.map((i) => i.id))),
    outputs: getTakenOutputIds(data.outputMaps),
  };
}

/**
 * Prepares an imported project for adding to the current one: every id that is already taken
 * gets a new value and the canvas items and screen groups are re-linked to the renamed screens.
 */
export function remapForMerge(
  incoming: MergeFields,
  taken: TakenIds,
  newId: IdFactory = randomId,
): MergeFields {
  const patternIdMap = new Map<string, string>();
  const patterns = incoming.patterns.map((p) => {
    const id = taken.patternIds.has(p.id) ? newId() : p.id;
    patternIdMap.set(p.id, id);
    return { ...p, id };
  });
  const groupIdMap = new Map<string, string>();
  const screenGroups = incoming.screenGroups.map((g) => {
    const id = taken.groupIds.has(g.id) ? newId() : g.id;
    groupIdMap.set(g.id, id);
    return { ...g, id, screenIds: g.screenIds.map((sid) => patternIdMap.get(sid) ?? sid) };
  });
  const screenOrder = incoming.screenOrder.map((e) =>
    e.type === 'screen'
      ? ({ type: 'screen', id: patternIdMap.get(e.id) ?? e.id } as const)
      : ({ type: 'group', id: groupIdMap.get(e.id) ?? e.id } as const),
  );
  const canvasIdMap = new Map<string, string>();
  const canvases = incoming.canvases.map((c) => {
    const id = taken.canvasIds.has(c.id) ? newId() : c.id;
    canvasIdMap.set(c.id, id);
    return {
      ...c,
      id,
      items: c.items.map((i) => ({
        ...i,
        id: taken.itemIds.has(i.id) ? newId() : i.id,
        patternId: patternIdMap.get(i.patternId) ?? i.patternId,
      })),
    };
  });
  const surfaceIdMap = new Map<string, string>();
  const surfaces = incoming.surfaces.map((s) => {
    const id = taken.surfaceIds.has(s.id) ? newId() : s.id;
    surfaceIdMap.set(s.id, id);
    return { ...s, id };
  });

  // The same id with the same data is the same picture and stays shared
  const pictureIdMap = new Map<string, string>();
  const pictureId = (picture: { id: string; dataUrl: string }) => {
    let id = pictureIdMap.get(picture.id);
    if (id === undefined) {
      const current = taken.pictures.get(picture.id);
      id = current === undefined || current === picture.dataUrl ? picture.id : newId();
      pictureIdMap.set(picture.id, id);
    }
    return id;
  };
  const cover = { ...incoming.cover, pictures: incoming.cover.pictures.map((p) => ({ ...p, id: pictureId(p) })) };

  const idMaps = { screen: patternIdMap, canvas: canvasIdMap, surface: surfaceIdMap };
  const takenByKind = { screen: taken.patternIds, canvas: taken.canvasIds, surface: taken.surfaceIds };
  const basedOn = (source: BasedOn | null): BasedOn | null => {
    if (!source) return null;
    const id = idMaps[source.kind].get(source.id);
    if (id !== undefined) return { kind: source.kind, id };
    // Gone in the imported project: it must not attach itself to an object of this one
    return takenByKind[source.kind].has(source.id) ? null : source;
  };
  const customPages = incoming.customPages.map((page) => ({
    ...page,
    id: taken.pageIds.has(page.id) ? newId() : page.id,
    pictures: page.pictures.map((p) => ({ ...p, id: pictureId(p), basedOn: basedOn(p.basedOn) })),
  }));

  const outputMaps = remapOutputMaps(incoming.outputMaps, taken.outputs, patternIdMap, newId);

  const cabling = { ...incoming.cabling, screens: remapCabling(incoming.cabling.screens, patternIdMap) };

  return { patterns, screenGroups, screenOrder, canvases, surfaces, outputMaps, cabling, cover, customPages };
}
