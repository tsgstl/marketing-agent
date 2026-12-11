const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let win = null;
let sidecar = null;

const isDev = !app.isPackaged;
const PORT = Number(process.env.MA_PORT || 3000);

// Windows 任务栏与快捷方式归组
if (process.platform === 'win32') app.setAppUserModelId('com.marketingagent.desktop');

/** 探测端口上是否已有活的网关（重复启动安装版时不再抢端口） */
function gatewayAlive(timeout = 800) {
  return new Promise((resolve) => {
    const req = require('http').get(
      { host: '127.0.0.1', port: PORT, path: '/health', timeout },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

async function startSidecar() {
  if (await gatewayAlive()) {
    console.log('[gateway] 已有实例在运行，复用');
    return;
  }

  // asar 关闭时 sidecar 就是普通目录；开发态用源码目录
  const entry = isDev
    ? path.join(__dirname, '../sidecar/index.js')
    : path.join(process.resourcesPath, 'app/sidecar/index.js');

  sidecar = spawn(process.execPath, [entry], {
    windowsHide: true,
    // 打包后 process.execPath 是 electron.exe，必须显式以 node 模式运行
    env: {
      ...process.env,
      PORT: String(PORT),
      ELECTRON_RUN_AS_NODE: '1',
      MA_DATA_DIR: process.env.MA_DATA_DIR || path.join(app.getPath('userData'), 'data')
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  sidecar.stdout.on('data', (d) => console.log('[gateway]', d.toString().trim()));
  sidecar.stderr.on('data', (d) => console.error('[gateway:err]', d.toString().trim()));
  sidecar.on('error', (e) => console.error('[gateway:spawn]', e.message));
  sidecar.on('exit', (code) => console.log('[gateway] exited', code));

  // 等网关监听完成再放窗口，避免首屏全部请求失败
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await gatewayAlive(500)) {
      console.log('[gateway] ready on', PORT);
      return;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  console.error('[gateway] 启动超时，窗口仍会打开（部分功能不可用）');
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
    icon: path.join(__dirname, '../build/icon.png'),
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

app.whenReady().then(async () => {
  await startSidecar();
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
