import { describe, expect, it, vi } from 'vitest';
import { createBrowserFiles, findPickers, type FileHandle, type FilePickers } from './browserFiles';
import type { FileAnswer, FileQuestion, FileSaveRequest } from './projectFiles';

const bytes = (text: string) => new TextEncoder().encode(text);
const error = (name: string) => Object.assign(new Error(name), { name });

/** A file in memory behaving like a handle: the content changes only on close. */
function fakeFile(name: string, content = '') {
  const file = {
    content,
    gone: false,
    permission: 'granted' as PermissionState,
    failWrite: '' as string,
    aborted: 0,
    handle: {} as FileHandle,
  };
  file.handle = {
    kind: 'file',
    name,
    getFile: async () => {
      if (file.gone) throw error('NotFoundError');
      return new File([file.content], name);
    },
    createWritable: async () => {
      let pending = '';
      return {
        write: async (data) => {
          if (file.failWrite) throw error(file.failWrite);
          pending = new TextDecoder().decode(data);
        },
        close: async () => {
          file.content = pending;
        },
        abort: async () => {
          file.aborted++;
        },
      };
    },
    queryPermission: async () => (file.permission === 'granted' ? 'granted' : 'prompt'),
    requestPermission: async () => file.permission,
  };
  return file;
}

function setup(chosen = fakeFile('Stage.pixelmap'), active = true) {
  const asked: FileQuestion[] = [];
  const answers: FileAnswer[] = [];
  const pickers = {
    showSaveFilePicker: vi.fn<FilePickers['showSaveFilePicker']>(async () => chosen.handle),
    showOpenFilePicker: vi.fn<FilePickers['showOpenFilePicker']>(async () => [chosen.handle]),
  };
  const files = createBrowserFiles({ pickers, isActive: () => active });
  const request = (over: Partial<FileSaveRequest> = {}): FileSaveRequest => ({
    id: null,
    suggestedName: 'Project.pixelmap',
    saveAs: false,
    data: () => bytes('new'),
    ask: async (question) => {
      asked.push(question);
      return answers.shift() ?? 'cancel';
    },
    ...over,
  });
  /** Saves a project without a file; the id it is bound to afterwards. */
  const bind = async () => {
    const result = await files.save(request({ data: () => bytes('first') }));
    if (result.status !== 'saved') throw new Error(result.status);
    return result.id;
  };
  return { files, pickers, chosen, asked, answers, request, bind };
}

describe('saving in a browser', () => {
  it('asks once and then writes to the same file', async () => {
    const { files, pickers, chosen, request, bind } = setup();
    const id = await bind();
    expect(chosen.content).toBe('first');
    expect(await files.save(request({ id }))).toEqual({ status: 'saved', id, fileName: 'Stage.pixelmap' });
    expect(await files.save(request({ id }))).toMatchObject({ status: 'saved' });
    expect(chosen.content).toBe('new');
    expect(pickers.showSaveFilePicker).toHaveBeenCalledTimes(1);
  });

  it('opens the picker before the project is serialized', async () => {
    const { files, pickers, request } = setup();
    const data = vi.fn(() => bytes('x'));
    const running = files.save(request({ data }));
    expect(pickers.showSaveFilePicker).toHaveBeenCalledTimes(1);
    expect(data).not.toHaveBeenCalled();
    await running;
    expect(data).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the picker is cancelled', async () => {
    const { files, pickers, chosen, request } = setup();
    pickers.showSaveFilePicker.mockRejectedValueOnce(error('AbortError'));
    const data = vi.fn(() => bytes('x'));
    expect(await files.save(request({ data }))).toEqual({ status: 'cancelled' });
    expect(data).not.toHaveBeenCalled();
    expect(chosen.content).toBe('');
  });

  it('reports a failed write and abandons it', async () => {
    const { files, chosen, request } = setup();
    chosen.failWrite = 'QuotaExceededError';
    expect(await files.save(request())).toEqual({
      status: 'error',
      message: '"Stage.pixelmap" could not be written (QuotaExceededError).',
    });
    expect(chosen.aborted).toBe(1);
  });

  it('keeps the old content when a later write fails, and offers Save as', async () => {
    const { files, chosen, asked, request, bind } = setup();
    const id = await bind();
    chosen.failWrite = 'InvalidStateError';
    expect(await files.save(request({ id }))).toEqual({ status: 'cancelled' });
    expect(chosen.content).toBe('first');
    expect(chosen.aborted).toBe(1);
    expect(asked).toEqual([
      { kind: 'unwritable', name: 'Stage.pixelmap', problem: 'The browser reported an error (InvalidStateError).' },
    ]);
  });

  it('counts a permission that was not given as cancelled, and says so', async () => {
    const { files, chosen, asked, request, bind } = setup();
    const id = await bind();
    for (const permission of ['denied', 'prompt'] as const) {
      chosen.permission = permission;
      const data = vi.fn(() => bytes('x'));
      expect(await files.save(request({ id, data }))).toMatchObject({ status: 'refused' });
      expect(data).not.toHaveBeenCalled();
    }
    expect(chosen.content).toBe('first');
    expect(asked).toEqual([]);
  });

  it('asks before writing over a file changed elsewhere', async () => {
    const { files, pickers, chosen, asked, answers, request, bind } = setup();
    const id = await bind();
    chosen.content = 'other';
    expect(await files.save(request({ id }))).toEqual({ status: 'cancelled' });
    expect(chosen.content).toBe('other');
    expect(asked).toEqual([{ kind: 'changed', name: 'Stage.pixelmap' }]);

    const copy = fakeFile('Copy.pixelmap');
    pickers.showSaveFilePicker.mockResolvedValueOnce(copy.handle);
    answers.push('saveAs');
    expect(await files.save(request({ id }))).toMatchObject({ status: 'saved', fileName: 'Copy.pixelmap' });
    expect([chosen.content, copy.content]).toEqual(['other', 'new']);

    answers.push('overwrite');
    expect(await files.save(request({ id }))).toMatchObject({ status: 'saved', fileName: 'Stage.pixelmap' });
    expect(chosen.content).toBe('new');
  });

  it('says that a file is gone and offers Save as', async () => {
    const { files, chosen, asked, answers, request, bind, pickers } = setup();
    const id = await bind();
    chosen.gone = true;
    expect(await files.save(request({ id }))).toEqual({ status: 'cancelled' });
    expect(asked).toEqual([{ kind: 'missing', name: 'Stage.pixelmap' }]);
    answers.push('saveAs');
    pickers.showSaveFilePicker.mockResolvedValueOnce(fakeFile('New.pixelmap').handle);
    expect(await files.save(request({ id }))).toMatchObject({ status: 'saved', fileName: 'New.pixelmap' });
  });

  it('always asks for "Save as", suggesting the present file in its folder', async () => {
    const { files, pickers, chosen, request, bind } = setup();
    const id = await bind();
    await files.save(request({ id, saveAs: true }));
    expect(pickers.showSaveFilePicker).toHaveBeenLastCalledWith(
      expect.objectContaining({ suggestedName: 'Stage.pixelmap', startIn: chosen.handle }),
    );
  });

  it('never writes over an opened .json', async () => {
    const json = fakeFile('old.json', '{}');
    const { files, pickers, request } = setup(json);
    const opened = await files.open();
    if (opened.status !== 'opened') throw new Error(opened.status);
    pickers.showSaveFilePicker.mockResolvedValueOnce(fakeFile('old.pixelmap').handle);
    expect(await files.save(request({ id: opened.id }))).toMatchObject({ fileName: 'old.pixelmap' });
    expect(pickers.showSaveFilePicker).toHaveBeenLastCalledWith(
      expect.objectContaining({ suggestedName: 'old.pixelmap' }),
    );
    expect(json.content).toBe('{}');
  });

  it('writes to an opened project file without a picker', async () => {
    const { files, pickers, chosen, request } = setup(fakeFile('a.pixelmap', 'old'));
    const opened = await files.open();
    if (opened.status !== 'opened') throw new Error(opened.status);
    expect(await files.save(request({ id: opened.id }))).toMatchObject({ status: 'saved' });
    expect(chosen.content).toBe('new');
    expect(pickers.showSaveFilePicker).not.toHaveBeenCalled();
  });

  it('asks for a place for an id of an earlier page', async () => {
    const { files, pickers, request } = setup();
    await files.save(request({ id: 'from-before-a-reload' }));
    expect(pickers.showSaveFilePicker).toHaveBeenCalledTimes(1);
  });
});

