'use strict';

/**
 * DYNIX TRACE Setup - installer preload bridge.
 *
 * Exposes a narrow, context-isolated API to the existing wizard UI. The renderer
 * never gains filesystem, shell or Node.js access; every request is validated
 * and executed by the installer main process.
 */

const { contextBridge, ipcRenderer } = require('electron');

let environment = null;
try {
  environment = ipcRenderer.sendSync('installer:environment');
} catch {
  environment = null;
}

const safeEnvironment = environment && typeof environment === 'object'
  ? Object.freeze({ ...environment })
  : null;

const api = {
  isNativeConnected: Boolean(safeEnvironment?.isNativeConnected),
  environment: safeEnvironment,
  validateTargetDirectory(rawPath) {
    return ipcRenderer.invoke('installer:validate-target', String(rawPath ?? ''));
  },
  browseDirectory(currentPath) {
    return ipcRenderer.invoke('installer:browse-directory', String(currentPath ?? ''));
  },
  startInstallation(preferences, onProgress) {
    const listener = (_event, progress) => {
      if (typeof onProgress === 'function') {
        try {
          onProgress(progress);
        } catch {
          // Renderer callback errors must never break installation.
        }
      }
    };
    ipcRenderer.on('installer:progress', listener);
    return ipcRenderer
      .invoke('installer:start', preferences)
      .finally(() => ipcRenderer.removeListener('installer:progress', listener));
  },
  cancelInstallation() {
    return ipcRenderer.invoke('installer:cancel');
  },
  launchInstalledApplication() {
    return ipcRenderer.invoke('installer:launch');
  },
  minimizeInstaller() {
    return ipcRenderer.invoke('installer:minimize');
  },
  closeInstaller() {
    return ipcRenderer.invoke('installer:close');
  },
};

contextBridge.exposeInMainWorld('dynixInstaller', Object.freeze(api));
