/**
 * What a deletion removed: the text of the offer to undo it, the row that gets the focus back and the selection
 * that returns with it. The undo itself is a step of the history (see history.ts).
 */
import type { CanvasProject } from '../types/canvas';
import type { CustomPage, PagePicture, ProjectCover } from '../types/customPage';
import type { OutputMap } from '../types/outputMap';
import type { PatternConfig } from '../types/pattern';
import type { CoverPicture } from '../types/pdf';
import type { SurfaceConfig } from '../types/surface';
import { getPageLabel } from './customPages';

/** The part of the project state that deletions change. */
export interface DeletableState {
  patterns: PatternConfig[];
  canvases: CanvasProject[];
  activeId: string;
  activeSurfaceId: string;
  surfaces: SurfaceConfig[];
  outputMaps: OutputMap[];
  customPages: CustomPage[];
  cover: ProjectCover;
}

/** The multi-selection of the screens or surfaces list at the moment of a deletion (it is UI state, not project state). */
export interface ListSelection {
  selected: readonly string[];
  anchorId: string | null;
}

type DeletedObjects =
  | {
      kind: 'screens';
      screens: PatternConfig[];
      /** Only set when the deletion changed the selection of the screens list. */
      listSelection: ListSelection | null;
    }
  | {
      kind: 'canvas';
      canvas: CanvasProject;
      /** The canvas was ticked for batch export (UI state). */
      checked: boolean;
    }
  | { kind: 'canvasItems'; names: string[]; canvasId: string }
  /** A chain or circuit of the screen, or its whole data or power routing; `name` is that of the screen. */
  | { kind: 'wiring'; what: 'chain' | 'circuit' | 'data' | 'power'; name: string }
  | {
      kind: 'outputMap';
      map: OutputMap;
      /** The map was ticked for export (UI state). */
      checked: boolean;
    }
  | { kind: 'output'; name: string; mapId: string }
  /** `names`: the screen of every removed slice. */
  | { kind: 'slices'; names: string[]; mapId: string }
  | { kind: 'pages'; pages: CustomPage[] }
  | {
      kind: 'picture';
      /** The page it was on; null for the cover. */
      holder: string | null;
      picture: CoverPicture | PagePicture;
      /** Its place among the pictures. */
      index: number;
    }
  | {
      kind: 'surfaces';
      surfaces: SurfaceConfig[];
      /** Only set when the deletion changed the selection of the surfaces list. */
      listSelection: ListSelection | null;
    };

export type Deletion = DeletedObjects & {
  /** Differs for every deletion, so the toast restarts even when its text is the same. */
  id: number;
};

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
  return { kind: 'screens', id, screens, listSelection: selectionChanged ? listSelection : null };
}

export function captureCanvasDeletion(id: number, before: DeletableState, after: DeletableState, checked = false): Deletion | null {
  const kept = new Set(after.canvases.map((c) => c.id));
  const canvas = before.canvases.find((c) => !kept.has(c.id));
  return canvas ? { kind: 'canvas', id, canvas, checked } : null;
}

export function captureItemsDeletion(id: number, before: DeletableState, after: DeletableState): Deletion | null {
  for (const canvas of before.canvases) {
    const now = after.canvases.find((c) => c.id === canvas.id);
    if (!now) continue;
    const kept = new Set(now.items.map((i) => i.id));
    const removed = canvas.items.filter((i) => !kept.has(i.id));
    if (removed.length === 0) continue;
    const names = removed.map((i) => before.patterns.find((p) => p.id === i.patternId)?.screenName ?? '');
    return { kind: 'canvasItems', id, names, canvasId: canvas.id };
  }
  return null;
}

export function captureOutputMapDeletion(
  id: number,
  before: DeletableState,
  after: DeletableState,
  checked = false,
): Deletion | null {
  const kept = new Set(after.outputMaps.map((m) => m.id));
  const map = before.outputMaps.find((m) => !kept.has(m.id));
  return map ? { kind: 'outputMap', id, map, checked } : null;
}

/** A removed output (with what stood in it), else removed slices. */
export function captureOutputDeletion(id: number, before: DeletableState, after: DeletableState): Deletion | null {
  for (const map of before.outputMaps) {
    const now = after.outputMaps.find((m) => m.id === map.id);
    if (!now) continue;
    const outputs = new Set(now.outputs.map((o) => o.id));
    const output = map.outputs.find((o) => !outputs.has(o.id));
    if (output) return { kind: 'output', id, name: output.name, mapId: map.id };
    const slices = new Set(now.outputs.flatMap((o) => o.slices.map((s) => s.id)));
    const removed = map.outputs.flatMap((o) => o.slices).filter((s) => !slices.has(s.id));
    if (removed.length === 0) continue;
    const names = removed.map((s) => before.patterns.find((p) => p.id === s.patternId)?.screenName ?? '');
    return { kind: 'slices', id, names, mapId: map.id };
  }
  return null;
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
  return { kind: 'surfaces', id, surfaces, listSelection: selectionChanged ? listSelection : null };
}

export function capturePagesDeletion(id: number, before: DeletableState, after: DeletableState): Deletion | null {
  const kept = new Set(after.customPages.map((p) => p.id));
  const pages = before.customPages.filter((p) => !kept.has(p.id));
  return pages.length === 0 ? null : { kind: 'pages', id, pages };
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
  const index = list.findIndex((p) => !kept.has(p.id));
  const picture = list[index];
  return picture ? { kind: 'picture', id, holder, picture, index } : null;
}

const WIRING_TEXT = {
  chain: 'Deleted a chain of "',
  circuit: 'Deleted a circuit of "',
  data: 'Cleared the data routing of "',
  power: 'Cleared the power routing of "',
} as const;

/** Text of the toast. The name is separate so that a long one can be truncated. */
export function describeDeletion(deletion: Deletion): { before: string; name: string; after: string } {
  if (deletion.kind === 'picture') {
    // Cover pictures have no name
    if (!('name' in deletion.picture)) return { before: 'Removed a cover picture', name: '', after: '' };
    return { before: 'Removed picture "', name: deletion.picture.name.trim() || 'Untitled', after: '"' };
  }
  if (deletion.kind === 'wiring') {
    return { before: WIRING_TEXT[deletion.what], name: deletion.name || 'Untitled', after: '"' };
  }
  if (deletion.kind === 'outputMap') return { before: 'Deleted "', name: deletion.map.name || 'Untitled', after: '"' };
  if (deletion.kind === 'output') return { before: 'Deleted "', name: deletion.name || 'Untitled', after: '"' };
  if (deletion.kind === 'slices') {
    const [first, ...rest] = deletion.names;
    if (rest.length > 0) return { before: `Removed ${deletion.names.length} slices from the outputs`, name: '', after: '' };
    return { before: 'Removed "', name: first || 'Untitled', after: '" from the output' };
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
