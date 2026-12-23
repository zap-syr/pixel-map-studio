/**
 * Undo of a deletion. A deletion is recorded as the difference between the state before and after it, and
 * undoing it puts only the deleted objects back into the current state: edits made in between stay.
 */
import type { CanvasItem, CanvasProject } from '../types/canvas';
import {
  MAX_CUSTOM_PAGES,
  MAX_PAGE_PICTURES,
  PAGE_LIMIT_MESSAGE,
  type CustomPage,
  type PagePicture,
  type ProjectCover,
} from '../types/customPage';
import type { PatternConfig } from '../types/pattern';
import { MAX_COVER_PICTURES, type CoverPicture } from '../types/pdf';
import type { ScreenGroup, ScreenLayout, ScreenOrderEntry } from '../types/screenGroup';
import type { SurfaceConfig } from '../types/surface';
import { createCustomPage, createDefaultCover, getPageLabel } from './customPages';
import { sortByLayout } from './screenGroups';

/** The part of the project state that deletions change. */
export interface DeletableState {
  patterns: PatternConfig[];
  screenGroups: ScreenGroup[];
  screenOrder: ScreenOrderEntry[];
  activeId: string;
  canvases: CanvasProject[];
  activeCanvasId: string;
  selectedItemIds: string[];
  surfaces: SurfaceConfig[];
  activeSurfaceId: string;
  customPages: CustomPage[];
  cover: ProjectCover;
}

/** The multi-selection of the screens or surfaces list at the moment of a deletion (it is UI state, not project state). */
export interface ListSelection {
  selected: readonly string[];
  anchorId: string | null;
}

/** Screens that left one canvas; `before` is the old item list, which gives their stacking order. */
interface CanvasPlaces {
  canvasId: string;
  before: readonly CanvasItem[];
  removedIds: readonly string[];
}

type DeletedObjects =
  | {
      kind: 'screens';
      screens: PatternConfig[];
      layout: ScreenLayout;
      places: CanvasPlaces[];
      /** Only set when the deletion changed the selection of the screens list. */
      listSelection: ListSelection | null;
    }
  | {
      kind: 'canvas';
      canvas: CanvasProject;
      canvasIds: readonly string[];
      /** The canvas was ticked for batch export (UI state). */
      checked: boolean;
    }
  | { kind: 'canvasItems'; names: string[]; places: CanvasPlaces[] }
  | {
      kind: 'pages';
      pages: CustomPage[];
      /** The list before the deletion, which gives the places to restore. */
      pageIds: readonly string[];
    }
  | {
      kind: 'picture';
      /** The page it was on; null for the cover. */
      holder: string | null;
      picture: CoverPicture | PagePicture;
      /** The pictures before the deletion, which give the place to restore. */
      pictureIds: readonly string[];
    }
  | {
      kind: 'surfaces';
      surfaces: SurfaceConfig[];
      /** The list before the deletion, which gives the places to restore. */
      surfaceIds: readonly string[];
      /** Only set when the deletion changed the selection of the surfaces list. */
      listSelection: ListSelection | null;
    };

/** One undoable deletion. The fields below are null when the deletion did not change what they describe. */
export type Deletion = DeletedObjects & {
  /** Differs for every deletion, so the toast restarts even when its text is the same. */
  id: number;
  activeId: string | null;
  activeCanvasId: string | null;
  selectedItems: { canvasId: string; ids: readonly string[] } | null;
  activeSurfaceId: string | null;
};

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** What the deletion changed besides removing objects: these come back with it. */
function changedView(before: DeletableState, after: DeletableState) {
  return {
    activeId: before.activeId === after.activeId ? null : before.activeId,
    activeCanvasId: before.activeCanvasId === after.activeCanvasId ? null : before.activeCanvasId,
    selectedItems: sameIds(before.selectedItemIds, after.selectedItemIds)
      ? null
      : { canvasId: before.activeCanvasId, ids: before.selectedItemIds },
    activeSurfaceId: before.activeSurfaceId === after.activeSurfaceId ? null : before.activeSurfaceId,
  };
}

