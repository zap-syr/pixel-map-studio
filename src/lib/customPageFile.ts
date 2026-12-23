/** Validation of the cover and the custom pages of a project file. */
import {
  MAX_CUSTOM_PAGES,
  MAX_PAGE_PICTURES,
  type BasedOn,
  type CustomPage,
  type NumberPair,
  type OwnField,
  type PagePicture,
  type ProjectCover,
  type SheetTitleKind,
} from '../types/customPage';
import { MAX_COVER_PICTURES, type CoverPicture } from '../types/pdf';
import { createCustomPage, createDefaultCover, emptyPair } from './customPages';
import { isObject, MAX_NAME_LENGTH, readNumber, readString, type IdFactory, type Json } from './fileFields';
import { detectImageType } from './imageFile';
import { formatCount } from './names';

/** Largest stored picture: a transparent 3500 px PNG full of detail stays well below. */
const MAX_PICTURE_URL_LENGTH = 80_000_000;
/** A side of an original file. */
const MAX_PICTURE_SIDE = 1_000_000;
export const MAX_OWN_FIELDS = 100;

export const PAIR_LIMITS = {
  size: { min: 0.001, max: 100_000, integer: false },
  panelSize: { min: 0.001, max: 100_000, integer: false },
  panelRes: { min: 1, max: 16384, integer: true },
} as const;

const PICTURE_DATA_URL = /^data:(image\/(?:png|jpeg));base64,[A-Za-z0-9+/]+={0,2}$/;

/** A PNG or JPEG data URL whose content starts like the type it names. */
export function isPictureDataUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_PICTURE_URL_LENGTH) return false;
  const match = PICTURE_DATA_URL.exec(value);
  if (!match) return false;
  try {
    const at = value.indexOf(',') + 1;
    const head = atob(value.slice(at, at + 12));
    return detectImageType(Uint8Array.from(head, (c) => c.charCodeAt(0))) === match[1];
  } catch {
    return false;
  }
}

interface Context {
  newId: IdFactory;
  warnings: string[];
  /** Data by picture id, over the whole file: one id means one picture. */
  seen: Map<string, string>;
  /** The autosave has no picture data on purpose. */
  withoutData: boolean;
}

/** Id, size and data of one picture; null when it has no usable size. */
function readPictureFile(raw: unknown, context: Context, where: string, used: ReadonlySet<string>) {
  if (!isObject(raw)) return null;
  const width = readNumber(raw.width, 1, MAX_PICTURE_SIDE, true);
  const height = readNumber(raw.height, 1, MAX_PICTURE_SIDE, true);
  if (width === null || height === null) return null;
  const dataUrl = isPictureDataUrl(raw.dataUrl) ? raw.dataUrl : '';
  if (dataUrl === '' && !context.withoutData) context.warnings.push(`${where}: a picture has no usable image data.`);

  let id = typeof raw.id === 'string' && raw.id !== '' && !used.has(raw.id) ? raw.id : context.newId();
  const known = context.seen.get(id);
  if (known !== undefined && known !== dataUrl) id = context.newId();
  context.seen.set(id, dataUrl);
  return { id, width, height, dataUrl };
}

function readList(value: unknown, max: number, where: string, warnings: string[]): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    warnings.push(`${where} is invalid and was ignored.`);
    return [];
  }
  if (value.length > max) warnings.push(`${where}: only the first ${max} entries were kept.`);
  return value.slice(0, max);
}

function sanitizeCover(value: unknown, context: Context): ProjectCover {
  const cover = createDefaultCover();
  if (value === undefined) return cover;
  if (!isObject(value)) {
    context.warnings.push('The cover is invalid and was ignored.');
    return cover;
  }
  const used = new Set<string>();
  const pictures: CoverPicture[] = [];
  for (const raw of readList(value.pictures, MAX_COVER_PICTURES, 'The list of cover pictures', context.warnings)) {
    const picture = readPictureFile(raw, context, 'Cover', used);
    if (!picture) {
      context.warnings.push('Cover: an invalid picture was skipped.');
      continue;
    }
    used.add(picture.id);
    pictures.push(picture);
  }
  return { enabled: value.enabled === true, kind: value.kind === 'full' ? 'full' : 'title', pictures };
}

function readPair(value: unknown, limits: (typeof PAIR_LIMITS)[keyof typeof PAIR_LIMITS], reset: Set<string>, key: string): NumberPair {
  if (value === undefined) return emptyPair();
  if (!isObject(value)) {
    reset.add(key);
    return emptyPair();
  }
  const half = (v: unknown): number | null => {
    if (v === null || v === undefined) return null;
    const n = readNumber(v, limits.min, limits.max, limits.integer);
    if (n === null) reset.add(key);
    return n;
  };
  return { w: half(value.w), h: half(value.h) };
}

