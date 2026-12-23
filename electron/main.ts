/** Desktop shell: one window that shows the built web app from app://, with no remote content. */
import { readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, protocol, screen, session, shell } from 'electron';
import { APP_ORIGIN, APP_SCHEME, CONTENT_SECURITY_POLICY, mimeType, resolveAppFile } from './appFiles.ts';
import { CHANNELS } from './channels.ts';
import { registerSaving } from './saving.ts';
import { MIN_WINDOW, parseWindowState, placeWindow, type WindowState } from './windowBounds.ts';

/** Address of the Vite dev server; ignored by a packaged app. */
const devUrl = app.isPackaged ? undefined : process.env['PIXELMAP_DEV_URL'];
const appUrl = devUrl ?? `${APP_ORIGIN}/index.html`;
const webRoot = join(__dirname, '..', 'dist');

/** The colors of --bg-app, --bg-panel and --text-2 (src/index.css), for what is drawn outside the page. */
const BACKGROUND = '#0d0d0f';
const TITLE_BAR = '#17171a';
const TITLE_SYMBOLS = '#a0a0ab';
/** The 44 px top bar without its bottom border, which stays visible under the window buttons. */
const TITLE_BAR_HEIGHT = 43;
const FLUSH_TIMEOUT_MS = 5000;

let mainWindow: BrowserWindow | null = null;
let quitting = false;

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
  // Only web links leave the app; never file: or a scheme of another program
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
}

const stateFile = () => join(app.getPath('userData'), 'window-state.json');

function readWindowState(): WindowState | null {
  try {
    return parseWindowState(readFileSync(stateFile(), 'utf8'));
  } catch {
    return null;
  }
}

function writeWindowState(window: BrowserWindow, maximized: boolean): void {
  const state: WindowState = { bounds: window.getNormalBounds(), maximized };
  try {
    writeFileSync(stateFile(), JSON.stringify(state));
  } catch {
    // The next start uses the default place
  }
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

  const window = new BrowserWindow({
    ...placeWindow(saved?.bounds, workAreas),
    minWidth: MIN_WINDOW.width,
    minHeight: MIN_WINDOW.height,
    show: false,
    backgroundColor: BACKGROUND,
    title: 'PixelMap Studio',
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

  window.once('ready-to-show', () => {
    if (saved?.maximized) window.maximize();
    window.show();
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
  let flushing = false;
  window.on('close', (event) => {
    writeWindowState(window, window.isMinimized() ? maximized : window.isMaximized());
    if (mayClose) return;
    event.preventDefault();
    if (flushing) return;
    flushing = true;
    void flushPage(window).then(() => {
      session.defaultSession.flushStorageData();
      mayClose = true;
      window.close();
      // The quit was cancelled by preventDefault above
      if (quitting) app.quit();
    });
  });
  window.on('closed', () => {
    mainWindow = null;
  });

  if (!app.isPackaged) {
    window.webContents.on('before-input-event', (_event, input) => {
      if (input.type === 'keyDown' && input.code === 'F12') window.webContents.toggleDevTools();
    });
  }

  void window.loadURL(appUrl);
}

function setMenu(): void {
  // Windows needs none: the edit shortcuts of text fields work without, and no key of the app is taken
  Menu.setApplicationMenu(
    process.platform === 'darwin'
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      : null,
  );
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
  if (process.platform === 'win32') app.setAppUserModelId('io.github.zapsyr.pixelmapstudio');

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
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
    registerSaving((event) => event.senderFrame !== null && isOwnUrl(event.senderFrame.url));
    setMenu();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

// Development keeps its data apart from the installed app
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', `${app.getPath('userData')} (dev)`);
}

// A second start only brings the first window forward
if (app.requestSingleInstanceLock()) start();
else app.quit();
