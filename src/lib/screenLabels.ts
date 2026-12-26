import { getPhysicalSizeM, getTotalResolution } from './calc';
import { formatCount } from './names';
import { countActivePanels } from './panels';
import { formatSize, type Units } from './units';
import type { PatternConfig } from '../types/pattern';

/** Name shown for a screen whose name is blank. */
export const UNTITLED_SCREEN = 'Untitled';

/**
 * Parts of the note in the Settings header: which screen the form edits. The parts are joined without any
 * extra spacing, so the text reads "Editing NAME, 3 selected" and the comma stays next to the name.
 */
export interface EditedScreenNote {
  prefix: string;
  name: string;
  suffix: string;
  /** The same note as one string (tooltip, accessible name). */
  text: string;
}

/**
 * The note for the Settings header. With several screens selected the form still edits only the active one,
 * and an active screen hidden in a collapsed group is named together with its group, so the form is never
 * detached from what the list shows.
 */
export function describeEditedScreen(input: {
  name: string;
  selectedCount: number;
  /** Name of the collapsed group that hides the edited screen. */
  hiddenInGroup?: string | null;
}): EditedScreenNote {
  const name = input.name.trim() === '' ? UNTITLED_SCREEN : input.name;
  const prefix = input.selectedCount >= 2 ? 'Editing ' : '';
  const selected = input.selectedCount >= 2 ? `, ${input.selectedCount} selected` : '';
  const hidden = input.hiddenInGroup ? ` (in ${input.hiddenInGroup})` : '';
  const suffix = `${selected}${hidden}`;
  return { prefix, name, suffix, text: `${prefix}${name}${suffix}` };
}

function formatMeters(value: number): string {
  return String(+value.toFixed(3));
}

/** Status bar metrics of a screen: `3072 x 1536 px`, `8 x 4 m`, `128 panels` (`120 of 128 panels` with removed ones). */
export function getScreenMetrics(p: PatternConfig, units: Units): string[] {
  const res = getTotalResolution(p);
  const size = getPhysicalSizeM(p);
  const total = p.cols * p.rows;
  const active = countActivePanels(p);
  return [
    `${res.width} x ${res.height} px`,
    formatSize(size.width, size.height, units, formatMeters),
    active === total ? `${total} ${total === 1 ? 'panel' : 'panels'}` : `${active} of ${total} panels`,
  ];
}

/** Status bar metrics of a canvas: total resolution and screen count (the selection is described in the sidebar). */
export function getCanvasMetrics(resolution: { width: number; height: number }, screenCount: number): string[] {
  if (screenCount === 0) return ['No screens on the canvas'];
  return [`Total ${resolution.width} x ${resolution.height} px`, formatCount(screenCount, 'screen')];
}
