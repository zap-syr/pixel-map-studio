// The numbers of boards 2, 4 and 7 of the approved mockup.
import { describe, expect, it } from 'vitest';
import type { PanelPower, ScreenCabling, SupplySetup } from '../../types/cabling';
import { checkPower, checkProjectPower, isError, MAX_IMBALANCE } from './checks';
import { createPanelPower, createPowerRouting, createScreenCabling, createSupplySetup } from './defaults';
import { countCables } from './grid';
import {
  balancePhases, balanceProject, getCircuitLimit, getCircuitLoad, getPhaseLoads, getPhaseNames, getPowerTotals,
  isLineToLine, resolvePower, resolveProjectPower, toEditedPower,
} from './power';
import { CENTER, CENTER_HOLES, columns, IMAG_L, MAIN, makeScreen, RUBY } from './testScreens';
import {
  formatBreakerAbove, formatCalculatedNote, formatCircuitFill, formatCircuitOverload, formatImbalance, formatLimit,
  formatLimitAssumption, formatMakerChosen, formatPanelAssumptions, formatPanelSummary, formatPowerAssumptionLines,
  formatPowerCables, formatSupplyAssumptions, formatSupplySummary,
} from './text';
import { UNVERIFIED_TEXTS } from './unverified';

const supply = createSupplySetup();
/** One screen as the whole project. */
const balanced = (screen: Parameters<typeof resolvePower>[0], cabling: ScreenCabling, on: SupplySetup = supply) =>
  balanceProject([resolvePower(screen, cabling, on)], on).screens[0]!;
const BP2V2 = createPanelPower({ preset: 'ROE BP2V2', maxW: 190, makerChain230: 20, makerChain120: 10 });
const ABSEN = createPanelPower({ preset: 'Absen PL2.5 Pro V2', maxW: 170, makerChain230: 14, makerChain120: 7 });

const routedPower = (panelPower: PanelPower, extra: Partial<ScreenCabling> = {}) =>
  createScreenCabling({ panelPower, power: createPowerRouting(), ...extra });

