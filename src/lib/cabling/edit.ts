// Changes of chains by hand, and what is left of them after the screen changes. Every function returns new
// values and leaves its input alone. Pure; works on data and power chains alike.
import type { CablingSetup, DataChain, DataRouting, PanelKey, PortRef, PowerRouting } from '../../types/cabling';
import { panelKey } from '../panels';
import { getPortProblem, type PortProblem, type PortSlot } from './controllers';
import { areAdjacent, getPanelIndex, getPresentMask, isPresent, toCell, type ScreenGrid } from './grid';

interface Chain {
  panels: PanelKey[];
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/** The present panel next to one, in front view; null at an edge or a hole. For keyboard editing. */
export function getNeighbor(key: PanelKey, direction: Direction, grid: ScreenGrid): PanelKey | null {
  const { row, col } = toCell(key);
  const nextRow = row + (direction === 'up' ? -1 : direction === 'down' ? 1 : 0);
  const nextCol = col + (direction === 'left' ? -1 : direction === 'right' ? 1 : 0);
  if (nextRow < 1 || nextCol < 1 || nextRow > grid.rows || nextCol > grid.cols) return null;
  const next = panelKey(nextRow, nextCol);
  return grid.removedPanels.includes(next) ? null : next;
}

/** The panels of a straight run after `from` up to `to`, when they share a row or column. */
function straightRun(from: PanelKey, to: PanelKey): PanelKey[] {
  const a = toCell(from);
  const b = toCell(to);
  if (a.row !== b.row && a.col !== b.col) return [];
  const length = Math.abs(b.row - a.row) + Math.abs(b.col - a.col);
  return Array.from({ length }, (_, i) =>
    panelKey(a.row + Math.sign(b.row - a.row) * (i + 1), a.col + Math.sign(b.col - a.col) * (i + 1)),
  );
}

/**
 * The path of a chain being drawn, after the pointer reaches a panel:
 * - a panel already on the path takes everything after it off again,
 * - a neighbor of the last panel is added, and so is a straight run a fast drag skipped over,
 * - any other panel is added only with `jump` (Shift), as a longer jumper.
 */
export function extendPath(path: readonly PanelKey[], panel: PanelKey, grid: ScreenGrid, jump = false): PanelKey[] {
  // Runs at every pointer move, so no set of all panels is built here
  const mask = getPresentMask(grid);
  if (!isPresent(panel, grid, mask)) return [...path];
  const at = path.indexOf(panel);
  if (at >= 0) return path.slice(0, at + 1);
  const last = path.at(-1);
  if (last === undefined || jump || areAdjacent(last, panel)) return [...path, panel];
  const run = straightRun(last, panel);
  const whole = run.length > 0 && run.every((key) => isPresent(key, grid, mask) && !path.includes(key));
  return whole ? [...path, ...run] : [...path];
}

export interface DrawResult<C> {
  chains: C[];
  index: number | null;                       // Where the drawn chain is now; null when the path was empty
  taken: { chain: number; count: number }[];  // Panels taken off other chains, by their index before the change
}

/**
 * Gives the chain at `index` (or a new one, with `index` null) this path. Panels on it leave their former
 * chains. A chain that loses its first panel but keeps its last is turned round, so it is still fed where a
 * cable already reaches it. Chains left without a panel disappear; the others keep their port or number.
 */
export function drawChain<C extends Chain>(
  chains: readonly C[],
  index: number | null,
  path: readonly PanelKey[],
  created: Omit<C, 'panels'>,
): DrawResult<C> {
  const drawn = new Set(path);
  const result: C[] = [];
  const taken: DrawResult<C>['taken'] = [];
  let at: number | null = null;
  chains.forEach((chain, i) => {
    if (i === index) {
      if (path.length === 0) return;
      at = result.push({ ...chain, panels: [...path] }) - 1;
      return;
    }
    const rest = chain.panels.filter((key) => !drawn.has(key));
    const count = chain.panels.length - rest.length;
    if (count > 0) {
      taken.push({ chain: i, count });
      if (drawn.has(chain.panels[0]!) && !drawn.has(chain.panels.at(-1)!)) rest.reverse();
    }
    if (rest.length > 0) result.push({ ...chain, panels: rest });
  });
  if (index === null && path.length > 0) at = result.push({ ...created, panels: [...path] } as C) - 1;
  return { chains: result, index: at, taken };
}

export function deleteChain<C extends Chain>(chains: readonly C[], index: number): C[] {
  return chains.filter((_, i) => i !== index);
}

/** Keeps the first `length` panels of a chain, the rest is left unconnected. */
export function shortenChain<C extends Chain>(chains: readonly C[], index: number, length: number): C[] {
  if (length <= 0) return deleteChain(chains, index);
  return chains.map((chain, i) => (i === index ? { ...chain, panels: chain.panels.slice(0, length) } : chain));
}

/** The ports there are: `capacity.slots` of a `DataCabling`, the number of its units and what is held. */
export interface ProjectPorts {
  slots: readonly PortSlot[];
  units: number;
  held: readonly PortRef[]; // By the hand-made plans of the other screens, `getStoredPorts`
}

/** The ports in the hand-made plans of the screens, without those of `exceptId`. */
export function getStoredPorts(
  screens: readonly { id: string }[],
  cabling: Pick<CablingSetup, 'screens'>,
  exceptId: string,
): PortRef[] {
  return screens.flatMap(({ id }) => {
    const data = id === exceptId ? null : cabling.screens[id]?.data;
    return data?.edited ? data.chains.flatMap((chain) => (chain.port ? [chain.port] : [])) : [];
  });
}

export type MoveResult =
  | { chains: DataChain[]; problem: null }
  | { chains: null; problem: PortProblem };

const isSamePort = (a: PortRef | null, b: PortRef) => a?.unit === b.unit && a.port === b.port;

/** Plugs a chain into another port; refused for a port that is held, a backup port or one that is not there. */
export function moveChainToPort(
  chains: readonly DataChain[],
  index: number,
  port: PortRef,
  { slots, units, held }: ProjectPorts,
): MoveResult {
  const taken =
    chains.some((c, i) => i !== index && isSamePort(c.port, port)) || held.some((other) => isSamePort(other, port));
  const problem = getPortProblem(port, slots, units, taken);
  if (problem) return { chains: null, problem };
  return { chains: chains.map((chain, i) => (i === index ? { ...chain, port: { ...port } } : chain)), problem: null };
}

/**
 * Moves a chain to the first free port of a unit (`UnitResult.freePorts`). A chain that already has a usable
 * port there keeps it. A full unit counts as `taken`.
 */
export function moveChainToUnit(
  chains: readonly DataChain[],
  index: number,
  unit: number,
  freePorts: readonly number[],
  ports: ProjectPorts,
): MoveResult {
  // Held by another hand-made plan, or by another chain of this one
  const isHeld = (port: PortRef) =>
    ports.held.some((other) => isSamePort(other, port)) || chains.some((c, i) => i !== index && isSamePort(c.port, port));
  const current = chains[index]?.port;
  if (current?.unit === unit && !getPortProblem(current, ports.slots, ports.units, isHeld(current))) {
    return { chains: [...chains], problem: null };
  }
  const port = freePorts.find((free) => !isHeld({ unit, port: free }));
  return port === undefined
    ? { chains: null, problem: 'taken' }
    : moveChainToPort(chains, index, { unit, port }, ports);
}

export interface Reconciled<C> {
  chains: C[];
  dropped: PanelKey[];    // Panels the screen no longer has
  removedChains: number;  // Chains left without a panel
}

export function reconcileChains<C extends Chain>(chains: readonly C[], grid: ScreenGrid): Reconciled<C> {
  const mask = getPresentMask(grid);
  const dropped: PanelKey[] = [];
  const kept: C[] = [];
  for (const chain of chains) {
    const panels = chain.panels.filter((key) => {
      const index = getPanelIndex(key, grid);
      const present = index >= 0 && mask[index] === 1;
      if (!present) dropped.push(key);
      return present;
    });
    if (panels.length > 0) kept.push(panels.length === chain.panels.length ? chain : { ...chain, panels });
  }
  return { chains: kept, dropped, removedChains: chains.length - kept.length };
}

/**
 * A routing after the screen changed. An edited one loses the panels that are gone and keeps the rest; new
 * panels stay unconnected. An automatic one needs nothing, it is computed anew.
 */
export function reconcileRouting<R extends DataRouting | PowerRouting>(
  routing: R,
  grid: ScreenGrid,
): { routing: R; dropped: PanelKey[]; removedChains: number } {
  if (!routing.edited) return { routing, dropped: [], removedChains: 0 };
  const { chains, dropped, removedChains } = reconcileChains<Chain>(routing.chains, grid);
  if (dropped.length === 0 && removedChains === 0) return { routing, dropped, removedChains };
  return { routing: { ...routing, chains }, dropped, removedChains };
}
