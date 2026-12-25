/** Output maps in project files: validation, ids of an import and of a copy (pure). */
import type { MediaOutput, OutputMap, OutputSlice, SliceRotation } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { isObject, readNumber, readString, type IdFactory, type Json } from '../fileFields';
import { randomId } from '../id';
import { formatCount } from '../names';
import {
  DEFAULT_OUTPUT_SIZE,
  DEFAULT_REFRESH_HZ,
  MAX_OUTPUTS,
  MAX_OUTPUT_SIDE,
  MAX_REFRESH_HZ,
  MIN_OUTPUT_SIDE,
  MIN_REFRESH_HZ,
} from './formats';

const ROTATIONS: readonly SliceRotation[] = [0, 90, 180, 270];

// Far above what is made by hand: they keep a damaged file from stalling the app
export const MAX_FILE_MAPS = 128;
export const MAX_MAP_SLICES = 4096;

export interface FileLimits {
  /** Columns or rows of a screen. */
  maxGrid: number;
  maxCoordinate: number;
}

/** Ids used so far, over all maps of the file. */
interface UsedIds {
  maps: Set<string>;
  outputs: Set<string>;
  slices: Set<string>;
}

interface Context {
  screens: ReadonlyMap<string, PatternConfig>;
  limits: FileLimits;
  used: UsedIds;
  newId: IdFactory;
  warnings: string[];
  /** Slices the map being read can still take; below zero once some were left out. */
  sliceRoom: number;
}

function takeId(value: unknown, used: Set<string>, newId: IdFactory): string {
  const id = typeof value === 'string' && value !== '' && !used.has(value) ? value : newId();
  used.add(id);
  return id;
}

/** A slice as stored, or why it cannot be used. */
function sanitizeSlice(raw: unknown, context: Context): OutputSlice | 'invalid' | 'unknown-screen' {
  if (!isObject(raw)) return 'invalid';
  const { limits, screens } = context;
  const pattern = typeof raw.patternId === 'string' ? screens.get(raw.patternId) : undefined;
  if (!pattern) return 'unknown-screen';
  const line = (value: unknown) => readNumber(value, 1, limits.maxGrid, true);
  const position = (value: unknown) => readNumber(value, -limits.maxCoordinate, limits.maxCoordinate, true);
  const col = line(raw.col);
  const row = line(raw.row);
  const cols = line(raw.cols);
  const rows = line(raw.rows);
  const x = position(raw.x);
  const y = position(raw.y);
  const rotation = ROTATIONS.find((r) => r === raw.rotation);
  if (col === null || row === null || cols === null || rows === null || x === null || y === null) return 'invalid';
  if (rotation === undefined) return 'invalid';
  const grid = isObject(raw.grid) ? raw.grid : {};
  return {
    id: takeId(raw.id, context.used.slices, context.newId),
    patternId: pattern.id,
    col,
    row,
    cols,
    rows,
    x,
    y,
    rotation,
    // Without it nothing is known about an earlier grid
    grid: { cols: line(grid.cols) ?? pattern.cols, rows: line(grid.rows) ?? pattern.rows },
  };
}

function sanitizeOutput(raw: Json, index: number, mapName: string, context: Context): MediaOutput {
  const reset: string[] = [];
  const num = (key: string, min: number, max: number, integer: boolean, fallback: number): number => {
    const v = readNumber(raw[key], min, max, integer);
    if (v === null) reset.push(key);
    return v ?? fallback;
  };
  const output: MediaOutput = {
    id: takeId(raw.id, context.used.outputs, context.newId),
    name: readString(raw.name, `OUT ${index + 1}`),
    width: num('width', MIN_OUTPUT_SIDE, MAX_OUTPUT_SIDE, true, DEFAULT_OUTPUT_SIZE.width),
    height: num('height', MIN_OUTPUT_SIDE, MAX_OUTPUT_SIDE, true, DEFAULT_OUTPUT_SIZE.height),
    refreshHz: num('refreshHz', MIN_REFRESH_HZ, MAX_REFRESH_HZ, false, DEFAULT_REFRESH_HZ),
    slices: [],
  };
  const skipped = { invalid: 0, 'unknown-screen': 0 };
  const rawSlices: unknown[] = Array.isArray(raw.slices) ? raw.slices : [];
  const taken = rawSlices.slice(0, Math.max(0, context.sliceRoom));
  context.sliceRoom -= rawSlices.length;
  for (const rawSlice of taken) {
    const slice = sanitizeSlice(rawSlice, context);
    if (typeof slice === 'string') skipped[slice]++;
    else output.slices.push(slice);
  }
  const where = `Output map "${mapName}", ${output.name}`;
  if (reset.length > 0) context.warnings.push(`${where}: invalid ${reset.join(', ')} reset to default.`);
  if (skipped.invalid > 0) context.warnings.push(`${where}: ${formatCount(skipped.invalid, 'invalid slice')} skipped.`);
  if (skipped['unknown-screen'] > 0) {
    context.warnings.push(`${where}: ${formatCount(skipped['unknown-screen'], 'slice')} of unknown screens skipped.`);
  }
  return output;
}

