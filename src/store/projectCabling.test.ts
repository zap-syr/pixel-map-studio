/** The cabling inside the project: it follows the screens in their step of the history, and goes into the file. */
import { describe, expect, it } from 'vitest';
import { createCablingSetup, createSupplySetup } from '../lib/cabling/defaults';
import { createNewCabling } from '../lib/cabling/newProject';
import { CENTER, IMAG_L, MX40, columns, routed } from '../lib/cabling/testScreens';
import { createDefaultPattern } from '../lib/defaults';
import { describeDeletion } from '../lib/deletion';
import type { Stamp } from '../lib/history';
import { createNewProject } from '../lib/newProject';
import { contentKey } from '../lib/projectChanges';
import {
  createAutosaveFile, createProjectFile, getTakenIds, parseProjectValue, remapForMerge,
} from '../lib/projectFile';
import type { CablingSetup } from '../types/cabling';
import type { PatternConfig } from '../types/pattern';
import type { ProjectData } from '../types/project';
import { getPlace, showPlace } from './placeStore';
import { getContent, isAsCreated, projectReducer, type ProjectAction, type ProjectState } from './projectReducer';
import { restoreState } from './restoreState';

const SCREENS = [CENTER, IMAG_L];

function projectData(screens: PatternConfig[] = SCREENS, cabling: CablingSetup = routed(screens)): ProjectData {
  return {
    ...createNewProject(),
    patterns: screens,
    screenOrder: screens.map((p) => ({ type: 'screen' as const, id: p.id })),
    activePatternId: screens[0]!.id,
    cabling,
  };
}

function open(data: ProjectData = projectData()): ProjectState {
  const empty = { history: { past: [], future: [], open: null }, savedKey: null } as unknown as ProjectState;
  return projectReducer(empty, { type: 'project/replace', project: data });
}

const run = (state: ProjectState, ...actions: ProjectAction[]) => actions.reduce(projectReducer, state);
const undo = (s: ProjectState) => run(s, { type: 'history/undo' });
const chains = (s: ProjectState, id = 'CENTER') => s.cabling.screens[id]?.data?.chains ?? [];

/** CENTER with a plan made by hand: its first chain takes the last two columns. */
const hand = (units = 1) =>
  run(open(projectData(SCREENS, routed(SCREENS, { ...MX40, units }))), {
    type: 'cabling/drawChain',
    mode: 'data',
    id: 'CENTER',
    index: 0,
    path: columns(6, [17, 18]),
  });

const typed = (group: string): Stamp => ({ tick: 0, group, session: 'field:1', revert: false, place: null });
const resize = (cols: number, stamp?: Stamp): ProjectAction & { stamp?: Stamp } => ({
  type: 'update',
  id: 'CENTER',
  patch: { cols },
  ...(stamp && { stamp }),
});

const resizeFirst: ProjectAction = { type: 'update', id: 'first', patch: { cols: 4 } };

describe('cabling follows the screens', () => {
  it('cuts a hand-made plan in the step that shrinks the screen, and one undo brings both back', () => {
    const before = hand();
    const after = run(before, resize(10));
    expect(chains(after).flatMap((c) => c.panels).some((key) => Number(key.split(',')[1]) > 10)).toBe(false);
    expect(after.history.past).toHaveLength(before.history.past.length + 1);
    const back = undo(after);
    expect([back.patterns, back.cabling]).toEqual([before.patterns, before.cabling]);
  });

  it('keeps the plan while a grid size is typed digit by digit', () => {
    const before = hand();
    const after = run(before, resize(1, typed('field:1:0:update')), resize(18, typed('field:1:0:update')));
    expect(after.cabling).toEqual(before.cabling);
    expect(after.history.past).toHaveLength(before.history.past.length);
  });

  it('brings the plan back when Escape undoes what arrow presses did', () => {
    const before = hand();
    const arrow = typed('field:1:1:update');
    const escape = { ...typed('field:1:2:update'), revert: true };
    const after = run(before, resize(19, arrow), resize(CENTER.cols, escape));
    expect(after.cabling).toEqual(before.cabling);
    expect(after.history.past).toHaveLength(before.history.past.length);
  });

  it('gives a duplicate the chains on ports of its own', () => {
    const copy = createDefaultPattern({ ...CENTER, id: 'copy' });
    // Ports enough for both screens
    const before = hand(2);
    const after = run(before, { type: 'duplicate', sourceId: 'CENTER', pattern: copy });
    expect(chains(after, 'copy').map((c) => c.panels)).toEqual(chains(before).map((c) => c.panels));
    expect(chains(after)).toEqual(chains(before));
    const ports = [...chains(after), ...chains(after, 'copy')].map((c) => JSON.stringify(c.port));
    expect(new Set(ports).size).toBe(ports.length);
  });

  it('forgets the plan of a removed screen and brings it back on undo', () => {
    const before = hand();
    const after = run(before, { type: 'screens/remove', ids: ['CENTER'], listSelection: { selected: [], anchorId: '' } });
    expect(Object.keys(after.cabling.screens)).toEqual(['IMAG L']);
    expect(undo(after).cabling).toEqual(before.cabling);
  });

  it('offers a deleted chain and a cleared routing back', () => {
    const chain = run(hand(), { type: 'cabling/deleteChain', mode: 'data', id: 'CENTER', index: 0 });
    expect(describeDeletion(chain.lastDeletion!)).toEqual({ before: 'Deleted a chain of "', name: 'CENTER', after: '"' });
    const cleared = run(chain, { type: 'cabling/clear', mode: 'data', id: 'CENTER' });
    expect(describeDeletion(cleared.lastDeletion!).before).toBe('Cleared the data routing of "');
    expect(undo(cleared).cabling).toEqual(chain.cabling);
  });
});