function removedPlaces(before: DeletableState, after: DeletableState): CanvasPlaces[] {
  const places: CanvasPlaces[] = [];
  for (const canvas of before.canvases) {
    const now = after.canvases.find((c) => c.id === canvas.id);
    if (!now) continue;
    const kept = new Set(now.items.map((i) => i.id));
    const removedIds = canvas.items.filter((i) => !kept.has(i.id)).map((i) => i.id);
    if (removedIds.length > 0) places.push({ canvasId: canvas.id, before: canvas.items, removedIds });
  }
  return places;
}

export function captureScreensDeletion(
  id: number,
  before: DeletableState,
  after: DeletableState,
  listSelection: ListSelection | null = null,
): Deletion | null {
  const kept = new Set(after.patterns.map((p) => p.id));
  const screens = before.patterns.filter((p) => !kept.has(p.id));
  if (screens.length === 0) return null;
  const selectionChanged =
    before.activeId !== after.activeId || (listSelection?.selected.some((sid) => !kept.has(sid)) ?? false);
  return {
    kind: 'screens',
    id,
    screens,
    layout: { groups: before.screenGroups, order: before.screenOrder },
    places: removedPlaces(before, after),
    listSelection: selectionChanged ? listSelection : null,
    ...changedView(before, after),
  };
}

export function captureCanvasDeletion(id: number, before: DeletableState, after: DeletableState, checked = false): Deletion | null {
  const kept = new Set(after.canvases.map((c) => c.id));
  const canvas = before.canvases.find((c) => !kept.has(c.id));
  if (!canvas) return null;
  return { kind: 'canvas', id, canvas, canvasIds: before.canvases.map((c) => c.id), checked, ...changedView(before, after) };
}

export function captureItemsDeletion(id: number, before: DeletableState, after: DeletableState): Deletion | null {
  const places = removedPlaces(before, after);
  if (places.length === 0) return null;
  const names = places.flatMap((place) =>
    place.before
      .filter((i) => place.removedIds.includes(i.id))
      .map((i) => before.patterns.find((p) => p.id === i.patternId)?.screenName ?? ''),
  );
  return { kind: 'canvasItems', id, names, places, ...changedView(before, after) };
}

export function captureSurfacesDeletion(
  id: number,
  before: DeletableState,
  after: DeletableState,
  listSelection: ListSelection | null = null,
): Deletion | null {
  const kept = new Set(after.surfaces.map((s) => s.id));
  const surfaces = before.surfaces.filter((s) => !kept.has(s.id));
  if (surfaces.length === 0) return null;
  const selectionChanged =
    before.activeSurfaceId !== after.activeSurfaceId || (listSelection?.selected.some((sid) => !kept.has(sid)) ?? false);
  return {
    kind: 'surfaces',
    id,
    surfaces,
    surfaceIds: before.surfaces.map((s) => s.id),
    listSelection: selectionChanged ? listSelection : null,
    ...changedView(before, after),
  };
}

export function capturePagesDeletion(id: number, before: DeletableState, after: DeletableState): Deletion | null {
  const kept = new Set(after.customPages.map((p) => p.id));
  const pages = before.customPages.filter((p) => !kept.has(p.id));
  if (pages.length === 0) return null;
  return { kind: 'pages', id, pages, pageIds: before.customPages.map((p) => p.id), ...changedView(before, after) };
}

type PictureHolders = Pick<DeletableState, 'cover' | 'customPages'>;

const picturesOf = (state: PictureHolders, holder: string | null): ReadonlyArray<CoverPicture | PagePicture> =>
  holder === null ? state.cover.pictures : (state.customPages.find((p) => p.id === holder)?.pictures ?? []);

