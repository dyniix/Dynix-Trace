import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const cleanup = require('../app-host/uninstall-cleanup.cjs');

async function waitForGone(targetPath, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fs.stat(targetPath);
    } catch {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

test('cleanup script refuses drive roots and relative paths', () => {
  for (const bad of ['C:\\', 'C:', '', 'relative\\dir', '\\\\server\\share', 42]) {
    assert.equal(cleanup.isSafeDirectoryLiteral(bad), false, String(bad));
  }
  assert.equal(cleanup.isSafeDirectoryLiteral('C:\\Users\\Tester\\AppData\\Local\\Programs\\DYNIX TRACE'), true);
  assert.throws(() => cleanup.spawnCleanup({ installDir: 'C:\\' }), /unsafe/i);
  assert.throws(
    () => cleanup.spawnCleanup({ installDir: 'C:\\Temp\\DYNIX TRACE', dataDir: 'C:\\' }),
    /unsafe/i,
  );
});

test('spawnCleanup waits for the process to exit and removes the install, data and user-data folders', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dynix-cleanup-'));
  const installDir = path.join(root, 'DYNIX TRACE');
  const dataDir = path.join(root, 'data');
  const userDataDir = path.join(root, 'user-data');
  await fs.mkdir(path.join(installDir, 'resources'), { recursive: true });
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(userDataDir, { recursive: true });
  await fs.writeFile(path.join(installDir, 'Dynix Trace.exe'), 'fake');
  await fs.writeFile(path.join(dataDir, 'dynix-trace.sqlite'), 'fake-db');
  await fs.writeFile(path.join(userDataDir, 'Preferences'), 'fake-user-data');
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const shortLived = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 900)'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  const exited = new Promise((resolve) => shortLived.once('exit', resolve));

  cleanup.spawnCleanup({ installDir, dataDir, userDataDir, waitPid: shortLived.pid });

  assert.equal(await waitForGone(installDir), true, 'install dir should be removed after process exit');
  assert.equal(await waitForGone(dataDir), true, 'data dir should be removed');
  assert.equal(await waitForGone(userDataDir), true, 'user-data dir should be removed');
  await exited;
  await fs.rm(root, { recursive: true, force: true });
});
