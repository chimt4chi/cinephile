// Cinephile for Windows: shows the built web app (dist/) in its own window.
import { app, BrowserWindow, Menu, ipcMain, nativeTheme, protocol, screen, session, shell, webFrameMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { APP_ORIGIN, APP_SCHEME, isAppUrl, isExternalAllowed, resolveAppFile } from './guard.js';
import { cancelUpdate, downloadUpdate, runInstaller, latestRelease } from './updater.js';

const DIST = path.join(import.meta.dirname, '..', 'dist');
const BACKGROUND = { dark: '#121113', light: '#f7f5f2' };
const DEFAULT_SIZE = { width: 1280, height: 800 };
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
// What the page and the embedded player may use; camera, notifications etc. are refused
const PERMISSIONS = new Set(['fullscreen', 'mediaKeySystem']);

const playerScript = fs.readFileSync(path.join(DIST, 'player-frame.js'), 'utf8');

let win = null;
// An update downloaded in the background is installed when the app is closed
let installOnQuit = false;

// A real origin (not file://) so storage, modules and fetch behave as on the web
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// ---- Window size and position, remembered between launches ------------------------------
const stateFile = () => path.join(app.getPath('userData'), 'window.json');

function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const { x, y, width, height } = s.bounds;
    if (![x, y, width, height].every(Number.isFinite)) return { theme: s.theme };
    // A monitor may have been unplugged since
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      x < a.x + a.width - 80 && x + width > a.x + 80 && y >= a.y - 10 && y < a.y + a.height - 40);
    return visible ? s : { theme: s.theme, maximized: s.maximized };
  } catch {
    return {};
  }
}

function saveState() {
  const state = { bounds: win.getNormalBounds(), maximized: win.isMaximized(), theme: nativeTheme.themeSource };
  try {
    fs.writeFileSync(stateFile(), JSON.stringify(state));
  } catch (error) {
    console.warn('Window position not saved:', error.message);
  }
}

// ---- Navigation -------------------------------------------------------------------------
function goBack() {
  if (win?.webContents.navigationHistory.canGoBack()) win.webContents.navigationHistory.goBack();
}

function goForward() {
  if (win?.webContents.navigationHistory.canGoForward()) win.webContents.navigationHistory.goForward();
}

/** Never shown; it only provides the keyboard shortcuts. */
function shortcutMenu() {
  return Menu.buildFromTemplate([{
    label: 'Cinephile',
    submenu: [
      { label: 'Back', accelerator: 'Alt+Left', click: goBack },
      { label: 'Forward', accelerator: 'Alt+Right', click: goForward },
      { role: 'reload' },
      { role: 'togglefullscreen', accelerator: 'F11' },
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomIn', accelerator: 'CommandOrControl+=' },
      { role: 'zoomOut' },
      { role: 'quit', accelerator: 'CommandOrControl+Q' },
    ],
  }]);
}

function createWindow() {
  const state = readState();
  const theme = state.theme === 'light' ? 'light' : 'dark';
  nativeTheme.themeSource = theme;

  win = new BrowserWindow({
    ...DEFAULT_SIZE,
    ...state.bounds,
    minWidth: 480,
    minHeight: 480,
    title: 'Cinephile',
    backgroundColor: BACKGROUND[theme],
    show: false,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.setMenuBarVisibility(false);
  if (state.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', saveState);
  win.on('closed', () => { win = null; });
  // The back / forward buttons on a mouse
  win.on('app-command', (_event, command) => {
    if (command === 'browser-backward') goBack();
    else if (command === 'browser-forward') goForward();
  });

  const { webContents } = win;
  // The embedded player opens ad popups and tries to redirect the whole window: refuse both
  webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalAllowed(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event) => {
    if (isAppUrl(event.url)) return;
    event.preventDefault();
    if (isExternalAllowed(event.url)) shell.openExternal(event.url);
  });
  webContents.on('will-redirect', (event) => {
    if (event.isMainFrame && !isAppUrl(event.url)) event.preventDefault();
  });

  // Hides text the player lays over the video (see public/player-frame.js). The player moves
  // between domains, so every embedded frame gets it; it does nothing where there is no video.
  webContents.on('did-frame-navigate', (_event, _url, _code, _status, isMainFrame, processId, routingId) => {
    if (isMainFrame) return;
    webFrameMain.fromId(processId, routingId)?.executeJavaScript(playerScript).catch(() => {});
  });

  win.loadURL(`${APP_ORIGIN}/`);
}

// ---- Page requests ----------------------------------------------------------------------
const fromApp = (event) => isAppUrl(event.senderFrame?.url || '');

function registerIpc() {
  ipcMain.on('theme', (event, theme) => {
    if (!fromApp(event) || !BACKGROUND[theme]) return;
    nativeTheme.themeSource = theme; // also colours the title bar
    win?.setBackgroundColor(BACKGROUND[theme]);
  });
  const handle = (channel, fn) => ipcMain.handle(channel, (event) => {
    if (!fromApp(event)) throw new Error('Not allowed');
    return fn(event);
  });
  handle('update:latest', () => latestRelease());
  const download = (event) => {
    installOnQuit = false;
    return downloadUpdate({
      installedVersion: app.getVersion(),
      dir: path.join(app.getPath('temp'), 'cinephile-update'),
      onProgress: (progress) => {
        if (!event.sender.isDestroyed()) event.sender.send('update:progress', progress);
      },
    });
  };
  handle('update:download', download);
  handle('update:prepare', async (event) => {
    if (!app.isPackaged) return false;
    await download(event);
    installOnQuit = true;
    return true;
  });
  handle('update:cancel', () => cancelUpdate());
  handle('update:install', async () => {
    installOnQuit = false;
    await runInstaller();
    app.quit();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('com.cinephile.desktop');
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', (event) => {
    if (!installOnQuit) return;
    installOnQuit = false;
    event.preventDefault();
    runInstaller({ reopen: false }).catch(error => console.warn('Update not installed:', error.message)).finally(() => app.quit());
  });

  app.whenReady().then(() => {
    protocol.handle(APP_SCHEME, async (request) => {
      const file = resolveAppFile(DIST, request.url);
      if (!file) return new Response('Not found', { status: 404 });
      try {
        const body = await fs.promises.readFile(file);
        const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
        return new Response(body, { headers: { 'Content-Type': type } });
      } catch {
        return new Response('Not found', { status: 404 });
      }
    });

    const { defaultSession } = session;
    defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(PERMISSIONS.has(permission)));
    defaultSession.setPermissionCheckHandler((_wc, permission) => PERMISSIONS.has(permission));
    // Nothing in the app downloads through the page, so a download is always the player's ads
    defaultSession.on('will-download', (event) => event.preventDefault());

    Menu.setApplicationMenu(shortcutMenu());
    registerIpc();
    createWindow();
  });
}
