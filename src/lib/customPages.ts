/** Rules of the custom pages: new pages, what "Based on" fills in, the calculated panels and the printed data (pure). */
import type { CanvasProject } from '../types/canvas';
import type {
  BasedOn,
  CustomPage,
  NumberPair,
  PagePicture,
  ProjectCover,
  SheetTitleKind,
} from '../types/customPage';
import type { PatternConfig } from '../types/pattern';
import type { SurfaceConfig } from '../types/surface';
import { getPhysicalSizeM, getTotalResolution } from './calc';
import { getCanvasExportSize } from './exportCanvas';
import { lengthCodec, roundedCodec, type NumberCodec } from './fieldCodecs';
import { getSurfaceMetrics } from './projection';
import { formatSize, M_PER_INCH, type Units } from './units';

export const SHEET_TITLES: Record<Exclude<SheetTitleKind, 'own'>, string> = {
  pattern: 'Screen Pattern',
  mask: 'Screen Mask',
};

export function createDefaultCover(): ProjectCover {
  return { enabled: false, kind: 'title', pictures: [] };
}

export function createCustomPage(id: string): CustomPage {
  return { id, titleKind: 'pattern', ownTitle: '', pictures: [] };
}

export const emptyPair = (): NumberPair => ({ w: null, h: null });

export const emptyFilled = (): PagePicture['filled'] => ({ size: emptyPair(), panelSize: emptyPair(), panelRes: emptyPair() });

/** The name of a picture as taken from its file name. */
export function nameFromFile(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return (dot > 0 ? fileName.slice(0, dot) : fileName).slice(0, 100);
}

export function createPagePicture(file: {
  id: string;
  fileName: string;
  width: number;
  height: number;
  dataUrl: string;
}): PagePicture {
  return {
    ...file,
    name: nameFromFile(file.fileName),
    basedOn: null,
    size: emptyPair(),
    panelSize: emptyPair(),
    panelRes: emptyPair(),
    filled: emptyFilled(),
    fields: [],
  };
}

/** A new file for an existing picture: the typed data stays, and so does a name that was typed. */
export function withNewFile(
  old: PagePicture,
  next: Pick<PagePicture, 'id' | 'fileName' | 'width' | 'height' | 'dataUrl'>,
): PagePicture {
  const name = old.name === nameFromFile(old.fileName) ? nameFromFile(next.fileName) : old.name;
  const { id, fileName, width, height, dataUrl } = next;
  return { ...old, id, fileName, width, height, dataUrl, name };
}

export function getSheetTitle(page: Pick<CustomPage, 'titleKind' | 'ownTitle'>): string {
  return page.titleKind === 'own' ? page.ownTitle : SHEET_TITLES[page.titleKind];
}

/** Name of a page in lists and messages: that of its first picture. */
export function getPageLabel(page: CustomPage): string {
  const first = page.pictures[0];
  return first ? first.name.trim() || 'Untitled' : 'Untitled page';
}

export const formatPx = (width: number, height: number): string => `${width} x ${height} px`;

/** The second column of a page row. */
export function getPageMeta(page: CustomPage): string {
  const [first] = page.pictures;
  if (!first) return 'no picture';
  return page.pictures.length > 1 ? `${page.pictures.length} pictures` : formatPx(first.width, first.height);
}

/** What "Based on" can point at. */
export interface SourceProject {
  patterns: readonly PatternConfig[];
  canvases: readonly CanvasProject[];
  surfaces: readonly SurfaceConfig[];
}

export interface SourceData {
  name: string;
  /** Null for an empty canvas. */
  resolution: { width: number; height: number } | null;
  size: NumberPair;
  panelSize: NumberPair;
  panelRes: NumberPair;
}

const round = (value: number) => +value.toFixed(3);

/** What is typed or stepped in feet is held to the millimeter, so that metric shows no conversion tail. */
export const pageSizeCodec = (units: Units): NumberCodec =>
  units === 'imperial' ? roundedCodec(lengthCodec(units), round) : lengthCodec(units);

