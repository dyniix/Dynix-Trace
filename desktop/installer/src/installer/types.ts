/**
 * DYNIX TRACE - Setup Wizard definitions
 *
 * This wizard UI can run in two environments:
 *   - Inside the DYNIX TRACE Setup desktop host, where the native installer
 *     adapter performs a real, user-confirmed Windows installation.
 *   - As a standalone browser preview with no native bridge, where the flow is
 *     simulated and never touches the filesystem, shortcuts or registry.
 * Legal consent selections are stored in transient window memory only.
 */

export type InstallerPhase =
  | 'boot'
  | 'legal'
  | 'permissions'
  | 'preferences'
  | 'progress'
  | 'complete'
  | 'finished';

/**
 * Legal & Privacy Consent State
 * Separates mandatory Terms/License and Privacy acknowledgements from optional AI analysis consent.
 * Explicitly records version metadata and transient-only persistence mode.
 */
export interface LegalConsentState {
  termsAndLicenseAccepted: boolean;
  privacyPolicyRead: boolean;
  optionalAiConsentAccepted: boolean;
  consentedAtIso: string | null;
  applicationVersion: string;
  documentSuiteVersion: string;
  documentVersions: Record<string, string>;
  persistenceMode: 'transient_memory_only';
}

/**
 * A. Installation Preferences
 * Holds the user's selected installation path and shortcut/startup preferences.
 */
export interface InstallationPreferences {
  installationPath: string;
  desktopShortcut: boolean;
  startMenuShortcut: boolean;
  startWithWindows: boolean;
}

/**
 * B. Setup Progress
 * Distinguishes simulated browser-preview progress from real native installer progress.
 */
export type ProgressExecutionMode = 'simulated' | 'native';

export interface SetupProgressState {
  mode: ProgressExecutionMode;
  percentage: number;
  statusMessage: string;
  isComplete: boolean;
  errorMessage?: string | null;
}

/**
 * C. Installation Completion
 * Explicitly distinguishes simulated preview completion from real native installation outcomes.
 */
export type InstallationOutcomeStatus =
  | 'simulated_complete'
  | 'native_succeeded'
  | 'native_failed'
  | 'native_cancelled';

export interface InstallationCompletionResult {
  outcome: InstallationOutcomeStatus;
  completedAtIso: string | null;
  appliedPreferences: InstallationPreferences;
  errorMessage?: string;
  installPath?: string;
  executablePath?: string;
  installedVersion?: string;
  warning?: string;
}

/**
 * D. Native Installer Adapter Boundary
 * Implemented by the desktop installer host through its context-isolated
 * preload bridge. The browser preview has no adapter and never fakes native events.
 */
export interface InstallerEnvironment {
  isNativeConnected: boolean;
  platform: string;
  appVersion: string;
  payloadVersion: string;
  defaultInstallationPath: string;
}

export interface TargetValidationResult {
  valid: boolean;
  reason?: string;
  canonicalPath?: string;
}

export interface BrowseDirectoryResult {
  canceled: boolean;
  path?: string;
}

export interface NativeInstallerAdapter {
  readonly isNativeConnected: boolean;
  readonly environment: InstallerEnvironment | null;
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

export interface InstallerNotice {
  tone: 'info' | 'error';
  message: string;
}

export interface CapabilityItem {
  id: string;
  title: string;
  description: string;
  iconName: 'cpu' | 'file-check' | 'shield-check' | 'layers' | 'lock' | 'database';
}

export interface InstallerSessionState {
  sessionId: number;
  phase: InstallerPhase;
  legalConsent: LegalConsentState;
  acknowledgedPermissions: boolean;
  preferences: InstallationPreferences;
  progress: SetupProgressState;
}
