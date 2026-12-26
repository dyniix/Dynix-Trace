import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const engine = require('../installer-host/engine.cjs');

async function makeTempRoot(prefix = 'dynix-engine-') {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function makePayload(root, files, options = {}) {
  const payloadDir = path.join(root, options.dirName ?? 'payload-app');
  const manifestPath = path.join(root, options.manifestName ?? 'payload-manifest.json');
  const entries = [];
  let totalBytes = 0;
  for (const [relPath, content] of Object.entries(files)) {
    const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const abs = path.join(payloadDir, ...relPath.split('/'));
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, buffer);
    entries.push({ path: relPath, size: buffer.length, sha256: sha256(buffer) });
    totalBytes += buffer.length;
  }
  const manifest = {
    schemaVersion: 1,
    product: 'DYNIX TRACE',
    version: options.version ?? '1.0.0',
    executable: options.executable ?? 'Dynix Trace.exe',
    totalBytes,
    files: entries,
  };
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  return { payloadDir, manifestPath, manifest };
}

function fakeShortcutWriter(calls, failOnCall = -1) {
  let count = 0;
  return async (payload) => {
    count += 1;
    if (count === failOnCall) throw new Error('simulated shortcut failure');
    calls.push(payload);
    await fs.mkdir(path.dirname(payload.path), { recursive: true });
    await fs.writeFile(payload.path, `lnk:${payload.target}:${payload.args}`, 'utf8');
  };
}

function fakeRegistryWriter(events) {
  return {
    async registerUninstall(info) {
      events.push({ type: 'register', info });
    },
    async unregisterUninstall() {
      events.push({ type: 'unregister' });
    },
  };
}

async function makeFolders(root) {
  const special = {
    desktop: path.join(root, 'Desktop'),
    startMenuPrograms: path.join(root, 'StartMenu', 'Programs'),
    startup: path.join(root, 'StartMenu', 'Programs', 'Startup'),
  };
  for (const dir of Object.values(special)) await fs.mkdir(dir, { recursive: true });
  return special;
}

test('validatePathSyntax rejects unsafe paths and accepts a normal per-user folder', () => {
  const env = {
    SystemRoot: 'C:\\Windows',
    ProgramFiles: 'C:\\Program Files',
    'ProgramFiles(x86)': 'C:\\Program Files (x86)',
    ProgramData: 'C:\\ProgramData',
    APPDATA: 'C:\\Users\\Tester\\AppData\\Roaming',
    LOCALAPPDATA: 'C:\\Users\\Tester\\AppData\\Local',
    USERPROFILE: 'C:\\Users\\Tester',
  };
  const options = { env, homedir: 'C:\\Users\\Tester' };

  assert.equal(
    engine.validatePathSyntax('C:\\Users\\Tester\\AppData\\Local\\Programs\\DYNIX TRACE', options).valid,
    true,
  );
  for (const bad of [
    '',
    '   ',
    'relative\\path',
    '\\\\server\\share\\DYNIX TRACE',
    'C:\\',
    'C:\\Program Files\\..\\DYNIX',
    'C:\\CON\\DYNIX',
    'C:\\Temp\\NUL.txt',
    'C:\\Temp\\\\Empty',
    'C:\\Temp\\bad<name',
    'C:\\Temp\\bad \\folder',
    'C:\\Temp\\bad.\\folder',
    'C:\\Windows\\System32\\DYNIX',
    'C:\\Program Files',
    'C:\\Users\\Tester',
    'C:\\Users\\Tester\\AppData\\Local',
  ]) {
    assert.equal(engine.validatePathSyntax(bad, options).valid, false, bad);
  }
  assert.equal(
    engine.validatePathSyntax('C:\\Program Files\\DYNIX TRACE', options).valid,
    true,
    'a subfolder inside Program Files is allowed (subject to permission checks)',
  );
});

test('validateTargetDirectory rejects non-empty unrelated folders and accepts an empty folder', async (t) => {
  const root = await makeTempRoot();
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const emptyTarget = path.join(root, 'EmptyTarget');
  await fs.mkdir(emptyTarget);
  const emptyResult = await engine.validateTargetDirectory(emptyTarget);
  assert.equal(emptyResult.valid, true);
  assert.equal(emptyResult.canonicalPath.toLowerCase(), emptyTarget.toLowerCase());

  const unrelated = path.join(root, 'Existing');
  await fs.mkdir(unrelated);
  await fs.writeFile(path.join(unrelated, 'notes.txt'), 'keep me');
  const unrelatedResult = await engine.validateTargetDirectory(unrelated);
  assert.equal(unrelatedResult.valid, false);
  assert.match(unrelatedResult.reason, /not empty/i);

  const fresh = path.join(root, 'NewParent', 'DYNIX TRACE');
  const freshResult = await engine.validateTargetDirectory(fresh);
  assert.equal(freshResult.valid, true);
  assert.equal(freshResult.exists, false);
});

