/** Projection math (square pixels). Every number of a surface comes from getSurfaceMetrics(). */
import type { Rect } from '../types/canvas';
import type { ColorTheme } from '../types/pattern';
import type { BlendCurve, ProjectorResolution, ResolutionFit, SurfaceConfig } from '../types/surface';
import { MAX_CANVAS_SIDE } from './calc';

export const PROJECTOR_RESOLUTIONS: Record<Exclude<ProjectorResolution, 'custom'>, { label: string; width: number; height: number }> = {
  wuxga: { label: 'WUXGA', width: 1920, height: 1200 },
  fhd: { label: 'Full HD', width: 1920, height: 1080 },
  wqxga: { label: 'WQXGA', width: 2560, height: 1600 },
  uhd: { label: '4K UHD', width: 3840, height: 2160 },
};

export const DEFAULT_OVERLAP = 0.15;
/** Smallest overlap that the automatic calculation accepts. */
const AUTO_MIN_OVERLAP = 0.05;
/** Below this a seam is hard to hide, above the other most of the image is doubled. */
const NARROW_OVERLAP = 0.08;
const WIDE_OVERLAP = 0.4;

export interface Range {
  min: number;
  max: number;
}

/** Bounds of the number fields of the surface form; the project file validation uses the same. */
export const SURFACE_LIMITS = {
  sizeM: { min: 0.1, max: 500 },
  /** Width or height in px of the fit to one side. */
  sidePx: { min: 1, max: MAX_CANVAS_SIDE },
  pxPerM: { min: 0.1, max: 20_000 },
  across: { min: 1, max: 8 },
  down: { min: 1, max: 4 },
  customPx: { min: 64, max: 8192 },
  /** Above 50% three projectors would share one spot, which a simple ramp cannot blend. */
  overlap: { min: 0, max: 0.5 },
  cellM: { min: 0.05, max: 10 },
  gamma: { min: 1, max: 3 },
  throwRatio: { min: 0.2, max: 15 },
} as const satisfies Record<string, Range>;

/**
 * Bounds of the stored density, wider than the px/m field: a side fit on a small surface goes beyond it,
 * and a saved project has to load again.
 */
export const STORED_PX_PER_M: Range = { min: 0.001, max: 100_000_000 };

function clamp(value: number, { min, max }: Range): number {
  return Math.min(max, Math.max(min, value));
}

/** `fit` is 'exact' when the overlap gives the image the proportions of the surface, 'any' when all do. */
export type AutoFit = 'single' | 'any' | 'exact' | 'none';

/** Overlap share at which the image of `across` x `down` projectors has the proportions of the surface. */
export function autoOverlap(
  across: number,
  down: number,
  width: number,
  height: number,
  widthM: number,
  heightM: number,
): { overlap: number; fit: AutoFit } {
  if (across * down === 1) return { overlap: 0, fit: 'single' };
  const num = across * width * heightM - down * height * widthM;
  const den = (across - 1) * width * heightM - (down - 1) * height * widthM;
  const eps = 1e-6 * (width * heightM + height * widthM);
  if (Math.abs(den) < eps) return { overlap: DEFAULT_OVERLAP, fit: Math.abs(num) < eps ? 'any' : 'none' };
  const overlap = num / den;
  if (overlap < AUTO_MIN_OVERLAP - 1e-9 || overlap > SURFACE_LIMITS.overlap.max + 1e-9) {
    return { overlap: DEFAULT_OVERLAP, fit: 'none' };
  }
  return { overlap, fit: 'exact' };
}

export function getProjectorResolution(s: Pick<SurfaceConfig, 'projectorRes' | 'customW' | 'customH'>): {
  width: number;
  height: number;
} {
  if (s.projectorRes === 'custom') return { width: s.customW, height: s.customH };
  const { width, height } = PROJECTOR_RESOLUTIONS[s.projectorRes];
  return { width, height };
}

/** The part of the whole image that one projector shows. */
export interface ProjectorCrop extends Rect {
  /** Row by row, from 0. */
  index: number;
  col: number;
  row: number;
}

