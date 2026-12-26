// Rules of the content list of the PDF dialog: its rows, counts and selection (pure).
import type { CanvasProject } from '../types/canvas';
import type { CustomPage } from '../types/customPage';
import type { PatternConfig } from '../types/pattern';
import type { SurfaceConfig } from '../types/surface';
import type { CablingEntry } from './cabling/print';
import { getTotalResolution } from './calc';
import { formatScreenCount } from './canvasLibrary';
import { getPageLabel, getPageMeta } from './customPages';
import type { DomainId } from './domains';
import { formatCount } from './names';
import { formatDecimal } from './projectionLayout';

/** In the order of the pages. */
export const CONTENT_KINDS = ['screens', 'canvases', 'cabling', 'outputs', 'surfaces', 'pages'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

/** What to do without content; the preview and the check before the export say it alike. */
export const CONTENT_REQUEST = 'Select at least one screen, canvas, cabling plan, output map, surface or custom page';

export interface ContentRow {
  id: string;
  label: string;
  meta: string;
  /** Cannot be exported (an empty canvas, a page without a picture): never selected and not counted. */
  disabled: boolean;
  /** The second column names a problem. */
  warning?: boolean;
}

export type ContentRows = Record<ContentKind, ContentRow[]>;
/** Ids of the selected rows. */
export type ContentSelection = Record<ContentKind, string[]>;

/** An output map as the list needs it; how many pages it takes is the business of the page layout. */
export interface OutputMapEntry {
  id: string;
  name: string;
  outputs: number;
  pages: number;
}

export function getContentRows(
  patterns: readonly PatternConfig[],
  canvases: readonly CanvasProject[],
  surfaces: readonly SurfaceConfig[],
  customPages: readonly CustomPage[],
  picturesLoading = false,
  outputMaps: readonly OutputMapEntry[] = [],
  cabling: readonly CablingEntry[] = [],
): ContentRows {
  return {
    cabling: cabling.map(({ id, label, meta }) => ({ id, label, meta, disabled: false })),
    outputs: outputMaps.map((m) => ({
      id: m.id,
      label: m.name || 'Untitled',
      meta: m.outputs > 0 ? `${formatCount(m.outputs, 'output')}, ${formatCount(m.pages, 'page')}` : 'no outputs',
      disabled: m.outputs === 0,
    })),
    screens: patterns.map((p) => {
      const { width, height } = getTotalResolution(p);
      return { id: p.id, label: p.screenName || 'Untitled', meta: `${width} x ${height} px`, disabled: false };
    }),
    canvases: canvases.map((c) => ({
      id: c.id,
      label: c.name || 'Untitled',
      meta: c.items.length > 0 ? formatScreenCount(c.items.length) : 'empty',
      disabled: c.items.length === 0,
    })),
    surfaces: surfaces.map((s) => ({
      id: s.id,
      label: s.name || 'Untitled',
      meta: `${formatDecimal(s.widthM)} x ${formatDecimal(s.heightM)} m`,
      disabled: false,
    })),
    pages: customPages.map((page) => {
      const missing = !picturesLoading && page.pictures.some((p) => !p.dataUrl);
      return {
        id: page.id,
        label: getPageLabel(page),
        meta: missing ? 'file missing' : getPageMeta(page),
        disabled: page.pictures.length === 0,
        ...(missing && { warning: true }),
      };
    }),
  };
}

const enabledIds = (rows: readonly ContentRow[]) => rows.filter((r) => !r.disabled).map((r) => r.id);

/** The sections selected for the domain the dialog is opened from; own pages were made for the document. */
export function getDomainKinds(domain: DomainId): readonly ContentKind[] {
  return domain === 'projection' ? ['surfaces', 'pages'] : ['screens', 'canvases', 'cabling', 'outputs', 'pages'];
}

/**
 * Only the content of the domain: a project always holds at least one screen and one surface, also unused
 * ones, which would add unwanted pages.
 */
export function getInitialSelection(rows: ContentRows, domain: DomainId): ContentSelection {
  const kinds = getDomainKinds(domain);
  const pick = (kind: ContentKind) => (kinds.includes(kind) ? enabledIds(rows[kind]) : []);
  return {
    screens: pick('screens'),
    canvases: pick('canvases'),
    cabling: pick('cabling'),
    outputs: pick('outputs'),
    surfaces: pick('surfaces'),
    pages: pick('pages'),
  };
}

export interface ContentSummary {
  selected: number;
  total: number;
  checked: boolean;
  indeterminate: boolean;
}

/** Counts and checkbox state of some sections; rows that cannot be selected do not count. */
export function summarizeContent(
  rows: ContentRows,
  selection: ContentSelection,
  kinds: readonly ContentKind[] = CONTENT_KINDS,
): ContentSummary {
  let selected = 0;
  let total = 0;
  for (const kind of kinds) {
    const picked = new Set(selection[kind]);
    for (const id of enabledIds(rows[kind])) {
      total++;
      if (picked.has(id)) selected++;
    }
  }
  const checked = total > 0 && selected === total;
  return { selected, total, checked, indeterminate: selected > 0 && !checked };
}

/** A click on a section or "Select all" checkbox: selects everything, or nothing when all is selected. */
export function toggleContentKinds(
  rows: ContentRows,
  selection: ContentSelection,
  kinds: readonly ContentKind[] = CONTENT_KINDS,
): ContentSelection {
  const { checked } = summarizeContent(rows, selection, kinds);
  const next = { ...selection };
  for (const kind of kinds) next[kind] = checked ? [] : enabledIds(rows[kind]);
  return next;
}

export function toggleContentRow(selection: ContentSelection, kind: ContentKind, id: string): ContentSelection {
  const ids = selection[kind];
  return { ...selection, [kind]: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] };
}
