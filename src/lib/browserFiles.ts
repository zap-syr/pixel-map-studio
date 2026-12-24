/**
 * Project files of a browser with the File System Access API: Save writes the file the user chose and reports it
 * only once it is written. The handles live as long as the page, so after a reload the first Save asks again.
 *
 * The pickers and the permission request need a fresh click or key press (about 5 s in Chrome), so both come
 * before the project is serialized, which can take long with large pictures.
 */
import type { OpenResult } from '../types/desktop';
import { MAX_PROJECT_BYTES, PROJECT_FILE_EXTENSION } from '../types/project';
import type { FileSaveRequest, FileSaveResult, ProjectFiles } from './projectFiles';
import { isOpenable, isWritable, saveStep, type DiskState } from './saveStep';

export interface FileWriter {
  write: (data: Uint8Array<ArrayBuffer>) => Promise<void>;
  close: () => Promise<void>;
  abort: () => Promise<void>;
}

type WriteMode = { mode: 'readwrite' };

/** What is used of a FileSystemFileHandle. */
export interface FileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<FileWriter>;
  queryPermission?: (descriptor: WriteMode) => Promise<PermissionState>;
  requestPermission?: (descriptor: WriteMode) => Promise<PermissionState>;
}

interface PickerType {
  description: string;
  accept: Record<string, string[]>;
}

interface PickerOptions {
  id: string;
  types: PickerType[];
  excludeAcceptAllOption?: boolean;
  suggestedName?: string;
  startIn?: FileHandle;
}

export interface FilePickers {
  showOpenFilePicker: (options: PickerOptions) => Promise<FileHandle[]>;
  showSaveFilePicker: (options: PickerOptions) => Promise<FileHandle>;
}

export interface BrowserFilesEnv {
  pickers: FilePickers;
  /** A click or key press is recent enough for a picker (`navigator.userActivation.isActive`). */
  isActive: () => boolean;
}

/** The pickers of this page, undefined where they cannot work: Firefox, Safari, plain http, a foreign frame. */
export function findPickers(win: Window): FilePickers | undefined {
  const found = win as unknown as Partial<FilePickers>;
  if (!win.isSecureContext || !found.showSaveFilePicker || !found.showOpenFilePicker) return undefined;
  try {
    // Reading the address of a frame of another origin throws
    if (win.top?.location.origin !== win.location.origin) return undefined;
  } catch {
    return undefined;
  }
  return {
    showOpenFilePicker: found.showOpenFilePicker.bind(win),
    showSaveFilePicker: found.showSaveFilePicker.bind(win),
  };
}

/** The pickers of both directions open in the same folder. */
const PICKER_ID = 'pixelmap-project';
const PROJECT_TYPE = 'PixelMap Studio project';

const errorName = (err: unknown): string => (err instanceof Error || err instanceof DOMException ? err.name : '');
const reason = (err: unknown): string => (errorName(err) ? ` (${errorName(err)})` : '');

