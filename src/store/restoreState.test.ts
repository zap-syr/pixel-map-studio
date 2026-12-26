import { describe, expect, it } from 'vitest';
import { createNewProject } from '../lib/newProject';
import { contentKey } from '../lib/projectChanges';
import { createProjectFile } from '../lib/projectFile';
import { getContent, savedKeyOf, type ProjectState } from './projectReducer';
import { restoreState } from './restoreState';

const project = createNewProject();
const file = { id: 'a', name: 'A.smstudio', revision: 'r1' };
/** An autosave of a project that was saved to its file and not changed since. */
const autosave: unknown = JSON.parse(
  JSON.stringify({ ...createProjectFile(project), file, savedKey: contentKey(project) }),
);
const unsaved = (state: ProjectState) => savedKeyOf(state) !== contentKey(getContent(state));

describe('a restored autosave', () => {
  it('is saved as it was while its file is the one the app was on', () => {
    for (const bound of [undefined, null, { id: 'a' }]) {
      expect(unsaved(restoreState(autosave, bound)!)).toBe(false);
    }
  });

  it('is unsaved once the app has moved on from its file, also at the next start', () => {
    for (const bound of [{ id: 'b' }, { id: null }]) {
      const state = restoreState(autosave, bound)!;
      expect(unsaved(state)).toBe(true);
      // What the next autosave stores
      const stored = { ...createProjectFile(project), file: state.file, savedKey: state.savedKey };
      expect(unsaved(restoreState(JSON.parse(JSON.stringify(stored)), bound)!)).toBe(true);
    }
  });
});
