#!/usr/bin/env node
/**
 * DYNIX TRACE - desktop packaging pipeline.
 *
 * Builds the existing product without touching tracked build output:
 *   1. builds the root React frontend into desktop/build/app/frontend
 *   2. builds the setup-wizard UI into desktop/build/installer-ui
 *   3. compiles the existing Fastify backend and stages production-only
 *      dependencies into desktop/build/app/server
 *   4. packages the installed application shell ("DYNIX TRACE.exe")
 *   5. hashes the complete payload into payload-manifest.json
 *   6. packages the setup host ("DYNIX TRACE Setup.exe") that embeds the
 *      payload and the wizard UI
 *
 * Local runtime data (SQLite, auth databases), SMTP credentials and the
 * development ai-config.json file are never copied. Instead:
 *   - the Google/GitHub OAuth client entries from server/.env are bundled into
 *     installed-server/oauth-providers.json so desktop Google/GitHub sign-in
 *     works on the loopback backend;
 *   - the owner's preconfigured AI settings are whitelisted from
 *     server/.data/ai-config.json into installed-server/ai-runtime.json and
 *     served read-only by the backend (DYNIX_AI_CONFIG_LOCKED=true).
 * Neither file's secret values are logged. The output is explicitly unsigned:
 * this script does not create or claim any code signature.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopRoot, '..');
const buildRoot = path.join(desktopRoot, 'build');
const releaseRoot = path.join(desktopRoot, 'release');
const installerRoot = path.join(desktopRoot, 'installer');
const serverRoot = path.join(repoRoot, 'server');

const APP_NAME = 'DYNIX TRACE';
const APP_VERSION = '1.0.0';
const APP_EXECUTABLE = `${APP_NAME}.exe`;
const SETUP_NAME = `${APP_NAME} Setup`;
const SETUP_EXECUTABLE = `${SETUP_NAME}.exe`;
const RELEASE_DIR_NAME = `DYNIX-TRACE-Setup-${APP_VERSION}-win-x64`;
// Multi-size PNG-in-ICO built from public/icon.svg (16/24/32/48/64/128/256).
const APP_ICON_PATH = path.join(desktopRoot, 'assets', 'dynix-trace.ico');

const requireFromDesktop = createRequire(path.join(desktopRoot, 'package.json'));
const engine = requireFromDesktop('./installer-host/engine.cjs');

function log(message) {
  process.stdout.write(`[build] ${message}\n`);
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function runNode(scriptPath, args, { cwd }) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd,
    env: process.env,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${path.basename(scriptPath)} ${args.join(' ')} exited with code ${result.status}`,
    );
  }
}

function findNpmCli() {
  const candidates = [
    process.env.npm_execpath,
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].filter((candidate) => typeof candidate === 'string' && candidate.length > 0);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not locate npm-cli.js for production dependency discovery.');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function parseDotEnvFile(filePath) {
  const values = {};
  if (!fs.existsSync(filePath)) return values;
  const text = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    const equals = line.indexOf('=');
    if (equals <= 0) continue;
    const key = line.slice(0, equals).trim();
    let value = line.slice(equals + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

/**
 * Reads only the OAuth client entries needed for desktop Google/GitHub
 * sign-in. SMTP and any other local .env values are never read into the
 * payload. Callback URLs are fixed loopback URLs registered with each
 * provider, so the desktop backend must bind the matching port for OAuth.
 */
function readBundledOAuthConfig() {
  const source = parseDotEnvFile(path.join(serverRoot, '.env'));
  const config = {};
  for (const [id, prefix] of [
    ['google', 'GOOGLE'],
    ['github', 'GITHUB'],
  ]) {
    const clientId = (source[`${prefix}_CLIENT_ID`] ?? '').trim();
    const clientSecret = (source[`${prefix}_CLIENT_SECRET`] ?? '').trim();
    const callbackUrl = (source[`${prefix}_CALLBACK_URL`] ?? '').trim();
    if (clientId.length > 0 && clientSecret.length > 0 && callbackUrl.length > 0) {
      config[id] = { clientId, clientSecret, callbackUrl };
    }
  }
  return config;
}

