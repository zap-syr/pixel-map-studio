/** "File Delivery Specification": labelled blocks that continue on the next page when they are long (pure). */
import type { DeliverySpec } from '../../types/pdf';
import { getEnabledSpecFields, getWebLink } from '../pdfLayout';
import {
  AREA,
  COLORS,
  fitText,
  lineItem,
  textItem,
  wrapText,
  type Measure,
  type PageItem,
  type Sheet,
} from './sheet';

const SIZE = 13;
const LINE_H = 19;
const URL_SIZE = 10.5;
const URL_LINE_H = 15;
const LABEL_X = AREA.x + 40;
const VALUE_X = LABEL_X + 170;
const VALUE_W = AREA.w - 250;
const TOP = AREA.y + 10;
const BOTTOM = AREA.y + AREA.h;

interface Part {
  height: number;
  draw: (y: number) => PageItem[];
}

interface Block {
  label: string;
  parts: Part[];
  gap: number;
}

/** A link with its underline at the baseline `y`. */
function link(measure: Measure, x: number, y: number, text: string, size: number, url: string, bold: boolean) {
  const offset = bold ? 2.5 : 1.8;
  return [
    ...textItem(measure, x, y, text, size, { bold, color: COLORS.link, link: url }),
    lineItem(x, y + offset, x + measure(text, size, bold), y + offset, bold ? 1 : 0.6, COLORS.link),
  ];
}

function textParts(measure: Measure, text: string): Part[] {
  return wrapText(measure, text, VALUE_W, SIZE, false).map((line) => ({
    height: LINE_H,
    draw: (y) => textItem(measure, VALUE_X, y + SIZE, line, SIZE),
  }));
}

/** The address as typed; clickable when it is a web address. */
function urlParts(measure: Measure, url: string): Part[] {
  const href = getWebLink(url);
  return wrapText(measure, url, VALUE_W, URL_SIZE, false).map((line) => ({
    height: URL_LINE_H,
    draw: (y) =>
      href
        ? link(measure, VALUE_X, y + URL_SIZE, line, URL_SIZE, href, false)
        : textItem(measure, VALUE_X, y + URL_SIZE, line, URL_SIZE),
  }));
}

/** The "Download - link text" line of the test pictures; null without a usable address. */
function downloadBlock(measure: Measure, linkText: string, linkUrl: string): Block | null {
  const url = linkUrl.trim();
  const href = getWebLink(url);
  if (!href) return null;
  const size = 15;
  const prefix = 'Download - ';
  const indent = measure(prefix, size, true);
  const text = fitText(measure, linkText.replace(/\s+/g, ' ').trim() || url, AREA.w - 90 - indent, size, true).text;
  return {
    label: '',
    gap: 22,
    parts: [
      {
        height: 24,
        draw: (y) => [
          ...textItem(measure, LABEL_X, y + size, 'Download -', size, { bold: true }),
          ...link(measure, LABEL_X + indent, y + size, text, size, href, true),
        ],
      },
    ],
  };
}

function specBlocks(measure: Measure, spec: DeliverySpec, linkText: string, linkUrl: string): Block[] {
  const blocks: Block[] = getEnabledSpecFields(spec).map((field) => ({
    label: field.label,
    gap: 0,
    parts: [
      ...(field.value.trim() ? textParts(measure, field.value) : []),
      ...(field.url?.trim() ? urlParts(measure, field.url.trim()) : []),
    ],
  }));
  const add = (label: string, text: string, gap: number) => {
    if (text.trim()) blocks.push({ label, gap, parts: textParts(measure, text) });
  };
  if (spec.namingEnabled) {
    add('Naming Structure', spec.namingStructure, 14);
    add('Example', spec.namingExample, 4);
  }
  if (spec.commentsEnabled) add('Comments', spec.comments.trimEnd(), 14);
  const download = downloadBlock(measure, linkText, linkUrl);
  if (download) blocks.push(download);
  return blocks;
}

export function specSheets(measure: Measure, spec: DeliverySpec, linkText: string, linkUrl: string): Sheet[] {
  const sheets: Sheet[] = [];
  let items: PageItem[] = [];
  let y = TOP;
  const flush = () => {
    sheets.push({ title: 'File Delivery Specification', items, framed: true });
    items = [];
    y = TOP;
  };
  const labelItems = (label: string) =>
    textItem(measure, LABEL_X, y + SIZE, label, SIZE, { bold: true, max: VALUE_X - LABEL_X - 10, min: 9 });

  for (const block of specBlocks(measure, spec, linkText, linkUrl)) {
    const height = block.parts.reduce((total, p) => total + p.height, 0);
    const gap = items.length > 0 ? block.gap : 0;
    // A block stays in one piece unless it is longer than a whole page
    if (items.length > 0 && y + gap + height > BOTTOM && height <= BOTTOM - TOP) flush();
    else y += gap;
    let labelled = false;
    for (const part of block.parts) {
      if (items.length > 0 && y + part.height > BOTTOM) {
        flush();
        labelled = false;
      }
      if (!labelled) {
        items.push(...labelItems(block.label));
        labelled = true;
      }
      items.push(...part.draw(y));
      y += part.height;
    }
  }
  flush();
  return sheets;
}
