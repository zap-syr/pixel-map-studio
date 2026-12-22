import { getPhysicalSizeM, getTotalResolution } from './calc';
import { countActivePanels } from './panels';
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
export function getScreenMetrics(p: PatternConfig): string[] {
  const res = getTotalResolution(p);
  const size = getPhysicalSizeM(p);
  const total = p.cols * p.rows;
  const active = countActivePanels(p);
  return [
    `${res.width} x ${res.height} px`,
    `${formatMeters(size.width)} x ${formatMeters(size.height)} m`,
    active === total ? `${total} ${total === 1 ? 'panel' : 'panels'}` : `${active} of ${total} panels`,
  ];
}

/** Status bar metrics of a canvas: total resolution, screen count and what is selected. */
export function getCanvasMetrics(input: {
  resolution: { width: number; height: number };
  screenCount: number;
  selectedCount: number;
  /** Name of the selected screen when exactly one is selected. */
  selectedName?: string;
  /** Size of the selection (one screen or the bounds of the group). */
  selectionSize?: { width: number; height: number } | null;
}): string[] {
  const { resolution, screenCount, selectedCount } = input;
  if (screenCount === 0) return ['No screens on the canvas'];
  const metrics = [`Total ${resolution.width} x ${resolution.height} px`, `${screenCount} ${screenCount === 1 ? 'screen' : 'screens'}`];
  if (selectedCount > 0) {
    const size = input.selectionSize ? `, ${input.selectionSize.width} x ${input.selectionSize.height} px` : '';
    metrics.push(
      selectedCount === 1
        ? `Selected ${input.selectedName?.trim() || UNTITLED_SCREEN}${size}`
        : `${selectedCount} selected${size}`,
    );
  }
  return metrics;
}
