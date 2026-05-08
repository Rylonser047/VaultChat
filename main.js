'use strict';

const {
  app, BrowserWindow, Menu, Tray, nativeImage,
  shell, ipcMain, Notification, dialog,
} = require('electron');
const path   = require('path');
const fs     = require('fs');
const crypto = require('crypto');
const http   = require('http');

// ── Constants ─────────────────────────────────────────────────────────────────

const isDev     = !app.isPackaged;
const APP_PORT  = 3001;
const DEV_PORT  = 5173;
const LOAD_PORT = isDev ? DEV_PORT : APP_PORT;

// ── Paths ─────────────────────────────────────────────────────────────────────

const userData        = app.getPath('userData');
const configFile      = path.join(userData, 'config.json');
const dbFile          = path.join(userData, 'vaultchat.db');
const windowStateFile = path.join(userData, 'window-state.json');
const clientBuild     = isDev ? null : path.join(__dirname, 'client', 'build');

// ── Persistent secrets ────────────────────────────────────────────────────────

function loadOrCreateConfig() {
  try {
    if (fs.existsSync(configFile)) {
      const cfg = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      if (cfg.JWT_SECRET && cfg.SESSION_SECRET) return cfg;
    }
  } catch { /* fall through */ }

  const cfg = {
    JWT_SECRET:     crypto.randomBytes(64).toString('hex'),
    SESSION_SECRET: crypto.randomBytes(64).toString('hex'),
    createdAt:      new Date().toISOString(),
  };
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(configFile, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  return cfg;
}

// ── Embedded Express server ───────────────────────────────────────────────────

function startServer(cfg) {
  // Set env vars BEFORE requiring server — dotenv.config() won't override pre-set vars
  Object.assign(process.env, {
    NODE_ENV:                'production',
    PORT:                    String(APP_PORT),
    JWT_SECRET:              cfg.JWT_SECRET,
    SESSION_SECRET:          cfg.SESSION_SECRET,
    DB_PATH:                 dbFile,
    CLIENT_ORIGIN:           `http://localhost:${LOAD_PORT}`,
    RATE_LIMIT_MAX_REQUESTS: '1000',   // more permissive on desktop
    SESSION_TTL_HOURS:       '720',    // 30-day sessions on desktop
    ...(clientBuild ? { CLIENT_BUILD_PATH: clientBuild } : {}),
  });

  try {
    require('./server/index');
  } catch (err) {
    console.error('[main] Server require failed:', err);
    throw err;
  }
}

// ── Wait for server to be ready ───────────────────────────────────────────────

function waitForServer(timeout = 15_000) {
  return new Promise((resolve, reject) => {
    const url      = `http://localhost:${APP_PORT}/api/health`;
    const deadline = Date.now() + timeout;

    function probe() {
      http.get(url, () => resolve()).on('error', () => {
        if (Date.now() >= deadline) return reject(new Error('Server start timeout'));
        setTimeout(probe, 300);
      });
    }
    probe();
  });
}

// ── Window state ──────────────────────────────────────────────────────────────

function loadWindowState() {
  const defaults = { width: 1280, height: 800 };
  try {
    if (fs.existsSync(windowStateFile))
      return { ...defaults, ...JSON.parse(fs.readFileSync(windowStateFile, 'utf8')) };
  } catch { /* use defaults */ }
  return defaults;
}

function saveWindowState(win) {
  if (!win || win.isMinimized() || win.isMaximized()) return;
  try { fs.writeFileSync(windowStateFile, JSON.stringify(win.getBounds())); } catch { /* ignore */ }
}

// ── App icon ──────────────────────────────────────────────────────────────────

function getIconPath() {
  const base = app.isPackaged
    ? path.join(process.resourcesPath, 'assets')
    : path.join(__dirname, 'assets');
  const exts = process.platform === 'darwin' ? ['icns', 'png']
    : process.platform === 'win32' ? ['ico', 'png'] : ['png'];
  for (const ext of exts) {
    const p = path.join(base, `icon.${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// ── Main window ───────────────────────────────────────────────────────────────

let mainWindow = null;
let tray       = null;

function createWindow() {
  const state    = loadWindowState();
  const iconPath = getIconPath();

  mainWindow = new BrowserWindow({
    ...state,
    minWidth:  900,
    minHeight: 600,
    title:     'VaultChat',
    icon:      iconPath || undefined,
    backgroundColor: '#0a0a0a',
    // macOS: frameless feel with native traffic lights
    titleBarStyle:        process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 20 },
    show: false,  // shown in ready-to-show to prevent white flash
    webPreferences: {
      preload:                     path.join(__dirname, 'preload.js'),
      contextIsolation:            true,
      nodeIntegration:             false,
      sandbox:                     true,
      webSecurity:                 true,
      allowRunningInsecureContent: false,
      devTools:                    isDev,
    },
  });

  // Show once content is painted — eliminates white flash on startup
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
    if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });

  // Persist window bounds
  ['resize', 'move'].forEach((evt) =>
    mainWindow.on(evt, () => saveWindowState(mainWindow))
  );

  // Minimize-to-tray instead of quitting
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
      if (process.platform === 'darwin') app.dock?.hide();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });

  // External links → system browser; same-origin → allow
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const isLocal = url.startsWith(`http://localhost:${APP_PORT}`) ||
                    url.startsWith(`http://localhost:${DEV_PORT}`);
    if (!isLocal) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Content-Security-Policy header injection
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, cb) => {
    const local = `http://localhost:${APP_PORT} http://localhost:${DEV_PORT}`;
    const ws    = `ws://localhost:${APP_PORT} ws://localhost:${DEV_PORT}`;
    cb({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          `default-src 'self' ${local};` +
          `script-src 'self' 'unsafe-inline' 'unsafe-eval' ${local};` +
          `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;` +
          `font-src 'self' data: https://fonts.gstatic.com;` +
          `img-src 'self' data: blob: ${local};` +
          `connect-src 'self' ${local} ${ws};`,
        ],
      },
    });
  });

  mainWindow.loadURL(`http://localhost:${LOAD_PORT}`);
}

