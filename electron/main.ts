/** Desktop shell: one window that shows the built web app from app://, with no remote content. */
import { readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, protocol, screen, session, shell, systemPreferences } from 'electron';
import type { CommandId } from '../src/lib/appCommands.ts';
import { APP_INFO } from '../src/lib/appInfo.ts';
import type { MenuState } from '../src/types/desktop.ts';
import { APP_ORIGIN, APP_SCHEME, CONTENT_SECURITY_POLICY, mimeType, resolveAppFile } from './appFiles.ts';
import { CHANNELS } from './channels.ts';
import { askPage, confirmClose, GONE, watchSteps } from './closing.ts';
import { createCommandQueue, worksWithoutWindow } from './commandQueue.ts';
import { contextMenuTemplate } from './contextMenu.ts';
import { bringForward, dialogOpen, watchDialogs } from './dialogs.ts';
import { isProjectFile } from './documents.ts';
import { userFiles } from './fileCalls.ts';
import {
  documentsStored,
  externalName,
  hasExternalProject,
  queueExternalProject,
  registerFiles,
  type ExternalProject,
} from './files.ts';
import { macMenu, parseMenuState } from './menu.ts';
import { projectFromArgv } from './openRequest.ts';
import { clearRecent, recentFiles, setCurrentRecent, watchRecent } from './recentFiles.ts';
import { registerSaving } from './saving.ts';
import { boundsToSave, MIN_WINDOW, parseWindowState, placeWindow, type WindowState } from './windowBounds.ts';

/** Address of the Vite dev server; ignored by a packaged app. */
const devUrl = app.isPackaged ? undefined : process.env['SCREENMAP_DEV_URL'];
const appUrl = devUrl ?? `${APP_ORIGIN}/index.html`;
const webRoot = join(__dirname, '..', 'dist');

/** The colors of --bg-app, --bg-panel and --text-2 (src/index.css), for what is drawn outside the page. */
const BACKGROUND = '#0d0d0f';
const TITLE_BAR = '#17171a';
const TITLE_SYMBOLS = '#a0a0ab';
/** The 44 px top bar without its bottom border, which stays visible under the window buttons. */
const TITLE_BAR_HEIGHT = 43;
/** How long Windows logging off waits for the page to store what it holds. */
const FLUSH_TIMEOUT_MS = 5000;
/** The autosave reaches the storage by another way than the message about it: it is given this long to arrive. */
const AUTOSAVE_FLUSH_MS = 200;
/** macOS reports each file of a multiple selection by itself: only the first one is opened. */
const SAME_SELECTION_MS = 500;
/** How long a quit waits for a file that is being written: longer than a share that is off takes to fail. */
const WRITE_LIMIT_MS = 30_000;

let mainWindow: BrowserWindow | null = null;
let quitting = false;
/** The window is being closed: a question may be open. */
let closing = false;
/** The first window is made; before that, a file to open only waits. */
let started = false;

function isOwnUrl(url: string): boolean {
  try {
    const { protocol: scheme, host } = new URL(url);
    const own = new URL(appUrl);
    return scheme === own.protocol && host === own.host;
  } catch {
    return false;
  }
}

