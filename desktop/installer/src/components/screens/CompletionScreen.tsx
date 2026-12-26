import React, { useRef, useState } from 'react';
import { AlertCircle, Check, Info } from 'lucide-react';
import type {
  InstallationCompletionResult,
  InstallationPreferences,
  LegalConsentState,
} from '../../installer/types';
import { LaunchInfoDialog } from '../dialogs/LaunchInfoDialog';
import { PrimaryButton, SecondaryButton } from '../ui/Buttons';
import {
  InstallerShell,
  PreferenceSummaryList,
  SectionHeading,
} from '../ui/InstallerShell';

interface CompletionScreenProps {
  preferences: InstallationPreferences;
  legalConsent: LegalConsentState;
  isNative: boolean;
  installResult?: InstallationCompletionResult | null;
  onLaunch: () => Promise<{ ok: boolean; message?: string }>;
  onFinish: () => Promise<{ ok: boolean; message?: string }>;
}

export function CompletionScreen({
  preferences,
  legalConsent,
  isNative,
  installResult,
  onLaunch,
  onFinish,
}: CompletionScreenProps) {
  const [isLaunchDialogOpen, setIsLaunchDialogOpen] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [hasLaunched, setHasLaunched] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const launchButtonRef = useRef<HTMLButtonElement>(null);

  const summaryPreferences =
    isNative && installResult?.appliedPreferences
      ? installResult.appliedPreferences
      : preferences;
  const installPath =
    (isNative && installResult?.installPath) || summaryPreferences.installationPath;

  const handleCloseLaunchDialog = () => {
    setIsLaunchDialogOpen(false);
    window.setTimeout(() => {
      launchButtonRef.current?.focus();
    }, 15);
  };

  const handleLaunchClick = () => {
    if (!isNative) {
      setIsLaunchDialogOpen(true);
      return;
    }
    if (isLaunching || isFinishing) return;

    setIsLaunching(true);
    setActionError(null);
    void onLaunch().then((result) => {
      if (result.ok) {
        setHasLaunched(true);
      } else {
        setActionError(result.message || 'The installed application could not be launched.');
      }
      setIsLaunching(false);
    });
  };

  const handleFinishClick = () => {
    if (isFinishing) return;
    if (!isNative) {
      void onFinish();
      return;
    }
    setIsFinishing(true);
    setActionError(null);
    void onFinish().then((result) => {
      if (!result.ok) {
        setActionError(result.message || 'Setup could not close automatically.');
        setIsFinishing(false);
      }
      // On success the native host closes the setup window.
    });
  };

  const successNotice = isNative
    ? installResult?.warning ||
      `DYNIX TRACE${
        installResult?.installedVersion ? ` v${installResult.installedVersion}` : ''
      } was installed to ${installPath}.`
    : 'Browser preview complete - no software was installed and no Windows settings were changed.';

  return (
    <InstallerShell
      stepIndicator="Complete"
      footer={
        <div className="flex items-center justify-end gap-3">
          <SecondaryButton onClick={handleFinishClick} disabled={isFinishing || isLaunching}>
            {isFinishing ? 'Closing...' : 'Finish'}
          </SecondaryButton>
          <PrimaryButton
            ref={launchButtonRef}
            onClick={handleLaunchClick}
            disabled={isLaunching || isFinishing}
          >
            {isLaunching
              ? 'Launching...'
              : hasLaunched
              ? 'Launch Again'
              : 'Launch DYNIX TRACE'}
          </PrimaryButton>
        </div>
      }
    >
      {/* Restrained Liquid Glass success indicator + main heading */}
      <div className="mb-2 stagger-1">
        <div className="w-7 h-7 rounded-full glass-icon-pebble border-[#79E4AC]/50 flex items-center justify-center mb-1.5">
          <Check className="w-3.5 h-3.5 text-[#79E4AC] stroke-[2.5]" aria-hidden="true" />
        </div>
        <SectionHeading
          title={isNative ? 'DYNIX TRACE Is Ready' : 'Setup Preview Complete'}
          description={
            isNative
              ? 'Review your installation summary, then launch DYNIX TRACE or close setup.'
              : 'Review your selected preview preferences. This browser preview never modifies Windows.'
          }
        />
      </div>

      {/* Installation result notice */}
      <div
        role="note"
        className="mb-2.5 px-3.5 py-2 rounded-[10px] glass-inset flex items-start gap-3 text-[12px] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)] stagger-2"
      >
        <Info className="w-4 h-4 text-[#4EF2CA] shrink-0 mt-0.5" aria-hidden="true" />
        <span className="leading-snug break-words">{successNotice}</span>
      </div>

      {actionError && (
        <div
          role="alert"
          className="mb-2.5 px-3.5 py-2 rounded-[10px] glass-inset flex items-start gap-2.5 text-[12px] font-medium text-[#FFD1D1] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#FF8A8A]" aria-hidden="true" />
          <span className="leading-snug">{actionError}</span>
        </div>
      )}

      {isNative && hasLaunched && (
        <div
          role="status"
          className="mb-2.5 px-3.5 py-2 rounded-[10px] glass-inset flex items-center gap-2.5 text-[12px] font-medium text-[#9AF0D8] drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
        >
          <Check className="h-4 w-4 shrink-0 text-[#79E4AC]" aria-hidden="true" />
          <span>DYNIX TRACE has been launched. You can close setup when you're ready.</span>
        </div>
      )}

      {/* Installation Summary */}
      <PreferenceSummaryList
        preferences={summaryPreferences}
        legalConsent={legalConsent}
        heading={isNative ? 'Your Installation Summary' : 'Your Preview Preferences'}
      />

      {!isNative && (
        <LaunchInfoDialog
          isOpen={isLaunchDialogOpen}
          onClose={handleCloseLaunchDialog}
        />
      )}
    </InstallerShell>
  );
}
