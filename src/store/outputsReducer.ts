/**
 * Actions of the output maps. Everything but the map list acts on the active map. Actions that create several
 * things carry a `seed` for the new ids, so the reducer stays pure.
 */
import { nextCopyName } from '../lib/copyName';
import { sequentialIds } from '../lib/id';
import {
  acceptGrid,
  findSlice,
  moveSlice,
  nudgeSlice,
  removeScreenSlices,
  removeSlice,
  rotateSlice,
  setSlicePosition,
  splitSlice,
  type Split,
} from '../lib/outputMap/edit';
import { copyOutputMap } from '../lib/outputMap/file';
import {
  MAX_MAP_SLICES,
  MAX_OUTPUT_MAPS,
  addOutputs,
  clampOutputSide,
  clampRefreshHz,
  countSlices,
  createOutputMap,
  type AddOutputsRequest,
} from '../lib/outputMap/formats';
import { getPlacedSlice } from '../lib/outputMap/geometry';
import { addScreen, autoPlace, placeScreenAt } from '../lib/outputMap/place';
import type { MediaOutput, OutputMap } from '../types/outputMap';
import type { PatternConfig } from '../types/pattern';

export interface OutputsState {
  outputMaps: OutputMap[];
  /** '' while there is no map. */
  activeOutputMapId: string;
  /** Selected slices of the active map. */
  selectedSliceIds: string[];
  patterns: PatternConfig[];
}

export type OutputsAction =
  /** Named "Map N" (first free N) and made active. */
  | { type: 'outputs/addMap'; id: string }
  /** The copy goes right after its source, is named "{name} COPY" and becomes active. */
  | { type: 'outputs/duplicateMap'; sourceId: string; seed: string }
  | { type: 'outputs/renameMap'; id: string; name: string }
  | { type: 'outputs/selectMap'; id: string }
  | { type: 'outputs/addOutputs'; request: AddOutputsRequest; seed: string }
  | { type: 'outputs/updateOutput'; outputId: string; patch: Partial<Omit<MediaOutput, 'id' | 'slices'>> }
  /** Changes the numbering order of the outputs. */
  | { type: 'outputs/moveOutput'; outputId: string; step: -1 | 1 }
  /** What is not placed of a screen, into the first free place. */
  | { type: 'outputs/addScreen'; patternId: string; seed: string }
  /** Screens dropped on an output, each at its own point. */
  | {
      type: 'outputs/placeScreens';
      outputId: string;
      entries: readonly { patternId: string; x: number; y: number }[];
      seed: string;
    }
  | { type: 'outputs/autoPlace'; seed: string }
  /** A dragged slice; `x`, `y` are where its visible top-left corner goes. */
  | { type: 'outputs/moveSlice'; sliceId: string; outputId: string; x: number; y: number }
  /** Moves slices by the same delta within their outputs (arrow keys, a drag of several). */
  | { type: 'outputs/moveSlices'; sliceIds: readonly string[]; dx: number; dy: number }
  /** A typed position; an axis that is left out stays. */
  | { type: 'outputs/setPosition'; sliceId: string; x?: number; y?: number }
  | { type: 'outputs/rotate'; sliceIds: readonly string[] }
  | { type: 'outputs/split'; sliceId: string; split: Split; seed: string }
  | { type: 'outputs/acceptGrid'; patternId: string }
  | { type: 'outputs/select'; sliceIds: readonly string[] }
  | { type: 'outputs/toggle'; sliceId: string }
  | { type: 'outputs/selectAll' };

/** Removals, which the history records as deletions (see projectReducer). */
export type OutputsRemoveAction =
  /** `checked`: the map was ticked for export (kept for the undo). */
  | { type: 'outputs/removeMap'; id: string; checked?: boolean }
  | { type: 'outputs/removeOutput'; outputId: string }
  | { type: 'outputs/removeSlices'; sliceIds: readonly string[] }
  /** Takes a screen off the active map. */
  | { type: 'outputs/removeScreen'; patternId: string };

export const getActiveOutputMap = (state: Pick<OutputsState, 'outputMaps' | 'activeOutputMapId'>) =>
  state.outputMaps.find((m) => m.id === state.activeOutputMapId);

const sliceIdsOf = (map: OutputMap | undefined): string[] =>
  map ? map.outputs.flatMap((o) => o.slices.map((s) => s.id)) : [];

/** Only the slices of the active map can be selected. */
export function filterToMap(state: Pick<OutputsState, 'outputMaps' | 'activeOutputMapId'>, ids: readonly string[]) {
  const existing = new Set(sliceIdsOf(getActiveOutputMap(state)));
  return [...new Set(ids)].filter((id) => existing.has(id));
}