/** A picture removed from the cover (`holder` null) or from a page. */
export function capturePictureDeletion(
  id: number,
  before: DeletableState,
  after: DeletableState,
  holder: string | null,
): Deletion | null {
  const kept = new Set(picturesOf(after, holder).map((p) => p.id));
  const list = picturesOf(before, holder);
  const picture = list.find((p) => !kept.has(p.id));
  if (!picture) return null;
  return {
    kind: 'picture',
    id,
    holder,
    picture,
    pictureIds: list.map((p) => p.id),
    ...changedView(before, after),
  };
}

/** Why the deletion cannot be undone at the moment; null when it can. */
export function getUndoBlock(state: PictureHolders, deletion: Deletion): string | null {
  if (deletion.kind === 'pages') {
    return state.customPages.length + deletion.pages.length > MAX_CUSTOM_PAGES ? PAGE_LIMIT_MESSAGE : null;
  }
  if (deletion.kind !== 'picture') return null;
  const max = deletion.holder === null ? MAX_COVER_PICTURES : MAX_PAGE_PICTURES;
  if (picturesOf(state, deletion.holder).length < max) return null;
  return `The ${deletion.holder === null ? 'cover' : 'page'} already holds ${max} pictures.`;
}

/** Puts picture data that was loaded after the deletion into the record. */
export function hydrateDeletion(deletion: Deletion, stored: ReadonlyMap<string, string>): Deletion {
  const fill = <P extends { id: string; dataUrl: string }>(p: P): P => ({ ...p, dataUrl: stored.get(p.id) ?? p.dataUrl });
  if (deletion.kind === 'picture') return { ...deletion, picture: fill(deletion.picture) };
  if (deletion.kind !== 'pages') return deletion;
  return { ...deletion, pages: deletion.pages.map((page) => ({ ...page, pictures: page.pictures.map(fill) })) };
}

function restorePicture<S extends DeletableState>(
  state: S,
  { holder, picture, pictureIds }: Extract<Deletion, { kind: 'picture' }>,
): S {
  const list = picturesOf(state, holder);
  if (list.some((p) => p.id === picture.id)) return state;
  const index = neighborIndex(pictureIds, picture.id, list.map((p) => p.id)) ?? 0;
  if (holder === null) {
    return { ...state, cover: { ...state.cover, pictures: insert(state.cover.pictures, index, picture) } };
  }
  const restore = (page: CustomPage) =>
    page.id === holder ? { ...page, pictures: insert(page.pictures, index, picture as PagePicture) } : page;
  return { ...state, customPages: state.customPages.map(restore) };
}

/** Index right after the nearest previous neighbor that is still there, else before the nearest next one. */
function neighborIndex(previous: readonly string[], key: string, current: readonly string[]): number | null {
  const at = previous.indexOf(key);
  if (at === -1) return null;
  for (const neighbor of previous.slice(0, at).reverse()) {
    const index = current.indexOf(neighbor);
    if (index !== -1) return index + 1;
  }
  for (const neighbor of previous.slice(at + 1)) {
    const index = current.indexOf(neighbor);
    if (index !== -1) return index;
  }
  return null;
}

function insert<T>(list: readonly T[], index: number, item: T): T[] {
  return [...list.slice(0, index), item, ...list.slice(index)];
}

const screenKey = (id: string) => `screen:${id}`;
const entryKey = (entry: ScreenOrderEntry) => `${entry.type}:${entry.id}`;

