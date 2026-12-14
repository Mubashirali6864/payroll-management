// Electron desktop shell for the Payroll & Attendance app.
// Starts the local Express server (if it is not already running) and shows the UI in a window.
const { app, BrowserWindow, shell } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');
const fs = require('fs');

const PORT = Number(process.env.PORT || 3000);
const SERVER_URL = `http://localhost:${PORT}`;
const IS_PACKAGED = app.isPackaged;
// In a packaged .exe the code lives in resources/app; in development it is the project folder.
const APP_DIR = IS_PACKAGED ? path.join(process.resourcesPath, 'app') : path.join(__dirname, '..');
// Writable working directory for the server process: database, uploads and built assets.
const WORK_DIR = IS_PACKAGED ? path.join(app.getPath('userData'), 'runtime') : APP_DIR;

let serverProcess = null;
let serverStartedByUs = false;
let mainWindow = null;

function prepareWorkDir() {
  if (!IS_PACKAGED) return;

  fs.mkdirSync(WORK_DIR, { recursive: true });

  // Refresh the built server + frontend on every launch (they ship inside the exe).
  const srcDist = path.join(APP_DIR, 'dist');
  const destDist = path.join(WORK_DIR, 'dist');
  if (fs.existsSync(srcDist)) {
    fs.rmSync(destDist, { recursive: true, force: true });
    fs.cpSync(srcDist, destDist, { recursive: true });
  }

  // Seed the writable data folder once: database, documents, profile pictures.
  const srcData = path.join(APP_DIR, 'data');
  const destData = path.join(WORK_DIR, 'data');
  if (fs.existsSync(srcData) && !fs.existsSync(path.join(destData, 'payroll.sqlite'))) {
    fs.mkdirSync(destData, { recursive: true });
    fs.cpSync(srcData, destData, { recursive: true });
  }

  // Carry the server configuration (secrets, device clock offset) into the runtime folder once.
  const srcEnv = path.join(APP_DIR, '.env');
  const destEnv = path.join(WORK_DIR, '.env');
  if (fs.existsSync(srcEnv) && !fs.existsSync(destEnv)) {
    fs.copyFileSync(srcEnv, destEnv);
  }
}

function isServerUp() {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port: PORT, path: '/iclock/cdata', timeout: 1500 },
      (res) => {
        res.resume();
        resolve(true);
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function waitForServer(timeoutMs = 60000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      if (await isServerUp()) return resolve();
      if (serverStartedByUs && !serverProcess) return reject(new Error('Server exited during startup'));
      if (Date.now() - startedAt > timeoutMs) return reject(new Error(`Server did not start on ${SERVER_URL}`));
      setTimeout(tick, 500);
    };
    tick();
  });
}

async function ensureServer() {
  if (await isServerUp()) {
    console.log(`[desktop] Using server already running at ${SERVER_URL}`);
    return;
  }

  prepareWorkDir();

  const distServer = path.join(APP_DIR, 'dist', 'server.js');
  const useDist = fs.existsSync(distServer);
  const args = useDist ? [distServer] : ['--import', 'tsx', 'server.ts'];
  console.log(`[desktop] Starting server: ${useDist ? 'dist/server.js' : 'server.ts (tsx dev)'} (cwd: ${WORK_DIR})`);

  // process.execPath is electron.exe here; ELECTRON_RUN_AS_NODE makes it behave as plain Node,
  // so the desktop app does not depend on a separate Node.js installation.
  serverProcess = spawn(process.execPath, args, {
    cwd: WORK_DIR,
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: useDist ? 'production' : 'development',
      ELECTRON_RUN_AS_NODE: '1',
    },
    stdio: 'inherit',
    windowsHide: true,
  });
  serverStartedByUs = true;

  serverProcess.on('exit', (code) => {
    console.log(`[desktop] Server exited with code ${code}`);
    serverProcess = null;
  });

  await waitForServer();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Mohsin & Co - Payroll & Attendance',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadURL(SERVER_URL);

  // External links open in the normal browser, not inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function stopServer() {
  if (serverProcess && serverStartedByUs) {
    console.log('[desktop] Stopping server');
    serverProcess.kill();
    serverProcess = null;
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await ensureServer();
      createWindow();
    } catch (err) {
      console.error('[desktop] Failed to start:', err);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    stopServer();
    app.quit();
  });

  app.on('before-quit', stopServer);
}
