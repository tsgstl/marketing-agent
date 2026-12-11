const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let win = null;
let sidecar = null;

const isDev = !app.isPackaged;
const PORT = Number(process.env.MA_PORT || 3000);

function startSidecar() {
  const entry = isDev
    ? path.join(__dirname, '../sidecar/index.js')
    : path.join(process.resourcesPath, 'sidecar/index.js');

  sidecar = spawn(process.execPath, [entry], {
    windowsHide: true,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  sidecar.stdout.on('data', (d) => console.log('[gateway]', d.toString().trim()));
  sidecar.stderr.on('data', (d) => console.error('[gateway:err]', d.toString().trim()));
  sidecar.on('exit', (code) => console.log('[gateway] exited', code));
}

function stopSidecar() {
  if (sidecar && !sidecar.killed) {
    sidecar.kill();
    sidecar = null;
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0b0d12',
    show: false,
    autoHideMenuBar: true,
    title: '智能营销智能体',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: !isDev
    }
  });

  win.once('ready-to-show', () => win.show());

  if (isDev) {
    win.loadURL('http://localhost:5173');
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('closed', () => {
    win = null;
  });
}

app.whenReady().then(() => {
  startSidecar();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopSidecar();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', stopSidecar);

/* ------------------------------ IPC ------------------------------ */

ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('app:openPath', (_e, p) => shell.openPath(p));
ipcMain.handle('app:showItem', (_e, p) => shell.showItemInFolder(p));

ipcMain.handle('dialog:pickFiles', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择素材',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: '支持的文件',
        extensions: ['png', 'jpg', 'jpeg', 'webp', 'txt', 'md', 'docx', 'pptx', 'xlsx', 'pdf']
      },
      { name: '全部', extensions: ['*'] }
    ]
  });
  if (r.canceled) return [];
  const fs = require('fs');
  return r.filePaths.map((p) => ({
    path: p,
    name: path.basename(p),
    data: fs.readFileSync(p).toString('base64')
  }));
});

ipcMain.handle('dialog:saveText', async (_e, { name, content }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name });
  if (r.canceled || !r.filePath) return null;
  require('fs').writeFileSync(r.filePath, content, 'utf8');
  return r.filePath;
});
