'use strict';

/**
 * DYNIX TRACE - installed application preload.
 *
 * Exposes exactly one read-only runtime object to the page: the loopback
 * backend origin of this app session. No filesystem, process, shell or IPC
 * surface is exposed to renderer code.
 */

const { contextBridge, ipcRenderer } = require('electron');

let runtime = { apiBaseUrl: '', desktop: true, platform: process.platform };
try {
  const fromMain = ipcRenderer.sendSync('dynix:runtime-config');
  if (fromMain && typeof fromMain === 'object') {
    runtime = {
      apiBaseUrl: typeof fromMain.apiBaseUrl === 'string' ? fromMain.apiBaseUrl : '',
      desktop: true,
      platform: typeof fromMain.platform === 'string' ? fromMain.platform : process.platform,
    };
  }
} catch {
  // Leave the safe defaults; the frontend then reports the backend unreachable
  // instead of guessing an endpoint.
}

contextBridge.exposeInMainWorld('dynixTrace', Object.freeze({ ...runtime }));
