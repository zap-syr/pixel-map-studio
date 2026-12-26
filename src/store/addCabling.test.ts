/** "Add to current": whose controller and supply the project has afterwards, and what the notice says of it. */
import { afterAll, describe, expect, it } from 'vitest';
import { cutFileName, describeAddedCabling } from '../lib/cabling/addedNotice';
import {
  createCablingSetup, createControllerSetup, createDataRouting, createPowerRouting, createScreenCabling,
  createSupplySetup,
} from '../lib/cabling/defaults';
import { factoryCablingDefaults } from '../lib/cabling/newProject';
import { RUBY, columns } from '../lib/cabling/testScreens';
import { createDefaultPattern } from '../lib/defaults';
import { createNewProject } from '../lib/newProject';
import { createAutosaveFile, getTakenIds, remapForMerge } from '../lib/projectFile';
import type { CablingDefaults, CablingSetup } from '../types/cabling';
import type { ProjectData } from '../types/project';
import { appSettings } from './appSettingsStore';
import { takesFileCabling } from './cablingReducer';
import { getContent, isAsCreated, projectReducer, type ProjectAction, type ProjectState } from './projectReducer';
import { restoreState } from './restoreState';

type Shared = Pick<CablingSetup, 'controller' | 'supply'>;

/** The values the app comes with, values of a project's own, and those of the added file. */
const FACTORY: Shared = createCablingSetup();
const OWN: Shared = {
  controller: createControllerSetup({ family: 'novastar-mx' }),
  supply: createSupplySetup({ voltage: 120 }),
};
const OTHER: Shared = {
  controller: createControllerSetup({ family: 'brompton' }),
  supply: createSupplySetup({ voltage: 208 }),
};

const routedScreen = () =>
  createScreenCabling({ data: createDataRouting(), power: createPowerRouting(), panelPower: RUBY });

function project(id: string, { controller, supply }: Shared, routed: boolean): ProjectData {
  const screen = createDefaultPattern({ id, screenName: id });
  return {
    ...createNewProject(),
    patterns: [screen],
    screenOrder: [{ type: 'screen', id }],
    activePatternId: id,
    cabling: { controller, supply, screens: routed ? { [id]: routedScreen() } : {} },
  };
}

const run = (state: ProjectState, ...actions: ProjectAction[]) => actions.reduce(projectReducer, state);
const empty = { history: { past: [], future: [], open: null }, savedKey: null } as unknown as ProjectState;
const opened = (values: Shared, routed = false) =>
  run(empty, { type: 'project/replace', project: project('first', values, routed) });
const fresh = (values: Shared, routed = false) =>
  run(empty, { type: 'project/replace', project: project('first', values, routed), isNew: true });

/** The autosave of a state, read back. */
const restored = (state: ProjectState) =>
  restoreState(
    JSON.parse(
      JSON.stringify({
        ...createAutosaveFile({ ...project('first', state.cabling, false), cabling: state.cabling }),
        savedKey: state.savedKey,
        asNew: isAsCreated(state) || undefined,
      }),
    ),
  )!;

const change = ({ controller, supply }: Shared): ProjectAction[] => [
  { type: 'cabling/model', family: controller.family, device: controller.device },
  { type: 'cabling/supply', patch: { voltage: supply.voltage } },
];

/** As ProjectProvider adds a project and FileMenu words it. */
function add(into: ProjectState, file: ProjectData) {
  const merged = remapForMerge(file, getTakenIds(getContent(into)));
  const taken = takesFileCabling(into.cabling, merged.cabling, isAsCreated(into));
  const notice = describeAddedCabling({ taken, own: into.cabling, file: merged.cabling }, 'Q.smstudio');
  return { after: run(into, { type: 'project/append', ...merged }), notice };
}

const shared = ({ cabling }: ProjectState) => [cabling.controller, cabling.supply];

const STATES = {
  new: (values: Shared) => fresh(values),
  'restored new': (values: Shared) => restored(fresh(values)),
  opened: (values: Shared) => opened(values),
  'restored opened': (values: Shared) => restored(opened(values)),
  saved: (values: Shared) => run(fresh(values), { type: 'project/saved', key: 'k' }),
  edited: (values: Shared) => run(fresh(values === OWN ? FACTORY : OWN), ...change(values)),
  'with plans': (values: Shared) => fresh(values, true),
};

const VALUES = { factory: FACTORY, own: OWN };
/** The file with cabling is routed and set up for another controller; the other one is as 1.1.0 wrote them. */
const FILES = {
  'with cabling': () => project('added', OTHER, true),
  'without cabling': () => project('added', FACTORY, false),
};

const AGAIN = ' Ports and circuits of the added plans were assigned again.';
const TAKEN = 'Controller and supply taken from Q.smstudio: S8, 208 V.';
const NOTICES = {
  factory: {
    'with cabling': `Kept: no controller, 230 V. Q.smstudio had S8, 208 V.${AGAIN}`,
    'without cabling': '',
  },
  own: {
    'with cabling': `Kept: MX40 Pro, 120 V. Q.smstudio had S8, 208 V.${AGAIN}`,
    'without cabling': 'Kept: MX40 Pro, 120 V. Q.smstudio had no controller, 230 V.',
  },
};

