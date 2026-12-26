import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { startFrontendServer } = require('../app-host/static-server.cjs');

async function requestRaw(port, requestPath, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: requestPath,
        method: options.method ?? 'GET',
        headers: options.headers ?? {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function setupFixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dynix-frontend-'));
  const site = path.join(root, 'site');
  await fs.mkdir(path.join(site, 'assets'), { recursive: true });
  await fs.mkdir(path.join(site, 'games'), { recursive: true });
  await fs.writeFile(path.join(site, 'index.html'), '<!doctype html><div id="root"></div>', 'utf8');
  await fs.writeFile(path.join(site, 'assets', 'index-abc.js'), 'console.log("app");', 'utf8');
  await fs.writeFile(path.join(site, 'games', 'bgmi.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await fs.writeFile(path.join(site, '.env'), 'SECRET=should-never-be-served', 'utf8');
  await fs.writeFile(path.join(root, 'outside.txt'), 'OUTSIDE-SECRET', 'utf8');
  const server = await startFrontendServer({ rootDir: site });
  t.after(async () => {
    await server.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  return { server, site };
}

test('serves the built frontend with security headers and correct MIME types', async (t) => {
  const { server } = await setupFixture(t);

  const page = await requestRaw(server.port, '/', { headers: { Host: `127.0.0.1:${server.port}` } });
  assert.equal(page.status, 200);
  assert.match(page.headers['content-type'], /text\/html/);
  assert.match(page.headers['content-security-policy'], /default-src 'self'/);
  assert.equal(page.headers['x-content-type-options'], 'nosniff');
  assert.equal(page.headers['cache-control'], 'no-store');
  assert.match(page.body, /<div id="root">/);

  const script = await requestRaw(server.port, '/assets/index-abc.js', { headers: { Host: `127.0.0.1:${server.port}` } });
  assert.equal(script.status, 200);
  assert.match(script.headers['content-type'], /text\/javascript/);
  assert.match(script.headers['cache-control'], /immutable/);

  const image = await requestRaw(server.port, '/games/bgmi.png', { headers: { Host: `127.0.0.1:${server.port}` } });
  assert.equal(image.status, 200);
  assert.equal(image.headers['content-type'], 'image/png');

  const head = await requestRaw(server.port, '/', { method: 'HEAD', headers: { Host: `127.0.0.1:${server.port}` } });
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
});

test('rejects traversal, encoded dot segments, dotfiles, outside files, and bad hosts', async (t) => {
  const { server } = await setupFixture(t);
  const host = { Host: `127.0.0.1:${server.port}` };

  for (const attempt of [
    '/../outside.txt',
    '/..%2foutside.txt',
    '/assets/%2e%2e/%2e%2e/outside.txt',
    '/.%2e/outside.txt',
    '/.env',
    '/assets/.hidden',
  ]) {
    const res = await requestRaw(server.port, attempt, { headers: host });
    assert.ok([400, 403, 404].includes(res.status), `${attempt} -> ${res.status}`);
    assert.ok(!res.body.includes('OUTSIDE-SECRET'));
    assert.ok(!res.body.includes('should-never-be-served'));
  }

  const badHost = await requestRaw(server.port, '/', { headers: { Host: 'evil.example' } });
  assert.equal(badHost.status, 403);

  const post = await requestRaw(server.port, '/', { method: 'POST', headers: host });
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, 'GET, HEAD');

  const missingAsset = await requestRaw(server.port, '/assets/missing.js', { headers: host });
  assert.equal(missingAsset.status, 404);
});

test('falls back to index.html for extensionless app routes only', async (t) => {
  const { server } = await setupFixture(t);
  const host = { Host: `127.0.0.1:${server.port}` };
  const route = await requestRaw(server.port, '/console', { headers: host });
  assert.equal(route.status, 200);
  assert.match(route.body, /<div id="root">/);
});
