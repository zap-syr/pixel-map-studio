// Board 5 of the approved mockup: a 6 x 6 screen with three chains of two columns.
import { describe, expect, it } from 'vitest';
import type { DataChain } from '../../types/cabling';
import { getCapacity, getPortSlots } from './controllers';
import { getChainLoad } from './data';
import { createDataRouting, createPowerRouting } from './defaults';
import {
  deleteChain, drawChain, extendPath, getNeighbor, moveChainToPort, moveChainToUnit, reconcileRouting, shortenChain,
} from './edit';
import { columns, makeScreen, MX40 } from './testScreens';
import { formatChainChip, formatPortProblem, formatTaken, formatUnconnected } from './text';

const screen = makeScreen('S', 6, 6);
const chains: DataChain[] = [[1, 2], [3, 4], [5, 6]].map((cols, i) => ({
  panels: columns(6, cols),
  port: { unit: 1, port: i + 1 },
}));
const capacity = getCapacity(MX40).capacity!;

const chip = (label: string, chain: DataChain) => {
  const load = getChainLoad(chain.panels, screen, capacity);
  return formatChainChip(label, load.panels, load.px, load.percent);
};

const drag = (keys: string[]) => keys.reduce<string[]>((path, key) => extendPath(path, key, screen), []);

describe('extendPath', () => {
  it('takes neighbors and fills the run a fast drag skipped', () => {
    expect(drag(['6,3', '5,3', '1,3', '1,4'])).toEqual(['6,3', '5,3', '4,3', '3,3', '2,3', '1,3', '1,4']);
  });

  it('takes panels off again on the way back', () => {
    expect(drag(['6,1', '5,1', '4,1', '5,1'])).toEqual(['6,1', '5,1']);
    expect(drag(['6,1', '5,1', '4,1', '6,1'])).toEqual(['6,1']);
  });

  it('jumps only with Shift and never onto a hole', () => {
    expect(extendPath(['6,1'], '5,2', screen)).toEqual(['6,1']);
    expect(extendPath(['6,1'], '5,2', screen, true)).toEqual(['6,1', '5,2']);
    const holes = { ...screen, removedPanels: ['5,1'] };
    expect(extendPath(['6,1'], '5,1', holes, true)).toEqual(['6,1']);
    expect(extendPath(['6,1'], '4,1', holes)).toEqual(['6,1']);
  });

  it('steps to a neighbor for the keyboard', () => {
    expect(getNeighbor('6,1', 'up', screen)).toBe('5,1');
    expect(getNeighbor('6,1', 'left', screen)).toBeNull();
    expect(getNeighbor('6,1', 'down', screen)).toBeNull();
    expect(getNeighbor('6,1', 'right', { ...screen, removedPanels: ['6,2'] })).toBeNull();
  });
});

describe('drawing port 2 anew', () => {
  const path = drag([...columns(6, [3, 4]), '6,5', '5,5']);
  const drawn = drawChain(chains, 1, path, { port: null });

  it('takes two panels of port 3, which turns round and keeps its number', () => {
    expect(drawn.taken).toEqual([{ chain: 2, count: 2 }]);
    expect(drawn.index).toBe(1);
    expect(drawn.chains.map((c) => c.port?.port)).toEqual([1, 2, 3]);
    expect(drawn.chains[2]!.panels).toEqual([
      '6,6', '5,6', '4,6', '3,6', '2,6', '1,6', '1,5', '2,5', '3,5', '4,5',
    ]);
    expect(chip('P2', drawn.chains[1]!)).toBe('P2: 14 panels, 516,096 px, 78%');
    expect(chip('P3', drawn.chains[2]!)).toBe('P3: 10 panels, 368,640 px, 56%');
    expect(formatTaken('P2', [{ count: 2, from: 'P3' }])).toBe('P2 took 2 panels from P3.');
    expect(formatTaken('P2', [{ count: 2, from: 'P3' }, { count: 1, from: 'P4' }])).toBe(
      'P2 took 2 panels from P3 and 1 panel from P4.',
    );
    expect(formatTaken('P2', ['P1', 'P3', 'P4', 'P5'].map((from) => ({ count: 2, from })))).toBe(
      'P2 took 8 panels from 4 chains.',
    );
    // The input is left as it was, for undo
    expect(chains[2]!.panels).toHaveLength(12);
  });

  it('adds a new chain and drops one left without a panel', () => {
    const all = drawChain(chains, null, columns(6, [1, 2]), { port: { unit: 1, port: 4 } });
    expect(all.chains.map((c) => c.port?.port)).toEqual([2, 3, 4]);
    expect(all.index).toBe(2);
    expect(all.taken).toEqual([{ chain: 0, count: 12 }]);
    expect(drawChain(chains, 0, [], { port: null })).toMatchObject({ index: null, chains: [chains[1], chains[2]] });
  });
});

