import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, FileInput, FilePlus, FolderOpen, Save, X } from 'lucide-react';
import { AUTOSAVE_KEY } from '../lib/autosave';
import { formatScreenCount } from '../lib/canvasLibrary';
import { isModalOpen } from '../lib/domFocus';
import { saveBlob } from '../lib/exportPng';
import { createCommandGate, fileMenu, matchFileShortcut, type FileCommandId, type FilePlatform } from '../lib/fileCommands';
import { flushAll } from '../lib/flush';
import { formatCount, joinList } from '../lib/names';
import { createNewProject } from '../lib/newProject';
import { getDesktop } from '../lib/platform';
import { contentKey } from '../lib/projectChanges';
import { createProjectFile, parseProjectFile, projectFileName } from '../lib/projectFile';
import { getProjectFiles, type FileAnswer, type FileQuestion, type FileSaveResult } from '../lib/projectFiles';
import { collectPictures, countMissingPictures } from '../lib/projectPictures';
import { isStrayKey } from '../lib/strayInput';
import { usePages } from '../store/usePages';
import { useProject } from '../store/useProject';
import { MAX_CUSTOM_PAGES, PAGE_LIMIT_MESSAGE } from '../types/customPage';
import type { DocumentRef, OpenResult } from '../types/desktop';
import { MAX_PROJECT_BYTES, PROJECT_FILE_EXTENSION, type ProjectData } from '../types/project';
import { readPendingProjectName } from './projectNameDom';
import { useDesktopFiles, type DesktopFileActions } from './useDesktopFiles';
import Button from './ui/Button';
import Dialog from './ui/Dialog';
import IconButton from './ui/IconButton';
import Menu, { type MenuEntry } from './ui/Menu';
import { isMacPlatform } from './ui/textHelpers';

const NOTICE_MS = 6000;
/** How often a file that waits for a dialog to close looks again. */
const WAITING_MS = 300;
const TOO_LARGE_TO_SAVE = 'The project is too large to save. Remove some pictures and try again.';
class ProjectTooLarge extends Error {}
const FILE_QUESTION_TITLE: Record<FileQuestion['kind'], string> = {
  changed: 'Overwrite the file?',
  missing: 'File not found',
  unwritable: 'File not saved',
};
/** One press of a shortcut must not run its command twice (see createCommandGate). */
const passes = createCommandGate();

/** Read in event handlers only; a function of its own, as the purity rule of the linter cannot tell. */
const clock = () => performance.now();

const ICONS: Record<FileCommandId, ReactNode> = {
  new: <FilePlus size={16} aria-hidden />,
  open: <FolderOpen size={16} aria-hidden />,
  addFromFile: <FileInput size={16} aria-hidden />,
  save: <Save size={16} aria-hidden />,
  saveAs: null,
  exportPdf: <FileDown size={16} aria-hidden />,
  exit: null,
};

/** The browser's menu, or that of the desktop app on this system. */
function filePlatform(): FilePlatform {
  const desktop = getDesktop();
  if (!desktop) return 'web';
  return desktop.platform === 'darwin' ? 'mac' : 'windows';
}

/** What a chosen or dropped file is for: a dropped one asks first whether to replace or add. */
type ImportMode = 'replace' | 'add' | 'ask';

interface PendingImport {
  fileName: string;
  project: ProjectData;
  warnings: string[];
  /** Where it was read from, when Save can go back there (desktop). */
  file?: DocumentRef;
}

/** What waits for the answer about unsaved changes. */
interface Question {
  target: PendingImport | 'new';
  /** Name of the project that would be lost. */
  name: string;
}

interface Message {
  kind: 'error' | 'warning' | 'info';
  text: string;
  /** What was repaired in a damaged file. */
  details?: string[];
}

const MESSAGE_CLASS: Record<Message['kind'], string> = {
  error: 'border-danger/50 text-danger',
  warning: 'border-warning/40 text-warning',
  info: 'border-success/40 text-success',
};

