import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Save, X } from 'lucide-react';
import { saveBlob } from '../lib/exportPng';
import { createProjectFile, parseProjectFile, projectFileName } from '../lib/projectFile';
import { useProject } from '../store/useProject';
import PdfExportButton from './PdfExportButton';
import { PROJECT_FILE_EXTENSION, type ProjectData } from '../types/project';

const MAX_FILE_BYTES = 50 * 1024 * 1024;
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

const headerButton =
  'flex items-center gap-1.5 rounded-md border border-gray-700 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 hover:border-gray-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400';

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}

/** Project import/export buttons, the import dialog and drag-and-drop of project files. */
export default function ProjectMenu() {
  const { projectName, setProjectName, getProjectData, replaceProject, addProject } = useProject();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [dragging, setDragging] = useState(false);

  const closeDialog = () => {
    setPending(null);
    setConfirmReplace(false);
  };

  const readFile = async (file: File) => {
    setMessage(null);
    if (file.size > MAX_FILE_BYTES) {
      setMessage({ kind: 'error', text: `"${file.name}" is too large to be a project file.` });
      return;
    }
    const result = parseProjectFile(await file.text());
    if (!result.ok) {
      setMessage({ kind: 'error', text: `Cannot import "${file.name}": ${result.error}` });
      return;
    }
    setConfirmReplace(false);
    setPending({ fileName: file.name, project: result.project, warnings: result.warnings });
  };

  // Keep the latest reader for the window listeners
  const readFileRef = useRef(readFile);
  useEffect(() => {
    readFileRef.current = readFile;
  });

  // Drag-and-drop of a project file anywhere into the window
  useEffect(() => {
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) void readFileRef.current(file);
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

  // Esc closes the dialog
  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDialog();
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

  const handleExport = () => {
    const data = getProjectData();
    const fileName = projectFileName(data.name);
    saveBlob(new Blob([JSON.stringify(createProjectFile(data), null, 2)], { type: 'application/json' }), fileName);
    setMessage({ kind: 'info', text: `Project saved as ${fileName}.` });
  };

  const finishImport = (mode: 'replace' | 'add') => {
    if (!pending) return;
    if (mode === 'replace') replaceProject(pending.project);
    else addProject(pending.project);
    const { patterns, canvases } = pending.project;
    setMessage({
      kind: 'info',
      text: `${mode === 'replace' ? 'Opened' : 'Added'} ${patterns.length} screen(s) and ${canvases.length} canvas(es) from "${pending.fileName}".`,
    });
    closeDialog();
  };

  return (
    <div className="ml-auto flex items-center gap-2 py-2">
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
      <input
        type="text"
        value={projectName}
        onChange={(e) => setProjectName(e.target.value)}
        onFocus={(e) => e.target.select()}
        maxLength={100}
        aria-label="Project name"
        title="Project name (used as the file name when saving)"
        className="w-48 rounded-md border border-gray-700 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 outline-none focus:ring-2 focus:ring-sky-500"
      />
      <button type="button" onClick={() => inputRef.current?.click()} className={headerButton}>
        <FolderOpen size={15} aria-hidden />
        Open project
      </button>
      <button type="button" onClick={handleExport} className={headerButton}>
        <Save size={15} aria-hidden />
        Save project
      </button>
      <PdfExportButton />

      {message && (
        <div
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-4 right-4 z-50 flex max-w-md items-start gap-3 rounded-md border p-3 text-sm shadow-lg ${
            message.kind === 'error'
              ? 'border-red-500/40 bg-red-950 text-red-200'
              : 'border-emerald-500/40 bg-emerald-950 text-emerald-200'
          }`}
        >
          <p className="min-w-0 flex-1">{message.text}</p>
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-label="Dismiss message"
            className="rounded p-0.5 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <X size={14} aria-hidden />
          </button>
        </div>
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center border-4 border-dashed border-sky-400 bg-sky-500/10">
          <p className="rounded-md bg-gray-950 px-4 py-2 text-sm text-sky-200">Drop a {PROJECT_FILE_EXTENSION} file to open it</p>
        </div>
      )}

      {pending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-title"
            className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-gray-700 bg-gray-950 p-5 shadow-2xl"
          >
            <div>
              <h2 id="import-title" className="text-base font-semibold text-gray-50">
                Import project
              </h2>
              <p className="mt-1 break-words text-sm text-gray-300">
                {pending.fileName} ("{pending.project.name}"): {pending.project.patterns.length} screen(s), {pending.project.canvases.length}{' '}
                canvas(es).
              </p>
            </div>

            {pending.warnings.length > 0 && (
              <ul className="max-h-32 list-disc overflow-y-auto rounded-md border border-amber-500/30 bg-amber-500/10 py-2 pl-6 pr-3 text-xs text-amber-200">
                {pending.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}

            {confirmReplace && (
              <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 p-2 text-sm text-red-200">
                The current project will be discarded. Replace it?
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={closeDialog} className={headerButton}>
                Cancel
              </button>
              <button type="button" onClick={() => finishImport('add')} className={headerButton}>
                Add to current
              </button>
              {confirmReplace ? (
                <button
                  type="button"
                  onClick={() => finishImport('replace')}
                  className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"
                >
                  Yes, replace
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReplace(true)}
                  className="rounded-md bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                >
                  Replace project
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
