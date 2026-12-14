import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { callApi, createApi } from './api';
import { Vault } from './vault';

// Data folder: %APPDATA%\dentivo (a separate one while developing, so tries never touch real data).
const dev = !app.isPackaged;
const dataDir = process.env.DENTIVO_DATA_DIR || join(app.getPath('appData'), dev ? 'dentivo-dev' : 'dentivo');

if (!app.requestSingleInstanceLock()) app.quit();

let vault: Vault;

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'dentivo',
    backgroundColor: '#f4f6f6',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  // Nothing opens inside the app: no navigation, no new windows (links go to the browser).
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  if (dev && process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
  return win;
}

app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

void app.whenReady().then(() => {
  vault = new Vault({ dataDir, dev });
  const api = createApi(vault);
  ipcMain.handle('dentivo', (event, method: string, args: unknown[]) => {
    if (event.senderFrame?.parent !== null) return { ok: false, error: { code: 'unknown', message: 'Nepoznat poziv.' } };
    return callApi(api, method, args);
  });
  createWindow();
});

app.on('window-all-closed', () => {
  vault?.close();
  app.quit();
});