describe('other changes', () => {
  it('shortens a chain and leaves two panels unconnected', () => {
    const short = shortenChain(chains, 0, 10);
    expect(chip('P1', short[0]!)).toBe('P1: 10 panels, 368,640 px, 56%');
    expect(chains[0]!.panels.slice(10)).toEqual(['5,2', '6,2']);
    expect(formatUnconnected(2)).toBe('2 panels are not connected');
    expect(shortenChain(chains, 0, 0)).toHaveLength(2);
  });

  it('deletes a chain without renumbering the others', () => {
    expect(deleteChain(chains, 1).map((c) => c.port?.port)).toEqual([1, 3]);
  });

  it('moves a chain only onto a free port that is there', () => {
    const ports = { slots: getPortSlots(20, 'half', true), units: 2, held: [{ unit: 1, port: 5 }] };
    const refused = (unit: number, port: number) => moveChainToPort(chains, 0, { unit, port }, ports).problem;
    expect([refused(1, 2), refused(1, 11), refused(1, 25), refused(3, 1), refused(1, 4)])
      .toEqual(['taken', 'backup', 'out-of-range', 'no-unit', null]);
    // Port 5 is in the hand-made plan of another screen
    expect(refused(1, 5)).toBe('taken');
    expect(moveChainToUnit(chains, 0, 1, [5, 6], { ...ports, held: [{ unit: 2, port: 5 }] }).chains![0]!.port)
      .toEqual({ unit: 1, port: 1 });
    expect(moveChainToUnit(chains, 0, 2, [5, 6], { ...ports, held: [{ unit: 2, port: 5 }] }).chains![0]!.port)
      .toEqual({ unit: 2, port: 6 });
    expect(formatPortProblem({ unit: 1, port: 11 }, 'backup', 2)).toBe('A-B11 is a backup port.');
    expect(moveChainToUnit(chains, 0, 2, [3, 4], ports).chains![0]!.port).toEqual({ unit: 2, port: 3 });
    expect(moveChainToUnit(chains, 0, 2, [], ports)).toEqual({ chains: null, problem: 'taken' });
    // Its own stored port is held by another plan: it gets a free one of the same unit, or a refusal
    const other = { ...ports, held: [{ unit: 1, port: 1 }] };
    expect(moveChainToUnit(chains, 0, 1, [4], other).chains![0]!.port).toEqual({ unit: 1, port: 4 });
    expect(moveChainToUnit(chains, 0, 1, [], other)).toEqual({ chains: null, problem: 'taken' });
    expect(moveChainToUnit(chains, 0, 1, [], ports).chains).toEqual(chains);
  });
});

describe('a changed screen', () => {
  const smaller = { cols: 4, rows: 6, removedPanels: ['6,1'] };

  it('drops what is gone from an edited plan and keeps the rest', () => {
    const { routing, dropped, removedChains } = reconcileRouting(createDataRouting({ edited: true, chains }), smaller);
    expect(removedChains).toBe(1);
    expect(dropped).toHaveLength(13);
    expect(routing.chains.map((c) => c.port?.port)).toEqual([1, 2]);
    expect(routing.chains[0]!.panels).toEqual(columns(6, [1, 2]).slice(1));
  });

  it('leaves an automatic plan and an untouched one as they are', () => {
    const auto = createPowerRouting();
    expect(reconcileRouting(auto, smaller).routing).toBe(auto);
    const same = createDataRouting({ edited: true, chains });
    expect(reconcileRouting(same, screen).routing).toBe(same);
  });
});