export interface SurfaceMetrics {
  /** No projectors: one picture, no overlap, no spill. */
  simple: boolean;
  across: number;
  down: number;
  count: number;
  /** Resolution of the whole image. */
  width: number;
  height: number;
  /** Overlap share, and the overlap in px between neighbors across and down. */
  overlap: number;
  overlapX: number;
  overlapY: number;
  autoFit: AutoFit;
  mPerPx: number;
  crops: ProjectorCrop[];
  /** Where the surface lies inside the image, px. */
  surface: Rect;
  /** Size of the image of one projector on the wall, m. */
  outputWidthM: number;
  outputHeightM: number;
  /** Light outside the surface on each side, m. */
  spillXM: number;
  spillYM: number;
}

function simpleMetrics(s: SurfaceConfig): SurfaceMetrics {
  const width = Math.max(1, Math.round(s.widthM * s.pxPerM));
  const height = Math.max(1, Math.round(s.heightM * s.pxPerM));
  return {
    simple: true,
    across: 1,
    down: 1,
    count: 1,
    width,
    height,
    overlap: 0,
    overlapX: 0,
    overlapY: 0,
    autoFit: 'single',
    mPerPx: 1 / s.pxPerM,
    crops: [{ index: 0, col: 0, row: 0, x: 0, y: 0, width, height }],
    surface: { x: 0, y: 0, width, height },
    outputWidthM: s.widthM,
    outputHeightM: s.heightM,
    spillXM: 0,
    spillYM: 0,
  };
}

export function getSurfaceMetrics(s: SurfaceConfig): SurfaceMetrics {
  if (s.mode !== 'projectors') return simpleMetrics(s);
  const { across, down } = s;
  const count = across * down;
  const output = getProjectorResolution(s);
  const auto = autoOverlap(across, down, output.width, output.height, s.widthM, s.heightM);
  const overlap = count === 1 ? 0 : s.autoOverlap ? auto.overlap : s.overlap;
  const overlapX = across > 1 ? Math.round(overlap * output.width) : 0;
  const overlapY = down > 1 ? Math.round(overlap * output.height) : 0;
  const width = across * output.width - (across - 1) * overlapX;
  const height = down * output.height - (down - 1) * overlapY;
  // The image covers the whole surface, so the coarser of the two directions wins
  const mPerPx = Math.max(s.widthM / width, s.heightM / height);
  const crops = Array.from({ length: count }, (_, index): ProjectorCrop => {
    const col = index % across;
    const row = Math.floor(index / across);
    return { index, col, row, x: col * (output.width - overlapX), y: row * (output.height - overlapY), ...output };
  });
  const surfaceWidth = s.widthM / mPerPx;
  const surfaceHeight = s.heightM / mPerPx;
  return {
    simple: false,
    across,
    down,
    count,
    width,
    height,
    overlap,
    overlapX,
    overlapY,
    autoFit: auto.fit,
    mPerPx,
    crops,
    surface: { x: (width - surfaceWidth) / 2, y: (height - surfaceHeight) / 2, width: surfaceWidth, height: surfaceHeight },
    outputWidthM: output.width * mPerPx,
    outputHeightM: output.height * mPerPx,
    spillXM: (width * mPerPx - s.widthM) / 2,
    spillYM: (height * mPerPx - s.heightM) / 2,
  };
}

/** A spill below 5 mm, or 0.2% of the side, is a rounding effect. */
export function hasSpill(spillM: number, sizeM: number): boolean {
  return spillM > Math.max(0.005, sizeM * 0.002);
}

/** Smallest grid of at least two projectors that fits the surface with a sensible overlap, else the closest one. */
export function suggestGrid(s: SurfaceConfig): { across: number; down: number } {
  const { width, height } = getProjectorResolution(s);
  const wanted = s.widthM / s.heightM;
  let best = { across: 2, down: 1, cost: Infinity };
  for (let down = 1; down <= SURFACE_LIMITS.down.max; down++) {
    for (let across = 1; across <= SURFACE_LIMITS.across.max; across++) {
      const count = across * down;
      if (count < 2) continue;
      const { overlap, fit } = autoOverlap(across, down, width, height, s.widthM, s.heightM);
      const aspect = ((across - (across - 1) * overlap) * width) / ((down - (down - 1) * overlap) * height);
      const poor = fit === 'none' || overlap < 0.1 || overlap > 0.35;
      const cost = poor ? 100 * (1 + Math.abs(Math.log(aspect / wanted))) + count / 100 : count;
      if (cost < best.cost) best = { across, down, cost };
    }
  }
  return { across: best.across, down: best.down };
}