function fileQuestionText(question: FileQuestion): string {
  const name = `"${question.name}"`;
  if (question.kind === 'changed') {
    return `${name} was changed outside this window since it was opened or saved here. Overwriting it loses those changes.`;
  }
  if (question.kind === 'missing') return `${name} is no longer there. It was moved, renamed or deleted.`;
  return `${name} could not be written. ${question.problem}`;
}

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}

/**
 * The File menu of the top bar and everything its commands bring along: keyboard shortcuts, the file picker,
 * the dialogs, drag-and-drop of project files and the status messages.
 */
export default function FileMenu({ onExportPdf }: { onExportPdf: () => void }) {
  const { projectName, setProjectName, getProjectData, savedKey, file, markSaved, replaceProject, addProject } =
    useProject();
  /** Undefined in a browser that only reads files and downloads them. */
  const projectFiles = getProjectFiles();
  const entries = fileMenu(filePlatform(), projectFiles !== undefined);
  const { cover, customPages: currentPages, picturesLoading } = usePages();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const saveButtonRef = useRef<HTMLButtonElement | null>(null);
  const pickerMode = useRef<ImportMode>('replace');
  const saving = useRef(false);
  /** The save that is running: every way to save joins it instead of writing the file twice. */
  const runningSave = useRef<Promise<string | null> | null>(null);
  const writtenKey = useRef<string | null>(null);
  /** Grows when the project is replaced: a save that started before must not mark the new one. */
  const replaceCount = useRef(0);
  /** When a command or a dialog handed the focus to File. */
  const returnedAt = useRef(0);
  /** The file of the project; kept here too, as a save can follow before the next render. */
  const boundFile = useRef(file);
  useEffect(() => {
    boundFile.current = file;
  }, [file]);
  /** The open dialog of the desktop app or of the browser, while it is shown. */
  const picking = useRef<Promise<unknown> | null>(null);
  const primaryFileRef = useRef<HTMLButtonElement | null>(null);
  const [fileQuestion, setFileQuestion] = useState<{
    question: FileQuestion;
    resolve: (answer: FileAnswer) => void;
  } | null>(null);
  /** A file the system asked to open that waits for a dialog to close. */
  const waiting = useRef<OpenResult | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [savingForQuestion, setSavingForQuestion] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [dragging, setDragging] = useState(false);

  // The focus goes back to File: a dialog can also come from a dropped file or a shortcut, with no opener
  const focusMenu = () => {
    returnedAt.current = clock();
    triggerRef.current?.querySelector('button')?.focus();
  };

  const replaceNow = (project: ProjectData, from?: DocumentRef) => {
    replaceCount.current += 1;
    boundFile.current = from;
    replaceProject(project, from);
  };

  const closeImport = () => {
    setPending(null);
    focusMenu();
  };

  const closeQuestion = () => {
    if (saving.current) return;
    setQuestion(null);
    focusMenu();
  };

  const askAboutFile = async (question: FileQuestion): Promise<FileAnswer> => {
    // Dialogs are not stacked; the one that waits for this save makes room itself
    while (!saving.current && isModalOpen()) await new Promise((resolve) => setTimeout(resolve, WAITING_MS));
    return new Promise((resolve) => setFileQuestion({ question, resolve }));
  };

  /** Called by the press itself: "Save as" opens the picker of the browser, which needs it. */
  const answerFileQuestion = (answer: FileAnswer) => {
    setFileQuestion(null);
    focusMenu();
    fileQuestion?.resolve(answer);
  };

  /** The project as it is saved: a name still being typed counts, so it is committed first. */
  const takeSnapshot = (): ProjectData => {
    const typedName = readPendingProjectName(projectName);
    if (typedName) setProjectName(typedName);
    return { ...getProjectData(), ...(typedName ? { name: typedName } : {}) };
  };

  /** `note` is something to keep telling after the message of the import. */
  const finishImport = (file: PendingImport, mode: 'replace' | 'add', note = '') => {
    if (mode === 'replace') replaceNow(file.project, file.file);
    else addProject(file.project);
    const { patterns, canvases, surfaces, customPages } = file.project;
    const added = [formatScreenCount(patterns.length), formatCount(canvases.length, 'canvas', 'canvases')];
    // An opened project always has a surface, so they are only worth a word when they are added to the others
    if (mode === 'add' && surfaces.length > 0) added.push(formatCount(surfaces.length, 'surface'));
    // "Add" takes pages only up to the limit
    const room = mode === 'add' ? Math.max(0, MAX_CUSTOM_PAGES - currentPages.length) : MAX_CUSTOM_PAGES;
    const pages = Math.min(customPages.length, room);
    const over = customPages.length - pages;
    if (pages > 0) added.push(formatCount(pages, 'custom page'));
    const limitNote =
      over > 0 ? ` ${formatCount(over, 'custom page')} did not fit. ${PAGE_LIMIT_MESSAGE}` : '';
    // The reducer takes the cover of the file only into a project without cover pictures
    const coverNote =
      mode === 'add' && file.project.cover.pictures.length > 0
        ? cover.pictures.length > 0
          ? ' The cover of the current project was kept.'
          : ' The cover was taken from the file.'
        : '';
    const text = `${mode === 'replace' ? 'Opened' : 'Added'} ${joinList(added)} from "${file.fileName}".${coverNote}${limitNote}`;
    setMessage({
      kind: file.warnings.length > 0 || note ? 'warning' : 'info',
      text: note ? `${note} ${text}` : text,
      details: file.warnings,
    });
    focusMenu();
  };

  const replaceWith = (target: Question['target'], note = '') => {
    if (target !== 'new') finishImport(target, 'replace', note);
    else {
      replaceNow(createNewProject());
      focusMenu();
    }
  };

  /** Replaces the project at once, or asks first when that would lose changes. */
  const requestReplace = (target: Question['target']) => {
    const data = takeSnapshot();
    if (contentKey(data) === savedKey) replaceWith(target);
    else setQuestion({ target, name: data.name });
  };

  /** `from` is the file Save can write back to. */
  const takeText = (fileName: string, text: string, mode: ImportMode, from?: DocumentRef) => {
    const result = parseProjectFile(text);
    // A dialog opened while the file was read: the result would be hidden behind it, so the file is dropped
    if (isModalOpen()) return;
    if (!result.ok) {
      setMessage({ kind: 'error', text: `Cannot import "${fileName}": ${result.error}` });
      return;
    }
    const read: PendingImport = { fileName, project: result.project, warnings: result.warnings, file: from };
    // The handlers of now, not of when the reading started: the project may have changed meanwhile
    if (mode === 'ask') setPending(read);
    else if (mode === 'add') latest.current.finishImport(read, 'add');
    else latest.current.requestReplace(read);
  };

  const readFile = async (file: File, mode: ImportMode) => {
    setMessage(null);
    if (file.size > MAX_PROJECT_BYTES) {
      setMessage({ kind: 'error', text: `"${file.name}" is too large to be a project file.` });
      return;
    }
    takeText(file.name, await file.text(), mode);
  };

  /** A file that was read by `projectFiles`. */
  const takeOpened = (opened: OpenResult, mode: ImportMode) => {
    if (opened.status === 'none') return;
    setMessage(null);
    if (opened.status === 'error') setMessage({ kind: 'error', text: opened.message });
    else {
      const text = new TextDecoder().decode(opened.data);
      takeText(opened.fileName, text, mode, { id: opened.id, name: opened.fileName });
    }
  };

  /** A dropped file, read so that Save can write back to it where that is possible. */
  const takeDropped = async (file: File, item?: DataTransferItem) => {
    const opened = await projectFiles?.openDropped(file, item);
    if (opened && opened.status !== 'none') latest.current.takeOpened(opened, 'ask');
    else await latest.current.readFile(file, 'ask');
  };

  const openPicker = async (mode: ImportMode) => {
    if (!projectFiles) {
      pickerMode.current = mode;
      inputRef.current?.click();
      return;
    }
    // The native dialog: a command of the system menu could not open the one of the page
    if (picking.current) return;
    setMessage(null);
    const request = projectFiles.open();
    picking.current = request;
    let opened: Awaited<typeof request>;
    try {
      opened = await request;
    } finally {
      picking.current = null;
    }
    if (opened.status !== 'unavailable') latest.current.takeOpened(opened, mode);
    else {
      pickerMode.current = mode;
      inputRef.current?.click();
    }
  };

  /**
   * Writes the project file, into the file of the project where there is one, unless `saveAs`. Null when nothing was
   * written, else what is missing in it (mostly '').
   */
  const writeFile = async (saveAs: boolean): Promise<string | null> => {
    const replacedBefore = replaceCount.current;
    const data = takeSnapshot();
    // Pictures without data are written as such: not while they are only on their way
    const missing = countMissingPictures(data);
    if (missing > 0 && picturesLoading) {
      setMessage({ kind: 'error', text: 'The pictures are still loading. Save again in a moment.' });
      return null;
    }
    const fileName = projectFileName(data.name);
    // Known before any dialog: choosing a file in the browser's dialog already empties it
    const pictureLength = [...collectPictures(data).values()].reduce((sum, url) => sum + url.length, 0);
    if (projectFiles && pictureLength > MAX_PROJECT_BYTES) {
      setMessage({ kind: 'error', text: TOO_LARGE_TO_SAVE });
      return null;
    }
    const toText = () => {
      try {
        return JSON.stringify(createProjectFile(data), null, 2);
      } catch {
        // Longer than a string can be: only the pictures can take that much
        throw new ProjectTooLarge();
      }
    };
    const toBytes = () => {
      const bytes = new TextEncoder().encode(toText());
      if (bytes.length > MAX_PROJECT_BYTES) throw new ProjectTooLarge();
      return bytes;
    };
    let savedName: string | null = null;
    let savedFile: DocumentRef | undefined;
    /** A browser does not tell what became of a download. */
    let downloaded = false;
    try {
      const id = boundFile.current?.id ?? null;
      // Called before anything is awaited: a picker of the browser needs the press that led here
      const result: FileSaveResult = projectFiles
        ? await projectFiles.save({ id, suggestedName: fileName, saveAs, data: toBytes, ask: askAboutFile })
        : { status: 'unavailable' };
      if (result.status === 'error') throw new Error(result.message);
      if (result.status === 'refused') setMessage({ kind: 'warning', text: result.message });
      else if (result.status === 'saved') {
        savedFile = { id: result.id, name: result.fileName };
        savedName = result.fileName;
      } else if (result.status === 'unavailable') {
        savedName = await saveBlob(new Blob([toText()], { type: 'application/json' }), fileName);
        downloaded = true;
      }
    } catch (err) {
      const text =
        err instanceof ProjectTooLarge
          ? TOO_LARGE_TO_SAVE
          : `The project was not saved. ${err instanceof Error ? err.message : ''}`.trim();
      setMessage({ kind: 'error', text });
      return null;
    }
    // Cancelled in a dialog
    if (savedName === null) return null;
    // The snapshot, not the current state: what changed during the save stays unsaved
    writtenKey.current = contentKey(data);
    if (replaceCount.current === replacedBefore) {
      boundFile.current = savedFile;
      markSaved(data, savedFile);
    }
    const saved = downloaded ? `Download started: ${savedName}` : `Project saved as ${savedName}.`;
    if (missing === 0) {
      setMessage({ kind: 'info', text: saved });
      return '';
    }
    // Stays until dismissed: the file holds less than the project should
    const are = missing === 1 ? 'is' : 'are';
    const note = `${formatCount(missing, 'picture')} ${are} missing and ${are} not in the file.`;
    const full = `${saved}${downloaded ? '.' : ''} ${note}`;
    setMessage({ kind: 'error', text: full });
    return full;
  };

  const save = (saveAs = false): Promise<string | null> => {
    // "Save as" asks for a place of its own, after what is being written
    if (saveAs && runningSave.current) return runningSave.current.then(() => latest.current.save(true));
    runningSave.current ??= writeFile(saveAs).finally(() => {
      runningSave.current = null;
    });
    return runningSave.current;
  };

  /** Writes what is not yet in a file, for a question that waits for it. */
  const saveAll = async (): Promise<string | null> => {
    const earlier = runningSave.current;
    let note = earlier ? await earlier : null;
    // What a save that was already running did not hold is written now
    if (note === null || contentKey(latest.current.takeSnapshot()) !== writtenKey.current) {
      note = await latest.current.save();
    }
    return note;
  };

  const saveAndGoOn = async () => {
    if (!question || saving.current) return;
    saving.current = true;
    setSavingForQuestion(true);
    const note = await saveAll();
    saving.current = false;
    setSavingForQuestion(false);
    setQuestion(null);
    // A cancelled or failed save keeps the project
    if (note === null) focusMenu();
    else replaceWith(question.target, note);
  };

  const run: Record<FileCommandId, () => void> = {
    new: () => {
      setMessage(null);
      requestReplace('new');
    },
    open: () => void openPicker('replace'),
    addFromFile: () => void openPicker('add'),
    save: () => void save(),
    saveAs: () => void save(true),
    exportPdf: onExportPdf,
    exit: () => getDesktop()?.closeWindow(),
  };

  /** A dialog, or a save or open of this menu, that another command or file has to wait for. */
  const busy = () => isModalOpen() || runningSave.current !== null || picking.current !== null;

  const openWaiting = () => {
    const opened = waiting.current;
    if (!opened) return;
    if (opened.status === 'opened' && busy()) {
      const text = `"${opened.fileName}" opens when the open dialog is closed.`;
      setMessage((current) => (current?.text === text ? current : { kind: 'warning', text }));
      setTimeout(() => latest.current.openWaiting(), WAITING_MS);
      return;
    }
    waiting.current = null;
    takeOpened(opened, 'replace');
  };

  /** A file the system asked to open: like Open, once nothing is in its way. A later one takes its place. */
  const takeExternal = (opened: OpenResult) => {
    if (opened.status === 'none') return;
    const idle = waiting.current === null;
    waiting.current = opened;
    if (idle) openWaiting();
  };

  /** "Don't save" on closing: the next start shows the file of the project, or a new one. */
  const discardChanges = async () => {
    const opened = boundFile.current ? await projectFiles?.read(boundFile.current.id) : undefined;
    const read = opened?.status === 'opened' ? parseProjectFile(new TextDecoder().decode(opened.data)) : null;
    const from = opened?.status === 'opened' && read?.ok ? { id: opened.id, name: opened.fileName } : undefined;
    try {
      // Should the new one not fit, the next start is a new project rather than what was discarded
      localStorage.removeItem(AUTOSAVE_KEY);
    } catch {
      // Without storage there is nothing to discard
    }
    latest.current.replaceNow(read?.ok ? read.project : createNewProject(), from);
    await new Promise((resolve) => setTimeout(resolve, 50));
    await flushAll();
  };

  const desktopActions: DesktopFileActions = {
    // The system menu of macOS; the key of the command may have reached the page as well
    command: (id) => {
      if (busy() || !passes(id, 'menu', clock())) return;
      setDragging(false);
      run[id]();
    },
    external: takeExternal,
    settled: async () => {
      await picking.current?.catch(() => {});
      await runningSave.current;
    },
    state: () => {
      const data = takeSnapshot();
      return { unsaved: contentKey(data) !== savedKey, name: data.name };
    },
    save: async () => (await saveAll()) !== null,
    discard: discardChanges,
  };
  const actions = useRef(desktopActions);

  const menuItems: MenuEntry[] = entries.map((entry) =>
    entry.type === 'separator'
      ? entry
      : {
          type: 'item',
          id: entry.id,
          label: entry.label,
          shortcut: entry.shortcut,
          icon: ICONS[entry.id],
          onSelect: () => {
            // The menu has just put the focus back on File
            returnedAt.current = clock();
            run[entry.id]();
          },
        },
  );

  // Keep the latest handlers for the window listeners and for what finishes later
  const handlers = {
    readFile,
    takeOpened,
    takeDropped,
    finishImport,
    requestReplace,
    replaceNow,
    takeSnapshot,
    save,
    openWaiting,
    run,
    entries,
  };
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
    actions.current = desktopActions;
  });
  useDesktopFiles(actions);

  // Drag-and-drop of a project file anywhere into the window, except while a modal dialog is open (dialogs are
  // not stacked, and the shortcuts are ignored then too)
  useEffect(() => {
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      if (!isModalOpen()) setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // Also when the file is refused: the browser must never open it
      e.preventDefault();
      if (e.dataTransfer && isModalOpen()) e.dataTransfer.dropEffect = 'none';
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (isModalOpen()) return;
      const file = e.dataTransfer?.files[0];
      const item = Array.from(e.dataTransfer?.items ?? []).find((i) => i.kind === 'file');
      if (file) void latest.current.takeDropped(file, item);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  // The shortcuts of the menu. Handled even inside text fields (the browser default, "save page", is never
  // wanted here) but not while a modal dialog is open.
  useEffect(() => {
    const mac = isMacPlatform();
    const onKey = (e: KeyboardEvent) => {
      const command = matchFileShortcut(e, mac, latest.current.entries);
      if (!command) return;
      e.preventDefault();
      if (e.repeat || isModalOpen() || !passes(command, 'key', clock())) return;
      latest.current.run[command]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Info messages disappear by themselves, errors and warnings stay until dismissed
  useEffect(() => {
    if (message?.kind !== 'info') return;
    const timer = setTimeout(() => setMessage(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={`${PROJECT_FILE_EXTENSION},.json,application/json`}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // allow choosing the same file again
          if (file) void readFile(file, pickerMode.current);
        }}
      />
      {/* The keys of the menu pass through here too: React bubbles them out of its portal */}
      <span
        ref={triggerRef}
        className="inline-flex shrink-0"
        onKeyDownCapture={(e) => {
          const sinceOpenMs = clock() - returnedAt.current;
          if (isStrayKey({ sinceOpenMs, key: e.key, repeat: e.repeat })) e.preventDefault();
        }}
      >
        <Menu
          label="File"
          align="start"
          menuClassName="min-w-60"
          closesOn={(e) => matchFileShortcut(e, isMacPlatform(), entries) !== null}
          items={menuItems}
          renderTrigger={(props) => (
            <Button {...props} variant="ghost" size="sm" className={props['aria-expanded'] ? 'bg-hover text-fg' : ''}>
              File
            </Button>
          )}
        />
      </span>

      {/* Outside the title bar, which is the drag region of the desktop app (see index.css) */}
      {createPortal(
        <div className="select-none">
          {message && (
            <div
              role={message.kind === 'info' ? 'status' : 'alert'}
              className={`fixed right-4 bottom-4 z-50 flex max-w-md items-start gap-3 rounded-panel border bg-raised p-3 text-body shadow-popover ${MESSAGE_CLASS[message.kind]}`}
            >
              <div className="min-w-0 flex-1">
                <p className="break-words">{message.text}</p>
                {message.details && message.details.length > 0 && (
                  // Focusable, so a long list can be scrolled from the keyboard
                  <ul
                    tabIndex={0}
                    aria-label="Import warnings"
                    className="scroll-stable mt-1 max-h-32 list-disc pl-4 text-caption"
                  >
                    {message.details.map((w, i) => (
                      <li key={i} className="break-words">
                        {w}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <IconButton label="Dismiss message" icon={<X size={16} aria-hidden />} onClick={() => setMessage(null)} />
            </div>
          )}

          {/* One below the autosave warning of the app, which stays on top of the overlay */}
          {dragging && (
            <div className="pointer-events-none fixed inset-0 z-39 flex items-center justify-center border-4 border-dashed border-accent bg-primary/10">
              <p className="rounded-control bg-panel px-4 py-2 text-body text-fg">Drop a {PROJECT_FILE_EXTENSION} file to open it</p>
            </div>
          )}

          {pending && !fileQuestion && (
            <Dialog
              key="import"
              title="Import project"
              onCancel={closeImport}
              description={
                <>
                  {pending.fileName} ("{pending.project.name}"): {formatScreenCount(pending.project.patterns.length)},{' '}
                  {formatCount(pending.project.canvases.length, 'canvas', 'canvases')}
                  {/* "Replace project" drops the current surfaces, so the file says how many it brings */}
                  {pending.project.surfaces.length > 0 && `, ${formatCount(pending.project.surfaces.length, 'surface')}`}
                  {pending.project.customPages.length > 0 &&
                    `, ${formatCount(pending.project.customPages.length, 'custom page')}`}
                  {pending.project.cover.pictures.length > 0 && ', a cover'}.
                </>
              }
            >
              {pending.warnings.length > 0 && (
                // Focusable, so a long list can be scrolled from the keyboard
                <ul
                  tabIndex={0}
                  aria-label="Import warnings"
                  className="scroll-stable max-h-32 list-disc rounded-control border border-warning/30 bg-warning/10 py-2 pr-3 pl-6 text-caption text-warning"
                >
                  {pending.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <Button onClick={closeImport}>Cancel</Button>
                <Button
                  onClick={() => {
                    setPending(null);
                    finishImport(pending, 'add');
                  }}
                >
                  Add to current
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setPending(null);
                    requestReplace(pending);
                  }}
                >
                  Replace project
                </Button>
              </div>
            </Dialog>
          )}

          {fileQuestion && (
            <Dialog
              key={fileQuestion.question.kind}
              title={FILE_QUESTION_TITLE[fileQuestion.question.kind]}
              description={fileQuestionText(fileQuestion.question)}
              onCancel={() => answerFileQuestion('cancel')}
              onEnter={() => answerFileQuestion('saveAs')}
              initialFocusRef={primaryFileRef}
            >
              <div className="flex flex-wrap justify-end gap-2">
                <Button onClick={() => answerFileQuestion('cancel')}>Cancel</Button>
                {fileQuestion.question.kind === 'changed' && (
                  <Button onClick={() => answerFileQuestion('overwrite')}>Overwrite</Button>
                )}
                <Button ref={primaryFileRef} variant="primary" onClick={() => answerFileQuestion('saveAs')}>
                  Save as...
                </Button>
              </div>
            </Dialog>
          )}

          {question && !fileQuestion && (
            <Dialog
              key="question"
              title="Save changes?"
              onEnter={() => void saveAndGoOn()}
              description={`"${question.name}" has unsaved changes. They will be lost if you do not save them.`}
              onCancel={closeQuestion}
              initialFocusRef={saveButtonRef}
            >
              <div className="flex flex-wrap justify-end gap-2">
                <Button onClick={closeQuestion} disabled={savingForQuestion}>
                  Cancel
                </Button>
                <Button
                  disabled={savingForQuestion}
                  onClick={() => {
                    setQuestion(null);
                    replaceWith(question.target);
                  }}
                >
                  Don't save
                </Button>
                <Button
                  ref={saveButtonRef}
                  variant="primary"
                  loading={savingForQuestion}
                  onClick={() => void saveAndGoOn()}
                >
                  Save
                </Button>
              </div>
            </Dialog>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