describe('limit of a circuit', () => {
  it('is 13 Ruby panels, set by the breaker', () => {
    const limit = getCircuitLimit(RUBY, supply, false)!;
    expect(limit).toMatchObject({ panels: 13, by: 'breaker', ratingA: 16 });
    expect(formatLimit(limit, supply)).toBe('Up to 13 panels, limited by breaker 16 A, 80%');
    expect(formatLimitAssumption(limit)).toBe('13 panels per circuit, set by the breaker.');
  });

  it('flags panel figures that name no source', () => {
    expect(getCircuitLimit(RUBY, supply, false)!.unverified).not.toContain('panel-source');
    expect(getCircuitLimit({ ...RUBY, source: ' ' }, supply, false)!.unverified).toContain('panel-source');
  });

  it('names the connector or cable rated below the breaker', () => {
    const big = createSupplySetup({ breakerA: 32 });
    const limit = getCircuitLimit(RUBY, big, false)!;
    expect(formatLimit(limit, big)).toBe('Up to 13 panels, limited by connector 16 A, 80%');
    expect(formatBreakerAbove(32, 'connector', 16)).toBe('Breaker 32 A is above the connector rating, 16 A.');
    expect(getCircuitLimit(RUBY, createSupplySetup({ cableA: 10 }), false)).toMatchObject({ panels: 8, by: 'cable' });
  });

  it('takes the figure of the maker when it is lower', () => {
    const limit = getCircuitLimit(ABSEN, supply, false)!;
    expect(limit).toMatchObject({ panels: 14, calculated: 16, by: 'maker' });
    expect(formatLimit(limit, supply)).toBe("Up to 14 panels, limited by the maker's figure");
    expect(formatCalculatedNote(170, limit)).toBe('170 W max. The breaker alone would allow 16.');
    // Over the maker's figure is red even though the current would allow it
    expect(getCircuitLoad(15, ABSEN, supply, limit)).toMatchObject({ level: 'over', reason: 'maker', excess: 1 });
  });

  it('takes a higher figure of the maker only on request, with a warning', () => {
    expect(getCircuitLimit(BP2V2, supply, false)).toMatchObject({ panels: 14, by: 'breaker' });
    const cabling = routedPower(BP2V2, { useMakerFigure: true });
    const result = resolvePower(MAIN, cabling, supply);
    expect(result.limit).toMatchObject({ panels: 20, calculated: 14, by: 'maker-chosen' });
    const warning = checkPower(MAIN, result, cabling, supply).find((f) => f.kind === 'maker-chosen')!;
    expect(formatMakerChosen(warning, supply.loadPercent, BP2V2.preset)).toBe(
      'At 190 W a panel the chain draws 17.4 A, above the 16 A breaker. The calculation allows 14 panels (ROE BP2V2).',
    );
  });

  it('uses the figure for 110 V on a 120 V supply', () => {
    expect(getCircuitLimit(BP2V2, createSupplySetup({ voltage: 120, breakerA: 20, cableA: 20 }), false))
      .toMatchObject({ maker: 10, calculated: 7, panels: 7 });
  });

  it('never guesses without a maximum power', () => {
    expect(getCircuitLimit(createPanelPower(), supply, false)).toBeNull();
    const result = resolvePower(CENTER, routedPower(createPanelPower()), supply);
    expect(result).toMatchObject({ problem: 'no-power', chains: [], totals: null, phases: null, unconnected: [] });
  });

  it('reports a panel no circuit can feed', () => {
    const result = resolvePower(CENTER, routedPower(createPanelPower({ maxW: 5000 })), supply);
    expect(result).toMatchObject({ problem: 'panel-too-large', chains: [] });
  });

  it('matches the worked examples of the research', () => {
    const panels = (voltage: number, breakerA: number, maxW: number) =>
      getCircuitLimit(
        createPanelPower({ maxW, connectorA: 20 }),
        createSupplySetup({ voltage, breakerA, cableA: 20 }),
        false,
      )!.panels;
    expect([panels(230, 16, 150), panels(208, 20, 150), panels(120, 20, 150), panels(120, 15, 150)]).toEqual([18, 21, 12, 9]);
    expect([panels(230, 16, 190), panels(208, 20, 190), panels(120, 20, 190), panels(120, 15, 190)]).toEqual([14, 16, 9, 7]);
    expect([panels(230, 16, 300), panels(208, 20, 300), panels(120, 20, 300), panels(120, 15, 300)]).toEqual([9, 10, 6, 4]);
  });
});