function openExternal(url: string): void {
  // Only secure web links leave the app; never file: or a scheme of another program
  if (/^https:\/\//i.test(url)) void shell.openExternal(url);
}

const stateFile = () => join(app.getPath('userData'), 'window-state.json');

function readWindowState(): WindowState | null {
  try {
    return parseWindowState(readFileSync(stateFile(), 'utf8'));
  } catch {
    return null;
  }
}

function writeWindowState(bounds: WindowState['bounds'], maximized: boolean): void {
  const state: WindowState = { bounds, maximized };
  try {
    writeFileSync(stateFile(), JSON.stringify(state));
  } catch {
    // The next start uses the default place
  }
}

/** Tells the page that a file waits; it takes it once it is ready. */
function announceExternal(): void {
  if (mainWindow && !closing) mainWindow.webContents.send(CHANNELS.externalProject, externalName());
}

/** A project file the system asks to open. */
function openExternalProject(file: ExternalProject | null): void {
  if (file) {
    queueExternalProject(file);
    commands.fileFromSystem();
  }
  if (!started) return;
  if (!mainWindow) {
    createWindow();
    return;
  }
  // "Don't save" has hidden the window: it must not flash up, and it opens the file once that is done
  // A minimized window is not visible either, and comes up
  if (!closing || mainWindow.isVisible() || mainWindow.isMinimized()) bringForward(mainWindow);
  if (file) announceExternal();
}

/** What the page of the window has said for the system menu of macOS. */
let pageMenuState: MenuState | null = null;
/** The state the system menu was made from, so that it is only made anew for a change. */
let shownMenu = '';

/** Full screen on the way there or back counts as what it is going to be. */
let fullScreen = false;

/**
 * macOS: the system menu as things are now. Windows needs none: its menus are in the window, and the edit shortcuts
 * of text fields work without.
 */
function updateMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  const hasWindow = mainWindow !== null;
  const state = { hasWindow, fullScreen, systemDialog: dialogOpen(), page: pageMenuState, recent: recentFiles() };
  const key = JSON.stringify(state);
  if (key === shownMenu) return;
  shownMenu = key;
  const template = macMenu(state, {
    run: (id) => {
      runCommand(id);
      // The system has moved the check of a density by itself; the page says whether it took it
      if (id === 'densityComfortable' || id === 'densityCompact') {
        shownMenu = '';
        updateMenu();
      }
    },
    toggleFullScreen: () => toggleFullScreen(mainWindow),
    openLink: openExternal,
    // As a file from the Dock: also without a window, and asks about unsaved changes as Open does
    openRecent: (id) => openExternalProject({ recent: id }),
    clearRecent,
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function toggleFullScreen(window: BrowserWindow | null): void {
  window?.setFullScreen(!window.isFullScreen());
}

const commands = createCommandQueue((id) => mainWindow?.webContents.send(CHANNELS.command, id));

/** With no window New and Open make one, and are done once its page is ready. */
function runCommand(id: CommandId): void {
  if (closing) return;
  if (!mainWindow) {
    if (!worksWithoutWindow(id)) return;
    createWindow();
  } else if (mainWindow.isMinimized()) mainWindow.restore();
  commands.run(id);
}

/**
 * The page checks View > Full screen, and on macOS keeps room for the traffic lights, which full screen does not
 * have.
 */
function reportFullScreen(window: BrowserWindow): void {
  const tell = (full: boolean) => {
    // The window can leave full screen on its way out
    if (window.isDestroyed()) return;
    fullScreen = full;
    updateMenu();
    window.webContents.send(CHANNELS.fullScreen, full);
  };
  window.on('enter-full-screen', () => tell(true));
  window.on('leave-full-screen', () => tell(false));
  // Also a page that is loaded anew, or for a window that is in full screen by then
  window.webContents.on('did-finish-load', () => tell(window.isFullScreen()));
}

/** A right click opens nothing by itself in Electron. */
function addContextMenu(window: BrowserWindow): void {
  window.webContents.on('context-menu', (_event, params) => {
    const template = contextMenuTemplate(params, process.platform);
    if (template.length === 0) return;
    Menu.buildFromTemplate(template).popup({
      window,
      // With its frame macOS adds Writing Tools, AutoFill and Services
      ...(params.frame && { frame: params.frame }),
      x: params.x,
      y: params.y,
      sourceType: params.menuSourceType,
    });
  });
}

/** Asks the page to store what it still holds, and waits for the answer. */
function flushPage(window: BrowserWindow): Promise<void> {
  const contents = window.webContents;
  if (contents.isDestroyed() || contents.isCrashed()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      ipcMain.removeListener(CHANNELS.flushed, onFlushed);
      resolve();
    };
    const onFlushed = (event: Electron.IpcMainEvent) => {
      if (event.sender === contents) done();
    };
    const timer = setTimeout(done, FLUSH_TIMEOUT_MS);
    ipcMain.on(CHANNELS.flushed, onFlushed);
    contents.send(CHANNELS.flush);
  });
}

function createWindow(): void {
  const saved = readWindowState();
  const primary = screen.getPrimaryDisplay();
  const workAreas = [primary, ...screen.getAllDisplays().filter((d) => d.id !== primary.id)].map((d) => d.workArea);
  const custom = process.platform === 'win32' || process.platform === 'darwin';

  const place = placeWindow(saved?.bounds, workAreas);

  const window = new BrowserWindow({
    ...place,
    minWidth: MIN_WINDOW.width,
    minHeight: MIN_WINDOW.height,
    show: false,
    backgroundColor: BACKGROUND,
    title: 'ScreenMap Studio',
    // A packaged app takes the icon of its executable
    ...(!app.isPackaged && process.platform === 'win32' && { icon: join(__dirname, '..', 'build/icons/icon.ico') }),
    ...(custom && {
      titleBarStyle: 'hidden' as const,
      titleBarOverlay: { color: TITLE_BAR, symbolColor: TITLE_SYMBOLS, height: TITLE_BAR_HEIGHT },
      trafficLightPosition: { x: 16, y: 15 },
    }),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
      // The spell checker downloads its dictionaries
      spellcheck: false,
    },
  });
  mainWindow = window;
  // A window made while a quit waits for a write (see will-quit) calls the quit off
  quitting = false;
  // The constructor reads the size back and sets it again several times, and at a scaling such as 125% each round
  // makes it larger (boundsToSave in windowBounds.ts). Set once from our own numbers it is off by 2 px at most
  window.setBounds(place);
  const placed = window.getNormalBounds();
  reportFullScreen(window);
  addContextMenu(window);

  window.once('ready-to-show', () => {
    if (saved?.maximized) window.maximize();
    window.show();
    commands.windowShown();
  });
  window.webContents.on('did-navigate', () => {
    commands.pageGone();
    pageMenuState = null;
    updateMenu();
  });

  // A minimized window does not say that it was maximized before
  let maximized = false;
  window.on('maximize', () => {
    maximized = true;
  });
  window.on('unmaximize', () => {
    maximized = false;
  });

  let mayClose = false;
  const checkStep = watchSteps(window);

  // Also after Cmd+Q: the app stays, and a file that waited is opened
  const stay = () => {
    quitting = false;
    closing = false;
    announceExternal();
  };

  const close = async () => {
    let outcome = await confirmClose(window);
    if (outcome === 'stay') return stay();
    if (window.isDestroyed()) return;
    if (outcome === 'close' || outcome === 'blank') {
      const flushed = await askPage(window, {
        send: () => window.webContents.send(CHANNELS.flush),
        reply: CHANNELS.flushed,
      });
      if (flushed === GONE) outcome = 'gone';
    }
    session.defaultSession.flushStorageData();
    await documentsStored();
    // A file was double-clicked during the question: closing now would lose it
    if (outcome === 'close' && hasExternalProject()) {
      bringForward(window);
      return stay();
    }
    mayClose = true;
    // A page that was given up on may never answer `close`
    if (outcome === 'gone') window.destroy();
    else window.close();
    // The quit was cancelled by preventDefault below
    if (quitting) app.quit();
  };

  window.on('close', (event) => {
    writeWindowState(
      boundsToSave(window.getNormalBounds(), place, placed),
      window.isMinimized() ? maximized : window.isMaximized(),
    );
    if (mayClose) return;
    event.preventDefault();
    if (closing) {
      // No second question; asks only if the page stopped answering in the middle of a step
      void checkStep();
      return;
    }
    closing = true;
    void close().catch(() => {
      closing = false;
    });
  });
  window.on('closed', () => {
    mainWindow = null;
    closing = false;
    commands.windowClosed();
    pageMenuState = null;
    fullScreen = false;
    setCurrentRecent(undefined);
    updateMenu();
  });
  updateMenu();

  // Windows logs off or shuts down: no question, only the autosave. The project stays unsaved
  const store = () => void flushPage(window).then(() => session.defaultSession.flushStorageData());
  window.on('query-session-end', store);
  window.on('session-end', store);

  if (!app.isPackaged) {
    window.webContents.on('before-input-event', (_event, input) => {
      if (input.type === 'keyDown' && input.code === 'F12') window.webContents.toggleDevTools();
    });
  }

  void window.loadURL(appUrl);
}

