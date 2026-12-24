import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { formatScreenCount } from '../lib/canvasLibrary';
import { isModalOpen, trapTabKey } from '../lib/domFocus';
import { saveBlob } from '../lib/exportPng';
import { formatCount, joinList } from '../lib/names';
import { createProjectFile, parseProjectFile, projectFileName } from '../lib/projectFile';
import { countMissingPictures } from '../lib/projectPictures';
import { matchesModShortcut } from '../lib/shortcuts';
import { usePages } from '../store/usePages';
import { useProject } from '../store/useProject';
import { MAX_CUSTOM_PAGES, PAGE_LIMIT_MESSAGE } from '../types/customPage';
import { PROJECT_FILE_EXTENSION, type ProjectData } from '../types/project';
import { readPendingProjectName } from './projectNameDom';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Tooltip from './ui/Tooltip';
import { isMacPlatform } from './ui/textHelpers';

/** The pictures of the cover and the custom pages are inside the file; a longer text would not fit a string. */
const MAX_FILE_BYTES = 500 * 1024 * 1024;
const NOTICE_MS = 6000;

interface PendingImport {
  fileName: string;
  project: ProjectData;
  warnings: string[];
}

interface Message {
  kind: 'error' | 'info';
  text: string;
}

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}

/**
 * Open and Save buttons of the top bar (Ctrl/Cmd+O and Ctrl/Cmd+S), plus everything they bring along: the
 * import dialog, drag-and-drop of project files and the status messages.
 */