async function hashOf(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** By content, as in the desktop app: sync tools and backups touch the time of a file without changing it. */
async function diskState(handle: FileHandle): Promise<DiskState> {
  try {
    const file = await handle.getFile();
    return { hash: await hashOf(new Uint8Array(await file.arrayBuffer())) };
  } catch (err) {
    return errorName(err) === 'NotFoundError' ? 'missing' : 'unreadable';
  }
}

async function mayWrite(handle: FileHandle): Promise<boolean> {
  const descriptor: WriteMode = { mode: 'readwrite' };
  try {
    if (!handle.requestPermission) return true;
    if ((await handle.queryPermission?.(descriptor)) === 'granted') return true;
    return (await handle.requestPermission(descriptor)) === 'granted';
  } catch {
    // The press was too long ago to ask
    return false;
  }
}

export function createBrowserFiles({ pickers, isActive }: BrowserFilesEnv) {
  /** The files read or written here, by the id the project holds. */
  const entries = new Map<string, { handle: FileHandle; hash: string }>();
  let blocked = false;

  const refused = (name: string): FileSaveResult => ({
    status: 'refused',
    message: `The project was not saved: permission to write to "${name}" was not given. Save again to allow it.`,
  });

  async function read(handle: FileHandle, id: string = crypto.randomUUID()): Promise<OpenResult> {
    const name = handle.name;
    try {
      const file = await handle.getFile();
      if (file.size > MAX_PROJECT_BYTES) {
        return { status: 'error', message: `"${name}" is too large to be a project file.` };
      }
      const data = new Uint8Array(await file.arrayBuffer());
      entries.set(id, { handle, hash: await hashOf(data) });
      return { status: 'opened', id, fileName: name, data };
    } catch (err) {
      return { status: 'error', message: `"${name}" could not be read${reason(err)}.` };
    }
  }

  /** The old content stays until `close`: an abandoned write leaves the file as it was. */
  async function write(id: string, handle: FileHandle, data: Uint8Array<ArrayBuffer>): Promise<FileSaveResult> {
    const writer = await handle.createWritable();
    try {
      await writer.write(data);
      await writer.close();
    } catch (err) {
      await writer.abort().catch(() => {});
      throw err;
    }
    entries.set(id, { handle, hash: await hashOf(data) });
    return { status: 'saved', id, fileName: handle.name };
  }

  /** Asks for a place. Nothing may be awaited before the picker: it needs the press that led here. */
  async function saveToChosen(
    current: FileHandle | undefined,
    { suggestedName, data }: FileSaveRequest,
  ): Promise<FileSaveResult> {
    const active = isActive();
    let handle: FileHandle;
    try {
      handle = await pickers.showSaveFilePicker({
        id: PICKER_ID,
        types: [{ description: PROJECT_TYPE, accept: { 'application/json': [PROJECT_FILE_EXTENSION] } }],
        excludeAcceptAllOption: true,
        // The present file, as a project file, in its folder
        suggestedName: current
          ? `${current.name.replace(/\.[^.]*$/, '')}${PROJECT_FILE_EXTENSION}`
          : suggestedName,
        ...(current && { startIn: current }),
      });
    } catch (err) {
      if (errorName(err) === 'AbortError') return { status: 'cancelled' };
      if (errorName(err) !== 'SecurityError') {
        return { status: 'error', message: `The save dialog could not be opened${reason(err)}.` };
      }
      // With a recent press this is a policy of the browser, not a press that was too long ago
      if (!active) return { status: 'error', message: 'The save dialog could not be opened. Save again.' };
      blocked = true;
      return { status: 'unavailable' };
    }
    // Outside the try: a project too large to serialize is told by the caller
    const bytes = data();
    try {
      return await write(crypto.randomUUID(), handle, bytes);
    } catch (err) {
      return { status: 'error', message: `"${handle.name}" could not be written${reason(err)}.` };
    }
  }

  async function save(request: FileSaveRequest): Promise<FileSaveResult> {
    const { id, saveAs, data, ask } = request;
    const entry = id === null ? undefined : entries.get(id);
    if (saveAs || !id || !entry || !isWritable(entry.handle.name)) return saveToChosen(entry?.handle, request);

    const { handle, hash } = entry;
    const name = handle.name;
    if (!(await mayWrite(handle))) return refused(name);
    const step = saveStep({ path: name, hash }, saveAs, await diskState(handle));

    if (step === 'changed') {
      const answer = await ask({ kind: 'changed', name });
      if (answer === 'cancel') return { status: 'cancelled' };
      if (answer === 'saveAs') return saveToChosen(handle, request);
    }
    let problem = 'It cannot be read.';
    if (step === 'write' || step === 'changed') {
      const bytes = data();
      try {
        return await write(id, handle, bytes);
      } catch (err) {
        if (errorName(err) === 'NotAllowedError') return refused(name);
        problem = `The browser reported an error${reason(err)}.`;
      }
    }
    const answer = await ask(step === 'missing' ? { kind: 'missing', name } : { kind: 'unwritable', name, problem });
    return answer === 'saveAs' ? saveToChosen(handle, request) : { status: 'cancelled' };
  }

  const open = async (): Promise<OpenResult | { status: 'unavailable' }> => {
    const active = isActive();
    try {
      const [handle] = await pickers.showOpenFilePicker({
        id: PICKER_ID,
        types: [{ description: PROJECT_TYPE, accept: { 'application/json': [PROJECT_FILE_EXTENSION, '.json'] } }],
      });
      return handle ? await read(handle) : { status: 'none' };
    } catch (err) {
      if (errorName(err) === 'AbortError') return { status: 'none' };
      if (errorName(err) !== 'SecurityError' || !active) {
        return { status: 'error', message: `The open dialog could not be shown${reason(err)}.` };
      }
      blocked = true;
      return { status: 'unavailable' };
    }
  };

  const openDropped = async (_file: File, item?: DataTransferItem): Promise<OpenResult> => {
    const dropped = item as (DataTransferItem & { getAsFileSystemHandle?: () => Promise<unknown> }) | undefined;
    try {
      // Before the first await: the item is readable only during the drop event
      const handle = (await dropped?.getAsFileSystemHandle?.()) as FileHandle | null | undefined;
      if (handle?.kind !== 'file' || !isOpenable(handle.name)) return { status: 'none' };
      const opened = await read(handle);
      // Without a handle that can be read the dropped file itself still can
      return opened.status === 'opened' ? opened : { status: 'none' };
    } catch {
      return { status: 'none' };
    }
  };

  return {
    open,
    openDropped,
    read: async (id: string): Promise<OpenResult> => {
      const entry = entries.get(id);
      return entry ? read(entry.handle, id) : { status: 'none' };
    },
    save,
    /** The browser turned a picker down: from now on files are downloaded. */
    isBlocked: () => blocked,
  } satisfies ProjectFiles & { isBlocked: () => boolean };
}