function readFilled(value: unknown, reset: Set<string>): PagePicture['filled'] {
  const raw = isObject(value) ? value : {};
  const pair = (key: keyof PagePicture['filled']) => readPair(raw[key], PAIR_LIMITS[key], reset, 'filled data');
  return { size: pair('size'), panelSize: pair('panelSize'), panelRes: pair('panelRes') };
}

function readBasedOn(value: unknown, reset: Set<string>): BasedOn | null {
  if (value === null || value === undefined) return null;
  if (
    isObject(value) &&
    (value.kind === 'screen' || value.kind === 'canvas' || value.kind === 'surface') &&
    typeof value.id === 'string'
  ) {
    return { kind: value.kind, id: value.id };
  }
  reset.add('basedOn');
  return null;
}

function readFields(value: unknown, context: Context, reset: Set<string>): OwnField[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    reset.add('fields');
    return [];
  }
  if (value.length > MAX_OWN_FIELDS) reset.add('fields');
  const used = new Set<string>();
  return value.slice(0, MAX_OWN_FIELDS).flatMap((raw) => {
    if (!isObject(raw)) {
      reset.add('fields');
      return [];
    }
    const id = typeof raw.id === 'string' && raw.id !== '' && !used.has(raw.id) ? raw.id : context.newId();
    used.add(id);
    return [{ id, name: readString(raw.name, ''), value: readString(raw.value, '') }];
  });
}

function sanitizePicture(raw: Json, context: Context, used: ReadonlySet<string>, where: string): PagePicture | null {
  const file = readPictureFile(raw, context, where, used);
  if (!file) return null;
  const reset = new Set<string>();
  const picture: PagePicture = {
    ...file,
    name: readString(raw.name, ''),
    fileName: typeof raw.fileName === 'string' ? raw.fileName.slice(0, 3 * MAX_NAME_LENGTH) : '',
    basedOn: readBasedOn(raw.basedOn, reset),
    size: readPair(raw.size, PAIR_LIMITS.size, reset, 'size'),
    panelSize: readPair(raw.panelSize, PAIR_LIMITS.panelSize, reset, 'panel size'),
    panelRes: readPair(raw.panelRes, PAIR_LIMITS.panelRes, reset, 'panel resolution'),
    filled: readFilled(raw.filled, reset),
    fields: readFields(raw.fields, context, reset),
  };
  if (reset.size > 0) context.warnings.push(`${where}: invalid ${[...reset].join(', ')} reset.`);
  return picture;
}

function sanitizePages(value: unknown, context: Context): CustomPage[] {
  const usedIds = new Set<string>();
  const pages: CustomPage[] = [];
  for (const raw of readList(value, MAX_CUSTOM_PAGES, 'The list of custom pages', context.warnings)) {
    if (!isObject(raw)) {
      context.warnings.push('A custom page entry is not an object and was skipped.');
      continue;
    }
    const id = typeof raw.id === 'string' && raw.id !== '' && !usedIds.has(raw.id) ? raw.id : context.newId();
    usedIds.add(id);
    const where = `Custom page ${pages.length + 1}`;
    const page = createCustomPage(id);
    const titleKind = (['pattern', 'mask', 'own'] satisfies SheetTitleKind[]).find((k) => k === raw.titleKind);
    if (titleKind) page.titleKind = titleKind;
    else context.warnings.push(`${where}: invalid sheet title reset.`);
    page.ownTitle = readString(raw.ownTitle, '');

    const used = new Set<string>();
    for (const rawPicture of readList(raw.pictures, MAX_PAGE_PICTURES, `${where}: the list of pictures`, context.warnings)) {
      const picture = isObject(rawPicture) ? sanitizePicture(rawPicture, context, used, where) : null;
      if (!picture) {
        context.warnings.push(`${where}: ${formatCount(1, 'invalid picture')} skipped.`);
        continue;
      }
      used.add(picture.id);
      page.pictures.push(picture);
    }
    pages.push(page);
  }
  return pages;
}

/**
 * The cover and the pages of a file; files saved before they existed load with none. `withoutData` is for the
 * autosave, whose pictures are kept elsewhere.
 */
export function sanitizeCustomContent(
  file: Json,
  newId: IdFactory,
  warnings: string[],
  withoutData = false,
): { cover: ProjectCover; customPages: CustomPage[] } {
  const context: Context = { newId, warnings, seen: new Map(), withoutData };
  return { cover: sanitizeCover(file.cover, context), customPages: sanitizePages(file.customPages, context) };
}
