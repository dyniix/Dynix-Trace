'use strict';

/**
 * DYNIX TRACE - loopback-only static frontend server used by the installed
 * desktop application.
 *
 * The built frontend is served on an ephemeral 127.0.0.1 port. The server
 * refuses non-loopback Host headers (DNS-rebinding guard), rejects path
 * traversal and dotfiles, supports only GET/HEAD, and never lists a directory.
 * It serves no data files: scan history and credentials stay in the backend.
 */

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "connect-src 'self' http://127.0.0.1:* http://localhost:* https://fonts.googleapis.com https://fonts.gstatic.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

function contentTypeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function sendText(response, status, text, extraHeaders = {}) {
  const body = Buffer.from(text, 'utf8');
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  response.end(body);
}

async function startFrontendServer(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? '');
  if (!options.rootDir) throw new Error('rootDir is required');
  const host = options.host ?? '127.0.0.1';
  if (host !== '127.0.0.1') throw new Error('The desktop frontend server must bind to 127.0.0.1.');
  const rootStats = await fsp.stat(rootDir);
  if (!rootStats.isDirectory()) throw new Error('rootDir must be a directory');

  const sockets = new Set();
  let serverPort = 0;

  const server = http.createServer(async (request, response) => {
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        sendText(response, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
        return;
      }

      const hostHeader = String(request.headers.host ?? '').trim().toLowerCase();
      const allowedHosts = new Set([
        `127.0.0.1:${serverPort}`,
        `localhost:${serverPort}`,
      ]);
      if (!allowedHosts.has(hostHeader)) {
        sendText(response, 403, 'Forbidden');
        return;
      }

      let pathname;
      try {
        pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
      } catch {
        sendText(response, 400, 'Bad Request');
        return;
      }
      if (
        pathname.includes('\0') ||
        pathname.includes('\\') ||
        pathname.includes('//') ||
        pathname.split('/').some((segment) => segment === '..' || segment === '.')
      ) {
        sendText(response, 400, 'Bad Request');
        return;
      }
      if (pathname.split('/').some((segment) => segment.startsWith('.'))) {
        sendText(response, 404, 'Not Found');
        return;
      }

      let relativeUrlPath = pathname === '/' ? '/index.html' : pathname;
      let filePath = path.resolve(rootDir, `.${relativeUrlPath}`);
      if (filePath !== rootDir && !filePath.startsWith(`${rootDir}${path.sep}`)) {
        sendText(response, 404, 'Not Found');
        return;
      }

      let stats = null;
      try {
        stats = await fsp.lstat(filePath);
      } catch {
        stats = null;
      }

      if (stats && stats.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
        try {
          stats = await fsp.lstat(filePath);
        } catch {
          stats = null;
        }
      }

      // Single-page app fallback for routes without a file extension.
      if (!stats && path.extname(relativeUrlPath) === '') {
        filePath = path.join(rootDir, 'index.html');
        try {
          stats = await fsp.lstat(filePath);
        } catch {
          stats = null;
        }
      }

      if (!stats || stats.isSymbolicLink() || !stats.isFile()) {
        sendText(response, 404, 'Not Found');
        return;
      }

      const isHtml = filePath.toLowerCase().endsWith('.html');
      const headers = {
        'Content-Type': contentTypeFor(filePath),
        'Content-Length': stats.size,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Cache-Control': isHtml
          ? 'no-store'
          : relativeUrlPath.startsWith('/assets/')
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=3600',
      };
      if (isHtml) headers['Content-Security-Policy'] = PAGE_CSP;
      response.writeHead(200, headers);
      if (request.method === 'HEAD') {
        response.end();
        return;
      }

      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!response.headersSent) sendText(response, 500, 'Internal Server Error');
        else response.destroy();
      });
      stream.pipe(response);
    } catch {
      if (!response.headersSent) sendText(response, 500, 'Internal Server Error');
      else response.destroy();
    }
  });

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(options.port ?? 0), host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  const address = server.address();
  serverPort = address.port;
  const url = `http://${host}:${serverPort}/`;

  return {
    url,
    port: serverPort,
    host,
    server,
    async close() {
      for (const socket of sockets) socket.destroy();
      sockets.clear();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

module.exports = { startFrontendServer, contentTypeFor };