type SurfacePatch = Partial<Omit<SurfaceConfig, 'id'>>;

/**
 * Patch for a choice of "fit resolution to". The resolution of the simple modes does not change, only what is
 * held from now on; the first switch to projectors suggests a grid.
 */
export function modePatch(s: SurfaceConfig, choice: ResolutionFit | 'projectors'): SurfacePatch {
  if (choice !== 'projectors') return { mode: 'simple', fit: choice };
  return { mode: 'projectors', gridChosen: true, ...(s.gridChosen ? {} : suggestGrid(s)) };
}

/**
 * Patch of the "split between projectors" action. It has to give at least two of them, so a grid of 1 x 1,
 * which is otherwise kept, is replaced by the suggested one.
 */
export function splitPatch(s: SurfaceConfig): SurfacePatch {
  const single = s.across * s.down === 1;
  return { ...modePatch(s, 'projectors'), ...(single ? suggestGrid(s) : {}) };
}

/** Patch for a new size in meters: the side named by the fit keeps its pixels, also while projectors are shown. */
export function sizePatch(s: SurfaceConfig, patch: { widthM?: number; heightM?: number }): SurfacePatch {
  if (s.fit === 'density') return { ...patch };
  const key = s.fit === 'width' ? 'widthM' : 'heightM';
  const sizeM = patch[key] ?? s[key];
  if (sizeM === s[key]) return { ...patch };
  return { ...patch, pxPerM: clamp(getFittedPx(s, s.fit) / sizeM, STORED_PX_PER_M) };
}

/** Whole pixels of one side of the simple resolution. */
export function getFittedPx(s: SurfaceConfig, side: 'width' | 'height'): number {
  return Math.max(1, Math.round(s.pxPerM * (side === 'width' ? s.widthM : s.heightM)));
}

/** Patch that sets the pixels of one side of the simple resolution. */
export function fittedPxPatch(s: SurfaceConfig, side: 'width' | 'height', px: number): SurfacePatch {
  return { pxPerM: px / (side === 'width' ? s.widthM : s.heightM) };
}

/** 1, 2, 5, 10, ...: the first factor from which `step * factor` reaches `enough`. */
export function roundFactor(step: number, enough: number): number {
  for (let decade = 1; ; decade *= 10) {
    for (const f of [1, 2, 5]) if (step * f * decade >= enough) return f * decade;
  }
}

/** How many cells the drawn grid step spans: 1, or a round multiple when the lines would run together. */
export function getGridStep(s: SurfaceConfig, metrics: SurfaceMetrics): number {
  // Measured against one projector, not the whole blended image: one output is what a person looks at
  const output = metrics.simple ? metrics : getProjectorResolution(s);
  return roundFactor(s.cellM / metrics.mPerPx, Math.max(4, Math.max(output.width, output.height) / 600));
}

/**
 * Share of light at position t (0 to 1) of a fade in. The fade out of the neighbor is ramp(1 - t), and the two
 * always add up to 1.
 */
export function blendRamp(curve: BlendCurve, t: number): number {
  const x = clamp(t, { min: 0, max: 1 });
  if (curve === 'linear') return x;
  const smooth = x * x * (3 - 2 * x);
  return curve === 'smooth' ? smooth : smooth * smooth * (3 - 2 * smooth);
}

/** Distance from the lens to the wall, m. */
export function getThrowDistance(s: SurfaceConfig, metrics: SurfaceMetrics): number {
  return s.throwRatio * metrics.outputWidthM;
}

