import type { DeliverySpec, PdfLayoutMode, PdfPaperSize, PdfProjectMetadata } from '../types/pdf';
import { createDefaultDeliverySpec } from './deliverySpec';
import { createDefaultPdfMetadata, normalizeScreensPerPage } from './pdfLayout';

const STORAGE_KEY = 'pixelmap-studio:pdf-settings';

/** The part of the export options that is remembered between exports (selection of content is not). */
export interface PdfSettings {
  layoutMode: PdfLayoutMode;
  screensPerPage: number;
  paperSize: PdfPaperSize;
  includeDeliverySpec: boolean;
  frameMarginMm: number;
  customFrameDataUrl?: string;
  metadata: PdfProjectMetadata;
  deliverySpec: DeliverySpec;
}

export function createDefaultPdfSettings(projectName = ''): PdfSettings {
  return {
    layoutMode: 'single_per_page',
    screensPerPage: 2,
    paperSize: 'A4',
    includeDeliverySpec: false,
    frameMarginMm: 15,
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
  const margin = typeof raw.frameMarginMm === 'number' && raw.frameMarginMm >= 0 && raw.frameMarginMm <= 100;
  const dataUrl = (v: unknown) => (typeof v === 'string' && v.startsWith('data:image/') ? v : undefined);
  return {
    // Older settings may hold the removed "canvas_per_page" mode, it falls back to the default
    layoutMode: raw.layoutMode === 'multi_per_page' ? 'multi_per_page' : base.layoutMode,
    screensPerPage: normalizeScreensPerPage(typeof raw.screensPerPage === 'number' ? raw.screensPerPage : undefined),
    paperSize: raw.paperSize === 'A3' ? 'A3' : 'A4',
    includeDeliverySpec: bool(raw.includeDeliverySpec, base.includeDeliverySpec),
    frameMarginMm: margin ? (raw.frameMarginMm as number) : base.frameMarginMm,
    customFrameDataUrl: dataUrl(raw.customFrameDataUrl),
    metadata: {
      // The date is always today's; the other fields come from the last export
      projectName: str(meta.projectName, base.metadata.projectName) || projectName,
      venue: str(meta.venue, ''),
      drawnBy: str(meta.drawnBy, ''),
      date: base.metadata.date,
      version: str(meta.version, base.metadata.version),
      companyName: str(meta.companyName, ''),
      companyLogoUrl: dataUrl(meta.companyLogoUrl),
    },
    deliverySpec: sanitizeDeliverySpec(raw.deliverySpec),
  };
}

export function loadPdfSettings(projectName = ''): PdfSettings {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text) return sanitizePdfSettings(JSON.parse(text), projectName);
  } catch {
    // Storage unavailable or corrupted: use the defaults
  }
  return createDefaultPdfSettings(projectName);
}

export function savePdfSettings(settings: PdfSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Quota exceeded (big logo or frame) or storage unavailable: remembering is a convenience only
  }
}
