import { describe, expect, it } from 'vitest';
import type { FolderRequest, FoldersState } from '../types/desktop';
import { resetFolders } from './folderReset';

const SET: FoldersState = { project: 'C:\\Shows', export: null, gone: [] };
const NONE: FoldersState = { project: null, export: null, gone: [] };

function desktop() {
  const asked: string[] = [];
  const folders = async (request: FolderRequest) => {
    asked.push(request.action);
    return request.action === 'get' ? SET : NONE;
  };
  return { asked, folders };
}

describe('resetting the folders', () => {
  it('asks what is set first while that is not known, so that Undo can bring it back', async () => {
    const { asked, folders } = desktop();
    expect(await resetFolders(folders, null)).toEqual({ state: NONE, hadFolders: true });
    expect(asked).toEqual(['get', 'reset']);
  });

  it('offers no restore when nothing was set', async () => {
    const { asked, folders } = desktop();
    expect((await resetFolders(folders, NONE)).hadFolders).toBe(false);
    expect(asked).toEqual(['reset']);
  });
});