/** The smallest size the field takes; in feet the inch, the least it can show ("min 0" would answer a typed 0). */
export const smallestPageSize = (units: Units, min: number): number => (units === 'imperial' ? M_PER_INCH : min);

/** The value every screen of the list shares, else an empty pair. */
function shared(pairs: ReadonlyArray<{ w: number; h: number }>): NumberPair {
  const [first, ...rest] = pairs;
  return first && rest.every((p) => p.w === first.w && p.h === first.h) ? { ...first } : emptyPair();
}

/** The data of the chosen screen, canvas or surface; null when it is no longer in the project. */
export function getSourceData(source: BasedOn, project: SourceProject): SourceData | null {
  if (source.kind === 'screen') {
    const p = project.patterns.find((x) => x.id === source.id);
    if (!p) return null;
    const meters = getPhysicalSizeM(p);
    return {
      name: p.screenName || 'Untitled',
      resolution: getTotalResolution(p),
      size: { w: round(meters.width), h: round(meters.height) },
      panelSize: { w: p.physicalWidthMm, h: p.physicalHeightMm },
      panelRes: { w: p.panelResX, h: p.panelResY },
    };
  }
  if (source.kind === 'surface') {
    const s = project.surfaces.find((x) => x.id === source.id);
    if (!s) return null;
    const { width, height } = getSurfaceMetrics(s);
    return {
      name: s.name || 'Untitled',
      resolution: { width, height },
      size: { w: round(s.widthM), h: round(s.heightM) },
      panelSize: emptyPair(),
      panelRes: emptyPair(),
    };
  }
  const canvas = project.canvases.find((x) => x.id === source.id);
  if (!canvas) return null;
  const screens = canvas.items.flatMap((item) => project.patterns.find((p) => p.id === item.patternId) ?? []);
  return {
    name: canvas.name || 'Untitled',
    resolution: getCanvasExportSize(canvas, project.patterns),
    // A canvas is a pixel layout: it has no size of its own
    size: emptyPair(),
    panelSize: shared(screens.map((p) => ({ w: p.physicalWidthMm, h: p.physicalHeightMm }))),
    panelRes: shared(screens.map((p) => ({ w: p.panelResX, h: p.panelResY }))),
  };
}

const samePair = (a: NumberPair, b: NumberPair): boolean => a.w === b.w && a.h === b.h;

/**
 * The fields of a picture after choosing "Based on": filled once, they stay editable. Only a pair that is empty
 * or still holds what the previous source filled in is written, and cleared when the new source does not know
 * it. A typed or changed pair stays, and "Nothing" changes no field.
 */
export function applyBasedOn(
  picture: Pick<PagePicture, 'size' | 'panelSize' | 'panelRes' | 'filled'>,
  source: BasedOn | null,
  project: SourceProject,
): Partial<PagePicture> {
  const data = source && getSourceData(source, project);
  if (!source || !data) return { basedOn: source };
  const patch: Partial<PagePicture> = { basedOn: source };
  const filled = emptyFilled();
  for (const key of ['size', 'panelSize', 'panelRes'] as const) {
    const current = picture[key];
    if (!samePair(current, emptyPair()) && !samePair(current, picture.filled[key])) continue;
    patch[key] = data[key];
    filled[key] = data[key];
  }
  return { ...patch, filled };
}

const KIND_NAMES = { screen: 'Screen', canvas: 'Canvas', surface: 'Surface' } as const;

export interface BasedOnChoice {
  value: string;
  label: string;
  disabled?: boolean;
}

export const basedOnValue = (source: BasedOn | null): string => (source ? `${source.kind}:${source.id}` : 'none');

export function parseBasedOnValue(value: string): BasedOn | null {
  const at = value.indexOf(':');
  const kind = value.slice(0, at);
  return kind === 'screen' || kind === 'canvas' || kind === 'surface' ? { kind, id: value.slice(at + 1) } : null;
}

