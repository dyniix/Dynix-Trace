'use strict';

/**
 * DYNIX TRACE - installer host (native Windows setup shell).
 *
 * The existing setup-wizard frontend is loaded into a locked-down BrowserWindow
 * on a loopback-only static server. Real installation work is performed in the
 * main process by the verified native engine; the renderer can only call the
 * fixed IPC surface exposed by preload.cjs:
 *   validate a target folder, open the native folder picker, start/cancel an
 *   installation with real progress, launch the installed app, minimize/close setup.
 *
 * The window is frameless: the wizard's own header is the draggable title bar
 * and exposes accessible minimize/close controls, so Windows does not draw a
 * second native title bar around the custom setup frame.
 *
 * No shell command strings are built from user paths. Shortcut creation uses
 * Electron's shell.writeShortcutLink; the per-user uninstall entry is written
 * with spawnSync/spawn argument arrays for reg.exe.
 */

const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const nodeFs = require('node:fs');
const nodeFsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const engine = require('./engine.cjs');
const { startFrontendServer } = require('./static-server.cjs');

// Electron's node:fs treats ".asar" archives as virtual directories. The
// installer cleans up temporary folders and targets that contain the
// application's resources/app.asar; the patched recursive rm can hang on those
// archives, so use Electron's unpatched filesystem when available.
let fs = nodeFs;
let fsp = nodeFsp;
if (process.versions && process.versions.electron) {
  try {
    const originalFs = require('original-fs');
    if (originalFs && originalFs.promises) {
      fs = originalFs;
      fsp = originalFs.promises;
    }
  } catch {
    // Fall back to node:fs when original-fs is not available.
  }
}

const APP_NAME = 'DYNIX TRACE';
const APP_VERSION = '1.0.0';
const UNINSTALL_REGISTRY_KEY =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DYNIX TRACE';
const EXECUTABLE_NAME = 'DYNIX TRACE.exe';

const isSelfTest =
  process.argv.includes('--self-test') || process.env.DYNIX_INSTALLER_SELF_TEST === '1';

app.setName(`${APP_NAME} Setup`);
if (process.platform === 'win32') {
  app.setAppUserModelId('com.dyniix.dynixtrace.setup');
}

function resolveResourcesRoot() {
  const override = process.env.DYNIX_INSTALLER_RESOURCES_DIR?.trim();
  if (override) return path.resolve(override);
  if (app.isPackaged) return process.resourcesPath;
  return path.join(__dirname, '..', 'build');
}

const resourcesRoot = resolveResourcesRoot();
const payloadDir = path.resolve(
  process.env.DYNIX_INSTALLER_PAYLOAD_DIR?.trim() || path.join(resourcesRoot, 'payload', 'app'),
);
const payloadManifestPath = path.resolve(
  process.env.DYNIX_INSTALLER_PAYLOAD_MANIFEST?.trim() ||
    path.join(payloadDir, '..', 'payload-manifest.json'),
);
const installerUiDir = path.resolve(
  process.env.DYNIX_INSTALLER_UI_DIR?.trim() || path.join(resourcesRoot, 'installer-ui'),
);
const preloadPath = path.join(__dirname, 'preload.cjs');

let mainWindow = null;
let installerOrigin = '';
let uiServerHandle = null;
let activeInstall = null;
let closeAfterInstall = false;
let lastSuccessfulInstall = null;
let payloadInfoPromise = null;
let specialFoldersProvider = getSystemSpecialFolders;
let registryWriter = createRegistryWriter(UNINSTALL_REGISTRY_KEY);

function getDefaultInstallPath() {
  const localAppData =
    process.env.LOCALAPPDATA?.trim() || path.join(os.homedir(), 'AppData', 'Local');
  return path.win32.join(localAppData, 'Programs', APP_NAME);
}

function getSystemSpecialFolders() {
  const appData =
    process.env.APPDATA?.trim() || path.join(os.homedir(), 'AppData', 'Roaming');
  return {
    desktop: app.getPath('desktop'),
    startMenuPrograms: path.win32.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    startup: path.win32.join(
      appData,
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup',
    ),
  };
}

function getPayloadInfo() {
  if (!payloadInfoPromise) {
    payloadInfoPromise = engine.readPayloadManifest(payloadManifestPath, payloadDir);
  }
  return payloadInfoPromise;
}

function regExecutable() {
  return path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
}

