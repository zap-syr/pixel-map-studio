/** Key of a panel in `PatternConfig.removedPanels`: 1-based "row,col", the same numbers as the panel labels. */
export function panelKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function isPanelRemoved(removed: readonly string[], row: number, col: number): boolean {
  return removed.includes(panelKey(row, col));
}

/**
 * Removes or restores a panel. Without `removed` the current state is toggled; with it the panel
 * is forced into that state (used by the paint gesture). Keys outside the grid are ignored.
 */
export function setPanelRemoved(
  removed: readonly string[],
  row: number,
  col: number,
  grid: { cols: number; rows: number },
  force?: boolean,
): string[] {
  if (row < 1 || col < 1 || row > grid.rows || col > grid.cols) return [...removed];
  const key = panelKey(row, col);
  const isRemoved = removed.includes(key);
  const next = force ?? !isRemoved;
  if (next === isRemoved) return [...removed];
  return next ? [...removed, key] : removed.filter((k) => k !== key);
}

/** Drops malformed keys, duplicates and panels outside the grid (for example after the grid shrinks). */
export function pruneRemovedPanels(removed: readonly string[], grid: { cols: number; rows: number }): string[] {
  const result: string[] = [];
  for (const key of removed) {
    const match = /^(\d+),(\d+)$/.exec(key);
    if (!match) continue;
    const row = Number(match[1]);
    const col = Number(match[2]);
    if (row < 1 || col < 1 || row > grid.rows || col > grid.cols) continue;
    const normalized = panelKey(row, col);
    if (!result.includes(normalized)) result.push(normalized);
  }
  return result;
}

/** Number of panels that are still present. */
export function countActivePanels(p: { cols: number; rows: number; removedPanels: readonly string[] }): number {
  return p.cols * p.rows - pruneRemovedPanels(p.removedPanels, p).length;
}

/**
 * Panel under a point given in pixels of the drawn pattern (top-left origin).
 * Returns 1-based row and column, or null outside the screen.
 */
export function getPanelAtPoint(
  x: number,
  y: number,
  geometry: { cols: number; rows: number; panelWidth: number; panelHeight: number },
): { row: number; col: number } | null {
  if (!(geometry.panelWidth > 0) || !(geometry.panelHeight > 0)) return null;
  if (x < 0 || y < 0) return null;
  const col = Math.floor(x / geometry.panelWidth) + 1;
  const row = Math.floor(y / geometry.panelHeight) + 1;
  if (col > geometry.cols || row > geometry.rows) return null;
  return { row, col };
}
