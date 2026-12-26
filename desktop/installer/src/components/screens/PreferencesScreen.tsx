import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  LoaderCircle,
} from 'lucide-react';
import { validateInstallationPath } from '../../installer/installerLogic';
import type {
  InstallationPreferences,
  InstallerNotice,
  NativeInstallerAdapter,
  TargetValidationResult,
} from '../../installer/types';
import { DirectoryPickerDialog } from '../dialogs/DirectoryPickerDialog';
import { PrimaryButton, SecondaryButton } from '../ui/Buttons';
import { CheckboxRow } from '../ui/CheckboxRow';
import { InstallerShell, SectionHeading } from '../ui/InstallerShell';

interface PreferencesScreenProps {
  preferences: InstallationPreferences;
  nativeAdapter?: NativeInstallerAdapter | null;
  installNotice?: InstallerNotice | null;
  onUpdatePreferences: (next: Partial<InstallationPreferences>) => void;
  onBack: () => void;
  onContinue: () => void;
}

type NativeValidationState =
  | { forPath: string; status: 'idle' | 'checking'; reason: null }
  | { forPath: string; status: 'valid'; reason: null }
  | { forPath: string; status: 'invalid'; reason: string };

const INITIAL_NATIVE_VALIDATION: NativeValidationState = {
  forPath: '',
  status: 'idle',
  reason: null,
};

