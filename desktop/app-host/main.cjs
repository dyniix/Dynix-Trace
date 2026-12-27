'use strict';

/**
 * DYNIX TRACE - installed desktop application host.
 *
 * The application is a thin, hardened Electron shell around the existing
 * codebase:
 *   - the built React frontend is served from 127.0.0.1 on an ephemeral port
 *   - the existing Fastify backend runs as a child process on 127.0.0.1 on
 *     another ephemeral port, with its own production data directory and
 *     mandatory session enforcement
 *   - the preload script exposes only the actual backend origin to the page
 *
 * The renderer has no Node.js access. It cannot open new windows, navigate
 * off the local app origin, or request browser permissions.
 *
 * Modes:
 *   (default)     launch the desktop application
 *   --autostart   same launch, used by the optional Windows Startup shortcut
 *   --self-test   verify frontend, backend, auth, CSP/CORS and the preload
 *                 bridge, write a JSON result and exit
 *   --uninstall   confirm and remove the installed app, its shortcuts, its
 *                 uninstall registry entry and (optionally) local data
 */

const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { startFrontendServer } = require('./static-server.cjs');
const { spawnCleanup } = require('./uninstall-cleanup.cjs');

const APP_NAME = 'DYNIX TRACE';
const APP_VERSION = '1.0.0';
const UNINSTALL_REGISTRY_KEY =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DYNIX TRACE';

const isSelfTest =
  process.argv.includes('--self-test') || process.env.DYNIX_TRACE_SELF_TEST === '1';
const isUninstall = process.argv.includes('--uninstall');

app.setName(APP_NAME);
if (process.platform === 'win32') {
  app.setAppUserModelId('com.dyniix.dynixtrace');
}

// Resolve userData before the app is ready so tests/self-checks can isolate it.
const userDataOverride = process.env.DYNIX_TRACE_USER_DATA_DIR?.trim();
if (userDataOverride) {
  app.setPath('userData', path.resolve(userDataOverride));
} else {
  app.setPath('userData', path.join(app.getPath('appData'), APP_NAME));
}

const userDataDir = app.getPath('userData');
const dataDir = process.env.DYNIX_TRACE_DATA_DIR?.trim()
  ? path.resolve(process.env.DYNIX_TRACE_DATA_DIR.trim())
  : path.join(userDataDir, 'data');
const logsDir = path.join(userDataDir, 'logs');

function resolveResourcesRoot() {
  const override = process.env.DYNIX_TRACE_APP_RESOURCES_DIR?.trim();
  if (override) return path.resolve(override);
  if (app.isPackaged) return process.resourcesPath;
  return path.join(__dirname, '..', 'build', 'app');
}

const resourcesRoot = resolveResourcesRoot();
const frontendDir = path.join(resourcesRoot, 'frontend');
const serverDir = path.join(resourcesRoot, 'server');
const serverEntry = path.join(serverDir, 'dist', 'index.js');
const preloadPath = path.join(__dirname, 'preload.cjs');

/** Only OS variables the scanner/backend legitimately needs are inherited. */
const SYSTEM_ENV_KEYS = [
  'SystemRoot',
  'windir',
  'ComSpec',
  'PATHEXT',
  'PATH',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'ProgramFiles',
  'ProgramFiles(x86)',
  'ProgramData',
  'SystemDrive',
  'HOMEDRIVE',
  'HOMEPATH',
  'USERNAME',
  'USERDOMAIN',
  'COMPUTERNAME',
  'OS',
  'PROCESSOR_ARCHITECTURE',
  'PROCESSOR_IDENTIFIER',
  'NUMBER_OF_PROCESSORS',
  'LANG',
  'LC_ALL',
];

const oauthConfigPath = path.join(serverDir, 'oauth-providers.json');
const aiConfigPath = path.join(serverDir, 'ai-runtime.json');