describe('boards 2 and 7, CENTER', () => {
  const cabling = routedPower(RUBY);
  const result = balanced(CENTER, cabling);

  it('has nine circuits of twelve panels, 2,520 W, 11.5 A and 90%', () => {
    expect(result.chains.map((c) => c.panels)).toEqual(Array.from({ length: 9 }, (_, i) => columns(6, [2 * i + 1, 2 * i + 2])));
    expect(result.chains.map((c) => c.circuit)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(result.chains.map((c) => c.phase)).toEqual([0, 1, 2, 0, 1, 2, 0, 1, 2]);
    for (const { load } of result.chains) {
      expect(load).toMatchObject({ panels: 12, watts: 2520, avgWatts: 1260, percent: 90, level: 'ok' });
      expect(load!.amps.toFixed(1)).toBe('11.5');
    }
    expect(result.phases!.amps.map((a) => a.toFixed(1))).toEqual(['34.6', '34.6', '34.6']);
    expect(formatImbalance(result.phases!.imbalance, MAX_IMBALANCE)).toBe('imbalance 0%');
    expect(checkPower(CENTER, result, cabling, supply)).toEqual([]);
  });

  it('has the totals of the printed page', () => {
    const totals = result.totals!;
    expect(totals.maxW).toBe(22680);
    expect(totals.avgW).toBe(11340);
    expect((totals.maxW / 1000).toFixed(1)).toBe('22.7');
    expect(totals.kVA.toFixed(1)).toBe('23.9');
    expect(totals.amps.toFixed(1)).toBe('34.6');
    expect(Math.round(totals.btuPerHour / 100) * 100).toBe(77400);
    expect(Math.round(totals.weightKg!)).toBe(875);
  });

  it('words the summaries, cables and assumptions', () => {
    expect(formatSupplySummary(supply)).toBe('230 V, 16 A, 80%, three phase');
    expect(formatPanelSummary(RUBY)).toBe('ROE Ruby RB2.6F, 210 W max');
    expect(formatPowerCables(countCables(result.chains))).toBe('9 mains leads, 99 power jumpers.');
    expect(formatSupplyAssumptions(supply, RUBY)).toBe(
      '230 V line to neutral, three phase, breaker 16 A, cable 20 A, connector 16 A, load up to 80%, power factor 0.95.',
    );
    expect(formatPanelAssumptions(RUBY, 'metric')).toBe(
      'ROE Ruby RB2.6F, 210 W max, 105 W average, 8.1 kg (ROE brochure, Sep 2025).',
    );
    expect(formatPanelAssumptions(RUBY, 'imperial')).toBe(
      'ROE Ruby RB2.6F, 210 W max, 105 W average, 17.9 lb (ROE brochure, Sep 2025).',
    );
  });

  it('gives MAIN 40 circuits and IMAG L two', () => {
    expect(resolvePower(MAIN, cabling, supply).chains).toHaveLength(40);
    const imag = resolvePower(IMAG_L, routedPower(ABSEN), supply);
    expect(imag.chains).toHaveLength(2);
    // Two circuits cannot fill three phases, so no warning about it
    expect(checkPower(IMAG_L, imag, routedPower(ABSEN), supply)).toEqual([]);
  });
});

describe('board 4, circuits', () => {
  it('turns amber above 95% of the limit', () => {
    const load = getCircuitLoad(13, RUBY, supply, getCircuitLimit(RUBY, supply, false)!);
    expect(load).toMatchObject({ watts: 2730, percent: 98, level: 'near', reason: 'current', excess: 0 });
    expect(load.amps.toFixed(1)).toBe('12.5');
  });

  it('warns about 43% imbalance after moving circuits to other phases', () => {
    const circuits = [42, 34, 24].map((count, phase) => ({ amps: (count * 210) / (230 * 0.95), phase }));
    const phases = getPhaseLoads(circuits, supply)!;
    expect(phases.amps.map((a) => a.toFixed(1))).toEqual(['40.4', '32.7', '23.1']);
    expect(formatImbalance(phases.imbalance, MAX_IMBALANCE)).toBe('imbalance 43%, over 15%');
  });

  it('keeps a phase chosen by hand and reports the imbalance', () => {
    const cabling = routedPower(RUBY);
    const edited = toEditedPower(cabling.power!, balanced(CENTER_HOLES, cabling));
    const power = { ...edited, chains: edited.chains.map((c) => ({ ...c, phase: 0 })) };
    const project = balanceProject([resolvePower(CENTER_HOLES, { ...cabling, power }, supply)], supply);
    const result = project.screens[0]!;
    expect(result.chains.every((c) => c.phase === 0)).toBe(true);
    expect(checkProjectPower(project)).toEqual([{ kind: 'imbalance', imbalance: 1 }]);
    expect(result.totals?.panels).toBe(100);
  });

  it('keeps circuit numbers and gives a new chain the lowest free one', () => {
    const power = createPowerRouting({
      edited: true,
      chains: [
        { panels: ['1,1'], circuit: 3, phase: null },
        { panels: ['1,2'], circuit: null, phase: null },
        { panels: ['1,3'], circuit: 1, phase: null },
      ],
    });
    const result = resolvePower(CENTER, createScreenCabling({ panelPower: RUBY, power }), supply);
    expect(result.chains.map((c) => c.circuit)).toEqual([3, 2, 1]);
    expect(result.unconnected).toHaveLength(105);
  });
});

describe('phases', () => {
  const s = (voltage: number, phases: 1 | 3 = 3): SupplySetup => createSupplySetup({ voltage, phases });

  it('knows which circuits sit between two lines', () => {
    expect([s(208), s(200), s(120), s(230), s(220), s(208, 1)].map(isLineToLine)).toEqual([true, true, false, false, false, false]);
    expect(getPhaseNames(s(208))).toEqual(['L1-L2', 'L2-L3', 'L3-L1']);
    expect(getPhaseNames(s(120))).toEqual(['L1', 'L2', 'L3']);
  });

  it('has no phases on a single phase supply', () => {
    expect(getPhaseLoads([{ amps: 5, phase: 0 }], s(230, 1))).toBeNull();
    const result = resolvePower(CENTER, routedPower(RUBY), s(230, 1));
    expect(result.phases).toBeNull();
    expect(result.chains.every((c) => c.phase === null)).toBe(true);
    expect(result.totals!.amps.toFixed(1)).toBe('103.8');
  });

  it('adds line-to-line circuits as vectors', () => {
    const even = getPhaseLoads([0, 1, 2].map((phase) => ({ amps: 10, phase })), s(208))!;
    for (const amps of even.amps) expect(amps).toBeCloseTo(10 * Math.sqrt(3));
    // One circuit between L1 and L2 loads just these two lines
    expect(getPhaseLoads([{ amps: 10, phase: 0 }], s(208))!.amps).toEqual([10, 10, 0]);
    const total = getPowerTotals(108, RUBY, s(208))!;
    expect(total.amps).toBeCloseTo(22680 / (Math.sqrt(3) * 208 * 0.95));
  });

  it('gives each circuit in turn the least loaded phase, after the chosen ones', () => {
    const c = (amps: number, phase: number | null = null) => ({ amps, phase });
    expect(balancePhases([c(1), c(5), c(3), c(3)])).toEqual([0, 1, 2, 0]);
    // The chosen one counts from the start, also when it comes later in the list
    expect(balancePhases([c(5), c(5), c(5, 0)])).toEqual([1, 2, 0]);
  });
});

describe('phases of the whole project', () => {
  const small = ['A', 'B', 'C', 'D'].map((name) => makeScreen(name, 2, 6));
  const cabling = { supply, screens: Object.fromEntries(small.map((s) => [s.id, routedPower(RUBY)])) };

  it('spreads four one-circuit screens over the three phases', () => {
    const project = resolveProjectPower(small, cabling);
    expect(project.screens.map((s) => s.chains[0]!.phase)).toEqual([0, 1, 2, 0]);
    expect(project.phases!.amps.map((a) => a.toFixed(1))).toEqual(['23.1', '11.5', '11.5']);
    // One circuit more than a full round cannot be even
    expect(checkProjectPower(project)).toMatchObject([{ kind: 'imbalance' }]);
    expect(checkProjectPower(resolveProjectPower(small.slice(0, 3), cabling))).toEqual([]);
    // A screen shows its own loads and has no warning of its own about them
    expect(project.screens[0]!.phases!.imbalance).toBe(1);
    expect(checkPower(small[0]!, project.screens[0]!, routedPower(RUBY), supply)).toEqual([]);
  });

  it('keeps the phases of an edited plan and counts them before the others', () => {
    const project = resolveProjectPower(small, cabling);
    const edited = toEditedPower(cabling.screens.D!.power!, project.screens[3]!);
    const fixed = { ...edited, chains: edited.chains.map((c) => ({ ...c, phase: 0 })) };
    const changed = { ...cabling, screens: { ...cabling.screens, D: routedPower(RUBY, { power: fixed }) } };
    expect(resolveProjectPower(small, changed).screens.map((s) => s.chains[0]!.phase)).toEqual([1, 2, 0, 0]);
  });

  it('does not warn about fewer than three circuits', () => {
    expect(checkProjectPower(resolveProjectPower(small.slice(0, 2), cabling))).toEqual([]);
  });

  it('prints no "over" for an imbalance that rounds to the limit', () => {
    expect(formatImbalance(0.1504, MAX_IMBALANCE)).toBe('imbalance 15%');
    expect(formatImbalance(0.156, MAX_IMBALANCE)).toBe('imbalance 16%, over 15%');
  });
});

describe('voltage of a circuit', () => {
  it('refuses a voltage between lines of a 400 V supply', () => {
    const high = createSupplySetup({ voltage: 400 });
    expect(getCircuitLimit(RUBY, high, false)).toBeNull();
    expect(getPowerTotals(10, RUBY, high)).toBeNull();
    expect(resolvePower(CENTER, routedPower(RUBY), high)).toMatchObject({ problem: 'voltage', chains: [] });
    expect(getCircuitLimit(RUBY, createSupplySetup({ voltage: 250 }), false)).not.toBeNull();
  });

  it('prints which voltage is meant', () => {
    const text = (voltage: number, phases: 1 | 3) => formatSupplyAssumptions(createSupplySetup({ voltage, phases }), RUBY);
    expect(text(208, 3)).toMatch(/^208 V line to line, three phase/);
    expect(text(240, 3)).toMatch(/^240 V line to neutral, three phase/);
    expect(text(230, 1)).toMatch(/^230 V, single phase/);
    expect(text(120, 3)).toMatch(/^120 V, three phase/);
  });
});

describe('the figure of the maker', () => {
  it('gives one amber warning for the screen while the current stays under the rating', () => {
    // 2,850 W on 230 V is 13.0 A: above 80% of 16 A, below 16 A
    const panel = createPanelPower({ maxW: 190, makerChain230: 15 });
    const cabling = routedPower(panel, { useMakerFigure: true });
    const tall = makeScreen('TALL', 4, 15);
    const result = balanced(tall, cabling);
    const findings = checkPower(tall, result, cabling, supply);
    expect(findings).toMatchObject([{ kind: 'maker-chosen', level: 'near', panels: 15, aboveRating: false }]);
    expect(findings.filter(isError)).toEqual([]);
    expect(result.chains[0]!.load).toMatchObject({ level: 'near', reason: 'maker-chosen', excess: 0 });
  });

  it('turns red above the rating itself, still one finding', () => {
    const cabling = routedPower(BP2V2, { useMakerFigure: true });
    const findings = checkPower(MAIN, balanced(MAIN, cabling), cabling, supply);
    expect(findings).toMatchObject([{ kind: 'maker-chosen', level: 'over', aboveRating: true }]);
  });

  it('is printed with the assumptions', () => {
    const cabling = routedPower(BP2V2, { useMakerFigure: true });
    const result = balanced(MAIN, cabling);
    const findings = checkPower(MAIN, result, cabling, supply);
    const lines = formatPowerAssumptionLines(supply, BP2V2, result.limit, findings, 'metric');
    expect(lines).toContain(
      'At 190 W a panel the chain draws 17.4 A, above the 16 A breaker. The calculation allows 14 panels (ROE BP2V2).',
    );
    expect(lines).toContain(UNVERIFIED_TEXTS['power-factor-default']);
    expect(lines).toContain(UNVERIFIED_TEXTS['connector-default']);
  });

  it('names the panels of a chain over a lower figure instead of a percent', () => {
    const load = getCircuitLoad(15, ABSEN, supply, getCircuitLimit(ABSEN, supply, false)!);
    expect(formatCircuitFill(load)).toBe('15 of at most 14');
    expect(formatCircuitOverload('C1', { ...load, reason: 'maker' })).toBe(
      "C1 has 15 panels of at most 14, the maker's figure. Move 1 panel to another circuit.",
    );
  });
});
