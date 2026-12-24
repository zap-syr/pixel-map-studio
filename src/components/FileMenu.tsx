import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, FileInput, FilePlus, FolderOpen, Save, X } from 'lucide-react';
import { formatScreenCount } from '../lib/canvasLibrary';
import { isModalOpen } from '../lib/domFocus';
import { saveBlob } from '../lib/exportPng';
import { FILE_MENU, matchFileShortcut, type FileCommandId } from '../lib/fileCommands';
import { formatCount, joinList } from '../lib/names';
import { createNewProject } from '../lib/newProject';
import { contentKey } from '../lib/projectChanges';
import { createProjectFile, parseProjectFile, projectFileName } from '../lib/projectFile';
import { countMissingPictures } from '../lib/projectPictures';
import { isStrayKey } from '../lib/strayInput';
import { usePages } from '../store/usePages';
import { useProject } from '../store/useProject';
import { MAX_CUSTOM_PAGES, PAGE_LIMIT_MESSAGE } from '../types/customPage';
import { PROJECT_FILE_EXTENSION, type ProjectData } from '../types/project';
import { readPendingProjectName } from './projectNameDom';
import Button from './ui/Button';
import Dialog from './ui/Dialog';
import IconButton from './ui/IconButton';
import Menu, { type MenuEntry } from './ui/Menu';
import { isMacPlatform } from './ui/textHelpers';

/** The pictures of the cover and the custom pages are inside the file; a longer text would not fit a string. */
const MAX_FILE_BYTES = 500 * 1024 * 1024;
const NOTICE_MS = 6000;

/** Read in event handlers only; a function of its own, as the purity rule of the linter cannot tell. */
const clock = () => performance.now();

const ICONS: Record<FileCommandId, ReactNode> = {
  new: <FilePlus size={16} aria-hidden />,
  open: <FolderOpen size={16} aria-hidden />,
  addFromFile: <FileInput size={16} aria-hidden />,
  save: <Save size={16} aria-hidden />,
  exportPdf: <FileDown size={16} aria-hidden />,
};

/** What a chosen or dropped file is for: a dropped one asks first whether to replace or add. */
type ImportMode = 'replace' | 'add' | 'ask';

interface PendingImport {
  fileName: string;
  project: ProjectData;
  warnings: string[];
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

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}

/**
 * The File menu of the top bar and everything its commands bring along: keyboard shortcuts, the file picker,
 * the dialogs, drag-and-drop of project files and the status messages.
 */
export default function FileMenu({ onExportPdf }: { onExportPdf: () => void }) {
  const { projectName, setProjectName, getProjectData, savedKey, markSaved, replaceProject, addProject } = useProject();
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

  const replaceNow = (project: ProjectData) => {
    replaceCount.current += 1;
    replaceProject(project);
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

  /** The project as it is saved: a name still being typed counts, so it is committed first. */
  const takeSnapshot = (): ProjectData => {
    const typedName = readPendingProjectName(projectName);
    if (typedName) setProjectName(typedName);
    return { ...getProjectData(), ...(typedName ? { name: typedName } : {}) };
  };

  /** `note` is something to keep telling after the message of the import. */
  const finishImport = (file: PendingImport, mode: 'replace' | 'add', note = '') => {
    if (mode === 'replace') replaceNow(file.project);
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

  const readFile = async (file: File, mode: ImportMode) => {
    setMessage(null);
    if (file.size > MAX_FILE_BYTES) {
      setMessage({ kind: 'error', text: `"${file.name}" is too large to be a project file.` });
      return;
    }
    const result = parseProjectFile(await file.text());
    // A dialog opened while the file was read: the result would be hidden behind it, so the file is dropped
    if (isModalOpen()) return;
    if (!result.ok) {
      setMessage({ kind: 'error', text: `Cannot import "${file.name}": ${result.error}` });
      return;
    }
    const read: PendingImport = { fileName: file.name, project: result.project, warnings: result.warnings };
    // The handlers of now, not of when the reading started: the project may have changed meanwhile
    if (mode === 'ask') setPending(read);
    else if (mode === 'add') latest.current.finishImport(read, 'add');
    else latest.current.requestReplace(read);
  };

  const openPicker = (mode: ImportMode) => {
    pickerMode.current = mode;
    inputRef.current?.click();
  };

  /** Writes the project file. Null when nothing was written, else what is missing in it (mostly ''). */
  const writeFile = async (): Promise<string | null> => {
    const replacedBefore = replaceCount.current;
    const data = takeSnapshot();
    // Pictures without data are written as such: not while they are only on their way
    const missing = countMissingPictures(data);
    if (missing > 0 && picturesLoading) {
      setMessage({ kind: 'error', text: 'The pictures are still loading. Save again in a moment.' });
      return null;
    }
    const fileName = projectFileName(data.name);
    let text: string;
    try {
      text = JSON.stringify(createProjectFile(data), null, 2);
    } catch {
      // Longer than a string can be: only the pictures can take that much
      setMessage({ kind: 'error', text: 'The project is too large to save. Remove some pictures and try again.' });
      return null;
    }
    let savedName: string | null;
    try {
      savedName = await saveBlob(new Blob([text], { type: 'application/json' }), fileName);
    } catch (err) {
      setMessage({ kind: 'error', text: `The project was not saved. ${err instanceof Error ? err.message : ''}`.trim() });
      return null;
    }
    // Cancelled in the save dialog of the desktop app
    if (savedName === null) return null;
    // The snapshot, not the current state: what changed during the save stays unsaved
    writtenKey.current = contentKey(data);
    if (replaceCount.current === replacedBefore) markSaved(data);
    const saved = `Project saved as ${savedName}.`;
    if (missing === 0) {
      setMessage({ kind: 'info', text: saved });
      return '';
    }
    // Stays until dismissed: the file holds less than the project should
    const are = missing === 1 ? 'is' : 'are';
    const note = `${formatCount(missing, 'picture')} ${are} missing and ${are} not in the file.`;
    setMessage({ kind: 'error', text: `${saved} ${note}` });
    return `${saved} ${note}`;
  };

  const save = (): Promise<string | null> => {
    runningSave.current ??= writeFile().finally(() => {
      runningSave.current = null;
    });
    return runningSave.current;
  };

  const saveAndGoOn = async () => {
    if (!question || saving.current) return;
    saving.current = true;
    setSavingForQuestion(true);
    const earlier = runningSave.current;
    let note = earlier ? await earlier : null;
    // What a save that was already running did not hold is written now
    if (note === null || contentKey(takeSnapshot()) !== writtenKey.current) note = await save();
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
    open: () => openPicker('replace'),
    addFromFile: () => openPicker('add'),
    save: () => void save(),
    exportPdf: onExportPdf,
  };

  const menuItems: MenuEntry[] = FILE_MENU.map((entry) =>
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
  const latest = useRef({ readFile, finishImport, requestReplace, run });
  useEffect(() => {
    latest.current = { readFile, finishImport, requestReplace, run };
  });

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
      if (file) void latest.current.readFile(file, 'ask');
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
      const command = matchFileShortcut(e, mac);
      if (!command) return;
      e.preventDefault();
      if (e.repeat || isModalOpen()) return;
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
          closesOn={(e) => matchFileShortcut(e, isMacPlatform()) !== null}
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

          {pending && (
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

          {question && (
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