describe('going back to where a change was made', () => {
  it('returns to Data or Power only when the change was made in Cabling', () => {
    showPlace({ ...getPlace(), mode: 'cabling', cablingMode: 'power' });
    expect([getPlace().mode, getPlace().cablingMode]).toEqual(['cabling', 'power']);
    showPlace({ ...getPlace(), mode: 'canvas', cablingMode: 'data' });
    expect([getPlace().mode, getPlace().cablingMode]).toEqual(['canvas', 'power']);
  });
});

describe('cabling of added projects', () => {
  const append = (into: ProjectState, data: ProjectData) => {
    const merged = remapForMerge(data, getTakenIds(getContent(into)));
    return run(into, { type: 'project/append', ...merged });
  };
  const shared = ({ cabling }: ProjectState) => [cabling.controller, cabling.supply];
  const voltage = (volts: number): ProjectAction => ({ type: 'cabling/supply', patch: { voltage: volts } });

  it('keeps the controller of the project and adds the plans without ports', () => {
    const into = hand();
    const after = append(into, projectData(SCREENS, routed(SCREENS, { ...MX40, units: 4 })));
    expect(after.cabling.controller).toEqual(into.cabling.controller);
    const id = after.patterns[2]!.id;
    expect(chains(after, id).every((chain) => chain.port === null)).toBe(true);
    expect(chains(after)).toEqual(chains(into));
  });

  // What the settings of a computer give a new project must not decide what an added file does
  describe.each([
    ['with the settings of the app', createCablingSetup()],
    [
      'with defaults of its own',
      createNewCabling({ ...MX40, supply: createSupplySetup({ voltage: 120 }) }),
    ],
  ])('on a computer %s', (_name, start) => {
    const single = () => projectData([createDefaultPattern({ id: 'first' })], start);
    const fresh = () => {
      const empty = { history: { past: [], future: [], open: null }, savedKey: null } as unknown as ProjectState;
      return run(empty, { type: 'project/replace', project: single(), isNew: true });
    };
    const file = () => projectData(SCREENS, routed(SCREENS, { ...MX40, units: 4 }));
    const takesAll = (into: ProjectState) => {
      const after = append(into, file());
      expect(shared(after)).toEqual([file().cabling.controller, file().cabling.supply]);
      expect(after.patterns.slice(1).map((p) => after.cabling.screens[p.id])).toEqual(
        SCREENS.map((p) => file().cabling.screens[p.id]),
      );
    };
    const keepsOwn = (into: ProjectState) => expect(shared(append(into, file()))).toEqual(shared(into));
    /** The autosave of a state, read back. */
    const reloaded = (state: ProjectState, asNew = isAsCreated(state)) =>
      restoreState(
        JSON.parse(
          JSON.stringify({
            ...createAutosaveFile(projectData(state.patterns, state.cabling)),
            savedKey: state.savedKey,
            asNew: asNew || undefined,
          }),
        ),
      )!;

    it('takes all of an added file into a new project, also after a reload', () => {
      takesAll(fresh());
      takesAll(reloaded(fresh()));
    });

    it('keeps what an opened project has, also after a reload', () => {
      keepsOwn(open(single()));
      keepsOwn(reloaded(open(single())));
    });

    it('keeps what was changed or saved, also after a reload', () => {
      const edits: ProjectAction[][] = [
        [voltage(208)],
        [{ type: 'cabling/model', family: 'brompton', device: null }],
        // Changed back by hand, it was still chosen
        [voltage(208), voltage(start.supply.voltage)],
        [{ type: 'project/saved', key: 'k' }],
      ];
      for (const actions of edits) {
        keepsOwn(run(fresh(), ...actions));
        keepsOwn(reloaded(run(fresh(), ...actions)));
      }
    });

    it('is new again once the change is undone, and stays so through changes elsewhere', () => {
      takesAll(undo(run(fresh(), voltage(208))));
      takesAll(reloaded(undo(run(fresh(), voltage(208)))));
      takesAll(run(fresh(), { type: 'project/rename', name: 'Show' }, resizeFirst));
    });

    it('keeps its own when the file has no cabling', () => {
      const into = fresh();
      expect(shared(append(into, projectData(SCREENS, createCablingSetup())))).toEqual(shared(into));
    });
  });
});

describe('cabling in the file', () => {
  it('comes back as it was saved', () => {
    const state = hand();
    const file: unknown = JSON.parse(
      JSON.stringify(createProjectFile(projectData(state.patterns, state.cabling))),
    );
    const read = parseProjectValue(file);
    expect(read.ok && read.project.cabling).toEqual(state.cabling);
    expect(read.ok && read.warnings).toEqual([]);
  });

  it('counts as a change of the project', () => {
    const state = open(projectData(SCREENS, createCablingSetup()));
    const chosen = run(state, { type: 'cabling/model', family: 'brompton', device: null });
    expect(contentKey(getContent(chosen))).not.toBe(contentKey(getContent(state)));
    expect(contentKey(getContent(undo(chosen)))).toBe(contentKey(getContent(state)));
  });
});