/** Bundled OAuth client entries written at build time (never logged). */
function loadBundledOAuthConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(oauthConfigPath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function normaliseOAuthEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const clientId = typeof entry.clientId === 'string' ? entry.clientId.trim() : '';
  const clientSecret = typeof entry.clientSecret === 'string' ? entry.clientSecret.trim() : '';
  const callbackUrl = typeof entry.callbackUrl === 'string' ? entry.callbackUrl.trim() : '';
  if (clientId.length === 0 || clientSecret.length === 0 || callbackUrl.length === 0) return null;
  let parsed;
  try {
    parsed = new URL(callbackUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:') return null;
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') return null;
  return { clientId, clientSecret, callbackUrl, port: Number(parsed.port || '80') };
}

/**
 * OAuth providers are only enabled when the loopback backend is on the exact
 * port registered in each provider's callback URL (3001 in the dev .env).
 * On any other port the providers stay unconfigured rather than failing
 * mid-redirect.
 */
function bundledOAuthEnv(port) {
  const config = loadBundledOAuthConfig();
  const env = {};
  for (const [id, prefix] of [
    ['google', 'GOOGLE'],
    ['github', 'GITHUB'],
  ]) {
    const entry = normaliseOAuthEntry(config[id]);
    if (!entry || entry.port !== port) continue;
    env[`${prefix}_CLIENT_ID`] = entry.clientId;
    env[`${prefix}_CLIENT_SECRET`] = entry.clientSecret;
    env[`${prefix}_CALLBACK_URL`] = entry.callbackUrl;
  }
  return env;
}

function preferredOAuthPort() {
  const config = loadBundledOAuthConfig();
  const ports = new Set();
  for (const id of ['google', 'github']) {
    const entry = normaliseOAuthEntry(config[id]);
    if (entry) ports.add(entry.port);
  }
  return ports.size === 1 ? [...ports][0] : 0;
}

function buildBackendEnv({ port, appOrigin }) {
  const env = {};
  for (const key of SYSTEM_ENV_KEYS) {
    const value = process.env[key];
    if (typeof value === 'string' && value.length > 0) env[key] = value;
  }
  return {
    ...env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    DATA_DIR: dataDir,
    CORS_ORIGINS: appOrigin,
    APP_ORIGIN: appOrigin,
    AUTH_ENFORCE_SESSIONS: 'true',
    AUTH_COOKIE_SECURE: 'false',
    EMAIL_PROVIDER: 'none',
    DYNIX_ALLOW_LOCAL_AI: 'false',
    DYNIX_AI_CONFIG_PATH: aiConfigPath,
    DYNIX_AI_CONFIG_LOCKED: 'true',
    DYNIX_MAX_CONCURRENT_SCANS: '1',
    DYNIX_MAX_QUEUED_SCANS: '5',
    ...(app.isPackaged ? { DYNIX_TRACE_SELF_EXECUTABLE: process.execPath } : {}),
    ...bundledOAuthEnv(port),
  };
}

function probePort(port) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.once('error', reject);
    probe.listen(port, '127.0.0.1', () => {
      const address = probe.address();
      const bound = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close((error) => {
        if (error) reject(error);
        else resolve(bound);
      });
    });
  });
}

async function findFreePort(preferredPort = 0) {
  if (preferredPort > 0) {
    try {
      return await probePort(preferredPort);
    } catch (error) {
      if (!error || (error.code !== 'EADDRINUSE' && error.code !== 'EACCES')) throw error;
    }
  }
  return probePort(0);
}

async function prepareLogStream() {
  await fsp.mkdir(logsDir, { recursive: true });
  const logPath = path.join(logsDir, 'backend.log');
  try {
    const stats = await fsp.stat(logPath);
    if (stats.size > 2 * 1024 * 1024) {
      await fsp.rename(logPath, path.join(logsDir, 'backend.log.1')).catch(() => {});
    }
  } catch {
    // No existing log file yet.
  }
  const stream = fs.createWriteStream(logPath, { flags: 'a' });
  stream.on('error', () => {});
  return stream;
}

