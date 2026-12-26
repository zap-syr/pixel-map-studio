// The numbers of boards 1, 4, 7 and 8 of the approved mockup.
import { describe, expect, it } from 'vitest';
import type { CablingSetup, DataChain } from '../../types/cabling';
import { checkData, isError } from './checks';
import { getCapacity } from './controllers';
import {
  acceptPorts, autoRouteData, getChainLoad, getUnitsNeeded, resolveDataCabling, toEditedData,
} from './data';
import { createControllerSetup, createDataRouting, createRouteSettings } from './defaults';
import { countCables } from './grid';
import { CENTER, CENTER_HOLES, columns, IMAG_L, IMAG_R, MAIN, makeScreen, MX40, PROJECT, routed } from './testScreens';
import {
  formatControllerSummary, formatDataAssumptions, formatDataCables, formatGapJumpers, formatJumperLength,
  formatNoPorts, formatPort, formatPortChanged, formatPortOverload, formatPortsUsed, formatRouteSummary,
  formatStartUnit, formatUnitLetters, formatUnitOverload, formatUnitScreens, getUnitLetter,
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
    expect(gap.jumpers.map((j) => [j.chain, formatJumperLength(j.lengthMm, 'metric')])).toEqual([
      [3, '1.5 m'], [3, '1.5 m'], [4, '1.5 m'], [4, '1.5 m'],
    ]);
    expect(formatJumperLength(gap.jumpers[0]!.lengthMm, 'imperial')).toBe('4\' 11"');
    expect(formatGapJumpers(gap.jumpers.length)).toBe('4 jumpers');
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
    // The chip counts all that nothing feeds, the chains without a port included
    expect(findings.find((f) => f.kind === 'unconnected')?.panels).toEqual(two.screens[0]!.unconnected);
    expect(two.screens[0]!.unconnected).toHaveLength(200);
    expect(formatNoPorts('MAIN', missing, true)).toBe(
      'MAIN needs 40 ports, units A and B give 20 with backup. 200 panels are in chains without a port.',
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

  it('places a screen with a chosen start unit before the others', () => {
    const chosen = routed(PROJECT, { ...MX40, units: 6 });
    chosen.screens.CENTER!.data!.startUnit = 6;
    const result = resolveDataCabling(PROJECT, chosen);
    expect(result.units.map((u) => formatUnitScreens(u.screens))).toEqual([
      'MAIN 1-10', 'MAIN 11-20', 'MAIN 21-30', 'MAIN 31-40', 'IMAG L, IMAG R', 'CENTER',
    ]);
    expect(result.screens[1]!.startProblem).toBeNull();
  });

  it('names every run of a screen that is on a unit with holes, and a count for many', () => {
    const of = (...positions: number[]) => formatUnitScreens([{ name: 'CENTER', positions, total: 20 }]);
    expect(of(1, 2, 3, 4, 6, 7, 8)).toBe('CENTER 1-4, 6-8');
    expect(of(5)).toBe('CENTER 5');
    expect(of(1, 3, 5, 7, 9)).toBe('CENTER 5 of 20');
    expect(of(...Array.from({ length: 20 }, (_, i) => i + 1))).toBe('CENTER');
  });

  it('shortens a long list of unit letters', () => {
    expect(formatUnitLetters([1, 2, 3])).toBe('A, B and C');
    expect(formatUnitLetters(Array.from({ length: 100 }, (_, i) => i + 1))).toBe('A to CV');
    expect(formatUnitLetters([1, 2, 3, 5, 6])).toBe('A to C and E to F');
  });

  // Ten whole columns of ten panels: each screen fills the ten port pairs of one unit
  it('honors two start units that cross each other, without a third unit', () => {
    const [a, b] = [makeScreen('A', 10, 10), makeScreen('B', 10, 10)];
    const setup = routed([a, b]);
    setup.screens.A!.data!.startUnit = 2;
    setup.screens.B!.data!.startUnit = 1;
    const result = resolveDataCabling([a, b], setup, { addUnits: true });
    expect(result.units.map((u) => formatUnitScreens(u.screens))).toEqual(['B', 'A']);
    expect(checkData(a, result)).toEqual([]);
    expect(getUnitsNeeded([a, b], setup)).toBe(2);
  });

  it('says when a start unit cannot be honored', () => {
    const [a, b] = [makeScreen('A', 10, 10), makeScreen('B', 10, 10)];
    const setup = routed([a, b], { ...MX40, units: 2 });
    setup.screens.A!.data!.startUnit = 1;
    setup.screens.B!.data!.startUnit = 1;
    const taken = checkData(b, resolveDataCabling([a, b], setup)).find((f) => f.kind === 'start-unit')!;
    expect(taken).toEqual({ kind: 'start-unit', startUnit: 1, problem: 'full', unit: 2, partly: false });
    expect(formatStartUnit(taken)).toBe('Unit A has no room for this screen, it starts on unit B.');

    setup.screens.B!.data!.startUnit = 7;
    const missing = checkData(b, resolveDataCabling([a, b], setup)).find((f) => f.kind === 'start-unit')!;
    expect(missing).toMatchObject({ problem: 'no-unit', unit: 2 });
    expect(formatStartUnit(missing)).toBe('The start unit of this screen, unit G, is not in the project.');
    // "Auto route" adds the units up to it
    expect(getUnitsNeeded([a, b], setup)).toBe(7);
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

describe('a stored port that can no longer be used', () => {
  const hand = (port: number, unit = 1): DataChain => ({ panels: ['1,1'], port: { unit, port } });
  const resolve = (chains: DataChain[], controller = MX40) => {
    const result = resolveDataCabling([CENTER], withData(routed([CENTER], controller), 'CENTER', chains));
    const changed = checkData(CENTER, result).filter((f) => f.kind === 'port-changed');
    return { result, changed };
  };

  it('is kept and reported after its unit is removed', () => {
    const { result, changed } = resolve([hand(15, 2)], { ...MX40, backup: false, units: 1 });
    expect(result.screens[0]!.chains[0]).toMatchObject({
      stored: { unit: 2, port: 15 }, port: { unit: 1, port: 1 }, problem: 'no-unit',
    });
    expect(changed).toHaveLength(1);
    expect(isError(changed[0]!)).toBe(true);
    expect(formatPortChanged(changed[0]!)).toBe(
      'The plan has this chain on B-P15. There is no unit B. The chain is now on P1.',
    );
    // A later edit keeps the number the cable was plugged by, until the change is accepted
    const routing = createDataRouting({ edited: true, chains: [hand(15, 2)] });
    expect(toEditedData(routing, result.screens[0]!).chains[0]!.port).toEqual({ unit: 2, port: 15 });
    expect(acceptPorts(routing, result.screens[0]!).chains[0]!.port).toEqual({ unit: 1, port: 1 });
  });

  it('is reported when backup turns it into a backup port', () => {
    const { changed } = resolve([hand(15)]);
    expect(formatPortChanged(changed[0]!)).toBe('The plan has this chain on B15. B15 is a backup port. The chain is now on P1.');
  });

  it('is reported when the number is held twice or out of range', () => {
    const { result, changed } = resolve([hand(3), { ...hand(3), panels: ['1,2'] }, { ...hand(25), panels: ['1,3'] }]);
    expect(result.screens[0]!.chains.map((c) => c.problem)).toEqual([null, 'taken', 'out-of-range']);
    expect(changed.map((f) => f.chain)).toEqual([1, 2]);
    expect(new Set(result.screens[0]!.chains.map((c) => c.port!.port)).size).toBe(3);
  });

  it('is left alone while there is no controller', () => {
    const { result, changed } = resolve([hand(15, 2)], createControllerSetup());
    expect(result.screens[0]!.chains[0]).toMatchObject({ port: { unit: 2, port: 15 }, problem: null });
    expect(changed).toEqual([]);
  });
});

describe('narrow chains on COEX', () => {
  const tall = makeScreen('TALL', 4, 60, { panelResX: 104, panelResY: 104 });
  const capacity = getCapacity(MX40).capacity!;
  const column = columns(60, [1]);

  it('counts a chain narrower than 128 px as 128 px wide, and says so', () => {
    const load = getChainLoad(column, tall, capacity);
    expect(load).toMatchObject({ px: 798720, level: 'over', narrow: true });
    const result = resolveDataCabling([tall], withData(routed([tall]), 'TALL', [{ panels: column, port: null }]));
    expect(result.unverified).toContain('narrow-load');
    expect(formatPortOverload('P1', capacity.portPx, load.excess, load.narrow)).toContain('128 px');
  });

  it('charges two columns and other families their own width', () => {
    expect(getChainLoad(columns(10, [1, 2]), tall, capacity)).toMatchObject({ px: 216320, narrow: false });
    const brompton = getCapacity(createControllerSetup({ family: 'brompton' })).capacity!;
    expect(getChainLoad(column, tall, brompton)).toMatchObject({ px: 648960, narrow: false });
  });

  it('routes within the port', () => {
    const chains = autoRouteData(tall, createRouteSettings(), capacity)!;
    for (const panels of chains) expect(getChainLoad(panels, tall, capacity).level).not.toBe('over');
    expect(chains.flat()).toHaveLength(240);
  });
});

describe('when a screen gets no port', () => {
  const [a, b] = [makeScreen('A', 20, 10), makeScreen('B', 4, 10)];

  it('names the ports left for it when others hold the rest', () => {
    const result = resolveDataCabling([a, b], routed([a, b]));
    const missing = checkData(b, result).find((f) => f.kind === 'no-ports')!;
    expect(missing).toMatchObject({ reason: 'ports', needed: 4, available: 0, shared: true });
    expect(formatNoPorts('B', missing, true)).toBe(
      'B needs 4 ports, unit A has 0 left for it with backup. 40 panels are in chains without a port.',
    );
  });

  it('names the pixels of a unit when they are the reason', () => {
    const custom = createControllerSetup({ family: 'custom', portPx: 650000, custom: { ports: 8, totalPx: 1_000_000, countsRectangle: false } });
    const screen = makeScreen('C', 5, 20, { panelResX: 216, panelResY: 216 });
    const result = resolveDataCabling([screen], routed([screen], custom));
    const missing = checkData(screen, result).find((f) => f.kind === 'no-ports')!;
    expect(missing).toMatchObject({ reason: 'pixels', totalPx: 1_000_000 });
    expect(formatNoPorts('C', missing, false)).toMatch(
      /^C needs 10 ports\. Unit A has ports left but not the pixels: one unit carries 1,000,000 px\. 80 panels are in chains without a port\.$/,
    );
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
