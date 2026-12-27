import type {
  CapabilityItem,
  InstallationPreferences,
  InstallerPhase,
  InstallerSessionState,
  LegalConsentState,
  SetupProgressState,
} from './types.ts';

export const DEFAULT_INSTALLATION_PATH = 'C:\\Program Files\\DYNIX TRACE';
export const DEFAULT_APP_VERSION = '1.0.0';
/** Legacy export retained for tooling that imported the prototype constant. */
export const DEFAULT_APP_PROTOTYPE_VERSION = DEFAULT_APP_VERSION;
export const DEFAULT_LEGAL_SUITE_VERSION = '1.0.0-draft';

export const DEFAULT_DOCUMENT_VERSIONS: Readonly<Record<string, string>> = {
  'terms-and-conditions': DEFAULT_LEGAL_SUITE_VERSION,
  'privacy-policy': DEFAULT_LEGAL_SUITE_VERSION,
  'software-license': DEFAULT_LEGAL_SUITE_VERSION,
  disclaimer: DEFAULT_LEGAL_SUITE_VERSION,
  'acceptable-use': DEFAULT_LEGAL_SUITE_VERSION,
  'ai-processing-disclosure': DEFAULT_LEGAL_SUITE_VERSION,
  'scanning-limitations': DEFAULT_LEGAL_SUITE_VERSION,
  'data-collection-storage': DEFAULT_LEGAL_SUITE_VERSION,
  'security-permission-disclosure': DEFAULT_LEGAL_SUITE_VERSION,
  'third-party-notices': DEFAULT_LEGAL_SUITE_VERSION,
  'updates-versioning': DEFAULT_LEGAL_SUITE_VERSION,
  'uninstallation-deletion': DEFAULT_LEGAL_SUITE_VERSION,
  'warranty-disclaimer': DEFAULT_LEGAL_SUITE_VERSION,
  'limitation-of-liability': DEFAULT_LEGAL_SUITE_VERSION,
  'contact-legal-notices': DEFAULT_LEGAL_SUITE_VERSION,
};

export const EXAMPLE_DIRECTORY_PATHS: readonly {
  label: string;
  path: string;
  description: string;
}[] = [
  {
    label: 'Standard Program Files',
    path: 'C:\\Program Files\\DYNIX TRACE',
    description: 'Shared application directory (may require administrator write access)',
  },
  {
    label: 'Local User AppData Directory',
    path: 'C:\\Users\\Investigator\\AppData\\Local\\Programs\\DYNIX TRACE',
    description: 'User-scoped installation folder',
  },
  {
    label: 'Secondary Workstation Volume',
    path: 'D:\\Tools\\DYNIX TRACE',
    description: 'Dedicated secondary storage volume path',
  },
  {
    label: 'Forensic Suite Workspace',
    path: 'C:\\SecurityTools\\DYNIX TRACE',
    description: 'Custom workstation utility directory',
  },
];

export const CAPABILITIES: readonly CapabilityItem[] = [
  {
    id: 'process-inspection',
    title: 'Process Inspection',
    description: 'Review visible running processes and their available metadata.',
    iconName: 'cpu',
  },
  {
    id: 'file-integrity',
    title: 'File Integrity',
    description: 'Calculate SHA-256 hashes for selected files and compare available evidence.',
    iconName: 'file-check',
  },
  {
    id: 'digital-signatures',
    title: 'Digital Signatures',
    description: 'Inspect available file-signature and publisher information.',
    iconName: 'shield-check',
  },
  {
    id: 'emulator-inspection',
    title: 'Emulator Inspection',
    description:
      'Inspect supported BlueStacks 5, BlueStacks 4, MSI App Player 5 and MSI App Player 4 installations when relevant to the selected game.',
    iconName: 'layers',
  },
  {
    id: 'windows-security-metadata',
    title: 'Windows Security Metadata',
    description:
      'Review available Windows security information and relevant configuration metadata.',
    iconName: 'lock',
  },
  {
    id: 'local-scan-history',
    title: 'Local Scan History',
    description:
      "Save scan records and findings in the application's designated local data storage.",
    iconName: 'database',
  },
];

export interface PathValidationResult {
  isValid: boolean;
  errorMessage: string | null;
}

const RESERVED_DEVICE_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

/**
 * Validates a Windows installation path syntactically without accessing the filesystem
 * or claiming that a directory exists on disk.
 */
