import { useMemo } from 'react';
import { getBounds, getCanvasResolution, getItemRects, getSelectionBounds } from '../lib/canvasCalc';
import { useCanvases } from '../store/useCanvases';
import { usePatterns } from '../store/usePatterns';

/** Geometry of the active canvas: item rectangles, total bounds and resolution, and the current selection. */
export function useCanvasLayout() {
  const { patterns } = usePatterns();
  const { activeCanvas, selectedItemIds } = useCanvases();

  const itemRects = useMemo(() => getItemRects(activeCanvas.items, patterns), [activeCanvas.items, patterns]);
  const bounds = useMemo(() => getBounds(itemRects.map((r) => r.rect)), [itemRects]);
  const resolution = useMemo(() => getCanvasResolution(bounds), [bounds]);

  const selectedSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const selectedEntries = useMemo(() => itemRects.filter((r) => selectedSet.has(r.item.id)), [itemRects, selectedSet]);
  /** Bounding rectangle of the selected screens; null when nothing is selected. */
  const selectionRect = useMemo(() => getSelectionBounds(selectedEntries.map((r) => r.rect)), [selectedEntries]);

  return { itemRects, bounds, resolution, selectedSet, selectedEntries, selectionRect };
}