// ── System tray ───────────────────────────────────────────────────────────────

function createTray() {
  const iconPath = getIconPath();
  const icon = iconPath
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();

  tray = new Tray(icon);
  tray.setToolTip('VaultChat — Encrypted Chat & Vault');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open VaultChat',
      click: () => {
        mainWindow?.show();
        mainWindow?.focus();
        if (process.platform === 'darwin') app.dock?.show();
      },
    },
    { type: 'separator' },
    { label: `v${app.getVersion()}`, enabled: false },
    { type: 'separator' },
    { label: 'Quit VaultChat', click: () => { app.isQuitting = true; app.quit(); } },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => { mainWindow?.show(); mainWindow?.focus(); });
}

// ── Application menu ──────────────────────────────────────────────────────────

function buildAppMenu() {
  const mac = process.platform === 'darwin';
  const template = [
    ...(mac ? [{
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    }] : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        ...(isDev ? [{ role: 'toggleDevTools' }] : []),
        { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(mac ? [{ type: 'separator' }, { role: 'front' }] : [{ role: 'close' }]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ── IPC handlers ──────────────────────────────────────────────────────────────

function setupIPC() {
  // Desktop notification (new message in background)
  ipcMain.on('notify', (_e, { title, body }) => {
    if (!mainWindow?.isFocused() && Notification.isSupported()) {
      const iconPath = getIconPath();
      const n = new Notification({ title, body, ...(iconPath ? { icon: iconPath } : {}) });
      n.on('click', () => { mainWindow?.show(); mainWindow?.focus(); });
      n.show();
    }
  });

  // Open external URL safely
  ipcMain.on('open-external', (_e, url) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });

  // App metadata
  ipcMain.handle('get-app-info', () => ({
    version:    app.getVersion(),
    platform:   process.platform,
    isPackaged: app.isPackaged,
    userData,
  }));

  // Native file-picker for vault export/import
  ipcMain.handle('show-open-dialog', (_e, opts) =>
    mainWindow ? dialog.showOpenDialog(mainWindow, opts) : { canceled: true }
  );
  ipcMain.handle('show-save-dialog', (_e, opts) =>
    mainWindow ? dialog.showSaveDialog(mainWindow, opts) : { canceled: true }
  );

  // Bring window forward (e.g. on new message received in background)
  ipcMain.on('focus-window', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// ── Single-instance guard ─────────────────────────────────────────────────────

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); process.exit(0); }

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

// ── Deep-link protocol: vaultchat:// ─────────────────────────────────────────

app.setAsDefaultProtocolClient('vaultchat');
app.on('open-url', (_e, url) => {
  mainWindow?.webContents.send('deep-link', url);
});

// ── Bootstrap ─────────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  const cfg = loadOrCreateConfig();

  try {
    startServer(cfg);
    await waitForServer();
  } catch (err) {
    await dialog.showMessageBox({
      type:    'error',
      title:   'VaultChat — Startup Error',
      message: 'The embedded server failed to start.',
      detail:  err.message + '\n\nPlease restart the application.',
      buttons: ['OK'],
    });
    app.quit();
    return;
  }

  buildAppMenu();
  createWindow();
  createTray();
  setupIPC();

  // macOS dock click → reopen window
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      mainWindow?.show();
      app.dock?.show();
    }
  });
});

app.on('window-all-closed', () => {
  // Stay alive in system tray on all platforms.
  // Quit only when app.isQuitting = true (tray menu / Cmd+Q).
});

app.on('before-quit', () => { app.isQuitting = true; });