/** Validates the output maps of a file; a file without them gives none. */
export function sanitizeOutputMaps(
  value: unknown,
  patterns: readonly PatternConfig[],
  limits: FileLimits,
  newId: IdFactory,
  warnings: string[],
): OutputMap[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    warnings.push('The list of output maps is invalid and was ignored.');
    return [];
  }
  const context: Context = {
    screens: new Map(patterns.map((p) => [p.id, p])),
    limits,
    used: { maps: new Set(), outputs: new Set(), slices: new Set() },
    newId,
    warnings,
    sliceRoom: MAX_MAP_SLICES,
  };
  if (value.length > MAX_FILE_MAPS) warnings.push(`Only the first ${MAX_FILE_MAPS} output maps were kept.`);
  const maps: OutputMap[] = [];
  for (const raw of value.slice(0, MAX_FILE_MAPS)) {
    if (!isObject(raw)) {
      warnings.push('An output map entry is not an object and was skipped.');
      continue;
    }
    const id = takeId(raw.id, context.used.maps, newId);
    const name = readString(raw.name, `Map ${maps.length + 1}`);
    const rawOutputs: unknown[] = Array.isArray(raw.outputs) ? raw.outputs : [];
    const objects = rawOutputs.filter(isObject);
    if (objects.length < rawOutputs.length) {
      const count = rawOutputs.length - objects.length;
      warnings.push(`Output map "${name}": ${formatCount(count, 'invalid output')} skipped.`);
    }
    if (objects.length > MAX_OUTPUTS) {
      warnings.push(`Output map "${name}": only the first ${MAX_OUTPUTS} outputs were kept.`);
    }
    context.sliceRoom = MAX_MAP_SLICES;
    const outputs = objects.slice(0, MAX_OUTPUTS).map((o, i) => sanitizeOutput(o, i, name, context));
    if (context.sliceRoom < 0) warnings.push(`Output map "${name}": only the first ${MAX_MAP_SLICES} slices were kept.`);
    maps.push({ id, name, outputs });
  }
  return maps;
}

export interface TakenOutputIds {
  maps: ReadonlySet<string>;
  outputs: ReadonlySet<string>;
  slices: ReadonlySet<string>;
}

export function getTakenOutputIds(maps: readonly OutputMap[]): TakenOutputIds {
  const outputs = maps.flatMap((m) => m.outputs);
  return {
    maps: new Set(maps.map((m) => m.id)),
    outputs: new Set(outputs.map((o) => o.id)),
    slices: new Set(outputs.flatMap((o) => o.slices.map((s) => s.id))),
  };
}

/** Maps of an imported file: taken ids get new values, slices follow the screens that got new ones. */
export function remapOutputMaps(
  maps: readonly OutputMap[],
  taken: TakenOutputIds,
  patternIdMap: ReadonlyMap<string, string>,
  newId: IdFactory = randomId,
): OutputMap[] {
  const fresh = (id: string, used: ReadonlySet<string>) => (used.has(id) ? newId() : id);
  return maps.map((map) => ({
    ...map,
    id: fresh(map.id, taken.maps),
    outputs: map.outputs.map((output) => ({
      ...output,
      id: fresh(output.id, taken.outputs),
      slices: output.slices.map((slice) => ({
        ...slice,
        id: fresh(slice.id, taken.slices),
        patternId: patternIdMap.get(slice.patternId) ?? slice.patternId,
      })),
    })),
  }));
}

/** A copy of a map with new ids all through, under `name`. */
export function copyOutputMap(map: OutputMap, name: string, newId: IdFactory): OutputMap {
  return {
    id: newId(),
    name,
    outputs: map.outputs.map((output) => ({
      ...output,
      id: newId(),
      slices: output.slices.map((slice) => ({ ...slice, id: newId() })),
    })),
  };
}