type StateName = keyof typeof STATES;
type ValuesName = keyof typeof VALUES;
type FileName = keyof typeof FILES;

/** Whether the file's controller and supply are taken, given that it has cabling. */
const TAKES: Record<StateName, Record<ValuesName, boolean>> = {
  new: { factory: true, own: true },
  'restored new': { factory: true, own: true },
  opened: { factory: true, own: false },
  'restored opened': { factory: true, own: false },
  saved: { factory: true, own: false },
  edited: { factory: true, own: false },
  'with plans': { factory: false, own: false },
};

const ROWS = (Object.keys(STATES) as StateName[]).flatMap((state) =>
  (Object.keys(VALUES) as ValuesName[]).flatMap((values) =>
    (Object.keys(FILES) as FileName[]).map((file) => [state, values, file] as const),
  ),
);

const computers: [string, CablingDefaults][] = [
  ['with the settings of the app', factoryCablingDefaults()],
  [
    'with defaults of its own',
    { family: 'novastar-mx', device: null, backup: false, supply: createSupplySetup({ voltage: 120 }) },
  ],
];

afterAll(() => appSettings.update({ cabling: factoryCablingDefaults() }));

// The settings of the computer are what must not decide anything
describe.each(computers)('adding on a computer %s', (_name, defaults) => {
  it.each(ROWS)('%s project, %s values, file %s', (state, values, fileName) => {
    appSettings.update({ cabling: defaults });
    const into = STATES[state](VALUES[values]);
    const file = FILES[fileName]();
    const taken = fileName === 'with cabling' && TAKES[state][values];

    const { after, notice } = add(into, file);
    expect(shared(after)).toEqual(taken ? [file.cabling.controller, file.cabling.supply] : shared(into));
    expect(notice).toBe(taken ? TAKEN : NOTICES[values][fileName]);

    // One step back is everything, being new included
    const back = run(after, { type: 'history/undo' });
    expect(back.cabling).toEqual(into.cabling);
    expect([back.patterns, isAsCreated(back)]).toEqual([into.patterns, isAsCreated(into)]);
  });
});

describe('a new project', () => {
  const takes = (state: ProjectState) =>
    takesFileCabling(state.cabling, FILES['with cabling']().cabling, isAsCreated(state));

  it('is new again once a change is undone, not once it is changed back by hand', () => {
    const changed = run(fresh(OWN), ...change(OTHER));
    expect(takes(changed)).toBe(false);
    expect(takes(run(changed, { type: 'history/undo' }, { type: 'history/undo' }))).toBe(true);
    expect(takes(run(changed, ...change(OWN)))).toBe(false);
  });

  it('stays new through changes elsewhere', () => {
    const state = run(fresh(OWN), { type: 'project/rename', name: 'Show' }, { type: 'update', id: 'first', patch: { cols: 4 } });
    expect(takes(state)).toBe(true);
  });
});

describe('the notice', () => {
  const say = (own: Shared, file: CablingSetup, taken = false) =>
    describeAddedCabling({ taken, own: { ...own, screens: {} }, file }, 'Q.smstudio');

  it('names only what differs, settings of the controller too', () => {
    const file: CablingSetup = {
      controller: { ...OWN.controller, backup: true, units: 2 },
      supply: { ...OWN.supply, phases: 1, breakerA: 32, cableA: 10, loadPercent: 70 },
      screens: {},
    };
    expect(say(OWN, file)).toBe(
      'Kept: no backup ports, 1 controller, three phases, 16 A breaker, 20 A cable limit, load up to 80%. ' +
        'Q.smstudio had backup ports, 2 controllers, single phase, 32 A breaker, 10 A cable limit, load up to 70%.',
    );
    expect(say(OWN, file, true)).toBe(
      'Controller and supply taken from Q.smstudio: backup ports, 2 controllers, single phase, 32 A breaker, ' +
        '10 A cable limit, load up to 70%.',
    );
  });

  it('says what hand-made plans lose, and nothing when the two sides are the same', () => {
    const chain = { panels: columns(3, [1]), port: { unit: 1, port: 1 } };
    const screens = { a: createScreenCabling({ data: createDataRouting({ edited: true, chains: [chain] }) }) };
    expect(say(OWN, { ...OWN, supply: createSupplySetup({ voltage: 230 }), screens })).toBe(
      'Kept: 120 V. Q.smstudio had 230 V. Ports of the added plans were assigned again.',
    );
    expect(say(OWN, { ...OWN, screens })).toBe('');
  });

  it('cuts a long file name in the middle', () => {
    const name = 'a-rather-long-name-of-a-show-from-a-rental-house-final.smstudio';
    expect(cutFileName(name)).toBe('a-rather-long-name-of-...-final.smstudio');
    expect(cutFileName('Q.smstudio')).toBe('Q.smstudio');
  });
});