/** The state with its active map changed; `select` replaces the selection. */
function edit<S extends OutputsState>(
  state: S,
  change: (map: OutputMap) => OutputMap,
  select?: readonly string[],
): S {
  const map = getActiveOutputMap(state);
  if (!map) return state;
  const next = change(map);
  if (next === map) return state;
  // Nothing puts a map past the limit of a file, where the rest would be lost
  const count = countSlices(next);
  if (count > MAX_MAP_SLICES && count > countSlices(map)) return state;
  const changed = { ...state, outputMaps: state.outputMaps.map((m) => (m === map ? next : m)) };
  return { ...changed, selectedSliceIds: filterToMap(changed, select ?? state.selectedSliceIds) };
}

function updateOutput(map: OutputMap, outputId: string, patch: Partial<Omit<MediaOutput, 'id' | 'slices'>>): OutputMap {
  const output = map.outputs.find((o) => o.id === outputId);
  if (!output) return map;
  const next: MediaOutput = {
    ...output,
    name: patch.name?.trim() || output.name,
    width: patch.width === undefined ? output.width : clampOutputSide(patch.width),
    height: patch.height === undefined ? output.height : clampOutputSide(patch.height),
    refreshHz: patch.refreshHz === undefined ? output.refreshHz : clampRefreshHz(patch.refreshHz),
  };
  const same = (Object.keys(next) as (keyof MediaOutput)[]).every((key) => next[key] === output[key]);
  return same ? map : { ...map, outputs: map.outputs.map((o) => (o === output ? next : o)) };
}

function moveOutput(map: OutputMap, outputId: string, step: -1 | 1): OutputMap {
  const from = map.outputs.findIndex((o) => o.id === outputId);
  const to = from + step;
  if (from < 0 || to < 0 || to >= map.outputs.length) return map;
  const outputs = [...map.outputs];
  [outputs[from], outputs[to]] = [outputs[to]!, outputs[from]!];
  return { ...map, outputs };
}

/** A removed map that was active leaves its neighbor active. */
function removeMap<S extends OutputsState>(state: S, id: string): S {
  const index = state.outputMaps.findIndex((m) => m.id === id);
  if (index < 0) return state;
  const outputMaps = state.outputMaps.filter((m) => m.id !== id);
  if (state.activeOutputMapId !== id) return { ...state, outputMaps };
  const next = outputMaps[Math.min(index, outputMaps.length - 1)];
  return { ...state, outputMaps, activeOutputMapId: next?.id ?? '', selectedSliceIds: [] };
}

