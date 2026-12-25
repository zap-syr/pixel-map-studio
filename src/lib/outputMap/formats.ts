// Output formats and the creation of maps and outputs (pure).
import type { Size } from '../../types/canvas';
import type { MediaOutput, OutputMap } from '../../types/outputMap';
import { MAX_CANVAS_SIDE } from '../calc';
import type { IdFactory } from '../fileFields';
import { randomId } from '../id';
import { nextNumberedName } from '../names';

export const OUTPUT_FORMATS = [
  { key: 'fhd', label: 'Full HD', width: 1920, height: 1080 },
  { key: 'wuxga', label: 'WUXGA', width: 1920, height: 1200 },
  { key: 'uhd', label: 'UHD', width: 3840, height: 2160 },
  { key: 'dci4k', label: 'DCI 4K', width: 4096, height: 2160 },
] as const;

export type OutputFormatKey = (typeof OUTPUT_FORMATS)[number]['key'] | 'custom';

export const MIN_OUTPUT_SIDE = 64;
/** A square of this side is exactly the area limit of a browser canvas, so every output can be exported. */
export const MAX_OUTPUT_SIDE = MAX_CANVAS_SIDE;

export const REFRESH_RATES = [24, 25, 30, 50, 60, 100, 120] as const;
export const MIN_REFRESH_HZ = 1;
export const MAX_REFRESH_HZ = 240;

export const MAX_OUTPUTS = 64;
// Far above what is made by hand: they keep a project from stalling the app, in the editor and from a file alike
export const MAX_OUTPUT_MAPS = 128;
export const MAX_MAP_SLICES = 4096;
export const MAP_LIMIT_MESSAGE = `A project holds up to ${MAX_OUTPUT_MAPS} output maps.`;
export const SLICE_LIMIT_MESSAGE = `A map holds up to ${MAX_MAP_SLICES} slices.`;

export const countSlices = (map: OutputMap): number => map.outputs.reduce((sum, o) => sum + o.slices.length, 0);

export const DEFAULT_OUTPUT_COUNT = 1;
export const DEFAULT_OUTPUT_SIZE: Size = { width: 3840, height: 2160 };
export const DEFAULT_REFRESH_HZ = 60;

/** The preset of this size, or `custom`. */
export function getOutputFormat({ width, height }: Size): OutputFormatKey {
  return OUTPUT_FORMATS.find((f) => f.width === width && f.height === height)?.key ?? 'custom';
}

export function clampOutputSide(value: number): number {
  if (!Number.isFinite(value)) return MIN_OUTPUT_SIDE;
  return Math.min(MAX_OUTPUT_SIDE, Math.max(MIN_OUTPUT_SIDE, Math.round(value)));
}

/** Not rounded: 59.94 Hz is a real rate. */
export function clampRefreshHz(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_REFRESH_HZ;
  return Math.min(MAX_REFRESH_HZ, Math.max(MIN_REFRESH_HZ, value));
}

export function createOutputMap(takenNames: readonly string[], newId: IdFactory = randomId): OutputMap {
  return { id: newId(), name: nextNumberedName('Map', takenNames), outputs: [] };
}

export interface AddOutputsRequest {
  count: number;
  width: number;
  height: number;
  refreshHz: number;
}

/** Appends `count` outputs of one format, named "OUT N" with the first free numbers, up to MAX_OUTPUTS. */
export function addOutputs(map: OutputMap, request: AddOutputsRequest, newId: IdFactory = randomId): OutputMap {
  const count = Math.min(Math.floor(request.count), MAX_OUTPUTS - map.outputs.length);
  if (!(count > 0)) return map;
  const names = map.outputs.map((o) => o.name);
  const added: MediaOutput[] = [];
  for (let i = 0; i < count; i++) {
    const name = nextNumberedName('OUT', names);
    names.push(name);
    added.push({
      id: newId(),
      name,
      width: clampOutputSide(request.width),
      height: clampOutputSide(request.height),
      refreshHz: clampRefreshHz(request.refreshHz),
      slices: [],
    });
  }
  return { ...map, outputs: [...map.outputs, ...added] };
}