async function startBackend({ port, appOrigin }) {
  await fsp.mkdir(dataDir, { recursive: true });
  const logStream = await prepareLogStream();
  const url = `http://127.0.0.1:${port}`;
  const env = buildBackendEnv({ port, appOrigin });

  const child = spawn(process.execPath, [serverEntry], {
    cwd: serverDir,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let exited = false;
  let exitCode = null;
  let recentErrors = '';
  const exitWaiters = [];
  const markExited = (code, signal) => {
    if (exited) return;
    exited = true;
    exitCode = code ?? (signal ? 1 : 0);
    for (const resolve of exitWaiters.splice(0)) resolve();
  };

  child.stdout?.on('data', (chunk) => {
    logStream.write(chunk);
  });
  child.stderr?.on('data', (chunk) => {
    logStream.write(chunk);
    recentErrors = `${recentErrors}${chunk.toString('utf8')}`.slice(-4000);
  });
  child.once('error', (error) => {
    recentErrors = `${recentErrors}\n${error.message}`.slice(-4000);
    markExited(1, null);
  });
  child.once('exit', (code, signal) => markExited(code, signal));

  const waitForExit = () =>
    exited ? Promise.resolve() : new Promise((resolve) => exitWaiters.push(resolve));

  // Wait for the backend to answer /api/health with a working database.
  const deadline = Date.now() + 30_000;
  let healthy = false;
  let lastHealthError = 'no response';
  while (Date.now() < deadline) {
    if (exited) {
      throw new Error(
        `The local backend exited during startup (code ${exitCode}). ${recentErrors.trim().slice(-600)}`,
      );
    }
    try {
      const response = await fetch(`${url}/api/health`, {
        signal: AbortSignal.timeout(1500),
      });
      const body = await response.json();
      if (
        response.ok &&
        body?.status === 'ok' &&
        body?.service === 'dynix-trace-server' &&
        body?.db?.ok === true
      ) {
        healthy = true;
        break;
      }
      lastHealthError = `HTTP ${response.status}`;
    } catch (error) {
      lastHealthError = error?.message ?? String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  async function stop() {
    if (!exited) {
      try {
        child.kill();
      } catch {
        // Already gone.
      }
      await Promise.race([
        waitForExit(),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
    }
    if (!exited && child.pid) {
      try {
        spawnSync(
          path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
          ['/PID', String(child.pid), '/T', '/F'],
          { windowsHide: true, stdio: 'ignore' },
        );
      } catch {
        // Best effort.
      }
    }
    try {
      logStream.end();
    } catch {
      // Ignore.
    }
  }

  if (!healthy) {
    await stop();
    throw new Error(
      `The local backend did not become healthy within 30 seconds (${lastHealthError}). ${recentErrors.trim().slice(-600)}`,
    );
  }

  return {
    child,
    url,
    port,
    stop,
    isRunning: () => !exited,
  };
}

let runtimeConfig = { apiBaseUrl: '', desktop: true, platform: process.platform };
let allowedOrigin = '';
let mainWindow = null;

ipcMain.on('dynix:runtime-config', (event) => {
  let senderOrigin = '';
  try {
    const senderUrl = event.senderFrame?.url || event.sender?.getURL() || '';
    senderOrigin = senderUrl ? new URL(senderUrl).origin : '';
  } catch {
    senderOrigin = '';
  }
  event.returnValue =
    allowedOrigin && senderOrigin === allowedOrigin
      ? { ...runtimeConfig }
      : { apiBaseUrl: '', desktop: true, platform: process.platform };
});

let oauthPollTimer = null;
let oauthAttempt = 0;

function cancelOAuthPolling() {
  oauthAttempt += 1;
  if (oauthPollTimer !== null) {
    clearTimeout(oauthPollTimer);
    oauthPollTimer = null;
  }
}

function oauthStartTarget(targetUrl) {
  if (!backendHandle) return null;
  try {
    const target = new URL(targetUrl);
    const backend = new URL(backendHandle.url);
    if (target.origin !== backend.origin) return null;
    const match = /^\/api\/auth\/(google|github)\/start$/.exec(target.pathname);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/**
 * Google rejects sign-in inside embedded Electron windows ("This browser or
 * app may not be secure"), so the provider flow runs in the user's default
 * browser. The shell attaches a one-time nonce; the backend parks the issued
 * session under that nonce when the callback finishes, and the shell polls
 * the loopback backend, installs the session cookie into its own jar, and
 * reloads the app. The provider page is never embedded and no token rides
 * in a URL.
 */
async function beginOAuthSignIn(startUrl) {
  if (!mainWindow || !allowedOrigin || !backendHandle) return;
  const backendOrigin = new URL(backendHandle.url).origin;
  const nonce = crypto.randomBytes(32).toString('base64url');
  const target = new URL(startUrl);
  target.searchParams.set('desktop_nonce', nonce);
  cancelOAuthPolling();
  const attempt = oauthAttempt;
  let opened = false;
  try {
    await shell.openExternal(target.toString());
    opened = true;
  } catch {
    opened = false;
  }
  if (!opened) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      void mainWindow.loadURL(`${allowedOrigin}/?auth_error=oauth_failed`);
    }
    return;
  }
  const startedAt = Date.now();
  const finish = (query) => {
    if (attempt !== oauthAttempt) return;
    cancelOAuthPolling();
    if (mainWindow && !mainWindow.isDestroyed()) {
      void mainWindow.loadURL(`${allowedOrigin}/?${query}`);
    }
  };
  const poll = async () => {
    if (attempt !== oauthAttempt) return;
    if (Date.now() - startedAt > 10 * 60 * 1000) {
      finish('auth_error=oauth_timeout');
      return;
    }
    try {
      const response = await fetch(
        `${backendOrigin}/api/auth/desktop/complete?nonce=${encodeURIComponent(nonce)}`,
        { headers: { accept: 'application/json' }, cache: 'no-store' },
      );
      if (attempt !== oauthAttempt) return;
      if (response.status === 202) {
        oauthPollTimer = setTimeout(() => void poll(), 1500);
        return;
      }
      const body = await response.json().catch(() => null);
      if (
        response.status === 200 &&
        body?.status === 'completed' &&
        typeof body.sessionToken === 'string' &&
        body.sessionToken.length > 0
      ) {
        const cookie = {
          url: `${backendOrigin}/`,
          name: 'dynix_session',
          value: body.sessionToken,
          path: '/',
          httpOnly: true,
          secure: false,
          sameSite: 'lax',
        };
        if (typeof body.expiresAtMs === 'number' && Number.isFinite(body.expiresAtMs)) {
          cookie.expirationDate = Math.floor(body.expiresAtMs / 1000);
        }
        await session.defaultSession.cookies.set(cookie);
        finish('auth=success');
        return;
      }
      if (response.status === 200 && body?.status === 'failed') {
        const errorCode =
          typeof body.error === 'string' && /^[a-z0-9_]{1,64}$/.test(body.error)
            ? body.error
            : 'oauth_failed';
        finish(`auth_error=${encodeURIComponent(errorCode)}`);
        return;
      }
      finish('auth_error=oauth_failed');
      return;
    } catch {
      // Transient backend hiccup; keep polling until the deadline.
      if (attempt === oauthAttempt) {
        oauthPollTimer = setTimeout(() => void poll(), 1500);
      }
    }
  };
  oauthPollTimer = setTimeout(() => void poll(), 800);
}

function applyWebContentsPolicy(contents, origin) {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, targetUrl) => {
    if (oauthStartTarget(targetUrl) !== null) {
      event.preventDefault();
      void beginOAuthSignIn(targetUrl);
      return;
    }
    try {
      if (new URL(targetUrl).origin !== origin) event.preventDefault();
    } catch {
      event.preventDefault();
    }
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
}

function createAppWindow({ show = true } = {}) {
  const window = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#0b1518',
    title: APP_NAME,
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
      devTools: !app.isPackaged && process.env.DYNIX_TRACE_DEVTOOLS === '1',
    },
  });

  if (show) {
    window.once('ready-to-show', () => window.show());
  }
  return window;
}

function installSessionGuards() {
  const deny = () => false;
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler(deny);
  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
    callback({});
  });
}

function removeFileIfExists(filePath) {
  try {
    fs.rmSync(filePath, { force: true, recursive: true });
  } catch {
    // Best effort cleanup.
  }
}

async function runUninstall() {
  if (!app.isPackaged) {
    dialog.showErrorBox(
      `${APP_NAME} uninstall`,
      'Uninstall is only available from an installed DYNIX TRACE build.',
    );
    app.exit(1);
    return;
  }
  const installDir = path.dirname(process.execPath);
  const { response, checkboxChecked } = await dialog.showMessageBox({
    type: 'question',
    buttons: ['Uninstall', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    title: `Uninstall ${APP_NAME}`,
    message: `Uninstall ${APP_NAME}?`,
    detail:
      'This removes the DYNIX TRACE application files, its shortcuts and its Windows uninstall entry. Local scan history and settings are kept unless you select the option below.',
    checkboxLabel:
      'Also delete local DYNIX TRACE data (scan history, settings, AI configuration and logs)',
    checkboxChecked: false,
    noLink: true,
  });

  if (response !== 0) {
    app.exit(0);
    return;
  }

  const appData = app.getPath('appData');
  const shortcutPaths = [
    path.join(app.getPath('desktop'), `${APP_NAME}.lnk`),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${APP_NAME}.lnk`),
    path.join(
      appData,
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup',
      `${APP_NAME}.lnk`,
    ),
  ];
  for (const shortcutPath of shortcutPaths) removeFileIfExists(shortcutPath);

  if (process.platform === 'win32') {
    const regExe = path.win32.join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'reg.exe',
    );
    spawnSync(regExe, ['delete', UNINSTALL_REGISTRY_KEY, '/f'], {
      windowsHide: true,
      stdio: 'ignore',
    });
  }

  const deleteDataDir = path.resolve(dataDir);
  const deleteUserDataDir = path.resolve(userDataDir);
  try {
    spawnCleanup({
      installDir,
      dataDir: checkboxChecked ? deleteDataDir : undefined,
      userDataDir:
        checkboxChecked &&
        deleteUserDataDir.toLowerCase() !== deleteDataDir.toLowerCase()
          ? deleteUserDataDir
          : undefined,
      waitPid: process.pid,
    });
  } catch (error) {
    dialog.showErrorBox(
      `${APP_NAME} uninstall`,
      `The uninstaller could not schedule cleanup: ${error?.message ?? error}`,
    );
    app.exit(1);
    return;
  }
  app.exit(0);
}

async function runSelfTest() {
  const outPath = process.env.DYNIX_TRACE_SELF_TEST_OUT?.trim()
    ? path.resolve(process.env.DYNIX_TRACE_SELF_TEST_OUT.trim())
    : path.join(userDataDir, 'self-test.json');
  const checks = [];
  const result = {
    ok: false,
    appVersion: APP_VERSION,
    electron: process.versions.electron,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    packaged: app.isPackaged,
    checks,
    error: null,
  };

  const record = (name, ok, detail) => {
    checks.push({ name, ok: Boolean(ok), ...(detail ? { detail: String(detail) } : {}) });
    if (!ok) throw new Error(`${name}${detail ? `: ${detail}` : ' failed'}`);
  };

  let frontendServer = null;
  let backend = null;
  let testWindow = null;

  try {
    frontendServer = await startFrontendServer({ rootDir: frontendDir });
    allowedOrigin = new URL(frontendServer.url).origin;
    result.frontendUrl = frontendServer.url;

    record('frontend.directory', fs.existsSync(path.join(frontendDir, 'index.html')));
    const pageResponse = await fetch(frontendServer.url, {
      headers: { Host: `127.0.0.1:${frontendServer.port}` },
    });
    const html = await pageResponse.text();
    const csp = pageResponse.headers.get('content-security-policy') || '';
    record('frontend.index', pageResponse.status === 200 && /<div id="root">/.test(html));
    record('frontend.csp', /default-src 'self'/.test(csp) && /object-src 'none'/.test(csp));
    const scriptMatch = html.match(/<script[^>]+src="([^"]+\.js)"/);
    record('frontend.script-tag', Boolean(scriptMatch));
    const assetResponse = await fetch(
      `${allowedOrigin}${scriptMatch[1].startsWith('/') ? '' : '/'}${scriptMatch[1]}`,
      { headers: { Host: `127.0.0.1:${frontendServer.port}` } },
    );
    record(
      'frontend.script-asset',
      assetResponse.status === 200 &&
        /javascript/.test(assetResponse.headers.get('content-type') || ''),
      `HTTP ${assetResponse.status}`,
    );

    const backendPort = await findFreePort();
    backend = await startBackend({ port: backendPort, appOrigin: allowedOrigin });
    result.backendUrl = backend.url;
    record('backend.entry', fs.existsSync(serverEntry), serverEntry);

    const healthResponse = await fetch(`${backend.url}/api/health`);
    const health = await healthResponse.json();
    record(
      'backend.health',
      healthResponse.status === 200 &&
        health.status === 'ok' &&
        health.service === 'dynix-trace-server' &&
        health.db?.ok === true,
      `HTTP ${healthResponse.status}`,
    );
    record('backend.ai-configured', health.ai?.configured === true);
    record('backend.ai-config-locked', health.ai?.locked === true);

    const testEmail = `selftest+${Date.now()}@example.invalid`;
    const testPassword = crypto.randomBytes(24).toString('base64url');
    const jsonHeaders = { 'content-type': 'application/json', accept: 'application/json' };

    const registerResponse = await fetch(`${backend.url}/api/auth/register`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });
    const registerBody = await registerResponse.json();
    record(
      'auth.register',
      registerResponse.status === 201 && registerBody?.user?.email === testEmail,
      `HTTP ${registerResponse.status}`,
    );
    record('auth.register-email-verified', registerBody?.user?.emailVerified === true);

    const loginResponse = await fetch(`${backend.url}/api/auth/login`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });
    const loginBody = await loginResponse.json();
    const setCookie = loginResponse.headers.get('set-cookie') || '';
    const cookiePair = setCookie.split(';')[0];
    record(
      'auth.login-session-cookie',
      loginResponse.status === 200 &&
        cookiePair.startsWith('dynix_session=') &&
        /HttpOnly/i.test(setCookie) &&
        /SameSite=Lax/i.test(setCookie),
      `HTTP ${loginResponse.status}`,
    );
    record('auth.login-user', loginBody?.user?.id === registerBody?.user?.id);

    const meResponse = await fetch(`${backend.url}/api/auth/me`, {
      headers: { accept: 'application/json', Cookie: cookiePair },
    });
    const meBody = await meResponse.json();
    record('auth.me', meResponse.status === 200 && meBody?.user?.id === registerBody.user.id);

    const aiConfigResponse = await fetch(`${backend.url}/api/ai/config`, {
      headers: { accept: 'application/json', Origin: allowedOrigin, Cookie: cookiePair },
    });
    const aiConfigBody = await aiConfigResponse.json();
    record(
      'backend.ai-config-bundled',
      aiConfigResponse.status === 200 &&
        aiConfigBody?.locked === true &&
        aiConfigBody?.config?.hasApiKey === true &&
        !('apiKey' in (aiConfigBody?.config ?? {})) &&
        typeof aiConfigBody?.config?.provider === 'string' &&
        typeof aiConfigBody?.config?.model === 'string',
      `HTTP ${aiConfigResponse.status}`,
    );
    const aiLockResponse = await fetch(`${backend.url}/api/ai/config`, {
      method: 'PUT',
      headers: { ...jsonHeaders, Origin: allowedOrigin, Cookie: cookiePair },
      body: JSON.stringify({
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'blocked-by-selftest',
      }),
    });
    const aiLockBody = await aiLockResponse.json().catch(() => null);
    record(
      'backend.ai-config-edit-rejected',
      aiLockResponse.status === 403 && aiLockBody?.error?.code === 'AI_CONFIG_LOCKED',
      `HTTP ${aiLockResponse.status}`,
    );

    const unauthResponse = await fetch(`${backend.url}/api/scanner/capabilities`, {
      headers: { accept: 'application/json' },
    });
    const unauthBody = await unauthResponse.json().catch(() => null);
    record(
      'auth.session-enforced',
      unauthResponse.status === 401 && unauthBody?.error?.code === 'UNAUTHENTICATED',
      `HTTP ${unauthResponse.status}`,
    );

    const capabilitiesResponse = await fetch(`${backend.url}/api/scanner/capabilities`, {
      headers: { accept: 'application/json', Origin: allowedOrigin, Cookie: cookiePair },
    });
    const capabilitiesBody = await capabilitiesResponse.json();
    record(
      'backend.capabilities-authenticated',
      capabilitiesResponse.status === 200 &&
        capabilitiesBody?.capabilities !== undefined &&
        capabilitiesBody?.capabilities !== null,
      `HTTP ${capabilitiesResponse.status}`,
    );
    record(
      'backend.cors-app-origin',
      capabilitiesResponse.headers.get('access-control-allow-origin') === allowedOrigin &&
        capabilitiesResponse.headers.get('access-control-allow-credentials') === 'true',
      capabilitiesResponse.headers.get('access-control-allow-origin') || 'missing',
    );

    const dbFile = path.join(dataDir, 'dynix-trace.sqlite');
    record('backend.data-file-created', fs.existsSync(dbFile));
    record(
      'backend.no-bundled-env-or-data',
      !fs.existsSync(path.join(serverDir, '.env')) &&
        !fs.existsSync(path.join(serverDir, '.data')),
    );

    runtimeConfig = { apiBaseUrl: backend.url, desktop: true, platform: process.platform };
    installSessionGuards();
    testWindow = createAppWindow({ show: false });
    applyWebContentsPolicy(testWindow.webContents, allowedOrigin);
    await testWindow.loadURL(frontendServer.url);
    await new Promise((resolve) => setTimeout(resolve, 700));

    const rendererResult = await testWindow.webContents.executeJavaScript(
      `(async () => {
        const trace = window.dynixTrace || null;
        let health = null;
        try {
          const response = await fetch((trace && trace.apiBaseUrl ? trace.apiBaseUrl : '') + '/api/health', { cache: 'no-store' });
          health = await response.json();
        } catch (error) {
          health = { error: String(error) };
        }
        return {
          apiBaseUrl: trace ? trace.apiBaseUrl : null,
          desktop: trace ? trace.desktop === true : false,
          hasNodeRequire: typeof window.require !== 'undefined' || typeof window.process !== 'undefined',
          rootTextLength: document.getElementById('root')?.textContent?.trim().length ?? 0,
          aiTriggerIsButton: Array.from(document.querySelectorAll('button')).some(
            (button) => (button.textContent || '').trim() === 'AI ACTIVE',
          ),
          aiStatusVisible: (document.body.textContent || '').includes('AI ACTIVE'),
          health,
        };
      })()`,
      true,
    );
    record(
      'renderer.preload-bridge',
      rendererResult.apiBaseUrl === backend.url && rendererResult.desktop === true,
      rendererResult.apiBaseUrl,
    );
    record('renderer.no-node-globals', rendererResult.hasNodeRequire === false);
    record('renderer.app-mounted', rendererResult.rootTextLength > 0);
    record(
      'renderer.ai-config-trigger-hidden',
      rendererResult.aiStatusVisible === true && rendererResult.aiTriggerIsButton === false,
    );
    record(
      'renderer.backend-fetch',
      rendererResult.health?.status === 'ok' && rendererResult.health?.db?.ok === true,
    );

    result.ok = true;
  } catch (error) {
    result.ok = false;
    result.error = error?.message ?? String(error);
  } finally {
    try {
      testWindow?.destroy();
    } catch {
      // Ignore.
    }
    if (backend) {
      try {
        await backend.stop();
      } catch {
        // Ignore.
      }
    }
    if (frontendServer) {
      try {
        await frontendServer.close();
      } catch {
        // Ignore.
      }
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

let frontendHandle = null;
let backendHandle = null;
let quitCleanupStarted = false;
let quitCleanupFinished = false;

async function shutdownServices() {
  cancelOAuthPolling();
  const backend = backendHandle;
  const frontendServer = frontendHandle;
  backendHandle = null;
  frontendHandle = null;
  if (backend) {
    try {
      await backend.stop();
    } catch {
      // Ignore shutdown errors.
    }
  }
  if (frontendServer) {
    try {
      await frontendServer.close();
    } catch {
      // Ignore.
    }
  }
}

async function startNormal() {
  try {
    Menu.setApplicationMenu(null);
    installSessionGuards();

    frontendHandle = await startFrontendServer({ rootDir: frontendDir });
    allowedOrigin = new URL(frontendHandle.url).origin;

    const backendPort = await findFreePort(preferredOAuthPort());
    backendHandle = await startBackend({ port: backendPort, appOrigin: allowedOrigin });
    runtimeConfig = { apiBaseUrl: backendHandle.url, desktop: true, platform: process.platform };

    mainWindow = createAppWindow({ show: true });
    applyWebContentsPolicy(mainWindow.webContents, allowedOrigin);
    mainWindow.on('closed', () => {
      cancelOAuthPolling();
      mainWindow = null;
    });
    await mainWindow.loadURL(frontendHandle.url);
  } catch (error) {
    await shutdownServices();
    dialog.showErrorBox(
      `${APP_NAME} could not start`,
      `${error?.message ?? error}\n\nLogs: ${path.join(logsDir, 'backend.log')}`,
    );
    app.exit(1);
  }
}

const gotSingleInstanceLock = isSelfTest || isUninstall ? true : app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('before-quit', (event) => {
    if (quitCleanupFinished || isSelfTest || isUninstall) return;
    if (!backendHandle && !frontendHandle) {
      quitCleanupFinished = true;
      return;
    }
    event.preventDefault();
    if (quitCleanupStarted) return;
    quitCleanupStarted = true;
    void shutdownServices().finally(() => {
      quitCleanupFinished = true;
      app.quit();
    });
  });

  app.on('window-all-closed', () => {
    // Self-test/uninstall paths exit only after their cleanup and diagnostics
    // are complete; closing the hidden window must not quit early.
    if (isSelfTest || isUninstall) return;
    app.quit();
  });

  app.on('activate', () => {
    if (!mainWindow && backendHandle && allowedOrigin) {
      mainWindow = createAppWindow({ show: true });
      applyWebContentsPolicy(mainWindow.webContents, allowedOrigin);
      mainWindow.on('closed', () => {
        mainWindow = null;
      });
      void mainWindow.loadURL(frontendHandle.url);
    }
  });

  app.whenReady().then(async () => {
    if (isUninstall) {
      await runUninstall();
      return;
    }
    if (isSelfTest) {
      await runSelfTest();
      return;
    }
    await startNormal();
  });
}