export function validateInstallationPath(rawPath: string): PathValidationResult {
  if (typeof rawPath !== 'string' || rawPath.length === 0) {
    return {
      isValid: false,
      errorMessage: 'Enter an installation path to continue.',
    };
  }

  const trimmed = rawPath.trim();
  if (trimmed.length === 0) {
    return {
      isValid: false,
      errorMessage: 'Installation path cannot contain only whitespace.',
    };
  }

  if (trimmed.length > 240) {
    return {
      isValid: false,
      errorMessage: 'Installation path must be under 240 characters.',
    };
  }

  // Must start with a Windows drive prefix like C:\ or D:\
  if (!/^[a-zA-Z]:\\/.test(trimmed)) {
    return {
      isValid: false,
      errorMessage: 'Enter an absolute Windows path starting with a drive letter (for example, C:\\Program Files\\DYNIX TRACE).',
    };
  }

  // Check portion after "C:\"
  const remainder = trimmed.slice(3);
  if (remainder.trim().length === 0) {
    return {
      isValid: false,
      errorMessage: 'Specify a target folder inside the selected drive (for example, C:\\Program Files\\DYNIX TRACE).',
    };
  }

  // Reject characters forbidden in Windows folder names (< > : " / | ? * or control chars)
  if (/[<>:"/|?*\x00-\x1F]/.test(remainder)) {
    return {
      isValid: false,
      errorMessage: 'Path contains characters that are not allowed in Windows folder names.',
    };
  }

  // Reject consecutive backslashes or empty segments
  if (remainder.includes('\\\\')) {
    return {
      isValid: false,
      errorMessage: 'Path cannot contain empty folder segments.',
    };
  }

  const segments = remainder.split('\\').filter((seg) => seg.length > 0);
  for (const segment of segments) {
    if (segment === '.' || segment === '..') {
      return {
        isValid: false,
        errorMessage: 'Relative directory traversal segments (. or ..) are not allowed.',
      };
    }
    if (segment.endsWith('.') || segment.endsWith(' ')) {
      return {
        isValid: false,
        errorMessage: 'Folder names in Windows cannot end with a period or space.',
      };
    }
    const baseName = segment.split('.')[0]?.toUpperCase() ?? '';
    if (RESERVED_DEVICE_NAMES.has(baseName)) {
      return {
        isValid: false,
        errorMessage: `"${segment}" is a reserved Windows system name.`,
      };
    }
  }

  return {
    isValid: true,
    errorMessage: null,
  };
}

/**
 * Maps simulated browser-preview progress percentage (0..100) to a stage message.
 * Only the standalone browser preview uses these values; native Setup progress
 * text comes verbatim from the installer engine.
 *
 * Stages:
 * 0-15%:   Preparing installation
 * 16-35%:  Reviewing selected preferences
 * 36-60%:  Preparing application components
 * 61-80%:  Preparing setup configuration
 * 81-95%:  Finalizing the setup experience
 * 96-100%: Simulated preview complete
 */
export function getProgressStageStatus(percentage: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  if (clamped <= 15) {
    return 'Preparing installation';
  }
  if (clamped <= 35) {
    return 'Reviewing selected preferences';
  }
  if (clamped <= 60) {
    return 'Preparing application components';
  }
  if (clamped <= 80) {
    return 'Preparing setup configuration';
  }
  if (clamped <= 95) {
    return 'Finalizing the setup experience';
  }
  return 'Simulated preview complete';
}

/**
 * Guarantees monotonic progress between 0 and 100 during a single run.
 */
export function clampMonotonicProgress(current: number, candidateNext: number): number {
  const safeCurrent = Math.max(0, Math.min(100, Math.round(current)));
  const safeNext = Math.max(0, Math.min(100, Math.round(candidateNext)));
  return Math.max(safeCurrent, safeNext);
}

/**
 * Calculates deterministic boot loading bar progress (0..100) from elapsed milliseconds
 * so tab switching or timer throttling never stalls the boot sequence.
 */
export function calculateBootProgress(elapsedMs: number, totalDurationMs: number): number {
  if (totalDurationMs <= 0) return 100;
  if (elapsedMs <= 0) return 0;
  if (elapsedMs >= totalDurationMs) return 100;
  const ratio = elapsedMs / totalDurationMs;
  // Smooth ease-out curve for optical loading bar movement
  const eased = 1 - Math.pow(1 - ratio, 1.85);
  return Math.max(0, Math.min(100, Math.round(eased * 100)));
}

/**
 * Creates the initial unselected Legal & Privacy consent state.
 * Mandatory checkboxes are never preselected.
 */
export function createInitialLegalConsentState(
  documentSuiteVersion = DEFAULT_LEGAL_SUITE_VERSION
): LegalConsentState {
  const documentVersions: Record<string, string> = {};
  for (const key of Object.keys(DEFAULT_DOCUMENT_VERSIONS)) {
    documentVersions[key] = documentSuiteVersion;
  }

  return {
    termsAndLicenseAccepted: false,
    privacyPolicyRead: false,
    optionalAiConsentAccepted: false,
    consentedAtIso: null,
    applicationVersion: DEFAULT_APP_VERSION,
    documentSuiteVersion,
    documentVersions,
    persistenceMode: 'transient_memory_only',
  };
}

/**
 * Checks whether all mandatory legal consents are satisfied.
 * Optional AI-assisted analysis consent is NOT mandatory to proceed.
 */
export function hasRequiredLegalConsent(consent: LegalConsentState): boolean {
  return Boolean(consent.termsAndLicenseAccepted && consent.privacyPolicyRead);
}

/**
 * Checks whether a document version change requires the user to review and re-confirm consent.
 */
export function requiresUpdatedConsentReview(
  consent: LegalConsentState,
  activeSuiteVersion = DEFAULT_LEGAL_SUITE_VERSION
): boolean {
  if (!hasRequiredLegalConsent(consent)) {
    return true;
  }
  if (consent.documentSuiteVersion !== activeSuiteVersion) {
    return true;
  }
  return Object.values(consent.documentVersions).some(
    (ver) => ver !== activeSuiteVersion
  );
}

/**
 * Updates consent state immutably and records/clears the ISO timestamp when mandatory consent is satisfied.
 */
export function updateLegalConsentState(
  current: LegalConsentState,
  patch: Partial<
    Pick<
      LegalConsentState,
      'termsAndLicenseAccepted' | 'privacyPolicyRead' | 'optionalAiConsentAccepted'
    >
  >,
  nowIso = new Date().toISOString()
): LegalConsentState {
  const next: LegalConsentState = {
    ...current,
    ...patch,
  };
  next.consentedAtIso = hasRequiredLegalConsent(next) ? nowIso : null;
  return next;
}

export function createDefaultPreferences(
  installationPath: string = DEFAULT_INSTALLATION_PATH
): InstallationPreferences {
  return {
    installationPath,
    desktopShortcut: true,
    startMenuShortcut: true,
    startWithWindows: false,
  };
}

export function createInitialProgressState(): SetupProgressState {
  return {
    mode: 'simulated',
    percentage: 0,
    statusMessage: getProgressStageStatus(0),
    isComplete: false,
  };
}

export function createNativeProgressState(): SetupProgressState {
  return {
    mode: 'native',
    percentage: 0,
    statusMessage: 'Preparing installation',
    isComplete: false,
    errorMessage: null,
  };
}

export function createInitialInstallerState(
  sessionId = 1,
  initialPhase: InstallerPhase = 'boot',
  defaultInstallationPath: string = DEFAULT_INSTALLATION_PATH
): InstallerSessionState {
  return {
    sessionId,
    phase: initialPhase,
    legalConsent: createInitialLegalConsentState(),
    acknowledgedPermissions: false,
    preferences: createDefaultPreferences(defaultInstallationPath),
    progress: createInitialProgressState(),
  };
}

/**
 * Enforces strict step gating across:
 * Boot -> Legal & Consent -> Permissions & Capabilities -> Installation Preferences -> Progress -> Complete -> Finished
 */
export function canTransitionToPhase(
  state: InstallerSessionState,
  targetPhase: InstallerPhase
): boolean {
  const legalValid =
    hasRequiredLegalConsent(state.legalConsent) &&
    !requiresUpdatedConsentReview(state.legalConsent);

  switch (targetPhase) {
    case 'boot':
      return true;
    case 'legal':
      return state.phase === 'boot' || state.phase === 'permissions';
    case 'permissions':
      if (state.phase === 'legal') {
        return legalValid;
      }
      if (state.phase === 'preferences') {
        return legalValid;
      }
      return state.phase === 'boot' && legalValid;
    case 'preferences':
      if (state.phase === 'progress') {
        // A failed or cancelled native installation returns to preferences for
        // review; a completed installation must continue forward. The target
        // path is re-validated on the preferences screen, so an invalid path
        // must not trap the user on the progress screen.
        return (
          !state.progress.isComplete &&
          legalValid &&
          state.acknowledgedPermissions
        );
      }
      return (
        state.phase === 'permissions' &&
        legalValid &&
        state.acknowledgedPermissions
      );
    case 'progress':
      return (
        state.phase === 'preferences' &&
        legalValid &&
        state.acknowledgedPermissions &&
        validateInstallationPath(state.preferences.installationPath).isValid
      );
    case 'complete':
      return (
        state.phase === 'progress' &&
        state.progress.isComplete &&
        state.progress.percentage === 100
      );
    case 'finished':
      return state.phase === 'complete';
    default:
      return false;
  }
}
