import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPABILITIES,
  DEFAULT_INSTALLATION_PATH,
  DEFAULT_LEGAL_SUITE_VERSION,
  calculateBootProgress,
  canTransitionToPhase,
  clampMonotonicProgress,
  createDefaultPreferences,
  createInitialInstallerState,
  createInitialLegalConsentState,
  createNativeProgressState,
  getProgressStageStatus,
  hasRequiredLegalConsent,
  requiresUpdatedConsentReview,
  updateLegalConsentState,
  validateInstallationPath,
} from './installerLogic.ts';

test('default preferences match specification', () => {
  const prefs = createDefaultPreferences();
  assert.equal(prefs.installationPath, 'C:\\Program Files\\DYNIX TRACE');
  assert.equal(prefs.desktopShortcut, true);
  assert.equal(prefs.startMenuShortcut, true);
  assert.equal(prefs.startWithWindows, false);
});

test('initial legal consent state never preselects mandatory or optional checkboxes', () => {
  const consent = createInitialLegalConsentState();
  assert.equal(consent.termsAndLicenseAccepted, false);
  assert.equal(consent.privacyPolicyRead, false);
  assert.equal(consent.optionalAiConsentAccepted, false);
  assert.equal(consent.consentedAtIso, null);
  assert.equal(consent.persistenceMode, 'transient_memory_only');
  assert.equal(hasRequiredLegalConsent(consent), false);
});

test('hasRequiredLegalConsent requires both Terms/License and Privacy, while AI consent remains optional', () => {
  let consent = createInitialLegalConsentState();

  // Only Terms/License checked -> still false
  consent = updateLegalConsentState(
    consent,
    { termsAndLicenseAccepted: true },
    '2026-10-20T14:00:00.000Z'
  );
  assert.equal(hasRequiredLegalConsent(consent), false);
  assert.equal(consent.consentedAtIso, null);

  // Only Optional AI checked -> still false
  consent = updateLegalConsentState(
    consent,
    { termsAndLicenseAccepted: false, optionalAiConsentAccepted: true },
    '2026-10-20T14:00:00.000Z'
  );
  assert.equal(hasRequiredLegalConsent(consent), false);

  // Both Terms/License and Privacy checked (with AI unchecked) -> true and records timestamp
  consent = updateLegalConsentState(
    consent,
    {
      termsAndLicenseAccepted: true,
      privacyPolicyRead: true,
      optionalAiConsentAccepted: false,
    },
    '2026-10-20T14:05:00.000Z'
  );
  assert.equal(hasRequiredLegalConsent(consent), true);
  assert.equal(consent.optionalAiConsentAccepted, false);
  assert.equal(consent.consentedAtIso, '2026-10-20T14:05:00.000Z');
  assert.equal(requiresUpdatedConsentReview(consent, DEFAULT_LEGAL_SUITE_VERSION), false);

  // If document suite version changes, requiresUpdatedConsentReview returns true
  assert.equal(requiresUpdatedConsentReview(consent, '2.0.0-release'), true);
});

test('all 6 capability items match required titles', () => {
  assert.equal(CAPABILITIES.length, 6);
  assert.deepEqual(
    CAPABILITIES.map((c) => c.title),
    [
      'Process Inspection',
      'File Integrity',
      'Digital Signatures',
      'Emulator Inspection',
      'Windows Security Metadata',
      'Local Scan History',
    ]
  );
});

test('validateInstallationPath accepts valid Windows paths and rejects invalid ones', () => {
  assert.equal(validateInstallationPath(DEFAULT_INSTALLATION_PATH).isValid, true);
  assert.equal(validateInstallationPath('D:\\Tools\\DYNIX TRACE').isValid, true);

  // Empty and whitespace-only paths rejected
  assert.equal(validateInstallationPath('').isValid, false);
  assert.equal(validateInstallationPath('   ').isValid, false);

  // Missing drive or root-only rejected
  assert.equal(validateInstallationPath('/usr/local/bin').isValid, false);
  assert.equal(validateInstallationPath('C:\\').isValid, false);

  // Forbidden characters and relative traversal rejected
  assert.equal(validateInstallationPath('C:\\Program Files\\DYNIX*TRACE').isValid, false);
  assert.equal(validateInstallationPath('C:\\Program Files\\..\\DYNIX').isValid, false);
  assert.equal(validateInstallationPath('C:\\CON\\DYNIX').isValid, false);
});