function runReg(args, { allowFailure = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(regExecutable(), args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr?.on('data', (chunk) => {
      stderr = `${stderr}${chunk.toString('utf8')}`.slice(-600);
    });
    child.once('error', (error) => {
      if (allowFailure) resolve();
      else reject(error);
    });
    child.once('exit', (code) => {
      if (code === 0 || allowFailure) {
        resolve();
        return;
      }
      reject(
        new Error(
          `Windows could not update the per-user uninstall entry (reg.exe exit ${code}). ${stderr.trim().slice(0, 200)}`,
        ),
      );
    });
  });
}

function createRegistryWriter(registryKey) {
  return {
    async registerUninstall(info) {
      try {
        await runReg(['add', registryKey, '/v', 'DisplayName', '/t', 'REG_SZ', '/d', info.productName, '/f']);
        await runReg(['add', registryKey, '/v', 'DisplayVersion', '/t', 'REG_SZ', '/d', info.version, '/f']);
        await runReg(['add', registryKey, '/v', 'InstallLocation', '/t', 'REG_SZ', '/d', info.installPath, '/f']);
        await runReg(['add', registryKey, '/v', 'DisplayIcon', '/t', 'REG_SZ', '/d', `${info.iconPath},0`, '/f']);
        await runReg([
          'add',
          registryKey,
          '/v',
          'UninstallString',
          '/t',
          'REG_SZ',
          '/d',
          `"${info.executablePath}" ${info.uninstallArgs}`,
          '/f',
        ]);
        await runReg(['add', registryKey, '/v', 'NoModify', '/t', 'REG_DWORD', '/d', '1', '/f']);
        await runReg(['add', registryKey, '/v', 'NoRepair', '/t', 'REG_DWORD', '/d', '1', '/f']);
      } catch (error) {
        await runReg(['delete', registryKey, '/f'], { allowFailure: true }).catch(() => {});
        throw error;
      }
    },
    async unregisterUninstall() {
      await runReg(['delete', registryKey, '/f'], { allowFailure: true });
    },
  };
}

async function writeShortcut(payload) {
  const created = shell.writeShortcutLink(payload.path, 'create', {
    target: payload.target,
    args: payload.args || '',
    cwd: payload.cwd,
    description: payload.description,
    icon: payload.icon,
    iconIndex: payload.iconIndex ?? 0,
    appUserModelId: 'com.dyniix.dynixtrace',
  });
  if (!created) {
    throw new Error('Windows could not create a required application shortcut.');
  }
}

function assertTrustedSender(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    throw new Error('Rejected an installer request from an untrusted sender.');
  }
  const frameUrl = event.senderFrame?.url || event.sender.getURL() || '';
  if (installerOrigin && frameUrl && !frameUrl.startsWith(installerOrigin)) {
    throw new Error('Rejected an installer request from an unexpected origin.');
  }
}