export function outputsReducer<S extends OutputsState>(state: S, action: OutputsAction | OutputsRemoveAction): S {
  const { patterns } = state;
  switch (action.type) {
    case 'outputs/addMap': {
      if (state.outputMaps.length >= MAX_OUTPUT_MAPS) return state;
      const map = createOutputMap(
        state.outputMaps.map((m) => m.name),
        () => action.id,
      );
      return { ...state, outputMaps: [...state.outputMaps, map], activeOutputMapId: map.id, selectedSliceIds: [] };
    }

    case 'outputs/duplicateMap': {
      const index = state.outputMaps.findIndex((m) => m.id === action.sourceId);
      const source = state.outputMaps[index];
      if (!source || state.outputMaps.length >= MAX_OUTPUT_MAPS) return state;
      const name = nextCopyName(
        source.name,
        state.outputMaps.map((m) => m.name),
      );
      const copy = copyOutputMap(source, name, sequentialIds(action.seed));
      const outputMaps = state.outputMaps.toSpliced(index + 1, 0, copy);
      return { ...state, outputMaps, activeOutputMapId: copy.id, selectedSliceIds: [] };
    }

    case 'outputs/removeMap':
      return removeMap(state, action.id);

    case 'outputs/renameMap': {
      const map = state.outputMaps.find((m) => m.id === action.id);
      if (!map || map.name === action.name) return state;
      return { ...state, outputMaps: state.outputMaps.map((m) => (m === map ? { ...m, name: action.name } : m)) };
    }

    case 'outputs/selectMap':
      if (action.id === state.activeOutputMapId || !state.outputMaps.some((m) => m.id === action.id)) return state;
      return { ...state, activeOutputMapId: action.id, selectedSliceIds: [] };

    case 'outputs/addOutputs':
      return edit(state, (map) => addOutputs(map, action.request, sequentialIds(action.seed)));

    case 'outputs/updateOutput':
      return edit(state, (map) => updateOutput(map, action.outputId, action.patch));

    case 'outputs/moveOutput':
      return edit(state, (map) => moveOutput(map, action.outputId, action.step));

    case 'outputs/removeOutput':
      return edit(state, (map) => {
        const outputs = map.outputs.filter((o) => o.id !== action.outputId);
        return outputs.length === map.outputs.length ? map : { ...map, outputs };
      });

    case 'outputs/addScreen': {
      const map = getActiveOutputMap(state);
      if (!map) return state;
      const result = addScreen(map, patterns, action.patternId, sequentialIds(action.seed));
      return edit(state, () => result.map, result.sliceIds);
    }

    case 'outputs/placeScreens': {
      let map = getActiveOutputMap(state);
      if (!map) return state;
      const newId = sequentialIds(action.seed);
      const added: string[] = [];
      for (const { patternId, x, y } of action.entries) {
        const result = placeScreenAt(map, patterns, patternId, action.outputId, { x, y }, newId);
        map = result.map;
        added.push(...result.sliceIds);
      }
      const placed = map;
      return edit(state, () => placed, added);
    }

    case 'outputs/autoPlace':
      return edit(state, (map) => autoPlace(map, patterns, sequentialIds(action.seed)).map);

    case 'outputs/moveSlice':
      return edit(state, (map) => moveSlice(map, action.sliceId, action.outputId, action.x, action.y, patterns), [
        action.sliceId,
      ]);

    case 'outputs/moveSlices': {
      const dx = Math.round(action.dx);
      const dy = Math.round(action.dy);
      if (dx === 0 && dy === 0) return state;
      return edit(state, (map) => action.sliceIds.reduce((m, id) => nudgeSlice(m, id, dx, dy), map));
    }

    case 'outputs/setPosition':
      return edit(state, (map) => {
        const slice = findSlice(map, action.sliceId)?.slice;
        const pattern = slice && patterns.find((p) => p.id === slice.patternId);
        const rect = slice && pattern && getPlacedSlice(slice, pattern)?.rect;
        if (!rect) return map;
        return setSlicePosition(map, action.sliceId, action.x ?? rect.x, action.y ?? rect.y, patterns);
      });

    case 'outputs/rotate':
      return edit(state, (map) => action.sliceIds.reduce((m, id) => rotateSlice(m, id, patterns), map));

    case 'outputs/removeSlices':
      return edit(state, (map) => action.sliceIds.reduce(removeSlice, map));

    case 'outputs/removeScreen':
      return edit(state, (map) => removeScreenSlices(map, new Set([action.patternId])));

    case 'outputs/split': {
      const map = getActiveOutputMap(state);
      const result = map && splitSlice(map, action.sliceId, action.split, patterns, sequentialIds(action.seed));
      // The second part is what still has to be put somewhere
      return result ? edit(state, () => result.map, [result.sliceIds[1]]) : state;
    }

    case 'outputs/acceptGrid': {
      const pattern = patterns.find((p) => p.id === action.patternId);
      return pattern ? edit(state, (map) => acceptGrid(map, pattern)) : state;
    }

    case 'outputs/select': {
      const selectedSliceIds = filterToMap(state, action.sliceIds);
      const same =
        selectedSliceIds.length === state.selectedSliceIds.length &&
        selectedSliceIds.every((id, i) => id === state.selectedSliceIds[i]);
      return same ? state : { ...state, selectedSliceIds };
    }

    case 'outputs/toggle': {
      const ids = state.selectedSliceIds.includes(action.sliceId)
        ? state.selectedSliceIds.filter((id) => id !== action.sliceId)
        : [...state.selectedSliceIds, action.sliceId];
      return { ...state, selectedSliceIds: filterToMap(state, ids) };
    }

    case 'outputs/selectAll':
      return { ...state, selectedSliceIds: sliceIdsOf(getActiveOutputMap(state)) };
  }
}

/** Deleted screens leave every map. */
export function removeScreensFromMaps(maps: OutputMap[], patterns: readonly PatternConfig[]): OutputMap[] {
  const known = new Set(patterns.map((p) => p.id));
  let changed = false;
  const next = maps.map((map) => {
    const gone = new Set(map.outputs.flatMap((o) => o.slices.map((s) => s.patternId)).filter((id) => !known.has(id)));
    const result = removeScreenSlices(map, gone);
    changed ||= result !== map;
    return result;
  });
  return changed ? next : maps;
}