export function PreferencesScreen({
  preferences,
  nativeAdapter = null,
  installNotice = null,
  onUpdatePreferences,
  onBack,
  onContinue,
}: PreferencesScreenProps) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [hasInteractedWithPath, setHasInteractedWithPath] = useState(false);
  const [nativeValidation, setNativeValidation] = useState<NativeValidationState>(
    INITIAL_NATIVE_VALIDATION
  );
  const [isBrowsing, setIsBrowsing] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);

  const browseButtonRef = useRef<HTMLButtonElement>(null);
  const isNative = Boolean(nativeAdapter);
  const rawPath = preferences.installationPath;
  const trimmedPath = rawPath.trim();

  const syntaxValidation = validateInstallationPath(rawPath);

  // In the native Setup host the real filesystem target is validated by the
  // main process (existence, permissions, junction safety, free space). In
  // browser preview mode only local path syntax is checked and no disk access
  // occurs.
  useEffect(() => {
    if (!nativeAdapter) return;

    const syntax = validateInstallationPath(rawPath);
    const trimmed = rawPath.trim();
    if (!syntax.isValid) {
      setNativeValidation({
        forPath: trimmed,
        status: 'invalid',
        reason: syntax.errorMessage || 'Enter a valid Windows folder path.',
      });
      return;
    }

    let cancelled = false;
    setNativeValidation({
      forPath: trimmed,
      status: 'checking',
      reason: null,
    });

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const result: TargetValidationResult =
            await nativeAdapter.validateTargetDirectory(rawPath);
          if (cancelled) return;
          if (result && result.valid === true) {
            setNativeValidation({ forPath: trimmed, status: 'valid', reason: null });
          } else {
            setNativeValidation({
              forPath: trimmed,
              status: 'invalid',
              reason:
                result?.reason ||
                'The selected folder cannot be used for installation. Choose another folder.',
            });
          }
        } catch {
          if (cancelled) return;
          setNativeValidation({
            forPath: trimmed,
            status: 'invalid',
            reason:
              'The installer could not validate this folder. Check the path and try again.',
          });
        }
      })();
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [nativeAdapter, rawPath]);

  const nativeForCurrentPath = isNative && nativeValidation.forPath === trimmedPath;
  const nativeChecking =
    isNative && (!nativeForCurrentPath || nativeValidation.status === 'checking' || nativeValidation.status === 'idle');
  const effectiveValid = isNative
    ? nativeForCurrentPath && nativeValidation.status === 'valid' && !nativeChecking
    : syntaxValidation.isValid;
  const effectiveError = isNative
    ? nativeForCurrentPath && nativeValidation.status === 'invalid'
      ? nativeValidation.reason
      : null
    : syntaxValidation.errorMessage;

  const showPathError = Boolean(
    !effectiveValid &&
      !nativeChecking &&
      !browseError &&
      (hasInteractedWithPath ||
        trimmedPath.length === 0 ||
        (isNative && nativeForCurrentPath && nativeValidation.status === 'invalid'))
  );

  const handleClosePicker = () => {
    setIsPickerOpen(false);

    window.setTimeout(() => {
      browseButtonRef.current?.focus();
    }, 15);
  };

  const applySelectedPath = (selectedPath: string) => {
    setBrowseError(null);
    onUpdatePreferences({ installationPath: selectedPath });
    setHasInteractedWithPath(true);
  };

  const handleSelectPickerPath = (selectedPath: string) => {
    applySelectedPath(selectedPath);
    setIsPickerOpen(false);

    window.setTimeout(() => {
      browseButtonRef.current?.focus();
    }, 15);
  };

  const handleBrowseClick = () => {
    if (!nativeAdapter || typeof nativeAdapter.browseDirectory !== 'function') {
      setIsPickerOpen(true);
      return;
    }
    if (isBrowsing) return;

    setIsBrowsing(true);
    setBrowseError(null);
    void (async () => {
      try {
        const result = await nativeAdapter.browseDirectory!(preferences.installationPath);
        if (
          result &&
          result.canceled === false &&
          typeof result.path === 'string' &&
          result.path.length > 0
        ) {
          handleSelectPickerPath(result.path);
        }
      } catch {
        setBrowseError(
          'Windows could not open the folder picker. Enter the installation path manually or try again.'
        );
      } finally {
        setIsBrowsing(false);
      }
    })();
  };

  const handleContinueClick = () => {
    setHasInteractedWithPath(true);

    if (effectiveValid && !nativeChecking && !isBrowsing) {
      onContinue();
    }
  };

  const pathHint = isNative
    ? nativeChecking
      ? 'Checking folder availability and permissions...'
      : 'Folder verified. Application files are written only after you start the installation.'
    : 'Path syntax is checked locally. Installation is simulated in this browser preview.';

  const displayedError = browseError || effectiveError;

  return (
    <InstallerShell
      stepIndicator="Step 3 of 4"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <SecondaryButton onClick={onBack} disabled={isBrowsing}>
            Back
          </SecondaryButton>

          <PrimaryButton
            disabled={!effectiveValid || nativeChecking || isBrowsing}
            onClick={handleContinueClick}
          >
            {isNative ? 'Install DYNIX TRACE' : 'Continue'}
          </PrimaryButton>
        </div>
      }
    >
      <SectionHeading
        title="Make It Yours."
        description={
          isNative
            ? 'Choose where DYNIX TRACE will be installed on this PC and configure your preferred shortcuts.'
            : 'Choose an example installation folder and configure shortcut preferences for this browser preview.'
        }
      />

      {installNotice && (
        <div
          role={installNotice.tone === 'error' ? 'alert' : 'status'}
          className="mb-2.5 px-3.5 py-2 rounded-[10px] glass-inset flex items-start gap-2.5 text-[12px] font-medium text-[#F7FAFC] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] stagger-2"
        >
          {installNotice.tone === 'error' ? (
            <AlertCircle
              className="h-4 w-4 shrink-0 mt-0.5 text-[#FF8A8A]"
              aria-hidden="true"
            />
          ) : (
            <Info
              className="h-4 w-4 shrink-0 mt-0.5 text-[#4EF2CA]"
              aria-hidden="true"
            />
          )}
          <span className="leading-snug">{installNotice.message}</span>
        </div>
      )}

      {/* SECTION A - INSTALLATION LOCATION */}
      <section className="glass-inset mb-3 rounded-[10px] p-3.5 stagger-2">
        <label
          id="install-location-heading"
          htmlFor="installation-location-input"
          className="mb-1.5 block text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#ECF5F7] drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
        >
          Installation Location
        </label>

        <div className="flex items-center gap-2.5">
          <input
            id="installation-location-input"
            type="text"
            value={preferences.installationPath}
            onChange={(e) => {
              setBrowseError(null);
              onUpdatePreferences({
                installationPath: e.target.value,
              });
            }}
            onBlur={() => setHasInteractedWithPath(true)}
            aria-invalid={!effectiveValid}
            aria-describedby={
              displayedError && showPathError
                ? 'installation-path-error'
                : 'installation-path-hint'
            }
            spellCheck={false}
            autoComplete="off"
            className={`glass-input h-[36px] min-w-0 flex-1 rounded-[8px] px-3.5 text-[12.5px] font-mono placeholder-white/50 focus:outline-none ${
              (!effectiveValid && !nativeChecking) || displayedError
                ? 'glass-input-error'
                : ''
            }`}
          />

          <SecondaryButton
            ref={browseButtonRef}
            onClick={handleBrowseClick}
            disabled={isBrowsing}
          >
            {isBrowsing ? 'Opening...' : 'Browse'}
          </SecondaryButton>
        </div>

        {showPathError && displayedError ? (
          <div
            id="installation-path-error"
            role="alert"
            className="mt-1.5 flex items-start gap-2 text-[12px] font-medium text-[#FFD1D1] drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]"
          >
            <AlertCircle
              className="h-3.5 w-3.5 shrink-0 text-[#FF8A8A] mt-0.5"
              aria-hidden="true"
            />

            <span>{displayedError}</span>
          </div>
        ) : (
          <p
            id="installation-path-hint"
            className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-[#E4EEF1] drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
          >
            {isNative &&
              (nativeChecking ? (
                <LoaderCircle
                  className="h-3.5 w-3.5 shrink-0 text-[#8CF5E5] animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0 text-[#79E4AC]"
                  aria-hidden="true"
                />
              ))}
            <span>{pathHint}</span>
          </p>
        )}
      </section>

      {/* SECTION B - SHORTCUTS */}
      <section
        aria-labelledby="shortcuts-heading"
        className="border-t border-b border-white/[0.24] py-2.5 stagger-2"
      >
        <h2
          id="shortcuts-heading"
          className="mb-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#ECF5F7] drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
        >
          Shortcuts
        </h2>

        <div className="divide-y divide-white/[0.18]">
          <CheckboxRow
            id="pref-desktop-shortcut"
            checked={preferences.desktopShortcut}
            onChange={(checked) =>
              onUpdatePreferences({ desktopShortcut: checked })
            }
            label="Desktop Shortcut"
            description="Add a desktop shortcut for quick access."
          />

          <CheckboxRow
            id="pref-start-menu-shortcut"
            checked={preferences.startMenuShortcut}
            onChange={(checked) =>
              onUpdatePreferences({ startMenuShortcut: checked })
            }
            label="Start Menu Shortcut"
            description="Add DYNIX TRACE to the Start Menu."
          />
        </div>
      </section>

      {/* SECTION C - STARTUP PREFERENCE */}
      <section
        aria-labelledby="startup-heading"
        className="pt-2.5 stagger-3"
      >
        <h2
          id="startup-heading"
          className="mb-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#ECF5F7] drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
        >
          Startup Preference
        </h2>

        <CheckboxRow
          id="pref-start-with-windows"
          checked={preferences.startWithWindows}
          onChange={(checked) =>
            onUpdatePreferences({ startWithWindows: checked })
          }
          label="Start with Windows"
          description="Launch DYNIX TRACE automatically when you sign in to Windows."
          subtleNote="Creates a Startup folder shortcut that opens DYNIX TRACE automatically when you sign in."
        />
      </section>

      {!isNative && (
        <DirectoryPickerDialog
          isOpen={isPickerOpen}
          currentPath={preferences.installationPath}
          onSelectPath={handleSelectPickerPath}
          onCancel={handleClosePicker}
        />
      )}
    </InstallerShell>
  );
}