function createInstallerWindow({ show = true } = {}) {
  const window = new BrowserWindow({
    width: 860,
    height: 560,
    useContentSize: true,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    backgroundColor: '#1D2C31',
    title: `${APP_NAME} Setup`,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      webviewTag: false,
      navigateOnDragDrop: false,
      devTools: !app.isPackaged && process.env.DYNIX_INSTALLER_DEVTOOLS === '1',
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      if (!installerOrigin || new URL(targetUrl).origin !== new URL(installerOrigin).origin) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());

  if (show) {
    window.once('ready-to-show', () => window.show());
  }
  return window;
}

function sanitizeDialogDefaultPath(rawPath) {
  let candidate = typeof rawPath === 'string' ? rawPath.trim() : '';
  if (candidate) {
    candidate = path.win32.resolve(candidate);
    for (let depth = 0; depth < 16 && candidate; depth += 1) {
      try {
        if (fs.statSync(candidate).isDirectory()) return candidate;
      } catch {
        // Walk up until an existing directory is found.
      }
      const parent = path.win32.dirname(candidate);
      if (parent === candidate) break;
      candidate = parent;
    }
  }
  let fallback = getDefaultInstallPath();
  for (let depth = 0; depth < 16; depth += 1) {
    try {
      if (fs.statSync(fallback).isDirectory()) return fallback;
    } catch {
      // Walk up from the default per-user install path.
    }
    const parent = path.win32.dirname(fallback);
    if (parent === fallback) break;
    fallback = parent;
  }
  return os.homedir();
}

ipcMain.on('installer:environment', (event) => {
  const trusted =
    mainWindow && event.sender === mainWindow.webContents && (!installerOrigin || !(event.senderFrame?.url || '') || (event.senderFrame?.url || '').startsWith(installerOrigin));
  if (!trusted) {
    event.returnValue = null;
    return;
  }
  event.returnValue = {
    isNativeConnected: true,
    platform: process.platform,
    appVersion: APP_VERSION,
    payloadVersion: APP_VERSION,
    defaultInstallationPath: getDefaultInstallPath(),
  };
});

ipcMain.handle('installer:validate-target', async (event, rawPath) => {
  assertTrustedSender(event);
  try {
    const info = await getPayloadInfo();
    const result = await engine.validateTargetDirectory(rawPath, {
      payloadInfo: { totalBytes: info.totalBytes },
    });
    return {
      valid: result.valid === true,
      ...(result.reason ? { reason: result.reason } : {}),
      ...(result.canonicalPath ? { canonicalPath: result.canonicalPath } : {}),
    };
  } catch (error) {
    return {
      valid: false,
      reason:
        error instanceof engine.InstallError
          ? error.message
          : 'The setup package could not be verified. Rebuild or re-download the installer.',
    };
  }
});

ipcMain.handle('installer:browse-directory', async (event, currentPath) => {
  assertTrustedSender(event);
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select the DYNIX TRACE installation folder',
    defaultPath: sanitizeDialogDefaultPath(currentPath),
    buttonLabel: 'Select Folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return { canceled: true };
  return { canceled: false, path: result.filePaths[0] };
});

ipcMain.handle('installer:start', async (event, preferences) => {
  assertTrustedSender(event);
  if (activeInstall) {
    return {
      outcome: 'native_failed',
      completedAtIso: new Date().toISOString(),
      appliedPreferences: preferences && typeof preferences === 'object' ? preferences : {},
      errorMessage: 'An installation is already in progress.',
    };
  }

  const controller = new AbortController();
  activeInstall = { controller };
  let lastProgressKey = '';

  try {
    const result = await engine.installDynixTrace({
      preferences,
      payloadDir,
      payloadManifestPath,
      signal: controller.signal,
      shortcutWriter: writeShortcut,
      registryWriter,
      getSpecialFolders: specialFoldersProvider,
      onProgress: (progress) => {
        const key = `${progress.percentage}|${progress.statusMessage}|${progress.isComplete}`;
        if (key === lastProgressKey) return;
        lastProgressKey = key;
        if (!event.sender.isDestroyed()) {
          event.sender.send('installer:progress', progress);
        }
      },
    });

    if (result.outcome === 'native_succeeded') {
      lastSuccessfulInstall = {
        installPath: result.installPath,
        executablePath: result.executablePath,
      };
    } else {
      lastSuccessfulInstall = null;
    }
    return result;
  } catch (error) {
    return {
      outcome: 'native_failed',
      completedAtIso: new Date().toISOString(),
      appliedPreferences: preferences && typeof preferences === 'object' ? preferences : {},
      errorMessage: `The installation could not be completed. ${error?.message ?? 'Unknown installer error.'}`,
    };
  } finally {
    activeInstall = null;
    if (closeAfterInstall) {
      closeAfterInstall = false;
      if (mainWindow && !mainWindow.isDestroyed()) {
        setImmediate(() => mainWindow?.close());
      }
    }
  }
});

ipcMain.handle('installer:cancel', async (event) => {
  assertTrustedSender(event);
  if (activeInstall) {
    activeInstall.controller.abort();
    return { cancelRequested: true };
  }
  return { cancelRequested: false };
});

ipcMain.handle('installer:launch', async (event) => {
  assertTrustedSender(event);
  if (!lastSuccessfulInstall) {
    return {
      launched: false,
      reason: 'Installation must complete before the application can be launched.',
    };
  }
  const { executablePath, installPath } = lastSuccessfulInstall;
  try {
    if (!fs.existsSync(executablePath)) {
      return { launched: false, reason: 'The installed application executable was not found.' };
    }
    const child = spawn(executablePath, [], {
      cwd: installPath,
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref();
    return { launched: true };
  } catch (error) {
    return { launched: false, reason: `The application could not be launched: ${error?.message ?? error}` };
  }
});

ipcMain.handle('installer:minimize', async (event) => {
  assertTrustedSender(event);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  return { minimized: true };
});

ipcMain.handle('installer:close', async (event) => {
  assertTrustedSender(event);
  setImmediate(() => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  });
  return { closing: true };
});

async function runSelfTest() {
  const outPath = process.env.DYNIX_INSTALLER_SELF_TEST_OUT?.trim()
    ? path.resolve(process.env.DYNIX_INSTALLER_SELF_TEST_OUT.trim())
    : path.join(os.tmpdir(), `dynix-installer-selftest-${Date.now()}.json`);
  const checks = [];
  const result = {
    ok: false,
    appVersion: APP_VERSION,
    electron: process.versions.electron,
    packaged: app.isPackaged,
    checks,
    appSelfTest: null,
    error: null,
  };
  const record = (name, ok, detail) => {
    checks.push({ name, ok: Boolean(ok), ...(detail ? { detail: String(detail) } : {}) });
    if (!ok) throw new Error(`${name}${detail ? `: ${detail}` : ''} failed`);
  };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  let testWindow = null;
  let server = null;
  let tempRoot = null;
  let testRegistryKey = null;
  const originalSpecialFolders = specialFoldersProvider;
  const originalRegistryWriter = registryWriter;

  try {
    record('payload.ui-directory', fs.existsSync(path.join(installerUiDir, 'index.html')));
    const info = await getPayloadInfo();
    record(
      'payload.manifest',
      info.manifest.product === 'DYNIX TRACE' &&
        info.manifest.version === APP_VERSION &&
        info.files.length > 0 &&
        info.executable.toLowerCase() === EXECUTABLE_NAME.toLowerCase(),
      `${info.files.length} files, executable ${info.executable}`,
    );

    const envTarget = process.env.DYNIX_INSTALLER_SELF_TEST_TARGET?.trim();
    const systemTemp = path.win32.resolve(os.tmpdir()).toLowerCase();
    if (envTarget) {
      const resolvedTarget = path.win32.resolve(envTarget);
      record(
        'selftest.target-under-temp',
        resolvedTarget.toLowerCase().startsWith(`${systemTemp}\\`),
        'Self-test only installs inside the system temp directory.',
      );
    }
    tempRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'dynix-installer-selftest-'));
    const target = envTarget ? path.win32.resolve(envTarget) : path.join(tempRoot, 'Install Target', APP_NAME);
    const fakeSpecialFolders = {
      desktop: path.join(tempRoot, 'Desktop'),
      startMenuPrograms: path.join(tempRoot, 'StartMenu', 'Programs'),
      startup: path.join(tempRoot, 'StartMenu', 'Programs', 'Startup'),
    };
    for (const dir of Object.values(fakeSpecialFolders)) await fsp.mkdir(dir, { recursive: true });
    const nonce = crypto.randomBytes(6).toString('hex');
    testRegistryKey = `HKCU\\Software\\DYNIX TRACE Installer SelfTest ${nonce}`;
    specialFoldersProvider = () => fakeSpecialFolders;
    registryWriter = createRegistryWriter(testRegistryKey);

    server = await startFrontendServer({ rootDir: installerUiDir });
    installerOrigin = new URL(server.url).origin;
    testWindow = createInstallerWindow({ show: false });
    // IPC handlers validate against the active window, so the hidden
    // self-test window must be the registered one.
    mainWindow = testWindow;
    await testWindow.loadURL(server.url);
    await sleep(600);

    const ui = await testWindow.webContents.executeJavaScript(
      `(() => {
        const bridge = window.dynixInstaller || null;
        if (!bridge) return { present: false };
        return {
          present: true,
          native: bridge.isNativeConnected === true,
          environment: bridge.environment || null,
          methods: ['validateTargetDirectory','browseDirectory','startInstallation','cancelInstallation','launchInstalledApplication','minimizeInstaller','closeInstaller']
            .filter((name) => typeof bridge[name] === 'function'),
          hasNodeRequire: typeof window.require !== 'undefined' || typeof window.process !== 'undefined',
        };
      })()`,
      true,
    );
    record('ui.bridge-present', ui.present === true && ui.native === true);
    record('ui.bridge-methods', ui.methods?.length === 7, `${ui.methods?.length ?? 0}/7`);
    record('ui.no-node-globals', ui.hasNodeRequire === false);
    record(
      'ui.default-install-path',
      typeof ui.environment?.defaultInstallationPath === 'string' &&
        ui.environment.defaultInstallationPath.toLowerCase() === getDefaultInstallPath().toLowerCase(),
      ui.environment?.defaultInstallationPath,
    );

    const validation = await testWindow.webContents.executeJavaScript(
      `window.dynixInstaller.validateTargetDirectory(${JSON.stringify(target)})`,
      true,
    );
    record('ui.validate-target-ipc', validation?.valid === true, validation?.reason || 'valid');

    const preferences = {
      installationPath: target,
      desktopShortcut: true,
      startMenuShortcut: true,
      startWithWindows: true,
    };
    const installEnvelope = await testWindow.webContents.executeJavaScript(
      `(async () => {
        const progress = [];
        const result = await window.dynixInstaller.startInstallation(
          ${JSON.stringify(preferences)},
          (item) => progress.push({ mode: item.mode, percentage: item.percentage, statusMessage: item.statusMessage, isComplete: item.isComplete })
        );
        return { result, progress };
      })()`,
      true,
    );
    const installResult = installEnvelope?.result;
    const progressEvents = Array.isArray(installEnvelope?.progress) ? installEnvelope.progress : [];
    record(
      'install.outcome',
      installResult?.outcome === 'native_succeeded',
      installResult?.errorMessage || installResult?.outcome,
    );
    record('install.progress-events', progressEvents.length > 0, `${progressEvents.length} events`);
    record(
      'install.progress-native',
      progressEvents.every((item) => item.mode === 'native' && item.percentage >= 0 && item.percentage <= 100) &&
        progressEvents.every((item, index) => index === 0 || item.percentage >= progressEvents[index - 1].percentage),
    );
    record(
      'install.progress-completes',
      progressEvents.length > 0 &&
        progressEvents[progressEvents.length - 1].percentage === 100 &&
        progressEvents[progressEvents.length - 1].isComplete === true,
    );
    record(
      'install.target-matches',
      path.win32.resolve(installResult?.installPath || '').toLowerCase() === target.toLowerCase(),
      installResult?.installPath,
    );

    result.installPath = target;
    const installedExe = path.join(target, EXECUTABLE_NAME);
    record('install.executable-exists', fs.existsSync(installedExe));
    record('install.marker-exists', fs.existsSync(path.join(target, engine.MARKER_FILENAME)));

    const desktopLnk = path.join(fakeSpecialFolders.desktop, `${APP_NAME}.lnk`);
    const startMenuLnk = path.join(fakeSpecialFolders.startMenuPrograms, `${APP_NAME}.lnk`);
    const startupLnk = path.join(fakeSpecialFolders.startup, `${APP_NAME}.lnk`);
    record('shortcuts.desktop-file', fs.existsSync(desktopLnk));
    record('shortcuts.start-menu-file', fs.existsSync(startMenuLnk));
    record('shortcuts.startup-file', fs.existsSync(startupLnk));
    const desktopDetails = shell.readShortcutLink(desktopLnk);
    const startMenuDetails = shell.readShortcutLink(startMenuLnk);
    const startupDetails = shell.readShortcutLink(startupLnk);
    record(
      'shortcuts.desktop-target',
      path.win32.resolve(desktopDetails.target || '').toLowerCase() === installedExe.toLowerCase(),
      desktopDetails.target,
    );
    record(
      'shortcuts.start-menu-target',
      path.win32.resolve(startMenuDetails.target || '').toLowerCase() === installedExe.toLowerCase(),
    );
    record('shortcuts.startup-args', /\--autostart\b/.test(startupDetails.args || ''), startupDetails.args);

    const regQuery = spawnSync(
      regExecutable(),
      ['query', testRegistryKey, '/v', 'DisplayName'],
      { encoding: 'utf8', windowsHide: true },
    );
    const regLocation = spawnSync(
      regExecutable(),
      ['query', testRegistryKey, '/v', 'InstallLocation'],
      { encoding: 'utf8', windowsHide: true },
    );
    record(
      'registry.uninstall-entry',
      regQuery.status === 0 &&
        String(regQuery.stdout).includes('DYNIX TRACE') &&
        regLocation.status === 0 &&
        String(regLocation.stdout).toLowerCase().includes(target.toLowerCase()),
    );

    const appSelfTestOut = path.join(tempRoot, 'app-selftest.json');
    const appSelfTestEnv = { ...process.env };
    delete appSelfTestEnv.ELECTRON_RUN_AS_NODE;
    delete appSelfTestEnv.DYNIX_TRACE_APP_RESOURCES_DIR;
    appSelfTestEnv.DYNIX_TRACE_SELF_TEST = '1';
    appSelfTestEnv.DYNIX_TRACE_SELF_TEST_OUT = appSelfTestOut;
    appSelfTestEnv.DYNIX_TRACE_USER_DATA_DIR = path.join(tempRoot, 'app-userdata');
    const appRun = await new Promise((resolve) => {
      const child = spawn(installedExe, ['--self-test'], {
        cwd: target,
        env: appSelfTestEnv,
        windowsHide: true,
        stdio: 'ignore',
      });
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill();
        } catch {
          // Ignore.
        }
      }, 120_000);
      child.once('error', (error) => {
        clearTimeout(timer);
        resolve({ code: -1, timedOut, error: error.message });
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        resolve({ code, timedOut });
      });
    });
    let appSelfTest = null;
    try {
      appSelfTest = JSON.parse(await fsp.readFile(appSelfTestOut, 'utf8'));
    } catch {
      appSelfTest = null;
    }
    result.appSelfTest = appSelfTest
      ? {
          ok: appSelfTest.ok === true,
          checks: Array.isArray(appSelfTest.checks)
            ? appSelfTest.checks.map((item) => ({ name: item.name, ok: item.ok === true }))
            : [],
          error: appSelfTest.error ?? null,
        }
      : null;
    record(
      'installed-app.selftest',
      appRun.code === 0 && !appRun.timedOut && appSelfTest?.ok === true,
      appSelfTest?.error || `exit ${appRun.code}${appRun.timedOut ? ', timed out' : ''}`,
    );

    // Verify that rollback/safety validation still rejects unrelated non-empty folders.
    const unrelatedDir = path.join(tempRoot, 'unrelated');
    await fsp.mkdir(unrelatedDir, { recursive: true });
    await fsp.writeFile(path.join(unrelatedDir, 'keep.txt'), 'keep');
    const rejected = await testWindow.webContents.executeJavaScript(
      `window.dynixInstaller.validateTargetDirectory(${JSON.stringify(unrelatedDir)})`,
      true,
    );
    record('ui.validation-rejects-nonempty', rejected?.valid === false && Boolean(rejected?.reason));

    // Cleanup the self-test artifacts and verify removal.
    await registryWriter.unregisterUninstall();
    await fsp.rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    const keyAfterDelete = spawnSync(regExecutable(), ['query', testRegistryKey], {
      encoding: 'utf8',
      windowsHide: true,
    });
    record(
      'cleanup.selftest-artifacts',
      !fs.existsSync(target) && keyAfterDelete.status !== 0,
    );

    result.ok = true;
  } catch (error) {
    result.ok = false;
    result.error = error?.message ?? String(error);
  } finally {
    specialFoldersProvider = originalSpecialFolders;
    registryWriter = originalRegistryWriter;
    mainWindow = null;
    try {
      testWindow?.destroy();
    } catch {
      // Ignore.
    }
    if (server) {
      try {
        await server.close();
      } catch {
        // Ignore.
      }
    }
    if (testRegistryKey) {
      spawnSync(regExecutable(), ['delete', testRegistryKey, '/f'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    }
    if (tempRoot) {
      await fsp.rm(tempRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }).catch(() => {});
    }
    try {
      await fsp.mkdir(path.dirname(outPath), { recursive: true });
      await fsp.writeFile(outPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    } catch {
      // Nothing else to do if the diagnostics file cannot be written.
    }
    app.exit(result.ok ? 0 : 1);
  }
}

async function startNormal() {
  try {
    uiServerHandle = await startFrontendServer({ rootDir: installerUiDir });
    installerOrigin = new URL(uiServerHandle.url).origin;
    mainWindow = createInstallerWindow({ show: true });
    mainWindow.on('close', (event) => {
      if (activeInstall) {
        event.preventDefault();
        closeAfterInstall = true;
        activeInstall.controller.abort();
      }
    });
    mainWindow.on('closed', () => {
      mainWindow = null;
      app.quit();
    });
    await mainWindow.loadURL(uiServerHandle.url);
  } catch (error) {
    dialog.showErrorBox(
      `${APP_NAME} Setup could not start`,
      `${error?.message ?? error}\n\nDownload or rebuild the installer package.`,
    );
    app.exit(1);
  }
}

const gotLock = isSelfTest ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('window-all-closed', () => {
    // The self-test tears down its hidden window while finalizing diagnostics;
    // quitting on that event would exit before the result file is written.
    if (isSelfTest) return;
    app.quit();
  });

  app.whenReady().then(async () => {
    if (isSelfTest) {
      await runSelfTest();
      return;
    }
    await startNormal();
  });
}