test('getProgressStageStatus maps every stage range accurately', () => {
  assert.equal(getProgressStageStatus(0), 'Preparing installation');
  assert.equal(getProgressStageStatus(15), 'Preparing installation');
  assert.equal(getProgressStageStatus(16), 'Reviewing selected preferences');
  assert.equal(getProgressStageStatus(35), 'Reviewing selected preferences');
  assert.equal(getProgressStageStatus(36), 'Preparing application components');
  assert.equal(getProgressStageStatus(60), 'Preparing application components');
  assert.equal(getProgressStageStatus(61), 'Preparing setup configuration');
  assert.equal(getProgressStageStatus(80), 'Preparing setup configuration');
  assert.equal(getProgressStageStatus(81), 'Finalizing the setup experience');
  assert.equal(getProgressStageStatus(95), 'Finalizing the setup experience');
  assert.equal(getProgressStageStatus(96), 'Simulated preview complete');
  assert.equal(getProgressStageStatus(100), 'Simulated preview complete');
});

test('clampMonotonicProgress prevents backward movement and bounds to [0, 100]', () => {
  assert.equal(clampMonotonicProgress(25, 10), 25);
  assert.equal(clampMonotonicProgress(25, 42), 42);
  assert.equal(clampMonotonicProgress(95, 120), 100);
  assert.equal(clampMonotonicProgress(0, -10), 0);
});

test('canTransitionToPhase enforces legal consent, permissions, path validation, and progress completion', () => {
  const state = createInitialInstallerState(1, 'legal');

  // Cannot advance from legal to permissions while required legal checkboxes are unchecked
  assert.equal(canTransitionToPhase(state, 'permissions'), false);

  // Checking only one required checkbox is still insufficient
  state.legalConsent = updateLegalConsentState(state.legalConsent, {
    termsAndLicenseAccepted: true,
  });
  assert.equal(canTransitionToPhase(state, 'permissions'), false);

  // Once both required legal checkboxes are checked (AI optional stays false), can advance to permissions
  state.legalConsent = updateLegalConsentState(state.legalConsent, {
    termsAndLicenseAccepted: true,
    privacyPolicyRead: true,
  });
  assert.equal(canTransitionToPhase(state, 'permissions'), true);

  // Move to permissions phase
  state.phase = 'permissions';

  // Can navigate back from permissions to legal
  assert.equal(canTransitionToPhase(state, 'legal'), true);

  // Cannot advance to preferences while permissions acknowledgement is unchecked
  assert.equal(canTransitionToPhase(state, 'preferences'), false);

  // Once permissions acknowledged, can advance to preferences
  state.acknowledgedPermissions = true;
  assert.equal(canTransitionToPhase(state, 'preferences'), true);

  // On preferences, cannot advance if path is empty
  state.phase = 'preferences';
  state.preferences.installationPath = '   ';
  assert.equal(canTransitionToPhase(state, 'progress'), false);

  // Valid path allows transition to progress
  state.preferences.installationPath = 'D:\\Apps\\DYNIX TRACE';
  assert.equal(canTransitionToPhase(state, 'progress'), true);

  // Cannot skip to complete before progress is 100%
  state.phase = 'progress';
  state.progress.percentage = 80;
  state.progress.isComplete = false;
  assert.equal(canTransitionToPhase(state, 'complete'), false);

  // At 100% and complete, can transition to complete
  state.progress.percentage = 100;
  state.progress.isComplete = true;
  assert.equal(canTransitionToPhase(state, 'complete'), true);

  // A completed native installation must not navigate back to preferences
  assert.equal(canTransitionToPhase(state, 'preferences'), false);

  // A failed/cancelled (incomplete) native installation can return to preferences
  // even if the previously selected path is no longer valid and must be corrected.
  state.progress = {
    mode: 'native',
    percentage: 60,
    statusMessage: 'Copying application files',
    isComplete: false,
  };
  state.preferences.installationPath = '   ';
  assert.equal(canTransitionToPhase(state, 'preferences'), true);
});

test('native progress state is initialised in native mode and never marks complete early', () => {
  const progress = createNativeProgressState();
  assert.equal(progress.mode, 'native');
  assert.equal(progress.percentage, 0);
  assert.equal(progress.isComplete, false);
  assert.equal(progress.statusMessage, 'Preparing installation');
});

test('calculateBootProgress progresses monotonically from 0 to 100', () => {
  assert.equal(calculateBootProgress(0, 2200), 0);
  const mid1 = calculateBootProgress(500, 2200);
  const mid2 = calculateBootProgress(1200, 2200);
  assert.equal(mid1 > 0 && mid1 < 100, true);
  assert.equal(mid2 > mid1 && mid2 < 100, true);
  assert.equal(calculateBootProgress(2200, 2200), 100);
  assert.equal(calculateBootProgress(3500, 2200), 100);
});
