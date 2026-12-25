/**
 * Whether the project differs from what a file holds (pure). The content is reduced to a short key, so the key
 * of the last save can be kept with the autosave and compared again after a reload, and going back to the same
 * content counts as unchanged.
 */
import type { ProjectData } from '../types/project';

/** What goes into a project file, without the selection (active screen, canvas and surface). */
export type ProjectContent = Pick<
  ProjectData,
  'name' | 'patterns' | 'screenGroups' | 'screenOrder' | 'canvases' | 'surfaces' | 'outputMaps' | 'cover' | 'customPages'
>;

/** A picture is told apart by its id, so its data is never read; a folded group is only view state. */
const SKIPPED = new Set(['dataUrl', 'collapsed']);
/** Longer texts (the logo of a screen) are hashed once and remembered. */
const LONG_TEXT = 256;
const MAX_REMEMBERED = 200;

/** cyrb53: fast and far from colliding for this use. */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const longTexts = new Map<string, string>();

function hashLongText(text: string): string {
  let known = longTexts.get(text);
  if (known === undefined) {
    if (longTexts.size >= MAX_REMEMBERED) longTexts.clear();
    known = `#${text.length}:${hash(text)}`;
    longTexts.set(text, known);
  }
  return known;
}

/** JSON with sorted keys: a reloaded project must give the same text although its fields come in another order. */
function serialize(value: unknown): string {
  if (typeof value === 'string') return value.length > LONG_TEXT ? hashLongText(value) : JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(serialize).join(',')}]`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value) ?? 'null';
  const fields = Object.entries(value)
    .filter(([key, v]) => v !== undefined && !SKIPPED.has(key))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, v]) => `${JSON.stringify(key)}:${serialize(v)}`);
  return `{${fields.join(',')}}`;
}

/** The state is never mutated, so an object keeps its digest: only what was edited is read again. */
const digests = new WeakMap<object, string>();

function digest(value: object): string {
  let known = digests.get(value);
  if (known === undefined) {
    known = hash(serialize(value));
    digests.set(value, known);
  }
  return known;
}

export function contentKey(content: ProjectContent): string {
  return hash(
    JSON.stringify([
      content.name,
      content.patterns.map(digest),
      content.screenGroups.map(digest),
      digest(content.screenOrder),
      content.canvases.map(digest),
      content.surfaces.map(digest),
      digest(content.cover),
      content.customPages.map(digest),
      // Only when there are any: the remembered key of a project saved before output maps stays the same
      ...(content.outputMaps.length > 0 ? [content.outputMaps.map(digest)] : []),
    ]),
  );
}
