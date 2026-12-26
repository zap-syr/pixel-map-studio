import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { FileDown, FileInput, FilePlus, FolderOpen, History, Save, Settings, X } from 'lucide-react';
import { createArrivals } from '../lib/arrivals';
import { AUTOSAVE_KEY, RESTORED_NOTICE } from '../lib/autosave';
import { formatScreenCount } from '../lib/canvasLibrary';
import { isModalOpen } from '../lib/domFocus';
import { saveBlob } from '../lib/exportPng';
import { cutFileName, describeAddedCabling } from '../lib/cabling/addedNotice';
import { createCommandGate, fileMenu, matchFileShortcut, type FileCommandId } from '../lib/fileCommands';
import { flushAll } from '../lib/flush';
import { formatCount, joinList } from '../lib/names';
import { createNewProject } from '../lib/newProject';
import { createOneAtATime, whenFree } from '../lib/oneAtATime';
import { getDesktop, getMenuPlatform } from '../lib/platform';
import { contentKey } from '../lib/projectChanges';
import { createProjectFile, parseProjectFile, projectFileName } from '../lib/projectFile';
import { getProjectFiles, type FileAnswer, type FileQuestion, type FileSaveResult } from '../lib/projectFiles';
import { countMissingPictures } from '../lib/projectPictures';
import { fileQuestionText } from '../lib/questionTexts';
import { isWritable, OPENABLE_EXTENSIONS } from '../lib/saveStep';
import { isStrayKey } from '../lib/strayInput';
import { withHint } from '../lib/notices';
import { within } from '../lib/within';
import { appSettings, newProjectCabling } from '../store/appSettingsStore';
import { onEditNotice } from '../store/editStore';
import { viewStore } from '../store/viewStore';
import { usePages } from '../store/usePages';
import { useProject } from '../store/useProject';
import { MAP_LIMIT_MESSAGE, MAX_OUTPUT_MAPS } from '../lib/outputMap/formats';
import { useOutputs } from '../store/useOutputs';
import { MAX_CUSTOM_PAGES, PAGE_LIMIT_MESSAGE } from '../types/customPage';
import type { CloseAnswer, DocumentRef, OpenResult, RecentFile } from '../types/desktop';
import { MAX_PROJECT_BYTES, PROJECT_FILE_EXTENSION, type ProjectData } from '../types/project';
import { readPendingProjectName } from './projectNameDom';
import { FileQuestionDialog, MissingFileDialog, SaveChangesDialog } from './ProjectQuestions';
import { useDesktopFiles, type DesktopFileActions } from './useDesktopFiles';
import MenuBar from './MenuBar';
import Button from './ui/Button';
import Dialog from './ui/Dialog';
import IconButton from './ui/IconButton';
import type { MenuEntry } from './ui/Menu';
import { CLEAR_RECENT_ID, recentRows } from './recentMenu';
import { isMacPlatform } from './ui/textHelpers';

const NOTICE_MS = 6000;
/** How often a file that waits for a dialog to close looks again. */
const WAITING_MS = 300;
/** A file that takes longer than this to read is said to be opening. */
const OPENING_MS = 1000;
/** How long closing waits for the file of the project; a drive that hangs must not keep the window open. */
const CLOSE_READ_MS = 3000;
const TOO_LARGE_TO_SAVE = 'The project is too large to save. Remove some pictures and try again.';
class ProjectTooLarge extends Error {}
/** One press of a shortcut must not run its command twice (see createCommandGate). */
const passes = createCommandGate();
/** New or Open waiting to hear whether the file holds the project: no other command or file may start. */
const confirming = createOneAtATime();

/** Read in event handlers only; a function of its own, as the purity rule of the linter cannot tell. */
const clock = () => performance.now();

/** A new project, with what the settings give its screen and its cabling. */
const freshProject = () =>
  createNewProject({}, appSettings.getState().screen, newProjectCabling(), appSettings.getState().units);

const ICONS: Record<FileCommandId, ReactNode> = {
  new: <FilePlus size={16} aria-hidden />,
  open: <FolderOpen size={16} aria-hidden />,
  addFromFile: <FileInput size={16} aria-hidden />,
  closeWindow: null,
  openRecent: <History size={16} aria-hidden />,
  save: <Save size={16} aria-hidden />,
  saveAs: null,
  exportPdf: <FileDown size={16} aria-hidden />,
  settings: <Settings size={16} aria-hidden />,
  exit: null,
};