const AI_PROVIDER_IDS = ['openai', 'anthropic', 'openrouter', 'groq', 'ollama', 'custom'];

/**
 * Reads the owner's preconfigured AI settings from server/.data/ai-config.json
 * and returns a whitelisted copy for the installed backend. The API key is
 * required for analysis to work, so it is copied into the payload runtime
 * file, but it is never logged or placed in the manifest.
 */
function readBundledAiConfig() {
  const sourcePath = path.join(serverRoot, '.data', 'ai-config.json');
  if (!fs.existsSync(sourcePath)) {
    throw new Error(
      'AI runtime configuration source is missing: server/.data/ai-config.json is required for the packaged build.',
    );
  }
  let parsed;
  try {
    parsed = readJson(sourcePath);
  } catch {
    throw new Error(`AI runtime configuration source is not valid JSON: ${sourcePath}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI runtime configuration source must be a JSON object.');
  }
  const provider = typeof parsed.provider === 'string' ? parsed.provider.trim() : '';
  if (!AI_PROVIDER_IDS.includes(provider)) {
    throw new Error('AI runtime configuration has an unsupported provider.');
  }
  const baseUrl = typeof parsed.baseUrl === 'string' ? parsed.baseUrl.trim() : '';
  if (baseUrl.length === 0) {
    throw new Error('AI runtime configuration is missing baseUrl.');
  }
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('protocol');
    if (url.username.length > 0 || url.password.length > 0) throw new Error('credentials');
  } catch {
    throw new Error(
      'AI runtime configuration baseUrl must be a valid http(s) URL without embedded credentials.',
    );
  }
  const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
  if (provider !== 'ollama' && apiKey.length === 0) {
    throw new Error(`AI runtime configuration for provider "${provider}" is missing an API key.`);
  }
  return {
    provider,
    baseUrl,
    model: typeof parsed.model === 'string' ? parsed.model.trim() : '',
    apiKey: apiKey.length > 0 ? apiKey : null,
    timeoutMs: typeof parsed.timeoutMs === 'number' ? parsed.timeoutMs : 8000,
    maxRetries: typeof parsed.maxRetries === 'number' ? parsed.maxRetries : 5,
    organizationId:
      typeof parsed.organizationId === 'string' && parsed.organizationId.trim().length > 0
        ? parsed.organizationId.trim()
        : null,
    updatedAt:
      typeof parsed.updatedAt === 'string' && parsed.updatedAt.length > 0
        ? parsed.updatedAt
        : new Date().toISOString(),
  };
}

async function copyDirectory(source, destination) {
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  await fsp.cp(source, destination, {
    recursive: true,
    force: true,
    errorOnExist: false,
    dereference: true,
  });
}

async function moveDirectory(source, destination) {
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await fsp.rename(source, destination);
      return;
    } catch (error) {
      if (attempt === 4) {
        // Cross-device or transient Windows locks: fall back to copy + remove.
        await fsp.cp(source, destination, { recursive: true, force: true });
        await fsp.rm(source, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
}

async function listFiles(rootDir) {
  const files = [];
  async function walk(dir, prefix) {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const stats = await fsp.lstat(abs);
      if (stats.isSymbolicLink()) {
        throw new Error(`Unexpected symbolic link in build output: ${abs}`);
      }
      if (stats.isDirectory()) {
        await walk(abs, rel);
      } else if (stats.isFile()) {
        files.push({ rel, abs, size: stats.size });
      } else {
        throw new Error(`Unexpected file type in build output: ${abs}`);
      }
    }
  }
  await walk(rootDir, '');
  files.sort((a, b) => {
    const left = a.rel.toLowerCase();
    const right = b.rel.toLowerCase();
    if (left < right) return -1;
    if (left > right) return 1;
    return a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0;
  });
  return files;
}

async function sha256File(filePath) {
  const hash = createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return hash.digest('hex');
}

/**
 * Local runtime state, secrets and development-only metadata must never end up
 * inside the shipped payload or the setup resources.
 */
function findForbiddenBuildPaths(relativePaths) {
  const problems = [];
  const forbiddenNames = new Set([
    '.env',
    '.npmrc',
    '.data',
    'ai-config.json',
    'dynix-trace-install.json',
    'build-info.json',
    'self-test.json',
  ]);
  for (const rel of relativePaths) {
    const segments = rel.toLowerCase().split('/');
    for (const segment of segments) {
      if (
        forbiddenNames.has(segment) ||
        segment.startsWith('.env.') ||
        segment.startsWith('.data.') ||
        segment === '.git' ||
        /\.sqlite($|-)/.test(segment)
      ) {
        problems.push(rel);
        break;
      }
    }
  }
  return problems;
}

function findFilesBySuffix(files, suffix) {
  const lower = suffix.toLowerCase();
  return files.filter((file) => file.rel.toLowerCase().endsWith(lower));
}

async function buildFrontends() {
  log('Building installed-app frontend...');
  runNode(
    path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js'),
    ['build', '--outDir', path.join(buildRoot, 'app', 'frontend'), '--emptyOutDir'],
    { cwd: repoRoot },
  );
  const frontendIndex = path.join(buildRoot, 'app', 'frontend', 'index.html');
  assert.ok(fs.existsSync(frontendIndex), 'Installed-app frontend build is missing index.html.');

  log('Building setup-wizard UI...');
  runNode(
    path.join(installerRoot, 'node_modules', 'vite', 'bin', 'vite.js'),
    ['build', '--outDir', path.join(buildRoot, 'installer-ui'), '--emptyOutDir'],
    { cwd: installerRoot },
  );
  const installerIndex = path.join(buildRoot, 'installer-ui', 'index.html');
  assert.ok(fs.existsSync(installerIndex), 'Installer UI build is missing index.html.');
  const installerHtml = await fsp.readFile(installerIndex, 'utf8');
  assert.ok(
    !/fonts\.(googleapis|gstatic)\.com/i.test(installerHtml),
    'Installer UI must not depend on external font hosts.',
  );
}

async function buildServer() {
  log('Compiling Fastify backend...');
  const serverDistSource = path.join(buildRoot, 'server', 'dist');
  await fsp.rm(path.join(buildRoot, 'server'), { recursive: true, force: true });
  runNode(path.join(serverRoot, 'node_modules', 'typescript', 'bin', 'tsc'), ['-p', 'tsconfig.build.json'], {
    cwd: serverRoot,
  });
  assert.ok(
    fs.existsSync(path.join(serverDistSource, 'index.js')),
    'Compiled backend entry desktop/build/server/dist/index.js is missing.',
  );

  const serverStage = path.join(buildRoot, 'app', 'server');
  await fsp.mkdir(path.join(serverStage, 'dist'), { recursive: true });
  await copyDirectory(serverDistSource, path.join(serverStage, 'dist'));
  await copyDirectory(path.join(serverRoot, 'prompts'), path.join(serverStage, 'prompts'));
  await fsp.copyFile(path.join(serverRoot, 'package.json'), path.join(serverStage, 'package.json'));

  // Discover production dependencies from the installed tree and copy only
  // those package directories. Dev tooling (TypeScript, @types, ...) and any
  // local .env/.data content are never copied into the payload.
  log('Staging production-only backend dependencies...');
  const npmCli = findNpmCli();
  const listing = spawnSync(
    process.execPath,
    [npmCli, 'ls', '--omit=dev', '--parseable', '--all'],
    { cwd: serverRoot, encoding: 'utf8', windowsHide: true },
  );
  if (listing.status !== 0) {
    throw new Error(`npm ls --omit=dev failed: ${listing.stderr || listing.stdout}`);
  }
  const serverRealRoot = await fsp.realpath(serverRoot);
  const packageDirs = listing.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => path.resolve(line) !== path.resolve(serverRoot))
    .map((line) => path.resolve(line));
  assert.ok(packageDirs.length >= 6, 'Production dependency discovery returned too few packages.');
  for (const packageDir of packageDirs) {
    const relative = path.relative(serverRealRoot, packageDir);
    assert.ok(
      relative.startsWith(`node_modules${path.sep}`) || relative.startsWith('node_modules/'),
      `Unexpected production dependency path: ${packageDir}`,
    );
    const source = fs.existsSync(packageDir) ? packageDir : path.join(serverRealRoot, relative);
    assert.ok(fs.existsSync(source), `Production dependency is missing: ${source}`);
    await copyDirectory(source, path.join(serverStage, relative));
  }

  const requiredPackages = [
    'fastify',
    '@fastify/cookie',
    '@fastify/cors',
    '@node-rs/argon2',
    '@node-rs/argon2-win32-x64-msvc',
    'jose',
    'zod',
  ];
  for (const name of requiredPackages) {
    assert.ok(
      fs.existsSync(path.join(serverStage, 'node_modules', ...name.split('/'), 'package.json')),
      `Required production dependency was not staged: ${name}`,
    );
  }
  for (const excluded of ['typescript', '@types', 'tsx', '.bin']) {
    assert.ok(
      !fs.existsSync(path.join(serverStage, 'node_modules', excluded)),
      `Development-only dependency leaked into the payload: ${excluded}`,
    );
  }
  const oauthConfig = readBundledOAuthConfig();
  await fsp.writeFile(
    path.join(serverStage, 'oauth-providers.json'),
    `${JSON.stringify(oauthConfig, null, 2)}\n`,
    'utf8',
  );
  log(`Bundled OAuth sign-in providers: ${Object.keys(oauthConfig).join(', ') || 'none'}`);

  const aiConfig = readBundledAiConfig();
  await fsp.writeFile(
    path.join(serverStage, 'ai-runtime.json'),
    `${JSON.stringify(aiConfig, null, 2)}\n`,
    'utf8',
  );
  log(
    `Bundled locked AI runtime config: provider=${aiConfig.provider}, model=${aiConfig.model || 'unset'}`,
  );

  assert.ok(
    !fs.existsSync(path.join(serverStage, '.env')) &&
      !fs.existsSync(path.join(serverStage, '.data')) &&
      !fs.existsSync(path.join(serverStage, 'ai-config.json')),
    'Local env/data leaked into the staged backend.',
  );

  const nativeBindings = await listFiles(path.join(serverStage, 'node_modules', '@node-rs'));
  assert.ok(
    nativeBindings.some((file) => file.rel.toLowerCase().endsWith('.node')),
    'The Argon2 native binding was not staged.',
  );
}

async function stageAppSource() {
  log('Staging application host source...');
  const appSrc = path.join(buildRoot, 'app-src');
  await fsp.mkdir(appSrc, { recursive: true });
  for (const file of ['main.cjs', 'preload.cjs', 'static-server.cjs', 'uninstall-cleanup.cjs']) {
    await fsp.copyFile(path.join(desktopRoot, 'app-host', file), path.join(appSrc, file));
  }
  await fsp.writeFile(
    path.join(appSrc, 'package.json'),
    `${JSON.stringify(
      {
        name: 'dynix-trace-desktop-app',
        productName: APP_NAME,
        version: APP_VERSION,
        private: true,
        description: 'DYNIX TRACE desktop application host',
        main: 'main.cjs',
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  return appSrc;
}

async function stageInstallerSource() {
  log('Staging setup host source...');
  const installerSrc = path.join(buildRoot, 'installer-src');
  await fsp.mkdir(installerSrc, { recursive: true });
  for (const file of ['main.cjs', 'preload.cjs', 'engine.cjs']) {
    await fsp.copyFile(path.join(desktopRoot, 'installer-host', file), path.join(installerSrc, file));
  }
  // The loopback static server is shared with the installed app host.
  await fsp.copyFile(
    path.join(desktopRoot, 'app-host', 'static-server.cjs'),
    path.join(installerSrc, 'static-server.cjs'),
  );
  await fsp.writeFile(
    path.join(installerSrc, 'package.json'),
    `${JSON.stringify(
      {
        name: 'dynix-trace-setup',
        productName: SETUP_NAME,
        version: APP_VERSION,
        private: true,
        description: `${SETUP_NAME} host`,
        main: 'main.cjs',
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  return installerSrc;
}

async function packageApp(appSrc) {
  log('Packaging installed application with Electron...');
  const electronVersion = readJson(
    path.join(desktopRoot, 'node_modules', 'electron', 'package.json'),
  ).version;
  const packageOut = path.join(buildRoot, 'out-app');
  assert.ok(fs.existsSync(APP_ICON_PATH), `Application icon is missing: ${APP_ICON_PATH}`);
  const packagedPaths = await packager({
    dir: appSrc,
    name: APP_NAME,
    executableName: APP_NAME,
    appVersion: APP_VERSION,
    electronVersion,
    platform: 'win32',
    arch: 'x64',
    out: packageOut,
    overwrite: true,
    asar: true,
    prune: false,
    quiet: true,
    icon: APP_ICON_PATH,
    win32metadata: {
      CompanyName: APP_NAME,
      FileDescription: APP_NAME,
      ProductName: APP_NAME,
      InternalName: APP_NAME,
      OriginalFilename: APP_EXECUTABLE,
    },
  });
  assert.equal(packagedPaths.length, 1, 'Expected exactly one packaged application directory.');
  const packageDir = packagedPaths[0];
  assert.ok(
    fs.existsSync(path.join(packageDir, APP_EXECUTABLE)),
    `Packaged application executable is missing: ${APP_EXECUTABLE}`,
  );

  // The existing backend + frontend are shipped as real files beside app.asar
  // so the backend can be spawned by Node/Electron at runtime.
  const resourcesDir = path.join(packageDir, 'resources');
  await copyDirectory(path.join(buildRoot, 'app', 'frontend'), path.join(resourcesDir, 'frontend'));
  await copyDirectory(path.join(buildRoot, 'app', 'server'), path.join(resourcesDir, 'server'));
  return packageDir;
}

async function buildPayload(appPackageDir) {
  log('Assembling verified payload and manifest...');
  const payloadRoot = path.join(buildRoot, 'payload');
  const payloadDir = path.join(payloadRoot, 'app');
  await fsp.rm(payloadRoot, { recursive: true, force: true });
  await fsp.mkdir(payloadRoot, { recursive: true });
  await moveDirectory(appPackageDir, payloadDir);

  const files = await listFiles(payloadDir);
  const forbidden = findForbiddenBuildPaths(files.map((file) => file.rel));
  assert.deepEqual(forbidden, [], `Forbidden secret/data files found in payload: ${forbidden.join(', ')}`);

  const required = [
    APP_EXECUTABLE,
    'resources/app.asar',
    'resources/frontend/index.html',
    'resources/server/dist/index.js',
    'resources/server/dist/ai/prompts.js',
    'resources/server/oauth-providers.json',
    'resources/server/ai-runtime.json',
    'resources/server/package.json',
    'resources/server/prompts/evidence-analysis.md',
    'resources/server/node_modules/fastify/package.json',
    'resources/server/node_modules/@node-rs/argon2-win32-x64-msvc/package.json',
  ];
  const fileKeys = new Set(files.map((file) => file.rel.toLowerCase()));
  for (const rel of required) {
    assert.ok(fileKeys.has(rel.toLowerCase()), `Payload is missing a required file: ${rel}`);
  }
  assert.ok(
    files.some((file) => /^resources\/server\/node_modules\/@node-rs\/.*\.node$/i.test(file.rel)),
    'Payload is missing the Argon2 native binding.',
  );
  assert.ok(
    !files.some((file) => /^resources\/server\/(src|tests)\//i.test(file.rel)),
    'Payload must not contain backend source or tests.',
  );
  assert.ok(
    !files.some((file) => /^resources\/(installer|payload)\//i.test(file.rel)),
    'Installed application payload must not embed setup resources.',
  );

  const entries = [];
  let totalBytes = 0;
  for (const file of files) {
    const digest = await sha256File(file.abs);
    entries.push({ path: file.rel, size: file.size, sha256: digest });
    totalBytes += file.size;
  }
  const manifest = {
    schemaVersion: 1,
    product: APP_NAME,
    version: APP_VERSION,
    executable: APP_EXECUTABLE,
    totalBytes,
    files: entries,
  };
  const manifestPath = path.join(payloadRoot, 'payload-manifest.json');
  await fsp.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const validated = await engine.readPayloadManifest(manifestPath, payloadDir);
  assert.equal(validated.executable, APP_EXECUTABLE);
  assert.equal(validated.files.length, entries.length);
  assert.equal(validated.totalBytes, totalBytes);
  log(`Payload: ${entries.length} files, ${formatBytes(totalBytes)}`);
  return { payloadRoot, payloadDir, manifestPath, manifest, payloadBytes: totalBytes };
}

async function packageInstaller(installerSrc, payloadRoot) {
  log('Packaging setup host with Electron...');
  const electronVersion = readJson(
    path.join(desktopRoot, 'node_modules', 'electron', 'package.json'),
  ).version;
  const packageOut = path.join(buildRoot, 'out-installer');
  assert.ok(fs.existsSync(APP_ICON_PATH), `Setup icon is missing: ${APP_ICON_PATH}`);
  const packagedPaths = await packager({
    dir: installerSrc,
    name: SETUP_NAME,
    executableName: SETUP_NAME,
    appVersion: APP_VERSION,
    electronVersion,
    platform: 'win32',
    arch: 'x64',
    out: packageOut,
    overwrite: true,
    asar: true,
    prune: false,
    quiet: true,
    icon: APP_ICON_PATH,
    win32metadata: {
      CompanyName: APP_NAME,
      FileDescription: SETUP_NAME,
      ProductName: SETUP_NAME,
      InternalName: SETUP_NAME,
      OriginalFilename: SETUP_EXECUTABLE,
    },
  });
  assert.equal(packagedPaths.length, 1, 'Expected exactly one packaged setup directory.');
  const packageDir = packagedPaths[0];
  assert.ok(
    fs.existsSync(path.join(packageDir, SETUP_EXECUTABLE)),
    `Packaged setup executable is missing: ${SETUP_EXECUTABLE}`,
  );

  const resourcesDir = path.join(packageDir, 'resources');
  await copyDirectory(
    path.join(buildRoot, 'installer-ui'),
    path.join(resourcesDir, 'installer-ui'),
  );
  await copyDirectory(payloadRoot, path.join(resourcesDir, 'payload'));
  assert.ok(
    fs.existsSync(path.join(resourcesDir, 'payload', 'payload-manifest.json')),
    'Setup package is missing its payload manifest.',
  );
  assert.ok(
    fs.existsSync(path.join(resourcesDir, 'payload', 'app', APP_EXECUTABLE)),
    'Setup package is missing the installed application payload.',
  );
  return packageDir;
}

async function auditSetupResources(packageDir) {
  const resourcesDir = path.join(packageDir, 'resources');
  const payloadFiles = await listFiles(path.join(resourcesDir, 'payload'));
  const uiFiles = await listFiles(path.join(resourcesDir, 'installer-ui'));
  const forbidden = findForbiddenBuildPaths([
    ...payloadFiles.map((file) => `payload/${file.rel}`),
    ...uiFiles.map((file) => `installer-ui/${file.rel}`),
  ]);
  assert.deepEqual(
    forbidden,
    [],
    `Forbidden secret/data files found in setup resources: ${forbidden.join(', ')}`,
  );
  return [...payloadFiles, ...uiFiles].reduce((sum, file) => sum + file.size, 0);
}

async function writeChecksums(releaseDir) {
  const targets = [SETUP_EXECUTABLE, 'resources/app.asar', 'resources/payload/payload-manifest.json'];
  const lines = [];
  for (const rel of targets) {
    const abs = path.join(releaseDir, ...rel.split('/'));
    assert.ok(fs.existsSync(abs), `Release is missing ${rel}`);
    lines.push(`${await sha256File(abs)}  ${rel}`);
  }
  await fsp.writeFile(path.join(releaseDir, 'SHA256SUMS.txt'), `${lines.join('\n')}\n`, 'utf8');
  return lines;
}

async function main() {
  if (process.platform !== 'win32') {
    throw new Error('This packaging pipeline builds the Windows x64 desktop release on Windows.');
  }

  const startedAt = new Date();
  log('Cleaning desktop/build and desktop/release...');
  await fsp.rm(buildRoot, { recursive: true, force: true });
  await fsp.rm(releaseRoot, { recursive: true, force: true });
  await fsp.rm(path.join(installerRoot, 'dist'), { recursive: true, force: true });
  await fsp.mkdir(buildRoot, { recursive: true });
  await fsp.mkdir(releaseRoot, { recursive: true });

  await buildFrontends();
  await buildServer();
  const appSrc = await stageAppSource();
  const installerSrc = await stageInstallerSource();

  const appPackageDir = await packageApp(appSrc);
  const payload = await buildPayload(appPackageDir);
  const installerPackageDir = await packageInstaller(installerSrc, payload.payloadRoot);
  const setupResourceBytes = await auditSetupResources(installerPackageDir);

  const releaseDir = path.join(releaseRoot, RELEASE_DIR_NAME);
  await moveDirectory(installerPackageDir, releaseDir);
  const setupExe = path.join(releaseDir, SETUP_EXECUTABLE);
  assert.ok(fs.existsSync(setupExe), 'Final release folder is missing the setup executable.');
  const checksumLines = await writeChecksums(releaseDir);
  const setupExeStats = await fsp.stat(setupExe);

  const buildInfo = {
    product: APP_NAME,
    version: APP_VERSION,
    builtAtIso: startedAt.toISOString(),
    electronVersion: readJson(path.join(desktopRoot, 'node_modules', 'electron', 'package.json'))
      .version,
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    signed: false,
    payload: {
      files: payload.manifest.files.length,
      bytes: payload.payloadBytes,
      manifestSha256: await sha256File(payload.manifestPath),
    },
    setup: {
      executable: SETUP_EXECUTABLE,
      executableBytes: setupExeStats.size,
      resourcesBytes: setupResourceBytes,
      releaseDir: path.relative(desktopRoot, releaseDir).replaceAll('\\', '/'),
      checksums: checksumLines,
    },
  };
  await fsp.writeFile(
    path.join(buildRoot, 'build-info.json'),
    `${JSON.stringify(buildInfo, null, 2)}\n`,
    'utf8',
  );

  log(`Payload manifest SHA-256: ${buildInfo.payload.manifestSha256}`);
  log(`Release folder: ${releaseDir}`);
  log(`Setup executable: ${setupExe} (${formatBytes(setupExeStats.size)})`);
  log('WARNING: binaries are not code-signed. Sign with an Authenticode certificate before public distribution.');
  log(`Done in ${((Date.now() - startedAt.getTime()) / 1000).toFixed(1)}s.`);
}

main().catch((error) => {
  process.stderr.write(`[build] FAILED: ${error?.stack ?? error}\n`);
  process.exit(1);
});