export default function ProjectMenu() {
  const { projectName, setProjectName, getProjectData, replaceProject, addProject } = useProject();
  const { cover, customPages: currentPages, picturesLoading } = usePages();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [dragging, setDragging] = useState(false);

  // The focus goes back to Open: the dialog can also come from a dropped file or Ctrl+O, with no opener
  const closeDialog = () => {
    setPending(null);
    setConfirmReplace(false);
    openButtonRef.current?.focus();
  };

  const readFile = async (file: File) => {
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
    setConfirmReplace(false);
    setPending({ fileName: file.name, project: result.project, warnings: result.warnings });
  };

  const openPicker = () => inputRef.current?.click();

  const handleExport = async () => {
    // A name still being typed counts: commit it and save under the visible name
    const typedName = readPendingProjectName(projectName);
    if (typedName) setProjectName(typedName);
    const data = { ...getProjectData(), ...(typedName ? { name: typedName } : {}) };
    // Pictures without data are written as such: not while they are only on their way
    const missing = countMissingPictures(data);
    if (missing > 0 && picturesLoading) {
      setMessage({ kind: 'error', text: 'The pictures are still loading. Save again in a moment.' });
      return;
    }
    const fileName = projectFileName(data.name);
    let text: string;
    try {
      text = JSON.stringify(createProjectFile(data), null, 2);
    } catch {
      // Longer than a string can be: only the pictures can take that much
      setMessage({ kind: 'error', text: 'The project is too large to save. Remove some pictures and try again.' });
      return;
    }
    let savedName: string | null;
    try {
      savedName = await saveBlob(new Blob([text], { type: 'application/json' }), fileName);
    } catch (err) {
      setMessage({ kind: 'error', text: `The project was not saved. ${err instanceof Error ? err.message : ''}`.trim() });
      return;
    }
    // Cancelled in the save dialog of the desktop app
    if (savedName === null) return;
    const saved = `Project saved as ${savedName}.`;
    if (missing === 0) setMessage({ kind: 'info', text: saved });
    else {
      // Stays until dismissed: the file holds less than the project should
      const are = missing === 1 ? 'is' : 'are';
      const text = `${saved} ${formatCount(missing, 'picture')} ${are} missing and ${are} not in the file.`;
      setMessage({ kind: 'error', text });
    }
  };

  // Keep the latest handlers for the window listeners
  const latest = useRef({ readFile, openPicker, handleExport });
  useEffect(() => {
    latest.current = { readFile, openPicker, handleExport };
  });

  // Drag-and-drop of a project file anywhere into the window, except while a modal dialog is open (dialogs are
  // not stacked, and Ctrl+O is ignored then too)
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
      if (file) void latest.current.readFile(file);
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

  // Ctrl/Cmd+O opens, Ctrl/Cmd+S saves. Handled even inside text fields (the browser default, "save page", is
  // never wanted here) but not while a modal dialog is open.
  useEffect(() => {
    const mac = isMacPlatform();
    const onKey = (e: KeyboardEvent) => {
      const isOpen = matchesModShortcut(e, 'o', mac);
      const isSave = matchesModShortcut(e, 's', mac);
      if (!isOpen && !isSave) return;
      e.preventDefault();
      if (e.repeat || isModalOpen()) return;
      if (isOpen) latest.current.openPicker();
      else void latest.current.handleExport();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Focus the import dialog, keep Tab inside it and let Esc close it
  useEffect(() => {
    if (!pending) return;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDialog();
      else if (dialogRef.current) trapTabKey(e, dialogRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending]);

  // Info messages disappear by themselves, errors stay until dismissed
  useEffect(() => {
    if (message?.kind !== 'info') return;
    const timer = setTimeout(() => setMessage(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  const finishImport = (mode: 'replace' | 'add') => {
    if (!pending) return;
    if (mode === 'replace') replaceProject(pending.project);
    else addProject(pending.project);
    const { patterns, canvases, surfaces, customPages } = pending.project;
    const added = [formatScreenCount(patterns.length), formatCount(canvases.length, 'canvas', 'canvases')];
    // An opened project always has a surface, so they are only worth a word when they are added to the others
    if (mode === 'add' && surfaces.length > 0) added.push(formatCount(surfaces.length, 'surface'));
    // "Add to current" takes pages only up to the limit
    const room = mode === 'add' ? Math.max(0, MAX_CUSTOM_PAGES - currentPages.length) : MAX_CUSTOM_PAGES;
    const pages = Math.min(customPages.length, room);
    const over = customPages.length - pages;
    if (pages > 0) added.push(formatCount(pages, 'custom page'));
    const limitNote =
      over > 0 ? ` ${formatCount(over, 'custom page')} did not fit. ${PAGE_LIMIT_MESSAGE}` : '';
    // The reducer takes the cover of the file only into a project without cover pictures
    const coverNote =
      mode === 'add' && pending.project.cover.pictures.length > 0
        ? cover.pictures.length > 0
          ? ' The cover of the current project was kept.'
          : ' The cover was taken from the file.'
        : '';
    setMessage({
      kind: 'info',
      text: `${mode === 'replace' ? 'Opened' : 'Added'} ${joinList(added)} from "${pending.fileName}".${coverNote}${limitNote}`,
    });
    closeDialog();
  };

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
          if (file) void readFile(file);
        }}
      />
      <Tooltip content="Open project" shortcut="Ctrl+O" side="bottom">
        <Button ref={openButtonRef} variant="ghost" size="sm" onClick={openPicker}>
          Open
        </Button>
      </Tooltip>
      <Tooltip content="Save project" shortcut="Ctrl+S" side="bottom">
        <Button variant="ghost" size="sm" onClick={() => void handleExport()}>
          Save
        </Button>
      </Tooltip>

      {/* Outside the title bar, which is the drag region of the desktop app (see index.css) */}
      {createPortal(
        <div className="select-none">
          {message && (
            <div
              role={message.kind === 'error' ? 'alert' : 'status'}
              className={`fixed right-4 bottom-4 z-50 flex max-w-md items-start gap-3 rounded-panel border bg-raised p-3 text-body shadow-popover ${
                message.kind === 'error' ? 'border-danger/50 text-danger' : 'border-success/40 text-success'
              }`}
            >
              <p className="min-w-0 flex-1">{message.text}</p>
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
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
              <div
                ref={dialogRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="import-title"
                className="app-no-drag flex w-full max-w-md flex-col gap-4 rounded-panel border border-popover bg-panel p-5 shadow-popover outline-none"
              >
                <div>
                  <h2 id="import-title" className="text-title font-semibold text-fg">
                    Import project
                  </h2>
                  <p className="mt-1 break-words text-body text-fg-muted">
                    {pending.fileName} ("{pending.project.name}"): {formatScreenCount(pending.project.patterns.length)},{' '}
                    {formatCount(pending.project.canvases.length, 'canvas', 'canvases')}
                    {/* "Replace project" drops the current surfaces, so the file says how many it brings */}
                    {pending.project.surfaces.length > 0 && `, ${formatCount(pending.project.surfaces.length, 'surface')}`}
                    {pending.project.customPages.length > 0 &&
                      `, ${formatCount(pending.project.customPages.length, 'custom page')}`}
                    {pending.project.cover.pictures.length > 0 && ', a cover'}.
                  </p>
                </div>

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

                {confirmReplace && (
                  <p role="alert" className="rounded-control border border-danger/40 bg-danger/10 p-2 text-body text-danger">
                    The current project will be discarded. Replace it?
                  </p>
                )}

                <div className="flex flex-wrap justify-end gap-2">
                  <Button onClick={closeDialog}>Cancel</Button>
                  <Button onClick={() => finishImport('add')}>Add to current</Button>
                  {confirmReplace ? (
                    <Button variant="danger" onClick={() => finishImport('replace')}>
                      Yes, replace
                    </Button>
                  ) : (
                    <Button variant="primary" onClick={() => setConfirmReplace(true)}>
                      Replace project
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
