import React, { useEffect } from 'react';
import { CheckCircle2, Disc } from 'lucide-react';
import {
  clampMonotonicProgress,
  getProgressStageStatus,
} from '../../installer/installerLogic';
import type {
  InstallationPreferences,
  LegalConsentState,
  SetupProgressState,
} from '../../installer/types';
import { PrimaryButton, SecondaryButton } from '../ui/Buttons';
import {
  InstallerShell,
  PreferenceSummaryList,
  SectionHeading,
} from '../ui/InstallerShell';

interface ProgressScreenProps {
  sessionId: number;
  preferences: InstallationPreferences;
  legalConsent: LegalConsentState;
  progress: SetupProgressState;
  onUpdateProgress: (next: SetupProgressState) => void;
  onCancel?: () => void;
  isCancelling?: boolean;
  nativePending?: boolean;
  onContinueToCompletion: () => void;
}

export function ProgressScreen({
  sessionId,
  preferences,
  legalConsent,
  progress,
  onUpdateProgress,
  onCancel,
  isCancelling = false,
  nativePending = false,
  onContinueToCompletion,
}: ProgressScreenProps) {
  const isNative = progress.mode === 'native';

  useEffect(() => {
    // Only the standalone browser preview uses timer-driven simulated progress.
    // Real installations report progress exclusively from the native engine.
    if (progress.mode !== 'simulated') {
      return;
    }
    if (progress.isComplete || progress.percentage >= 100) {
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const tickIntervalMs = prefersReducedMotion ? 120 : 160;
    const stepIncrement = prefersReducedMotion ? 5 : 2;

    let currentPct = progress.percentage;
    let isCancelled = false;

    const intervalId = window.setInterval(() => {
      if (isCancelled) return;

      const nextPct = clampMonotonicProgress(currentPct, currentPct + stepIncrement);
      currentPct = nextPct;
      const nextStatus = getProgressStageStatus(nextPct);
      const completed = nextPct >= 100;

      onUpdateProgress({
        mode: 'simulated',
        percentage: nextPct,
        statusMessage: nextStatus,
        isComplete: completed,
      });

      if (completed) {
        window.clearInterval(intervalId);
      }
    }, tickIntervalMs);

    return () => {
      isCancelled = true;
      window.clearInterval(intervalId);
    };
  }, [sessionId, progress.isComplete, progress.mode]);

  const isDone = progress.isComplete && progress.percentage >= 100;

  const footerContent = isNative ? (
    <div className="flex items-center justify-between gap-4 w-full">
      <span className="text-[12.5px] font-medium text-[#EAF3F5] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
        {isDone
          ? 'Installation complete - review and continue.'
          : isCancelling
          ? 'Cancelling installation and rolling back changes...'
          : 'Installing DYNIX TRACE on this computer.'}
      </span>
      <div className="flex items-center gap-2 shrink-0">
        {!isDone && onCancel && (
          <SecondaryButton onClick={onCancel} disabled={isCancelling}>
            {isCancelling ? 'Cancelling...' : 'Cancel'}
          </SecondaryButton>
        )}
        <PrimaryButton
          disabled={!isDone || nativePending}
          onClick={onContinueToCompletion}
        >
          Continue
        </PrimaryButton>
      </div>
    </div>
  ) : (
    <div className="flex items-center justify-between gap-4">
      <span className="text-[12.5px] font-medium text-[#EAF3F5] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
        {isDone
          ? 'Simulated preview complete - no changes were made.'
          : 'Simulating setup in browser preview (no installation occurs).'}
      </span>
      <PrimaryButton disabled={!isDone} onClick={onContinueToCompletion}>
        Continue
      </PrimaryButton>
    </div>
  );

  return (
    <InstallerShell stepIndicator="Step 4 of 4" footer={footerContent}>
      {isNative ? (
        isDone ? (
          <SectionHeading
            leadingIcon={
              <CheckCircle2
                className="w-5 h-5 text-[#79E4AC] shrink-0"
                aria-hidden="true"
              />
            }
            title="Installation Complete"
            description="DYNIX TRACE has been installed. Continue to review the summary and launch the app."
          />
        ) : (
          <SectionHeading
            title="Installing DYNIX TRACE"
            description={
              isCancelling
                ? 'Cancelling the installation and restoring the previous state.'
                : 'Verifying package files, copying the application, and applying your selected shortcuts.'
            }
          />
        )
      ) : isDone ? (
        <SectionHeading
          leadingIcon={
            <CheckCircle2
              className="w-5 h-5 text-[#79E4AC] shrink-0"
              aria-hidden="true"
            />
          }
          title="Setup Preview Complete"
          description="The simulated setup preview has finished. No software was installed and no Windows settings were changed."
        />
      ) : (
        <SectionHeading
          title="Installing DYNIX TRACE (Preview)"
          description="This browser preview simulates setup progress. Nothing is written to your computer."
        />
      )}

      {/* Luminous Liquid Glass Progress Chamber */}
      <section
        aria-label={isNative ? 'Installation progress' : 'Simulated installation progress'}
        className="my-2 p-3.5 rounded-[10px] glass-inset stagger-2"
      >
        <div className="flex items-baseline justify-between gap-4 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {progress.isComplete && isDone ? (
              <CheckCircle2
                className="w-4 h-4 text-[#79E4AC] shrink-0"
                aria-hidden="true"
              />
            ) : (
              <Disc
                className="w-4 h-4 text-[#3CE6CF] shrink-0"
                aria-hidden="true"
              />
            )}
            <span
              aria-live="polite"
              className="text-[13px] font-medium text-[#F7FAFC] truncate"
            >
              {progress.statusMessage}
            </span>
          </div>

          <span
            aria-label={`Progress ${progress.percentage} percent`}
            className="text-[24px] font-semibold font-mono tabular-nums text-[#F7FAFC] leading-none shrink-0"
          >
            {progress.percentage}%
          </span>
        </div>

        {/* Luminous Liquid Glass progress bar with teal leading-edge light */}
        <div
          role="progressbar"
          aria-valuenow={progress.percentage}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={isNative ? 'Installation progress' : 'Simulated setup progress'}
          className="w-full h-[6px] rounded-full glass-progress-track overflow-hidden"
        >
          <div
            className="h-full glass-progress-fill rounded-full transition-[width] duration-150 ease-out"
            style={{ width: `${progress.percentage}%` }}
          />
        </div>
      </section>

      {/* Compact Installation Details reading actual Phase preferences and legal consent */}
      <PreferenceSummaryList
        preferences={preferences}
        legalConsent={legalConsent}
        heading="Selected Setup Configuration"
      />
    </InstallerShell>
  );
}