/** The options of the "Based on" list; a source that is gone stays listed while it is the chosen one. */
export function getBasedOnChoices(project: SourceProject, current: BasedOn | null): BasedOnChoice[] {
  const choice = (kind: keyof typeof KIND_NAMES, id: string, name: string, disabled?: boolean): BasedOnChoice => ({
    value: `${kind}:${id}`,
    label: `${KIND_NAMES[kind]}: ${name || 'Untitled'}`,
    disabled,
  });
  const choices: BasedOnChoice[] = [
    { value: 'none', label: 'Nothing' },
    ...project.patterns.map((p) => choice('screen', p.id, p.screenName)),
    ...project.canvases.map((c) => choice('canvas', c.id, c.name, c.items.length === 0)),
    ...project.surfaces.map((s) => choice('surface', s.id, s.name)),
  ];
  if (current && !choices.some((c) => c.value === basedOnValue(current))) {
    choices.push({ value: basedOnValue(current), label: `${KIND_NAMES[current.kind]}: removed` });
  }
  return choices;
}

/** The line under "Based on": a hint, or a warning when the source and the picture disagree. */
export function getBasedOnNote(
  picture: Pick<PagePicture, 'basedOn' | 'width' | 'height'> | undefined,
  project: SourceProject,
): { text: string; warning: boolean } {
  const hint = { text: 'Fills the fields below, they stay editable.', warning: false };
  if (!picture?.basedOn) return hint;
  const kind = KIND_NAMES[picture.basedOn.kind];
  const data = getSourceData(picture.basedOn, project);
  if (!data) return { text: `${kind} is no longer in the project, the data stays.`, warning: true };
  const res = data.resolution;
  if (!res || (res.width === picture.width && res.height === picture.height)) return hint;
  return { text: `${kind} is ${formatPx(res.width, res.height)}, the picture does not match.`, warning: true };
}

export type PanelCount = { panels: string } | { reason: string };

/** Panels = resolution / panel resolution, only when both halves divide evenly. */
export function getPanelCount(picture: Pick<PagePicture, 'width' | 'height' | 'panelRes'>): PanelCount {
  const { w, h } = picture.panelRes;
  if (w === null || h === null) return { reason: 'Needs a panel resolution' };
  if (picture.width % w !== 0 || picture.height % h !== 0) return { reason: 'Not a whole number of panels' };
  return { panels: `${picture.width / w} x ${picture.height / h}` };
}

export const isHalfFilled = (pair: NumberPair): boolean => (pair.w === null) !== (pair.h === null);

/** One data block of a picture as it is printed. */
export type PageBlock = [label: string, value: string];

/** A value without a name would be a number nobody can read. */
export const isNameless = (field: { name: string; value: string }): boolean =>
  field.value.trim() !== '' && field.name.trim() === '';

/** The resolution, the filled built-in fields and the own fields with a name and a value, in print order. */
export function getPageBlocks(picture: PagePicture, units: Units): PageBlock[] {
  const blocks: PageBlock[] = [['Resolution', formatPx(picture.width, picture.height)]];
  const pair = (label: string, { w, h }: NumberPair, unit: string) => {
    if (w !== null && h !== null) blocks.push([label, `${w} x ${h} ${unit}`]);
  };
  const { w, h } = picture.size;
  // The pair holds meters; in feet the marks are the unit
  if (w !== null && h !== null) blocks.push(['Size', formatSize(w, h, units, String)]);
  const count = getPanelCount(picture);
  if ('panels' in count) blocks.push(['Panels (W x H)', count.panels]);
  pair('Panel size', picture.panelSize, 'mm');
  pair('Panel resolution', picture.panelRes, 'px');
  for (const field of picture.fields) {
    if (field.value.trim() !== '' && !isNameless(field)) blocks.push([field.name, field.value]);
  }
  return blocks;
}