test('validateTargetDirectory rejects a junction on the target path', async (t) => {
  const root = await makeTempRoot();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const real = path.join(root, 'Real');
  await fs.mkdir(real);
  const link = path.join(root, 'Link');
  try {
    await fs.symlink(real, link, 'junction');
  } catch {
    t.skip('junction creation is not permitted in this environment');
    return;
  }
  const result = await engine.validateTargetDirectory(path.join(link, 'DYNIX TRACE'));
  assert.equal(result.valid, false);
  assert.match(result.reason, /symbolic link|junction/i);
});

test('installDynixTrace copies the verified payload, emits monotonic progress, and configures shortcuts', async (t) => {
  const root = await makeTempRoot();
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const payload = await makePayload(root, {
    'Dynix Trace.exe': 'fake-runtime',
    'resources/app.asar': 'fake-asar',
    'resources/server/dist/index.js': 'console.log("server");',
  });
  const special = await makeFolders(root);
  const shortcuts = [];
  const registryEvents = [];
  const progress = [];
  const target = path.join(root, 'Apps', 'DYNIX TRACE');
  const previousAppData = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = path.join(root, 'AppData', 'Local');
  t.after(() => {
    if (previousAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previousAppData;
  });

  const result = await engine.installDynixTrace({
    preferences: {
      installationPath: target,
      desktopShortcut: true,
      startMenuShortcut: true,
      startWithWindows: true,
    },
    payloadDir: payload.payloadDir,
    payloadManifestPath: payload.manifestPath,
    onProgress: (p) => progress.push(p),
    shortcutWriter: fakeShortcutWriter(shortcuts),
    registryWriter: fakeRegistryWriter(registryEvents),
    getSpecialFolders: () => special,
  });

  assert.equal(result.outcome, 'native_succeeded', result.errorMessage);
  assert.equal(result.installPath.toLowerCase(), target.toLowerCase());
  assert.equal(result.installedVersion, '1.0.0');
  assert.equal(await fs.readFile(path.join(target, 'Dynix Trace.exe'), 'utf8'), 'fake-runtime');
  assert.equal(
    await fs.readFile(path.join(target, 'resources', 'server', 'dist', 'index.js'), 'utf8'),
    'console.log("server");',
  );
  const marker = JSON.parse(await fs.readFile(path.join(target, 'dynix-trace-install.json'), 'utf8'));
  assert.equal(marker.product, 'DYNIX TRACE');
  assert.equal(marker.version, '1.0.0');
  assert.equal(marker.shortcuts.startWithWindows, true);

  assert.ok(progress.length >= 5);
  for (let index = 0; index < progress.length; index += 1) {
    assert.equal(progress[index].mode, 'native');
    if (index > 0) assert.ok(progress[index].percentage >= progress[index - 1].percentage);
  }
  assert.equal(progress.at(-1).percentage, 100);
  assert.equal(progress.at(-1).isComplete, true);

  assert.equal(shortcuts.length, 3);
  const byDir = Object.fromEntries(shortcuts.map((call) => [path.dirname(call.path), call]));
  assert.equal(byDir[special.desktop].target.toLowerCase(), path.join(target, 'Dynix Trace.exe').toLowerCase());
  assert.equal(byDir[special.startup].args, '--autostart');
  assert.equal(byDir[special.startMenuPrograms].args, '');

  assert.equal(registryEvents.length, 1);
  assert.equal(registryEvents[0].type, 'register');
  assert.equal(registryEvents[0].info.uninstallArgs, '--uninstall');

  const parentEntries = await fs.readdir(path.dirname(target));
  assert.deepEqual(parentEntries, ['DYNIX TRACE']);
});

test('upgrade replaces the previous installation and honours changed shortcut preferences', async (t) => {
  const root = await makeTempRoot();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const target = path.join(root, 'DYNIX TRACE');
  const special = await makeFolders(root);
  const shortcuts = [];
  const registryEvents = [];

  const v1 = await makePayload(root, {
    'Dynix Trace.exe': 'v1',
    'old-only.txt': 'old',
  }, { dirName: 'payload-v1' });
  const first = await engine.installDynixTrace({
    preferences: { installationPath: target, desktopShortcut: true, startMenuShortcut: true, startWithWindows: true },
    payloadDir: v1.payloadDir,
    payloadManifestPath: v1.manifestPath,
    shortcutWriter: fakeShortcutWriter(shortcuts),
    registryWriter: fakeRegistryWriter(registryEvents),
    getSpecialFolders: () => special,
  });
  assert.equal(first.outcome, 'native_succeeded');
  assert.ok(await fs.stat(path.join(special.desktop, 'DYNIX TRACE.lnk')));

  const v2 = await makePayload(root, {
    'Dynix Trace.exe': 'v2',
  }, { dirName: 'payload-v2', version: '2.0.0' });
  const second = await engine.installDynixTrace({
    preferences: { installationPath: target, desktopShortcut: false, startMenuShortcut: true, startWithWindows: false },
    payloadDir: v2.payloadDir,
    payloadManifestPath: v2.manifestPath,
    shortcutWriter: fakeShortcutWriter(shortcuts),
    registryWriter: fakeRegistryWriter(registryEvents),
    getSpecialFolders: () => special,
  });
  assert.equal(second.outcome, 'native_succeeded', second.errorMessage);
  assert.equal(await fs.readFile(path.join(target, 'Dynix Trace.exe'), 'utf8'), 'v2');
  await assert.rejects(fs.stat(path.join(target, 'old-only.txt')));
  await assert.rejects(fs.stat(path.join(special.desktop, 'DYNIX TRACE.lnk')));
  await assert.rejects(fs.stat(path.join(special.startup, 'DYNIX TRACE.lnk')));
  assert.ok(await fs.stat(path.join(special.startMenuPrograms, 'DYNIX TRACE.lnk')));
  const marker = JSON.parse(await fs.readFile(path.join(target, 'dynix-trace-install.json'), 'utf8'));
  assert.equal(marker.version, '2.0.0');
  assert.deepEqual((await fs.readdir(root)).filter((name) => name.includes('dynix-backup') || name.includes('dynix-setup')), []);
});

test('payload tampering is detected before any write', async (t) => {
  const root = await makeTempRoot();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const payload = await makePayload(root, {
    'Dynix Trace.exe': 'original',
    'other.txt': 'data',
  });
  await fs.writeFile(path.join(payload.payloadDir, 'Dynix Trace.exe'), 'tampered', 'utf8');

  const target = path.join(root, 'DYNIX TRACE');
  const result = await engine.installDynixTrace({
    preferences: { installationPath: target, desktopShortcut: false, startMenuShortcut: false, startWithWindows: false },
    payloadDir: payload.payloadDir,
    payloadManifestPath: payload.manifestPath,
    shortcutWriter: fakeShortcutWriter([]),
    registryWriter: fakeRegistryWriter([]),
    getSpecialFolders: () => ({}),
  });
  assert.equal(result.outcome, 'native_failed');
  assert.match(result.errorMessage, /SHA-256|size/i);
  await assert.rejects(fs.stat(target));
});

test('extra files in the payload are rejected', async (t) => {
  const root = await makeTempRoot();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const payload = await makePayload(root, { 'Dynix Trace.exe': 'original' });
  await fs.writeFile(path.join(payload.payloadDir, 'extra.dll'), 'unexpected');
  await assert.rejects(
    engine.verifyPayload(
      await engine.readPayloadManifest(payload.manifestPath, payload.payloadDir),
      payload.payloadDir,
    ),
    /do not match/i,
  );
});

test('cancellation during copy rolls back and leaves no target or staging directory', async (t) => {
  const root = await makeTempRoot();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const files = {};
  for (let index = 0; index < 14; index += 1) {
    files[`payload/file-${index}.bin`] = randomBytes(64 * 1024);
  }
  files['Dynix Trace.exe'] = 'exe';
  const payload = await makePayload(root, files);
  const target = path.join(root, 'CreatedParent', 'DYNIX TRACE');
  const controller = new AbortController();
  const result = await engine.installDynixTrace({
    preferences: { installationPath: target, desktopShortcut: true, startMenuShortcut: true, startWithWindows: false },
    payloadDir: payload.payloadDir,
    payloadManifestPath: payload.manifestPath,
    signal: controller.signal,
    onProgress: (p) => {
      if (p.percentage >= 30 && !controller.signal.aborted) controller.abort();
    },
    shortcutWriter: fakeShortcutWriter([]),
    registryWriter: fakeRegistryWriter([]),
    getSpecialFolders: () => ({ desktop: path.join(root, 'd'), startMenuPrograms: path.join(root, 's'), startup: path.join(root, 'u') }),
  });
  assert.equal(result.outcome, 'native_cancelled');
  await assert.rejects(fs.stat(target));
  await assert.rejects(fs.stat(path.join(root, 'CreatedParent')));
  assert.deepEqual((await fs.readdir(root)).filter((name) => name.includes('dynix-setup')), []);
});

test('a mid-configuration failure rolls back to the previous installation', async (t) => {
  const root = await makeTempRoot();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const target = path.join(root, 'DYNIX TRACE');
  const special = await makeFolders(root);
  const registryEvents = [];

  const v1 = await makePayload(root, { 'Dynix Trace.exe': 'v1' }, { dirName: 'payload-v1', version: '1.0.0' });
  const first = await engine.installDynixTrace({
    preferences: { installationPath: target, desktopShortcut: true, startMenuShortcut: false, startWithWindows: false },
    payloadDir: v1.payloadDir,
    payloadManifestPath: v1.manifestPath,
    shortcutWriter: fakeShortcutWriter([]),
    registryWriter: fakeRegistryWriter(registryEvents),
    getSpecialFolders: () => special,
  });
  assert.equal(first.outcome, 'native_succeeded');
  const desktopLnk = path.join(special.desktop, 'DYNIX TRACE.lnk');
  const originalShortcut = await fs.readFile(desktopLnk, 'utf8');

  const v2 = await makePayload(root, { 'Dynix Trace.exe': 'v2', 'new.txt': 'new' }, { dirName: 'payload-v2', version: '2.0.0' });
  const registryCalls = [];
  const writeCount = { count: 0 };
  const result = await engine.installDynixTrace({
    preferences: { installationPath: target, desktopShortcut: true, startMenuShortcut: true, startWithWindows: false },
    payloadDir: v2.payloadDir,
    payloadManifestPath: v2.manifestPath,
    shortcutWriter: async (payload) => {
      writeCount.count += 1;
      if (writeCount.count === 2) throw new Error('simulated shortcut failure');
      await fs.writeFile(payload.path, 'new-shortcut');
    },
    registryWriter: {
      async registerUninstall(info) { registryCalls.push(info); },
      async unregisterUninstall() { registryCalls.push('unregister'); },
    },
    getSpecialFolders: () => special,
  });

  assert.equal(result.outcome, 'native_failed');
  assert.match(result.errorMessage, /simulated shortcut failure/);
  assert.equal(await fs.readFile(path.join(target, 'Dynix Trace.exe'), 'utf8'), 'v1');
  await assert.rejects(fs.stat(path.join(target, 'new.txt')));
  assert.equal(await fs.readFile(desktopLnk, 'utf8'), originalShortcut);
  await assert.rejects(fs.stat(path.join(special.startMenuPrograms, 'DYNIX TRACE.lnk')));
  assert.equal(registryCalls.length, 0);
  assert.deepEqual((await fs.readdir(root)).filter((name) => name.includes('dynix-backup') || name.includes('dynix-setup')), []);
});

test('invalid preferences and unsafe manifest paths fail without touching the target', async (t) => {
  const root = await makeTempRoot();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const payload = await makePayload(root, { 'Dynix Trace.exe': 'exe' });
  const target = path.join(root, 'DYNIX TRACE');

  const invalid = await engine.installDynixTrace({
    preferences: { installationPath: 'C:\\Windows\\System32\\DYNIX', desktopShortcut: false, startMenuShortcut: false, startWithWindows: false },
    payloadDir: payload.payloadDir,
    payloadManifestPath: payload.manifestPath,
  });
  assert.equal(invalid.outcome, 'native_failed');
  assert.match(invalid.errorMessage, /not allowed|system folder/i);

  const maliciousManifest = path.join(root, 'malicious.json');
  await fs.writeFile(maliciousManifest, JSON.stringify({
    schemaVersion: 1,
    product: 'DYNIX TRACE',
    version: '1.0.0',
    executable: 'Dynix Trace.exe',
    files: [{ path: '../escape.txt', size: 1, sha256: sha256(Buffer.from('x')) }],
  }));
  const malicious = await engine.installDynixTrace({
    preferences: { installationPath: target, desktopShortcut: false, startMenuShortcut: false, startWithWindows: false },
    payloadDir: payload.payloadDir,
    payloadManifestPath: maliciousManifest,
  });
  assert.equal(malicious.outcome, 'native_failed');
  assert.match(malicious.errorMessage, /unsafe path/i);
  await assert.rejects(fs.stat(target));
});