function setUpMac(): void {
  // Without this AppKit may add a full screen item of its own to View
  systemPreferences.setUserDefault('NSFullScreenMenuItemEverywhere', 'boolean', false);
  app.setAboutPanelOptions({
    applicationName: APP_INFO.name,
    applicationVersion: APP_INFO.version,
    copyright: APP_INFO.copyright,
  });
}

function serveApp(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const file = resolveAppFile(webRoot, request.url);
    if (file) {
      try {
        return new Response(await readFile(file), {
          headers: {
            'Content-Type': mimeType(file),
            'Content-Security-Policy': CONTENT_SECURITY_POLICY,
            'X-Content-Type-Options': 'nosniff',
          },
        });
      } catch {
        // Answered below
      }
    }
    return new Response('Not found', { status: 404 });
  });
}

function start(): void {
  app.enableSandbox();
  // The app loads nothing from the network, so Chromium need not look for a proxy there
  app.commandLine.appendSwitch('no-proxy-server');
  nativeTheme.themeSource = 'dark';
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } },
  ]);
  if (process.platform === 'win32') app.setAppUserModelId('io.github.zapsyr.screenmapstudio');

  app.on('second-instance', (_event, argv, workingDirectory, data) => {
    // The arguments as the second start had them; Chromium may reorder those of `argv`
    const own = (data as { argv?: unknown } | null)?.argv;
    openExternalProject(projectFromArgv(own ?? argv, workingDirectory));
  });
  let lastOpenFile = 0;
  // macOS, also before the app is ready
  app.on('open-file', (event, path) => {
    event.preventDefault();
    if (!isProjectFile(path) || Date.now() - lastOpenFile < SAME_SELECTION_MS) return;
    lastOpenFile = Date.now();
    openExternalProject(path);
  });
  // Windows: the file of a double click is an argument
  const first = projectFromArgv(process.argv, process.cwd());
  if (first) queueExternalProject(first);
  ipcMain.on(CHANNELS.closeWindow, (event) => {
    if (event.senderFrame && isOwnUrl(event.senderFrame.url)) BrowserWindow.fromWebContents(event.sender)?.close();
  });
  ipcMain.on(CHANNELS.commandsReady, (event) => {
    if (event.sender === mainWindow?.webContents) commands.pageListens();
  });
  ipcMain.on(CHANNELS.menuState, (event, state) => {
    if (event.sender !== mainWindow?.webContents) return;
    pageMenuState = parseMenuState(state);
    updateMenu();
  });
  // Chromium holds localStorage back for seconds, longer after many writes: a killed app would lose that
  ipcMain.on(CHANNELS.autosaved, (event) => {
    if (event.sender !== mainWindow?.webContents) return;
    setTimeout(() => session.defaultSession.flushStorageData(), AUTOSAVE_FLUSH_MS);
  });
  // Edit > Paste into a text field: the page is refused the clipboard (see the permission handlers below)
  ipcMain.on(CHANNELS.paste, (event) => {
    if (event.sender === mainWindow?.webContents) event.sender.paste();
  });
  ipcMain.on(CHANNELS.toggleFullScreen, (event) => {
    if (event.senderFrame && isOwnUrl(event.senderFrame.url)) toggleFullScreen(BrowserWindow.fromWebContents(event.sender));
  });
  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('will-quit', (event) => {
    // Nothing is waited for but a write: a look or an open that hangs on a share ends with its process
    if (!userFiles.writing()) {
      userFiles.stop();
      return;
    }
    // Until the quit goes on this is a whole instance: a second start is handed to it and gets a window
    event.preventDefault();
    void userFiles.written(WRITE_LIMIT_MS).then(() => {
      if (BrowserWindow.getAllWindows().length > 0) return;
      userFiles.stop();
      app.quit();
    });
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      // A reload of the app itself (the dev server does it) is the only navigation
      if (isOwnUrl(url)) return;
      event.preventDefault();
      openExternal(url);
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });

  void app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    serveApp();
    const isTrusted = (event: Pick<Electron.IpcMainInvokeEvent, 'senderFrame'>) =>
      event.senderFrame !== null && isOwnUrl(event.senderFrame.url);
    registerSaving(isTrusted);
    registerFiles(isTrusted);
    if (process.platform === 'darwin') setUpMac();
    watchDialogs(updateMenu);
    watchRecent(() => {
      mainWindow?.webContents.send(CHANNELS.recentFiles, recentFiles());
      updateMenu();
    });
    updateMenu();
    createWindow();
    started = true;
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

// Development keeps its data apart from the installed app
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', `${app.getPath('userData')} (dev)`);
}

// A second start hands its file to the first one and brings that forward
if (app.requestSingleInstanceLock({ argv: process.argv })) start();
else app.quit();
