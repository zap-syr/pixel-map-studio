import {
  NOTICE_MAX_LENGTH,
  type DeliverySpec,
  type PdfLayoutMode,
  type PdfPaperSize,
  type PdfProjectMetadata,
} from '../types/pdf';
import { reportSave } from '../lib/saveFailures';
import { createDefaultDeliverySpec } from './deliverySpec';
import { createDefaultPdfMetadata, normalizeScreensPerPage } from './pdfLayout';

/** Keeps the former name of the app, so saved settings are not lost. */
const STORAGE_KEY = 'pixelmap-studio:pdf-settings';

export const DEFAULT_LINK_TEXT = 'Pixel Grids';

/**
 * The part of the export options that is remembered between exports (selection of content is not; the cover
 * belongs to the project).
 */
export interface PdfSettings {
  layoutMode: PdfLayoutMode;
  screensPerPage: number;
  paperSize: PdfPaperSize;
  includeDeliverySpec: boolean;
  linkText: string;
  linkUrl: string;
  metadata: PdfProjectMetadata;
  deliverySpec: DeliverySpec;
}

export function createDefaultPdfSettings(projectName = ''): PdfSettings {
  return {
    layoutMode: 'single_per_page',
    screensPerPage: 2,
    paperSize: 'A4',
    includeDeliverySpec: false,
    linkText: DEFAULT_LINK_TEXT,
    linkUrl: '',
    metadata: createDefaultPdfMetadata(projectName),
    deliverySpec: createDefaultDeliverySpec(),
  };
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const str = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback);
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);

function sanitizeDeliverySpec(raw: unknown): DeliverySpec {
  const base = createDefaultDeliverySpec();
  if (!isObject(raw) || !Array.isArray(raw.fields)) return base;
  const fields = raw.fields.filter(isObject).map((f, i) => ({
    id: str(f.id, `field-${i}`),
    label: str(f.label, ''),
    value: str(f.value, ''),
    url: typeof f.url === 'string' ? f.url : undefined,
    enabled: bool(f.enabled, true),
  }));
  return {
    fields,
    namingEnabled: bool(raw.namingEnabled, base.namingEnabled),
    namingStructure: str(raw.namingStructure, base.namingStructure),
    namingExample: str(raw.namingExample, base.namingExample),
    commentsEnabled: bool(raw.commentsEnabled, base.commentsEnabled),
    comments: str(raw.comments, base.comments),
  };
}

/** Merges stored settings over the defaults; anything malformed falls back to the default value. */
export function sanitizePdfSettings(raw: unknown, projectName = ''): PdfSettings {
  const base = createDefaultPdfSettings(projectName);
  if (!isObject(raw)) return base;
  const meta = isObject(raw.metadata) ? raw.metadata : {};
  const dataUrl = (v: unknown) => (typeof v === 'string' && v.startsWith('data:image/') ? v : undefined);
  return {
    // Older settings may hold the removed "canvas_per_page" mode, it falls back to the default
    layoutMode: raw.layoutMode === 'multi_per_page' ? 'multi_per_page' : base.layoutMode,
    screensPerPage: normalizeScreensPerPage(typeof raw.screensPerPage === 'number' ? raw.screensPerPage : undefined),
    paperSize: raw.paperSize === 'A3' ? 'A3' : 'A4',
    includeDeliverySpec: bool(raw.includeDeliverySpec, base.includeDeliverySpec),
    linkText: str(raw.linkText, base.linkText),
    linkUrl: str(raw.linkUrl, base.linkUrl),
    metadata: {
      // The date is always today's; the other fields come from the last export
      projectName: str(meta.projectName, base.metadata.projectName) || projectName,
      client: str(meta.client, ''),
      venue: str(meta.venue, ''),
      drawnBy: str(meta.drawnBy, ''),
      date: base.metadata.date,
      version: str(meta.version, base.metadata.version),
      companyName: str(meta.companyName, ''),
      companyLogoUrl: dataUrl(meta.companyLogoUrl),
      notice: str(meta.notice, base.metadata.notice).slice(0, NOTICE_MAX_LENGTH),
    },
    deliverySpec: sanitizeDeliverySpec(raw.deliverySpec),
  };
}

/** What the storage did not take, so that it is here until the app closes, as the other settings are. */
let unstored: string | null = null;

/** Another tab or window has written: what is stored is newer. */
function forgetUnstored(e: StorageEvent): void {
  if (e.key !== STORAGE_KEY && e.key !== null) return;
  unstored = null;
  reportSave('pdf', true);
}
// Added first, so that whoever watches reads what is stored
if (typeof window !== 'undefined') window.addEventListener?.('storage', forgetUnstored);

export function loadPdfSettings(projectName = ''): PdfSettings {
  try {
    const text = unstored ?? localStorage.getItem(STORAGE_KEY);
    if (text) return sanitizePdfSettings(JSON.parse(text), projectName);
  } catch {
    // Storage unavailable or corrupted: use the defaults
  }
  return createDefaultPdfSettings(projectName);
}

/** Calls `listener` when another tab or window has written the settings or cleared the storage. */
export function watchPdfSettings(
  listener: () => void,
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) listener();
  };
  target.addEventListener('storage', onStorage);
  return () => target.removeEventListener('storage', onStorage);
}

/** False when it could not be stored. */
export function savePdfSettings(settings: PdfSettings): boolean {
  const text = JSON.stringify(settings);
  try {
    localStorage.setItem(STORAGE_KEY, text);
    unstored = null;
    reportSave('pdf', true);
    return true;
  } catch {
    // Quota exceeded (a big logo) or storage unavailable: remembering is a convenience only
    unstored = text;
    reportSave('pdf', false);
    return false;
  }
}