/** Throw ratio for a typed distance to the wall. */
export function throwRatioFor(distanceM: number, metrics: SurfaceMetrics): number {
  return clamp(distanceM / metrics.outputWidthM, SURFACE_LIMITS.throwRatio);
}

export function defaultProjectorName(index: number): string {
  return `PJ ${index + 1}`;
}

export function getProjectorName(s: Pick<SurfaceConfig, 'projectorNames'>, index: number): string {
  return s.projectorNames[index] ?? defaultProjectorName(index);
}

/** Names with one projector renamed; an empty or default name is not stored. */
export function renameProjector(names: Record<number, string>, index: number, name: string): Record<number, string> {
  const next = { ...names };
  const trimmed = name.trim();
  if (trimmed === '' || trimmed === defaultProjectorName(index)) delete next[index];
  else next[index] = trimmed;
  return next;
}

/** Ordered so that neighbors, also in a grid of rows, are never alike. */
export const PROJECTOR_COLORS: readonly ColorTheme[] = ['blue', 'orange', 'green', 'magenta', 'cyan', 'red', 'purple', 'yellow'];

export function getProjectorColor(s: SurfaceConfig, index: number): ColorTheme {
  if (!s.projectorColors || s.mode !== 'projectors') return s.colorTheme;
  const col = index % s.across;
  const row = Math.floor(index / s.across);
  return PROJECTOR_COLORS[(col + row * 3) % PROJECTOR_COLORS.length] ?? s.colorTheme;
}

/** What is worth telling about a surface; the texts belong to the UI. */
export type SurfaceNotice =
  /** The PNG of the whole surface cannot be exported; with projectors their outputs still can. */
  | { code: 'tooLarge'; width: number; height: number; maxSide: number; outputsExportable: boolean }
  | { code: 'cellTooSmall'; cellM: number; cellPx: number; drawnStepM: number }
  | {
      code: 'noAutoOverlap';
      across: number;
      down: number;
      overlap: number;
      hint: 'addAcross' | 'fewerAcrossOrAddRow' | 'addRow';
    }
  /** Axis 'x' is light left and right of the surface, 'y' above and below; `spillM` is per side. */
  | { code: 'spill'; axis: 'x' | 'y'; spillM: number }
  | { code: 'overlapNarrow'; overlap: number }
  | { code: 'overlapWide'; overlap: number }
  | { code: 'rampsOff' };

export function getSurfaceNotices(s: SurfaceConfig, metrics: SurfaceMetrics = getSurfaceMetrics(s)): SurfaceNotice[] {
  const notices: SurfaceNotice[] = [];
  const { width, height, across, down, overlap } = metrics;
  const blended = !metrics.simple && metrics.count > 1;

  if (width > MAX_CANVAS_SIDE || height > MAX_CANVAS_SIDE) {
    notices.push({ code: 'tooLarge', width, height, maxSide: MAX_CANVAS_SIDE, outputsExportable: !metrics.simple });
  }
  const step = getGridStep(s, metrics);
  if (step > 1) {
    notices.push({ code: 'cellTooSmall', cellM: s.cellM, cellPx: s.cellM / metrics.mPerPx, drawnStepM: s.cellM * step });
  }
  if (blended && s.autoOverlap && metrics.autoFit === 'none') {
    const narrower = width / height < s.widthM / s.heightM;
    const hint = narrower ? 'addAcross' : across > 1 ? 'fewerAcrossOrAddRow' : 'addRow';
    notices.push({ code: 'noAutoOverlap', across, down, overlap, hint });
  }
  if (hasSpill(metrics.spillXM, s.widthM)) notices.push({ code: 'spill', axis: 'x', spillM: metrics.spillXM });
  else if (hasSpill(metrics.spillYM, s.heightM)) notices.push({ code: 'spill', axis: 'y', spillM: metrics.spillYM });
  if (blended && overlap < NARROW_OVERLAP) notices.push({ code: 'overlapNarrow', overlap });
  if (blended && overlap > WIDE_OVERLAP) notices.push({ code: 'overlapWide', overlap });
  if (blended && !s.blendRamps && overlap > 0) notices.push({ code: 'rampsOff' });
  return notices;
}
