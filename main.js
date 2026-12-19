// Proceso principal de PREDIUM ERP (Electron)
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

// Los datos locales (sesión y preferencias) siguen en la carpeta de la versión anterior,
// así el cambio de nombre a PREDIUM ERP no obliga a iniciar sesión de nuevo.
app.setPath('userData', path.join(app.getPath('appData'), 'Control de lotes'));
const { autoUpdater } = require('electron-updater');

let win = null;
const savedPaths = new Set(); // solo se pueden abrir archivos que el propio programa guardó

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    title: 'PREDIUM ERP',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));

  // Los enlaces externos se abren en el navegador, nunca dentro del programa
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) {
      e.preventDefault();
      if (/^https:\/\//i.test(url)) shell.openExternal(url);
    }
  });
}

// Menú mínimo en español
function buildMenu() {
  const template = [
    {
      label: 'Archivo',
      submenu: [
        { label: 'Buscar actualizaciones', click: () => checkForUpdates(true) },
        { type: 'separator' },
        { role: 'quit', label: 'Salir' }
      ]
    },
    {
      label: 'Ver',
      submenu: [
        { role: 'reload', label: 'Recargar' },
        { role: 'resetZoom', label: 'Tamaño normal' },
        { role: 'zoomIn', label: 'Acercar' },
        { role: 'zoomOut', label: 'Alejar' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Pantalla completa' },
        { role: 'toggleDevTools', label: 'Herramientas de desarrollo', visible: !app.isPackaged }
      ]
    },
    {
      label: 'Ayuda',
      submenu: [
        { label: `Versión ${app.getVersion()}`, enabled: false }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- Guardar archivos (recibos, estados de cuenta, reportes) ----------
ipcMain.handle('save-file', async (_e, { filename, data, filters }) => {
  const safe = String(filename || 'archivo').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'archivo';
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), safe),
    filters: Array.isArray(filters) ? filters : undefined
  });
  if (r.canceled || !r.filePath) return { status: 'declined' };
  await fs.promises.writeFile(r.filePath, Buffer.from(data));
  savedPaths.add(r.filePath);
  return { status: 'saved', path: r.filePath };
});

ipcMain.handle('open-path', async (_e, p) => {
  if (!savedPaths.has(p)) return false;
  await shell.openPath(p);
  return true;
});

// Abrir un documento adjunto: se guarda una copia temporal y se abre con su programa
ipcMain.handle('open-temp', async (_e, { filename, data }) => {
  const safe = String(filename || 'documento').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'documento';
  const dir = path.join(app.getPath('temp'), 'control-de-lotes');
  await fs.promises.mkdir(dir, { recursive: true });
  const p = path.join(dir, Date.now() + '-' + safe);
  await fs.promises.writeFile(p, Buffer.from(data));
  const err = await shell.openPath(p);
  return !err;
});

ipcMain.handle('app-version', () => app.getVersion());

// ---------- Actualizaciones automáticas (GitHub Releases) ----------
function send(state, extra) {
  if (win && !win.isDestroyed()) win.webContents.send('update', Object.assign({ state }, extra || {}));
}
let manualCheck = false;
function checkForUpdates(manual) {
  if (!app.isPackaged) {
    if (manual) dialog.showMessageBox(win, { message: 'Las actualizaciones solo funcionan en el programa instalado.' });
    return;
  }
  manualCheck = !!manual;
  autoUpdater.checkForUpdates().catch(err => send('error', { message: String(err && err.message || err) }));
}
function setupUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', info => send('available', { version: info.version }));
  autoUpdater.on('download-progress', p => send('progress', { percent: p.percent }));
  autoUpdater.on('update-downloaded', info => send('ready', { version: info.version }));
  autoUpdater.on('update-not-available', () => {
    if (manualCheck) dialog.showMessageBox(win, { message: `Ya tienes la versión más reciente (${app.getVersion()}).` });
    manualCheck = false;
  });
  autoUpdater.on('error', err => {
    send('error', { message: String(err && err.message || err) });
    if (manualCheck) dialog.showMessageBox(win, { type: 'warning', message: 'No se pudo buscar actualizaciones. Revisa la conexión a internet.' });
    manualCheck = false;
  });
  checkForUpdates(false);
  setInterval(() => checkForUpdates(false), 4 * 60 * 60 * 1000); // cada 4 horas
}
ipcMain.handle('update-install', () => { autoUpdater.quitAndInstall(false, true); });
ipcMain.handle('update-check', () => checkForUpdates(true));

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  setupUpdater();
});

app.on('window-all-closed', () => app.quit());
