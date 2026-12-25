// The numbers of boards 1, 4, 7 and 8 of the approved mockup.
import { describe, expect, it } from 'vitest';
import type { CablingSetup, DataChain } from '../../types/cabling';
import { checkData, isError } from './checks';
import { getCapacity } from './controllers';
import { autoRouteData, getChainLoad, getUnitsNeeded, resolveDataCabling, toEditedData } from './data';
import { createControllerSetup, createDataRouting, createRouteSettings } from './defaults';
import { countCables } from './grid';
import { CENTER, CENTER_HOLES, columns, IMAG_L, IMAG_R, MAIN, MX40, PROJECT, routed } from './testScreens';
import {
  formatControllerSummary, formatDataAssumptions, formatDataCables, formatGapJumpers, formatJumperLength,
  formatNoPorts, formatPort, formatPortOverload, formatPortsUsed, formatRouteSummary, formatUnitOverload,
  formatUnitScreens, getUnitLetter,
} from './text';

const withData = (setup: CablingSetup, id: string, chains: DataChain[]): CablingSetup => ({
  ...setup,
  screens: {
    ...setup.screens,
    [id]: { ...setup.screens[id]!, data: createDataRouting({ edited: true, chains }) },
  },
});

describe('board 1, CENTER on an MX40 Pro', () => {
  const cabling = resolveDataCabling([CENTER], routed([CENTER]), { addUnits: true });
  const { chains } = cabling.screens[0]!;

  it('has nine chains of two columns, 12 panels and 67% each, from 17 panels a port', () => {
    expect(Math.floor(cabling.capacity!.portPx / (192 * 192))).toBe(17);
    expect(chains).toHaveLength(9);
    expect(chains.map((c) => c.panels)).toEqual(Array.from({ length: 9 }, (_, i) => columns(6, [2 * i + 1, 2 * i + 2])));
    for (const chain of chains) expect(chain.load).toMatchObject({ panels: 12, px: 442368, percent: 67, level: 'ok' });
  });

  it('uses P1 to P9 with B11 to B19, 18 of 20 ports', () => {
    expect(chains.map((c) => c.port?.port)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(chains.map((c) => c.backup)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(cabling.units).toHaveLength(1);
    expect(cabling.units[0]).toMatchObject({ used: 9, slots: 10, freePorts: [10], percent: 44 });
    expect(formatPortsUsed(9, 10, true)).toBe('9 of 10 port pairs');
    expect(formatControllerSummary(MX40)).toBe('MX40 Pro, 60 Hz, 8 bit, backup');
    expect(formatRouteSummary(createRouteSettings())).toBe('Columns, snake, bottom left');
    expect(checkData(CENTER, cabling)).toEqual([]);
  });

  it('lists the cables and assumptions of board 7', () => {
    expect(formatDataCables(countCables(chains), true, CENTER)).toBe(
      '99 jumpers from panel to panel (500 mm panel pitch), 9 runs to main ports, 9 runs to backup ports. ' +
        'The lengths of the runs are not calculated.',
    );
    expect(formatDataAssumptions(MX40, cabling.capacity!)).toBe(
      "659,722 px per port at 60 Hz, 8 bit (NovaStar MX40 Pro). A port's load counts its panels only.",
    );
    expect([chains[0]!.panels[0], chains[0]!.panels.at(-1)]).toEqual(['6,1', '6,2']);
    expect([chains[8]!.panels[0], chains[8]!.panels.at(-1)]).toEqual(['6,17', '6,18']);
  });
});

describe('board 4, a window in CENTER', () => {
  const groups = [[1, 2, 3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13], [14, 15], [16, 17], [18]];
  const removed = new Set(CENTER_HOLES.removedPanels);
  const edited = groups.map((cols, i) => ({
    panels: columns(6, cols).filter((key) => !removed.has(key)),
    port: { unit: 1, port: i + 1 },
  }));
  const cabling = resolveDataCabling([CENTER_HOLES], withData(routed([CENTER_HOLES]), 'CENTER', edited));
  const loads = cabling.screens[0]!.chains.map((c) => c.load!);

  it('shows the loads of the board', () => {
    expect(loads.map((l) => l.panels)).toEqual([18, 12, 12, 8, 8, 12, 12, 12, 6]);
    expect(loads.map((l) => l.percent)).toEqual([101, 67, 67, 45, 45, 67, 67, 67, 34]);
    expect(loads[0]).toMatchObject({ px: 663552, level: 'over', reason: 'pixels', excess: 1 });
    expect(loads[3]?.px).toBe(294912);
    expect(loads[8]?.px).toBe(221184);
    expect(cabling.screens[0]!.unconnected).toEqual([]);
  });

  it('reports one error and four jumpers of 1.5 m across the gap', () => {
    const findings = checkData(CENTER_HOLES, cabling);
    expect(findings.filter(isError)).toHaveLength(1);
    const gap = findings.find((f) => f.kind === 'gap-jumpers')!;
    expect(gap.jumpers.map((j) => [j.chain, formatJumperLength(j.lengthMm)])).toEqual([
      [3, '1.5 m'], [3, '1.5 m'], [4, '1.5 m'], [4, '1.5 m'],
    ]);
    expect(formatGapJumpers(gap.jumpers.length)).toBe('4 jumpers cross a gap');
    expect(formatPortOverload('P1', 659722, loads[0]!.excess)).toBe(
      "P1 carries more than a port's 659,722 px. Move 1 panel to another port.",
    );
  });
});

describe('board 8, several units', () => {
  const setup = routed(PROJECT);
  const cabling = resolveDataCabling(PROJECT, setup, { addUnits: true });

  it('puts MAIN on A to D, CENTER on E and both IMAG on F', () => {
    expect(getUnitsNeeded(PROJECT, setup)).toBe(6);
    expect(cabling.units.map((u) => formatUnitScreens(u.screens))).toEqual([
      'MAIN 1-10', 'MAIN 11-20', 'MAIN 21-30', 'MAIN 31-40', 'CENTER', 'IMAG L, IMAG R',
    ]);
    expect(cabling.units.map((u) => u.used)).toEqual([10, 10, 10, 10, 9, 4]);
    expect(cabling.units.map((u) => u.percent)).toEqual([41, 41, 41, 41, 44, 18]);
    expect(cabling.units.reduce((sum, u) => sum + u.used, 0)).toBe(53);
    expect(cabling.units.reduce((sum, u) => sum + u.px, 0)).toBe(20326912);
    const [main, , imagL, imagR] = cabling.screens;
    expect(main!.chains[0]!.load).toMatchObject({ panels: 10, px: 368640, percent: 56 });
    expect(main!.chains[39]!.port).toEqual({ unit: 4, port: 10 });
    expect([main!.chains[0]!.panels[0], main!.chains[0]!.panels.at(-1)]).toEqual(['10,1', '1,1']);
    expect(imagL!.chains.map((c) => c.port?.port)).toEqual([1, 2]);
    expect(imagR!.chains.map((c) => c.port?.port)).toEqual([3, 4]);
    expect(imagL!.chains[0]!.load).toMatchObject({ panels: 10, px: 400000, percent: 61 });
    expect(countCables(main!.chains.slice(0, 10))).toEqual({ jumpers: 90, chains: 10 });
    expect(formatPort('P', 1, 1, 6)).toBe('A-P1');
    expect(formatPort('B', 11, 1, 6)).toBe('A-B11');
    expect(formatPort('B', 11, 1, 1)).toBe('B11');
    expect([1, 6, 26, 27].map(getUnitLetter)).toEqual(['A', 'F', 'Z', 'AA']);
  });

  it.each([
    { backup: true, keepWhole: true, units: [10, 10, 10, 10], percent: [41, 41, 41, 41], chains: 40 },
    { backup: true, keepWhole: false, units: [10, 10, 4], percent: [70, 70, 25], chains: 24 },
    { backup: false, keepWhole: true, units: [20, 20], percent: [82, 82], chains: 40 },
    { backup: false, keepWhole: false, units: [14, 10], percent: [97, 66], chains: 24 },
  ])('needs the units of the table: backup $backup, whole columns $keepWhole', (row) => {
    const table = routed([MAIN], { ...MX40, backup: row.backup }, { keepWhole: row.keepWhole });
    const result = resolveDataCabling([MAIN], table, { addUnits: true });
    expect(result.screens[0]!.chains).toHaveLength(row.chains);
    expect(result.units.map((u) => u.used)).toEqual(row.units);
    expect(result.units.map((u) => u.percent)).toEqual(row.percent);
  });

  it('needs three units for the project without backup', () => {
    expect(getUnitsNeeded(PROJECT, routed(PROJECT, { ...MX40, backup: false }))).toBe(3);
  });

  it('leaves 200 panels unconnected on two units', () => {
    const two = resolveDataCabling([MAIN], routed([MAIN], { ...MX40, units: 2 }));
    const findings = checkData(MAIN, two);
    const missing = findings.find((f) => f.kind === 'no-ports')!;
    expect(missing).toMatchObject({ needed: 40, available: 20, panels: 200 });
    expect(findings.some((f) => f.kind === 'unconnected')).toBe(false);
    expect(two.screens[0]!.unconnected).toHaveLength(200);
    expect(formatNoPorts('MAIN', missing, true)).toBe(
      'MAIN needs 40 ports, units A and B give 20 with backup. 200 panels are not connected.',
    );
    expect(getUnitsNeeded([MAIN], routed([MAIN], { ...MX40, units: 2 })) - 2).toBe(2);
  });

  it('shows a unit with more pixels than it takes, and how many chains to move', () => {
    const capacity = getCapacity({ ...MX40, backup: false }).capacity!;
    const paths = autoRouteData(MAIN, createRouteSettings({ keepWhole: false }), capacity)!;
    const hand = paths.map((panels, i) => ({ panels, port: { unit: i < 20 ? 1 : 2, port: (i % 20) + 1 } }));
    const result = resolveDataCabling([MAIN], withData(routed([MAIN], { ...MX40, backup: false, units: 2 }), 'MAIN', hand));
    const [a, b] = result.units;
    expect(a).toMatchObject({ used: 20, slots: 20, px: 12533760, percent: 139, level: 'over', chainsToMove: 6, pxAfterMove: 8773632 });
    expect(b).toMatchObject({ used: 4, percent: 25 });
    const finding = checkData(MAIN, result).find((f) => f.kind === 'unit-overload')!;
    expect(formatUnitOverload(finding)).toBe(
      '12,533,760 px of 9,000,000 px. Move 6 chains to another unit. Unit A then carries 8,773,632 px (97%, amber).',
    );
  });

  it('moves only the screen with a chosen start unit', () => {
    const chosen = routed(PROJECT, { ...MX40, units: 6 });
    chosen.screens.CENTER!.data!.startUnit = 6;
    const result = resolveDataCabling(PROJECT, chosen, { addUnits: true });
    expect(result.units.map((u) => u.used)).toEqual([10, 10, 10, 10, 0, 10, 3]);
    expect(formatUnitScreens(result.units[5]!.screens)).toBe('CENTER 1-6, IMAG L, IMAG R');
    // Without adding a unit the rest goes to free ports of an earlier one
    const fixed = resolveDataCabling(PROJECT, chosen);
    expect(fixed.units.map((u) => u.used)).toEqual([10, 10, 10, 10, 3, 10]);
  });

  it('keeps the numbers of an edited screen whatever the others take', () => {
    const before = resolveDataCabling([CENTER], routed([CENTER]));
    const edited = toEditedData(createDataRouting(), before.screens[0]!);
    const after = routed(PROJECT, { ...MX40, units: 6 });
    after.screens.CENTER!.data = edited;
    const result = resolveDataCabling(PROJECT, after);
    expect(result.screens[1]!.chains.map((c) => c.port)).toEqual(before.screens[0]!.chains.map((c) => c.port));
    // MAIN flows around the pinned ports of unit A
    expect(result.screens[0]!.chains[0]!.port).toEqual({ unit: 1, port: 10 });
    expect(result.screens[0]!.chains.filter((c) => !c.port)).toEqual([]);
  });
});

describe('states without a result', () => {
  it('routes nothing without a controller or a port limit, and keeps edited chains', () => {
    for (const family of [null, 'custom'] as const) {
      const setup = routed([CENTER, IMAG_L], createControllerSetup({ family }));
      const result = resolveDataCabling([CENTER, IMAG_L], withData(setup, 'IMAG L', [{ panels: ['1,1'], port: null }]));
      expect(result.problem).toBe(family ? 'no-port-limit' : 'no-controller');
      expect(result.units).toEqual([]);
      expect(result.screens.map((s) => s.chains.length)).toEqual([0, 1]);
      expect(result.screens[1]!.chains[0]!.load).toBeNull();
    }
  });

  it('says when a panel is larger than a port', () => {
    const result = resolveDataCabling([CENTER], routed([CENTER], { ...MX40, portPx: 1000 }));
    expect(result.screens[0]).toMatchObject({ problem: 'panel-too-large', chains: [] });
    expect(result.screens[0]!.unconnected).toHaveLength(108);
  });

  it('leaves a screen that is not routed alone', () => {
    const result = resolveDataCabling([CENTER, IMAG_R], routed([CENTER]));
    expect(result.screens[1]).toMatchObject({ routed: false, chains: [], unconnected: [] });
    expect(checkData(IMAG_R, result)).toEqual([]);
  });

  it('reports panels used twice and removed panels of a chain', () => {
    const setup = withData(routed([CENTER_HOLES]), 'CENTER', [
      { panels: ['6,1', '5,1'], port: null },
      { panels: ['5,1', '3,8'], port: null },
    ]);
    const findings = checkData(CENTER_HOLES, resolveDataCabling([CENTER_HOLES], setup));
    expect(findings).toContainEqual({ kind: 'duplicate', panels: ['5,1'] });
    expect(findings).toContainEqual({ kind: 'removed-panel', panels: ['3,8'] });
  });

  it('limits the panels of a Brompton loop', () => {
    const capacity = getCapacity(createControllerSetup({ family: 'brompton', backup: true })).capacity!;
    const small = { panelResX: 64, panelResY: 64 };
    const panels = Array.from({ length: 52 }, (_, i) => `1,${i + 1}`);
    expect(getChainLoad(panels, small, capacity)).toMatchObject({ level: 'over', reason: 'panels', excess: 2 });
  });
});