/** What a chosen or dropped file is for: a dropped one asks first whether to replace or add. */
type ImportMode = 'replace' | 'add' | 'ask';

interface ReadImport {
  fileName: string;
  project: ProjectData;
  warnings: string[];
  /** Where it was read from, when Save can go back there (desktop). */
  file?: DocumentRef;
}

interface PendingImport extends ReadImport {
  /** Files on their way that were asked for up to this mark lose once it replaces the project. */
  since: number;
}

/** What waits for the answer about unsaved changes. */
interface Question {
  target: PendingImport | 'new';
  /** Name of the project that would be lost. */
  name: string;
  /** The mark of `target`, see `PendingImport`. */
  since: number;
}

/** The project of a file's text, ready to replace or join the current one, or why it cannot be read. */
function readImport(fileName: string, text: string, from?: DocumentRef): ReadImport | { error: string } {
  const result = parseProjectFile(text);
  if (!result.ok) return { error: result.error };
  // A repaired file holds more, or something else, than what is shown: Save must not write over it unasked
  const file = from && result.warnings.length > 0 ? { ...from, repaired: true } : from;
  return { fileName, project: result.project, warnings: result.warnings, file };
}

interface Message {
  kind: 'error' | 'warning' | 'info';
  text: string;
  /** What was repaired in a damaged file. */
  details?: string[];
  /** A warning that disappears by itself, as a hint does. */
  brief?: boolean;
  /** About a file on its way: it goes when that file is dropped. */
  arrival?: boolean;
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
 * the dialogs, drag-and-drop of project files and the status messages. It renders the menu bar it is part of.
 */
export default function FileMenu({ onExportPdf }: { onExportPdf: () => void }) {
  const { projectName, setProjectName, getProjectData, savedKey, file, unchecked, markSaved, ...project } = useProject();
  const { replaceProject, addProject, checkFile, restoredEarlier } = project;
  /** Undefined in a browser that only reads files and downloads them. */
  const projectFiles = getProjectFiles();
  const platform = getMenuPlatform();
  const entries = fileMenu(platform, projectFiles !== undefined);
  const { cover, customPages: currentPages, picturesLoading } = usePages();
  const { maps: currentMaps } = useOutputs();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLSpanElement | null>(null);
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
  const [fileQuestion, setFileQuestion] = useState<{
    question: FileQuestion;
    /** Asked while the window is being closed: it comes over whatever is open. */
    onTop: boolean;
    resolve: (answer: FileAnswer) => void;
  } | null>(null);
  /** The desktop window is being closed. */
  const closingWindow = useRef(false);
  /** The project the question on closing is about. */
  const closingName = useRef('');
  const [closeAsk, setCloseAsk] = useState<{
    name: string;
    lost: boolean;
    saving: boolean;
    resolve: (answer: CloseAnswer) => void;
  } | null>(null);
  /** Files of the recent files and of the system: the one that is being read or waits for a dialog to close. */
  const [arrivals] = useState(() => createArrivals<OpenResult>());
  /** It did wait, so it is read again: the file may have been saved since. */
  const waited = useRef(false);
  /** The next look whether the waiting file can be taken. */
  const retry = useRef<number | undefined>(undefined);
  /** Ends what is said about the files that are being read, by the order they were asked for. */
  const opening = useRef(new Map<number, () => void>());
  /** The question before closing says that the file of the project cannot be read. */
  const toldLost = useRef(false);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [savingForQuestion, setSavingForQuestion] = useState(false);
  const [message, setMessage] = useState<Message | null>(() =>
    restoredEarlier ? { kind: 'warning', text: RESTORED_NOTICE } : null,
  );
  /** Said as long as a file is being opened; another message covers it until it goes. */
  const [openingNote, setOpeningNote] = useState<Message | null>(null);
  const toast = message ?? openingNote;
  const [dragging, setDragging] = useState(false);
  const [recentFiles, setRecentFiles] = useState<RecentFile[]>([]);
  /** A recent file that was asked for and is not there. */
  const [gone, setGone] = useState<Extract<OpenResult, { status: 'missing' }> | null>(null);
  useEffect(() => {
    const desktop = getDesktop();
    desktop?.onRecentFiles(setRecentFiles);
    return () => desktop?.onRecentFiles(null);
  }, []);

  // The focus goes back to File: a dialog can also come from a dropped file or a shortcut, with no opener. Where
  // there is no File button it stays on the body, from which the shortcuts work too
  const focusMenu = () => {
    returnedAt.current = clock();
    triggerRef.current?.querySelector('button')?.focus();
  };

  /** The files asked for up to `mark` lose: something later has replaced the project. */
  const dropArriving = (mark = arrivals.mark()) => {
    arrivals.overtake(mark);
    for (const [order, end] of opening.current) if (order <= mark) end();
    if (arrivals.waiting()) return;
    window.clearTimeout(retry.current);
    waited.current = false;
    // That one waits for its turn is not true any more
    setMessage((current) => (current?.arrival ? null : current));
  };

  /** `since`: the mark of what replaces the project, see `PendingImport`. */
  const replaceNow = (project: ProjectData, from?: DocumentRef, isNew?: boolean, since?: number) => {
    if (since !== undefined) dropArriving(since);
    replaceCount.current += 1;
    boundFile.current = from;
    // Every change of the project is rendered at once, here and below: a file that waits can be taken right after
    // it, and has to be judged against the project as it then is, not as `latest` knew it at the last render
    flushSync(() => replaceProject(project, from, isNew));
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

  /** `replacedBefore` is `replaceCount` of the save: nothing is asked about a project that is gone. */
  const askAboutFile = async (question: FileQuestion, replacedBefore: number): Promise<FileAnswer> => {
    // Dialogs are not stacked; the one that waits for this save makes room itself. Closing cannot wait for the
    // others: its questions come on top of them
    while (!saving.current && !closingWindow.current && isModalOpen()) {
      await new Promise((resolve) => setTimeout(resolve, WAITING_MS));
    }
    if (replaceCount.current !== replacedBefore) {
      // Nothing to ask any more, but that it was not saved still needs saying
      const why =
        question.kind === 'changed' ? `"${question.name}" was changed outside this window.` : fileQuestionText(question);
      setMessage({ kind: 'error', text: `The project was not saved. ${why}` });
      return 'cancel';
    }
    return new Promise((resolve) => setFileQuestion({ question, onTop: closingWindow.current, resolve }));
  };

  /** Called by the press itself: "Save as" opens the picker of the browser, which needs it. */
  const answerFileQuestion = (answer: FileAnswer) => {
    setFileQuestion(null);
    // A dialog on top hands the focus back to what had it
    if (!fileQuestion?.onTop) focusMenu();
    fileQuestion?.resolve(answer);
  };

  const answerClose = (answer: CloseAnswer) => {
    if (!closeAsk || closeAsk.saving) return;
    // For Save the dialog stays, at work, until the file is written
    if (answer === 'save') setCloseAsk({ ...closeAsk, saving: true });
    else setCloseAsk(null);
    if (answer === 'cancel') closingWindow.current = false;
    closeAsk.resolve(answer);
  };

  /** The project as it is saved: a name still being typed counts, so it is committed first. */
  const takeSnapshot = (): ProjectData => {
    const typedName = readPendingProjectName(projectName);
    if (typedName) setProjectName(typedName);
    return { ...getProjectData(), ...(typedName ? { name: typedName } : {}) };
  };

  /** `note` is something to keep telling after the message of the import. */
  const finishImport = (file: PendingImport, mode: 'replace' | 'add', note = '') => {
    let cabling = '';
    if (mode === 'replace') replaceNow(file.project, file.file, undefined, file.since);
    else cabling = describeAddedCabling(flushSync(() => addProject(file.project)), file.fileName);
    const { patterns, canvases, surfaces, customPages } = file.project;
    const added = [formatScreenCount(patterns.length), formatCount(canvases.length, 'canvas', 'canvases')];
    // "Add" takes output maps only up to the limit, as it does custom pages
    const mapRoom = mode === 'add' ? Math.max(0, MAX_OUTPUT_MAPS - currentMaps.length) : MAX_OUTPUT_MAPS;
    const maps = Math.min(file.project.outputMaps.length, mapRoom);
    const mapsOver = file.project.outputMaps.length - maps;
    if (maps > 0) added.push(formatCount(maps, 'output map'));
    // An opened project always has a surface, so they are only worth a word when they are added to the others
    if (mode === 'add' && surfaces.length > 0) added.push(formatCount(surfaces.length, 'surface'));
    // "Add" takes pages only up to the limit
    const room = mode === 'add' ? Math.max(0, MAX_CUSTOM_PAGES - currentPages.length) : MAX_CUSTOM_PAGES;
    const pages = Math.min(customPages.length, room);
    const over = customPages.length - pages;
    if (pages > 0) added.push(formatCount(pages, 'custom page'));
    const limitNote =
      (mapsOver > 0 ? ` ${formatCount(mapsOver, 'output map')} did not fit. ${MAP_LIMIT_MESSAGE}` : '') +
      (over > 0 ? ` ${formatCount(over, 'custom page')} did not fit. ${PAGE_LIMIT_MESSAGE}` : '');
    // The reducer takes the cover of the file only into a project without cover pictures
    const coverNote =
      mode === 'add' && file.project.cover.pictures.length > 0
        ? cover.pictures.length > 0
          ? ' The cover of the current project was kept.'
          : ' The cover was taken from the file.'
        : '';
    const done = `${mode === 'replace' ? 'Opened' : 'Added'} ${joinList(added)} from "${cutFileName(file.fileName)}".`;
    const text = `${done}${cabling && ` ${cabling}`}${coverNote}${limitNote}`;
    setMessage({
      // What became of the cabling stays until it is read
      kind: file.warnings.length > 0 || note || mapsOver > 0 || cabling ? 'warning' : 'info',
      text: note ? `${note} ${text}` : text,
      details: file.warnings,
    });
    focusMenu();
  };

  const replaceWith = (target: Question['target'], since: number, note = '') => {
    if (target !== 'new') finishImport(target, 'replace', note);
    else {
      replaceNow(freshProject(), undefined, true, since);
      focusMenu();
    }
  };

  /**
   * Replaces the project at once, or asks first when that would lose changes. While the file of a restored project
   * has not answered, it is read first; `holds` is what that read found.
   */
  const requestReplace = (target: Question['target'], since: number, holds?: boolean) => {
    if (confirming.running()) return;
    const data = takeSnapshot();
    const bound = boundFile.current;
    const same = contentKey(data) === savedKey;
    if (same && unchecked && bound && holds === undefined) {
      const replacedBefore = replaceCount.current;
      confirming.run(
        () => within(readBack(bound.id), CLOSE_READ_MS),
        (back) => {
          if (replaceCount.current !== replacedBefore || isModalOpen()) return;
          latest.current.requestReplace(target, since, back?.file?.revision === bound.revision);
        },
      );
    } else if (same && holds !== false) replaceWith(target, since);
    else setQuestion({ target, name: data.name, since });
  };

  /** `from` is the file Save can write back to. */
  const takeText = (fileName: string, text: string, mode: ImportMode, since: number, from?: DocumentRef) => {
    const result = readImport(fileName, text, from);
    const read = 'error' in result ? result : { ...result, since };
    const take = () => {
      if ('error' in read) {
        setMessage({ kind: 'error', text: `Cannot import "${fileName}": ${read.error}` });
        return;
      }
      // The handlers of now, not of when the reading started: the project may have changed meanwhile
      if (mode === 'ask') setPending(read);
      else if (mode === 'add') latest.current.finishImport(read, 'add');
      else latest.current.requestReplace(read, since);
    };
    // A file that was chosen waits for New or Open to hear from its file, and for a dialog to close
    whenFree(() => confirming.running() || isModalOpen(), take, WAITING_MS);
  };

  const readFile = async (file: File, mode: ImportMode, since = arrivals.mark()) => {
    setMessage(null);
    if (file.size > MAX_PROJECT_BYTES) {
      setMessage({ kind: 'error', text: `"${file.name}" is too large to be a project file.` });
      return;
    }
    takeText(file.name, await file.text(), mode, since);
  };

  /** A file that was read by `projectFiles`; `since` is the mark of what asked for it. */
  const takeOpened = (opened: OpenResult, mode: ImportMode, since: number) => {
    if (opened.status === 'none') return;
    setMessage(null);
    if (opened.status === 'error') setMessage({ kind: 'error', text: opened.message });
    else if (opened.status === 'missing') setGone(opened);
    else {
      const save = runningSave.current;
      // Read while the file was being written: what was read may be what the save replaces
      if (save) {
        void save
          .then(() => projectFiles?.read(opened.id))
          .then((fresh) => latest.current.takeOpened(fresh ?? opened, mode, since));
        return;
      }
      const text = new TextDecoder().decode(opened.data);
      const from = { id: opened.id, name: opened.fileName, revision: opened.revision };
      takeText(opened.fileName, text, mode, since, from);
    }
  };

  /** The project of a file as it is now; null when it cannot be read. */
  const readBack = async (id: string): Promise<ReadImport | null> => {
    const opened = await projectFiles?.read(id).catch(() => undefined);
    if (opened?.status !== 'opened') return null;
    const from = { id: opened.id, name: opened.fileName, revision: opened.revision };
    const read = readImport(opened.fileName, new TextDecoder().decode(opened.data), from);
    return 'error' in read ? null : read;
  };

  /** A dropped file, read so that Save can write back to it where that is possible. */
  const takeDropped = async (file: File, item?: DataTransferItem) => {
    const since = arrivals.mark();
    // Without a way back to the file it is still read
    const opened = await projectFiles?.openDropped(file, item).catch(() => undefined);
    if (opened && opened.status !== 'none') latest.current.takeOpened(opened, 'ask', since);
    else await latest.current.readFile(file, 'ask', since);
  };

  const openPicker = async (mode: ImportMode) => {
    if (!projectFiles) {
      pickerMode.current = mode;
      inputRef.current?.click();
      return;
    }
    // The native dialog: a command of the system menu could not open the one of the page
    if (picking.current || confirming.running()) return;
    setMessage(null);
    const request = projectFiles.open();
    picking.current = request;
    let opened: Awaited<typeof request>;
    try {
      opened = await request;
    } catch {
      setMessage({ kind: 'error', text: 'The open dialog could not be shown.' });
      return;
    } finally {
      picking.current = null;
    }
    if (opened.status !== 'unavailable') latest.current.takeOpened(opened, mode, arrivals.mark());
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
    const replaced = () => replaceCount.current !== replacedBefore;
    // What an earlier save said must not stand for this one, which may be cancelled
    setMessage(null);
    const data = takeSnapshot();
    // Pictures without data are written as such: not while they are only on their way
    const missing = countMissingPictures(data);
    if (missing > 0 && picturesLoading) {
      setMessage({ kind: 'error', text: 'The pictures are still loading. Save again in a moment.' });
      return null;
    }
    const fileName = projectFileName(data.name);
    const toText = () => {
      try {
        return JSON.stringify(createProjectFile(data, new Date()), null, 2);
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
    const bound = boundFile.current;
    // A repaired file is treated like a .json: the first Save asks for a place
    let asNew = saveAs || bound?.repaired === true;
    // Writing over the file would take the pictures out of it, so this is asked before
    if (!asNew && missing > 0 && projectFiles && bound && isWritable(bound.name)) {
      const answer = await askAboutFile({ kind: 'incomplete', name: bound.name, count: missing }, replacedBefore);
      if (answer === 'cancel') return null;
      asNew = answer === 'saveAs';
    }
    let savedName: string | null = null;
    let savedFile: DocumentRef | undefined;
    /** A browser does not tell what became of a download. */
    let downloaded = false;
    try {
      // Nothing is awaited before this call unless a question was answered: a picker of the browser needs the press
      // that led here
      const result: FileSaveResult = projectFiles
        ? await projectFiles.save({
            id: bound?.id ?? null,
            revision: bound?.revision ?? null,
            suggestedName: fileName,
            saveAs: asNew,
            data: toBytes,
            ask: (question) => askAboutFile(question, replacedBefore),
          })
        : { status: 'unavailable' };
      if (result.status === 'error') throw new Error(result.message);
      if (result.status === 'refused') setMessage({ kind: 'warning', text: result.message });
      else if (result.status === 'saved') {
        savedFile = { id: result.id, name: result.fileName, revision: result.revision };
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
      // Also said for a project that was replaced meanwhile: a chosen file may be left empty
      setMessage({ kind: 'error', text });
      // The file may have been emptied, or is not the one of the project any more: then it is not saved
      if (bound && !replaced()) checkFile(bound);
      return null;
    }
    // Cancelled in a dialog, perhaps over a file that was changed or is gone
    if (savedName === null) {
      if (bound && !replaced()) checkFile(bound);
      return null;
    }
    // The snapshot, not the current state: what changed during the save stays unsaved
    writtenKey.current = contentKey(data);
    if (!replaced()) {
      boundFile.current = savedFile;
      flushSync(() => markSaved(data, savedFile));
    }
    const saved = downloaded ? `Download started: ${savedName}.` : `Project saved as ${savedName}.`;
    if (missing === 0) {
      setMessage({ kind: 'info', text: saved });
      return '';
    }
    // Stays until dismissed: the file holds less than the project should
    const are = missing === 1 ? 'is' : 'are';
    const note = `${formatCount(missing, 'picture')} ${are} missing and ${are} not in the file.`;
    const full = `${saved} ${note}`;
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
    let note = await saveAll();
    let { target } = question;
    const { since } = question;
    // The file to open may be the one just saved: it is read again
    if (note !== null && target !== 'new' && target.file) {
      const fresh = await latest.current.readBack(target.file.id);
      if (fresh) target = { ...fresh, since };
      else {
        const text = `The project was saved. "${target.fileName}" could not be read again, so it was not opened.`;
        setMessage({ kind: 'error', text });
        note = null;
      }
    }
    saving.current = false;
    setSavingForQuestion(false);
    setQuestion(null);
    // A cancelled or failed save keeps the project
    if (note === null) focusMenu();
    else replaceWith(target, since, note);
  };

  /** Says after a moment that a file is being opened; returns what ends that. */
  const sayOpening = (name: string | undefined) => {
    const text = `Opening ${name === undefined ? 'the file' : `"${name}"`}...`;
    const note: Message = { kind: 'info', text };
    const show = () => {
      setOpeningNote(note);
      // It takes the place of what was said before, but not of an error: that one stays until it is read
      setMessage((current) => (current?.kind === 'error' ? current : null));
    };
    const timer = window.setTimeout(show, OPENING_MS);
    return () => {
      window.clearTimeout(timer);
      setOpeningNote((current) => (current === note ? null : current));
    };
  };

  /**
   * A file of the recent files or of the system, which `read` gives. It is read first, so a missing one leaves the
   * project as it is. A drive that does not answer can take long: nothing waits for it.
   */
  const awaitFile = async (name: string | undefined, read: () => Promise<OpenResult>) => {
    const file = arrivals.ask();
    opening.current.set(file.order, sayOpening(name));
    const opened = await read().catch(() => undefined);
    opening.current.get(file.order)?.();
    opening.current.delete(file.order);
    if (!opened || opened.status === 'none' || !file.stands()) return;
    // What was asked for before is out, and so is what is said about it
    for (const [order, end] of opening.current) if (order < file.order) end();
    file.arrive(opened);
    latest.current.openWaiting();
  };

  /** An entry of the recent files. */
  const openRecent = (id: string) => {
    const desktop = getDesktop();
    if (!desktop || confirming.running()) return;
    setMessage(null);
    dropArriving();
    void awaitFile(recentFiles.find((entry) => entry.id === id)?.name, () => desktop.openRecentFile(id));
  };

  const run: Record<FileCommandId, () => void> = {
    new: () => {
      setMessage(null);
      requestReplace('new', arrivals.mark());
    },
    open: () => void openPicker('replace'),
    openRecent: () => {},
    addFromFile: () => void openPicker('add'),
    save: () => void save(),
    saveAs: () => void save(true),
    exportPdf: onExportPdf,
    settings: () => viewStore.setSettingsOpen(true),
    exit: () => getDesktop()?.closeWindow(),
    // The system menu closes the window by itself
    closeWindow: () => getDesktop()?.closeWindow(),
  };

  /** A dialog, or a save or open of this menu, that another command or file has to wait for. */
  const busy = () =>
    isModalOpen() || runningSave.current !== null || picking.current !== null || confirming.running();

  /** Takes the file that arrived, like Open, once nothing is in its way. */
  const openWaiting = () => {
    window.clearTimeout(retry.current);
    const opened = arrivals.waiting();
    if (!opened) return;
    // A missing file comes with a dialog, which waits as a file does
    if ((opened.status === 'opened' || opened.status === 'missing') && busy()) {
      waited.current = true;
      // True whether a dialog, a save or the wait of New or Open is in the way
      const text =
        opened.status === 'missing'
          ? `"${opened.fileName}" was not found. Details follow the current step.`
          : `"${opened.fileName}" opens after the current step.`;
      setMessage((current) => (current?.text === text ? current : { kind: 'warning', text, arrival: true }));
      retry.current = window.setTimeout(() => latest.current.openWaiting(), WAITING_MS);
      return;
    }
    if (opened.status === 'opened' && waited.current && projectFiles) {
      waited.current = false;
      void projectFiles.read(opened.id).then((fresh) => {
        // It may have been dropped, or a later file may have taken its place meanwhile
        if (arrivals.waiting() === opened && fresh.status !== 'none') arrivals.hold(fresh);
        latest.current.openWaiting();
      });
      return;
    }
    const since = arrivals.waitingOrder();
    arrivals.hold(null);
    waited.current = false;
    takeOpened(opened, 'replace', since);
  };

  /** "Don't save" on closing: the next start shows the file of the project, or a new one. */
  const discardChanges = async () => {
    const bound = boundFile.current;
    const back = bound ? await within(readBack(bound.id), CLOSE_READ_MS) : null;
    // The question did not say that all of the project would go: the window closes, and the autosave stays
    if (bound && !back && !toldLost.current) return;
    try {
      // Should the new one not fit, the next start is a new project rather than what was discarded
      localStorage.removeItem(AUTOSAVE_KEY);
    } catch {
      // Without storage there is nothing to discard
    }
    latest.current.replaceNow(back?.project ?? freshProject(), back?.file, !back);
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
    external: (name, read) => void awaitFile(name, read),
    settled: async () => {
      closingWindow.current = true;
      // Nothing opens into a window that is closing
      dropArriving();
      await picking.current?.catch(() => {});
      await runningSave.current;
      // Its question, if it has one, is then under the one on closing
      while (confirming.running()) await new Promise((resolve) => setTimeout(resolve, WAITING_MS));
    },
    state: async () => {
      const data = takeSnapshot();
      const changed = contentKey(data) !== savedKey;
      const bound = boundFile.current;
      // Also read where nothing changed, as long as the file of a restored project has not answered
      const back = bound && (changed || unchecked) ? await within(readBack(bound.id), CLOSE_READ_MS) : undefined;
      const unsaved = changed || (unchecked && bound !== undefined && back?.file?.revision !== bound.revision);
      toldLost.current = unsaved && bound !== undefined && !back;
      closingName.current = data.name;
      if (!unsaved) closingWindow.current = false;
      return { unsaved };
    },
    ask: () =>
      new Promise((resolve) =>
        setCloseAsk({ name: closingName.current, lost: toldLost.current, saving: false, resolve }),
      ),
    save: async () => {
      try {
        return (await saveAll()) !== null;
      } finally {
        closingWindow.current = false;
        setCloseAsk(null);
      }
    },
    discard: async () => {
      closingWindow.current = false;
      await discardChanges();
    },
  };
  const actions = useRef(desktopActions);

  const menuItems: MenuEntry[] = entries.map((entry) => {
    if (entry.type === 'separator') return entry;
    const { id, label, shortcut } = entry;
    if (id === 'openRecent') {
      return {
        type: 'submenu',
        id,
        label,
        icon: ICONS[id],
        // As wide as File, whatever the names are
        menuClassName: 'min-w-60 max-w-60',
        onOpen: () => getDesktop()?.checkRecentFiles(),
        items: recentRows(recentFiles).map((row) =>
          row.type === 'separator'
            ? row
            : {
                ...row,
                onSelect: () => {
                  returnedAt.current = clock();
                  if (row.id === CLEAR_RECENT_ID) getDesktop()?.clearRecentFiles();
                  else latest.current.openRecent(row.id);
                },
              },
        ),
      };
    }
    return {
      type: 'item',
      id,
      label,
      shortcut,
      icon: ICONS[id],
      onSelect: () => {
        // The menu has just put the focus back on File
        returnedAt.current = clock();
        run[id]();
      },
    };
  });

  // Keep the latest handlers for the window listeners and for what finishes later
  const handlers = {
    readFile,
    takeOpened,
    takeDropped,
    finishImport,
    requestReplace,
    replaceNow,
    takeSnapshot,
    readBack,
    save,
    openWaiting,
    openRecent,
    run,
    entries,
  };
  const latest = useRef(handlers);
  // In the commit itself, so that `flushSync` leaves them up to date
  useLayoutEffect(() => {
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
    if (message?.kind !== 'info' && !message?.brief) return;
    const timer = setTimeout(() => setMessage(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  // What Edit could not do, shown where the other messages are
  useEffect(
    () => onEditNotice((text) => setMessage((current) => withHint<Message>(current, { kind: 'warning', text, brief: true }))),
    [],
  );

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={[...OPENABLE_EXTENSIONS, 'application/json'].join(',')}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // allow choosing the same file again
          if (file) void readFile(file, pickerMode.current);
        }}
      />
      {/* The desktop app on macOS has File in the system menu only */}
      {platform !== 'mac' && (
        // The keys of the menu pass through here too: React bubbles them out of its portal
        <span
          ref={triggerRef}
          className="inline-flex shrink-0"
          onKeyDownCapture={(e) => {
            const sinceOpenMs = clock() - returnedAt.current;
            if (isStrayKey({ sinceOpenMs, key: e.key, repeat: e.repeat })) e.preventDefault();
          }}
        >
          <MenuBar
            fileItems={menuItems}
            isFileShortcut={(e) => matchFileShortcut(e, isMacPlatform(), entries) !== null}
            // The command has just put the focus back on its button
            onReturn={() => {
              returnedAt.current = clock();
            }}
          />
        </span>
      )}

      {/* Outside the title bar, which is the drag region of the desktop app (see index.css) */}
      {createPortal(
        <div className="select-none">
          {toast && (
            <div
              role={toast.kind === 'info' ? 'status' : 'alert'}
              className={`fixed right-4 bottom-4 z-50 flex max-w-md items-start gap-3 rounded-panel border bg-raised p-3 text-body shadow-popover ${MESSAGE_CLASS[toast.kind]}`}
            >
              <div className="min-w-0 flex-1">
                <p className="break-words">{toast.text}</p>
                {toast.details && toast.details.length > 0 && (
                  // Focusable, so a long list can be scrolled from the keyboard
                  <ul
                    tabIndex={0}
                    aria-label="Import warnings"
                    className="scroll-stable mt-1 max-h-32 list-disc pl-4 text-caption"
                  >
                    {toast.details.map((w, i) => (
                      <li key={i} className="break-words">
                        {w}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <IconButton
                label="Dismiss message"
                icon={<X size={16} aria-hidden />}
                onClick={() => (message ? setMessage(null) : setOpeningNote(null))}
              />
            </div>
          )}

          {/* One below the autosave warning of the app, which stays on top of the overlay */}
          {dragging && (
            <div className="pointer-events-none fixed inset-0 z-39 flex items-center justify-center border-4 border-dashed border-accent bg-primary/10">
              <p className="rounded-control bg-panel px-4 py-2 text-body text-fg">Drop a {PROJECT_FILE_EXTENSION} file to open it</p>
            </div>
          )}

          {pending && (!fileQuestion || fileQuestion.onTop) && (
            <Dialog
              key="import"
              title="Import project"
              onCancel={closeImport}
              description={
                <>
                  {pending.fileName} ("{pending.project.name}"): {formatScreenCount(pending.project.patterns.length)},{' '}
                  {formatCount(pending.project.canvases.length, 'canvas', 'canvases')}
                  {pending.project.outputMaps.length > 0 &&
                    `, ${formatCount(pending.project.outputMaps.length, 'output map')}`}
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
                    requestReplace(pending, pending.since);
                  }}
                >
                  Replace project
                </Button>
              </div>
            </Dialog>
          )}

          {gone && (!fileQuestion || fileQuestion.onTop) && (
            <MissingFileDialog
              key="gone"
              fileName={gone.fileName}
              folder={gone.folder}
              onRemove={() => {
                getDesktop()?.removeRecentFile(gone.recent);
                setGone(null);
                focusMenu();
              }}
              onKeep={() => {
                setGone(null);
                focusMenu();
              }}
            />
          )}

          {fileQuestion && (
            <FileQuestionDialog
              key={fileQuestion.question.kind}
              question={fileQuestion.question}
              onTop={fileQuestion.onTop}
              onAnswer={answerFileQuestion}
            />
          )}

          {question && (!fileQuestion || fileQuestion.onTop) && (
            <SaveChangesDialog
              key="question"
              name={question.name}
              saving={savingForQuestion}
              onSave={() => void saveAndGoOn()}
              onDontSave={() => {
                setQuestion(null);
                replaceWith(question.target, question.since);
              }}
              onCancel={closeQuestion}
            />
          )}

          {closeAsk && !fileQuestion && (
            <SaveChangesDialog
              key="closing"
              onTop
              name={closeAsk.name}
              lost={closeAsk.lost}
              saving={closeAsk.saving}
              onSave={() => answerClose('save')}
              onDontSave={() => answerClose('discard')}
              onCancel={() => answerClose('cancel')}
            />
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