/** Puts one deleted screen back into the layout, next to the neighbors it had in `old`. */
function restoreRow(layout: ScreenLayout, old: ScreenLayout, id: string): ScreenLayout {
  const oldGroup = old.groups.find((g) => g.screenIds.includes(id));
  const group = oldGroup && layout.groups.find((g) => g.id === oldGroup.id);
  if (oldGroup && group) {
    const index = neighborIndex(oldGroup.screenIds, id, group.screenIds) ?? 0;
    return {
      ...layout,
      groups: layout.groups.map((g) => (g === group ? { ...g, screenIds: insert(g.screenIds, index, id) } : g)),
    };
  }

  const current = layout.order.map(entryKey);
  const groupIds = new Set(layout.groups.map((g) => g.id));
  // A group that was dissolved since then is replaced by its former members, which are top-level rows now
  const previous = old.order.flatMap((entry) =>
    entry.type === 'group' && !groupIds.has(entry.id)
      ? (old.groups.find((g) => g.id === entry.id)?.screenIds.map(screenKey) ?? [])
      : [entryKey(entry)],
  );
  const index =
    // A screen of a dissolved group stays next to its old group neighbor first
    (oldGroup ? neighborIndex(oldGroup.screenIds.map(screenKey), screenKey(id), current) : null) ??
    neighborIndex(previous, screenKey(id), current) ??
    0;
  return { ...layout, order: insert(layout.order, index, { type: 'screen', id }) };
}

function restorePlaces(canvases: CanvasProject[], places: readonly CanvasPlaces[], patterns: readonly PatternConfig[]): CanvasProject[] {
  const known = new Set(patterns.map((p) => p.id));
  return canvases.map((canvas) => {
    const place = places.find((p) => p.canvasId === canvas.id);
    if (!place) return canvas;
    const oldIds = place.before.map((i) => i.id);
    let items = canvas.items;
    for (const item of place.before) {
      if (!place.removedIds.includes(item.id) || !known.has(item.patternId)) continue;
      // A screen is at most once on a canvas: placed again meanwhile, it keeps its new place
      if (items.some((i) => i.id === item.id || i.patternId === item.patternId)) continue;
      const index = neighborIndex(oldIds, item.id, items.map((i) => i.id)) ?? 0;
      items = insert(items, index, item);
    }
    return items === canvas.items ? canvas : { ...canvas, items };
  });
}

/** The state with the deleted objects back in it. Anything whose target is gone is left out. */
export function restoreDeletion<S extends DeletableState>(state: S, deletion: Deletion): S {
  let next: S = state;

  if (deletion.kind === 'screens') {
    const present = new Set(state.patterns.map((p) => p.id));
    const screens = deletion.screens.filter((p) => !present.has(p.id));
    let layout: ScreenLayout = { groups: state.screenGroups, order: state.screenOrder };
    // In list order, so a restored screen is the neighbor of the next one and they keep their mutual order
    for (const screen of screens) layout = restoreRow(layout, deletion.layout, screen.id);
    const patterns = sortByLayout([...state.patterns, ...screens], layout);
    next = {
      ...state,
      patterns,
      screenGroups: layout.groups,
      screenOrder: layout.order,
      canvases: restorePlaces(state.canvases, deletion.places, patterns),
    };
  } else if (deletion.kind === 'canvasItems') {
    next = { ...state, canvases: restorePlaces(state.canvases, deletion.places, state.patterns) };
  } else if (deletion.kind === 'surfaces') {
    let surfaces = state.surfaces;
    // In list order, so a restored surface is the neighbor of the next one
    for (const surface of deletion.surfaces) {
      if (surfaces.some((s) => s.id === surface.id)) continue;
      const index = neighborIndex(deletion.surfaceIds, surface.id, surfaces.map((s) => s.id)) ?? 0;
      surfaces = insert(surfaces, index, surface);
    }
    next = { ...state, surfaces };
  } else if (deletion.kind === 'pages') {
    let customPages = state.customPages;
    for (const page of deletion.pages) {
      if (customPages.some((p) => p.id === page.id)) continue;
      const index = neighborIndex(deletion.pageIds, page.id, customPages.map((p) => p.id)) ?? 0;
      customPages = insert(customPages, index, page);
    }
    next = { ...state, customPages };
  } else if (deletion.kind === 'picture') {
    next = restorePicture(state, deletion);
  } else if (!state.canvases.some((c) => c.id === deletion.canvas.id)) {
    const known = new Set(state.patterns.map((p) => p.id));
    const canvas = { ...deletion.canvas, items: deletion.canvas.items.filter((i) => known.has(i.patternId)) };
    const index = neighborIndex(deletion.canvasIds, canvas.id, state.canvases.map((c) => c.id)) ?? 0;
    next = { ...state, canvases: insert(state.canvases, index, canvas) };
  }

  const { activeId, activeCanvasId, selectedItems, activeSurfaceId } = deletion;
  if (activeSurfaceId !== null && next.surfaces.some((s) => s.id === activeSurfaceId)) {
    next = { ...next, activeSurfaceId };
  }
  if (activeId !== null && next.patterns.some((p) => p.id === activeId)) next = { ...next, activeId };
  if (activeCanvasId !== null && next.canvases.some((c) => c.id === activeCanvasId)) {
    // The selection belongs to the canvas that was open until now
    next = { ...next, activeCanvasId, selectedItemIds: [] };
  }
  // Selected items are only brought back to the canvas they were selected on
  if (selectedItems && selectedItems.canvasId === next.activeCanvasId) {
    const existing = new Set(next.canvases.find((c) => c.id === next.activeCanvasId)?.items.map((i) => i.id));
    next = { ...next, selectedItemIds: selectedItems.ids.filter((id) => existing.has(id)) };
  }
  return next;
}

