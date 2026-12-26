/**
 * DYNIX TRACE - native installer bridge adapter.
 *
 * Reads the context-isolated `window.dynixInstaller` object exposed by the
 * desktop installer host's preload script. When that bridge is absent (browser
 * preview), no native adapter is returned and the wizard stays in simulated
 * preview mode. Nothing here can fabricate a native connection.
 */

import type {
  BrowseDirectoryResult,
  InstallationCompletionResult,
  InstallationPreferences,
  InstallerEnvironment,
  NativeInstallerAdapter,
  SetupProgressState,
  TargetValidationResult,
} from './types.ts';

export interface DynixInstallerBridge {
  isNativeConnected: boolean;
  environment: InstallerEnvironment | null;
  validateTargetDirectory(path: string): Promise<TargetValidationResult>;
  browseDirectory?(currentPath: string): Promise<BrowseDirectoryResult>;
  startInstallation(
    preferences: InstallationPreferences,
    onProgress: (progress: SetupProgressState) => void
  ): Promise<InstallationCompletionResult>;
  cancelInstallation(): Promise<unknown>;
  launchInstalledApplication(): Promise<{ launched: boolean; reason?: string }>;
  minimizeInstaller?(): Promise<unknown>;
  closeInstaller?(): Promise<unknown>;
}

declare global {
  interface Window {
    dynixInstaller?: DynixInstallerBridge;
  }
}

function normalizeEnvironment(
  value: InstallerEnvironment | null | undefined
): InstallerEnvironment | null {
  if (!value || value.isNativeConnected !== true) return null;
  if (typeof value.defaultInstallationPath !== 'string' || value.defaultInstallationPath.length === 0) {
    return null;
  }
  return Object.freeze({
    isNativeConnected: true,
    platform: typeof value.platform === 'string' ? value.platform : 'win32',
    appVersion: typeof value.appVersion === 'string' ? value.appVersion : '',
    payloadVersion: typeof value.payloadVersion === 'string' ? value.payloadVersion : '',
    defaultInstallationPath: value.defaultInstallationPath,
  });
}

/**
 * Returns a native adapter only when a real host bridge is present and exposes
 * the required methods. Never throws into the render path.
 */
export function getNativeInstallerAdapter(
  bridge: DynixInstallerBridge | undefined = typeof window !== 'undefined'
    ? window.dynixInstaller
    : undefined
): NativeInstallerAdapter | null {
  if (!bridge || bridge.isNativeConnected !== true) return null;
  if (
    typeof bridge.validateTargetDirectory !== 'function' ||
    typeof bridge.startInstallation !== 'function' ||
    typeof bridge.cancelInstallation !== 'function' ||
    typeof bridge.launchInstalledApplication !== 'function'
  ) {
    return null;
  }

  const environment = normalizeEnvironment(bridge.environment);

  return {
    isNativeConnected: true,
    environment,
    validateTargetDirectory: (path: string) => bridge.validateTargetDirectory(path),
    ...(typeof bridge.browseDirectory === 'function'
      ? { browseDirectory: (currentPath: string) => bridge.browseDirectory!(currentPath) }
      : {}),
    startInstallation: (preferences, onProgress) =>
      bridge.startInstallation(preferences, onProgress),
    cancelInstallation: () => bridge.cancelInstallation(),
    launchInstalledApplication: () => bridge.launchInstalledApplication(),
    ...(typeof bridge.minimizeInstaller === 'function'
      ? { minimizeInstaller: () => bridge.minimizeInstaller!() }
      : {}),
    ...(typeof bridge.closeInstaller === 'function'
      ? { closeInstaller: () => bridge.closeInstaller!() }
      : {}),
  };
}