describe('falling back to downloads', () => {
  it('does so when the browser turns the picker down', async () => {
    const { files, pickers, request } = setup();
    pickers.showSaveFilePicker.mockRejectedValueOnce(error('SecurityError'));
    expect(await files.save(request())).toEqual({ status: 'unavailable' });
    expect(files.isBlocked()).toBe(true);
  });

  it('does not for a press that was too long ago', async () => {
    const { files, pickers, request } = setup(undefined, false);
    pickers.showSaveFilePicker.mockRejectedValueOnce(error('SecurityError'));
    expect(await files.save(request())).toMatchObject({ status: 'error' });
    expect(files.isBlocked()).toBe(false);
  });

  it('does so for the open picker too', async () => {
    const { files, pickers } = setup();
    pickers.showOpenFilePicker.mockRejectedValueOnce(error('SecurityError'));
    expect(await files.open()).toEqual({ status: 'unavailable' });
    expect(files.isBlocked()).toBe(true);
  });

  it('is chosen where the pickers cannot work', () => {
    const picker = () => {};
    const page = (over: object) => {
      const win = {
        isSecureContext: true,
        location: { origin: 'https://a.test' },
        showOpenFilePicker: picker,
        showSaveFilePicker: picker,
        ...over,
      } as unknown as Window & { top: unknown };
      if (!('top' in over)) Object.assign(win, { top: win });
      return findPickers(win);
    };
    expect(page({})).toBeDefined();
    expect(page({ showSaveFilePicker: undefined })).toBeUndefined();
    expect(page({ isSecureContext: false })).toBeUndefined();
    expect(page({ top: { location: { origin: 'https://b.test' } } })).toBeUndefined();
    const foreign = {
      get location(): never {
        throw error('SecurityError');
      },
    };
    expect(page({ top: foreign })).toBeUndefined();
  });
});

describe('a dropped file', () => {
  const item = (handle: unknown) =>
    ({ getAsFileSystemHandle: async () => handle }) as unknown as DataTransferItem;

  it('is bound when the drop gives a handle', async () => {
    const { files, chosen } = setup(fakeFile('a.pixelmap', 'old'));
    expect(await files.openDropped(new File([], 'a.pixelmap'), item(chosen.handle))).toMatchObject({
      status: 'opened',
      fileName: 'a.pixelmap',
    });
  });

  it('is read as a plain file otherwise', async () => {
    const { files } = setup();
    const file = new File([], 'a.pixelmap');
    for (const dropped of [undefined, item(null), item({ kind: 'directory', name: 'x' })]) {
      expect(await files.openDropped(file, dropped)).toEqual({ status: 'none' });
    }
  });
});