/** Text of the toast. The name is separate so that a long one can be truncated. */
export function describeDeletion(deletion: Deletion): { before: string; name: string; after: string } {
  if (deletion.kind === 'picture') {
    // Cover pictures have no name
    if (!('name' in deletion.picture)) return { before: 'Removed a cover picture', name: '', after: '' };
    return { before: 'Removed picture "', name: deletion.picture.name.trim() || 'Untitled', after: '"' };
  }
  const names =
    deletion.kind === 'screens'
      ? deletion.screens.map((p) => p.screenName)
      : deletion.kind === 'canvas'
        ? [deletion.canvas.name]
        : deletion.kind === 'surfaces'
          ? deletion.surfaces.map((s) => s.name)
          : deletion.kind === 'pages'
            ? deletion.pages.map(getPageLabel)
            : deletion.names;
  const verb = deletion.kind === 'canvasItems' ? 'Removed' : 'Deleted';
  const place = deletion.kind === 'canvasItems' ? ' from the canvas' : '';
  const noun = deletion.kind === 'surfaces' ? 'surfaces' : deletion.kind === 'pages' ? 'pages' : 'screens';
  if (names.length > 1) return { before: `${verb} ${names.length} ${noun}${place}`, name: '', after: '' };
  return { before: `${verb} "`, name: names[0] || 'Untitled', after: `"${place}` };
}

/** Objects that only the undo record still holds: an import must not reuse their ids. */
export function getHeldData(deletion: Deletion | null): {
  patterns: PatternConfig[];
  screenGroups: ScreenGroup[];
  canvases: CanvasProject[];
  surfaces: SurfaceConfig[];
  cover: ProjectCover;
  customPages: CustomPage[];
} {
  const none = {
    patterns: [],
    screenGroups: [],
    canvases: [],
    surfaces: [],
    cover: createDefaultCover(),
    customPages: [],
  };
  if (!deletion) return none;
  if (deletion.kind === 'pages') return { ...none, customPages: deletion.pages };
  if (deletion.kind === 'picture') {
    const { holder, picture } = deletion;
    return holder === null
      ? { ...none, cover: { ...createDefaultCover(), pictures: [picture] } }
      : { ...none, customPages: [{ ...createCustomPage(holder), pictures: [picture as PagePicture] }] };
  }
  if (deletion.kind === 'canvas') return { ...none, canvases: [deletion.canvas] };
  if (deletion.kind === 'surfaces') return { ...none, surfaces: deletion.surfaces };
  const canvases = deletion.places.map((place) => ({
    id: place.canvasId,
    name: '',
    items: place.before.filter((i) => place.removedIds.includes(i.id)),
  }));
  return deletion.kind === 'screens'
    ? { ...none, patterns: deletion.screens, screenGroups: deletion.layout.groups, canvases }
    : { ...none, canvases };
}
