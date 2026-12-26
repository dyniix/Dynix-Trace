import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BootScreen } from './components/screens/BootScreen';
import { CompletionScreen } from './components/screens/CompletionScreen';
import { FinishedScreen } from './components/screens/FinishedScreen';
import { LegalConsentScreen } from './components/screens/LegalConsentScreen';
import { PermissionsScreen } from './components/screens/PermissionsScreen';
import { PreferencesScreen } from './components/screens/PreferencesScreen';
import { ProgressScreen } from './components/screens/ProgressScreen';
import {
  PersistentInstallerWindow,
  type PageTransitionDirection,
} from './components/ui/InstallerShell';
import {
  DEFAULT_INSTALLATION_PATH,
  canTransitionToPhase,
  createInitialInstallerState,
  createInitialProgressState,
  createNativeProgressState,
  updateLegalConsentState,
} from './installer/installerLogic';
import { getNativeInstallerAdapter } from './installer/nativeBridge';
import type {
  InstallationCompletionResult,
  InstallationPreferences,
  InstallerNotice,
  InstallerPhase,
  InstallerSessionState,
  LegalConsentState,
  NativeInstallerAdapter,
  SetupProgressState,
} from './installer/types';

function resolveInitialPhase(): InstallerPhase {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'legal';
    }
  }
  return 'boot';
}

export default function App() {
  // The native adapter only exists when this wizard is loaded inside the
  // context-isolated DYNIX TRACE Setup desktop host. In a plain browser preview
  // it stays null and every setup step remains explicitly simulated.
  const [nativeAdapter] = useState<NativeInstallerAdapter | null>(() =>
    getNativeInstallerAdapter()
  );
  const defaultInstallationPath =
    nativeAdapter?.environment?.defaultInstallationPath || DEFAULT_INSTALLATION_PATH;

  const [state, setState] = useState<InstallerSessionState>(() =>
    createInitialInstallerState(1, resolveInitialPhase(), defaultInstallationPath)
  );
  const [transitionDirection, setTransitionDirection] =
    useState<PageTransitionDirection>('from-boot');
  const [isBootDissolving, setIsBootDissolving] = useState(false);
  const [installNotice, setInstallNotice] = useState<InstallerNotice | null>(null);
  const [completedInstall, setCompletedInstall] =
    useState<InstallationCompletionResult | null>(null);
  const [nativeInstallFinished, setNativeInstallFinished] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const nativeRunTokenRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      nativeRunTokenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!isBootDissolving) return;
    const timer = window.setTimeout(() => {
      setIsBootDissolving(false);
    }, 820);
    return () => window.clearTimeout(timer);
  }, [isBootDissolving]);

  const handleBootComplete = useCallback(() => {
    setTransitionDirection('from-boot');
    setIsBootDissolving(true);
    setState((prev) => {
      if (prev.phase !== 'boot') return prev;
      return {
        ...prev,
        phase: 'legal',
      };
    });
  }, []);

  const handleUpdateLegalConsent = useCallback(
    (
      patch: Partial<
        Pick<
          LegalConsentState,
          | 'termsAndLicenseAccepted'
          | 'privacyPolicyRead'
          | 'optionalAiConsentAccepted'
        >
      >
    ) => {
      setState((prev) => ({
        ...prev,
        legalConsent: updateLegalConsentState(prev.legalConsent, patch),
      }));
    },
    []
  );

  const handleContinueFromLegal = useCallback(() => {
    setState((prev) => {
      if (!canTransitionToPhase(prev, 'permissions')) return prev;
      return {
        ...prev,
        phase: 'permissions',
      };
    });
    setTransitionDirection('forward');
  }, []);

  const handleBackToLegal = useCallback(() => {
    setState((prev) => {
      if (!canTransitionToPhase(prev, 'legal')) return prev;
      return {
        ...prev,
        phase: 'legal',
      };
    });
    setTransitionDirection('backward');
  }, []);

  const handleToggleAcknowledged = useCallback((checked: boolean) => {
    setState((prev) => ({
      ...prev,
      acknowledgedPermissions: checked,
    }));
  }, []);

  const handleContinueFromPermissions = useCallback(() => {
    setState((prev) => {
      if (!canTransitionToPhase(prev, 'preferences')) return prev;
      return {
        ...prev,
        phase: 'preferences',
      };
    });
    setTransitionDirection('forward');
  }, []);

  const handleUpdatePreferences = useCallback(
    (next: Partial<InstallationPreferences>) => {
      setInstallNotice(null);
      setCompletedInstall(null);
      setState((prev) => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          ...next,
        },
      }));
    },
    []
  );

  const handleBackToPermissions = useCallback(() => {
    setInstallNotice(null);
    setState((prev) => {
      if (!canTransitionToPhase(prev, 'permissions')) return prev;
      return {
        ...prev,
        phase: 'permissions',
      };
    });
    setTransitionDirection('backward');
  }, []);

  const runNativeInstallation = useCallback(
    async (preferences: InstallationPreferences, token: number) => {
      if (!nativeAdapter) return;

      let result: InstallationCompletionResult;
      try {
        result = await nativeAdapter.startInstallation(preferences, (progress) => {
          if (nativeRunTokenRef.current !== token || !isMountedRef.current) return;
          setState((prev) => {
            if (prev.phase !== 'progress') return prev;
            const rawPercentage = Number.isFinite(progress.percentage)
              ? Math.round(progress.percentage)
              : prev.progress.percentage;
            const percentage = Math.min(
              100,
              Math.max(prev.progress.percentage, Math.max(0, rawPercentage))
            );
            return {
              ...prev,
              progress: {
                mode: 'native',
                percentage,
                statusMessage:
                  progress.statusMessage || prev.progress.statusMessage,
                isComplete:
                  prev.progress.isComplete ||
                  progress.isComplete === true ||
                  percentage >= 100,
                errorMessage: null,
              },
            };
          });
        });
      } catch (error) {
        result = {
          outcome: 'native_failed',
          completedAtIso: new Date().toISOString(),
          appliedPreferences: preferences,
          errorMessage:
            error instanceof Error && error.message
              ? error.message
              : 'The installation could not be completed unexpectedly.',
        };
      }

      if (nativeRunTokenRef.current !== token || !isMountedRef.current) return;
      setIsCancelling(false);

      if (result && result.outcome === 'native_succeeded') {
        setCompletedInstall(result);
        setInstallNotice(null);
        setNativeInstallFinished(true);
        setState((prev) => {
          if (prev.phase !== 'progress') return prev;
          return {
            ...prev,
            preferences: result.appliedPreferences || prev.preferences,
            progress: {
              mode: 'native',
              percentage: 100,
              statusMessage: 'Installation complete',
              isComplete: true,
              errorMessage: null,
            },
          };
        });
        return;
      }

      const cancelled = result?.outcome === 'native_cancelled';
      const message = cancelled
        ? 'Installation was cancelled. Any partial changes were rolled back.'
        : result?.errorMessage?.trim() ||
          'The installation could not be completed. Review your choices and try again.';

      setCompletedInstall(null);
      setNativeInstallFinished(false);
      setTransitionDirection('backward');
      setState((prev) => {
        if (prev.phase !== 'progress' || prev.progress.isComplete) return prev;
        if (!canTransitionToPhase(prev, 'preferences')) return prev;
        return {
          ...prev,
          phase: 'preferences',
          progress: createNativeProgressState(),
        };
      });
      setInstallNotice({
        tone: cancelled ? 'info' : 'error',
        message,
      });
    },
    [nativeAdapter]
  );

  const handleStartSimulatedProgress = useCallback(() => {
    setCompletedInstall(null);
    setNativeInstallFinished(false);
    setState((prev) => {
      if (!canTransitionToPhase(prev, 'progress')) return prev;
      return {
        ...prev,
        phase: 'progress',
        progress: createInitialProgressState(),
      };
    });
    setTransitionDirection('forward');
  }, []);

  const handleStartInstallation = useCallback(() => {
    const current = stateRef.current;
    if (!canTransitionToPhase(current, 'progress')) return;
    setInstallNotice(null);
    setCompletedInstall(null);
    setNativeInstallFinished(false);
    setIsCancelling(false);

    if (!nativeAdapter) {
      handleStartSimulatedProgress();
      return;
    }

    const token = nativeRunTokenRef.current + 1;
    nativeRunTokenRef.current = token;
    const preferencesSnapshot: InstallationPreferences = {
      ...current.preferences,
    };
    setTransitionDirection('forward');
    setState((prev) => {
      if (!canTransitionToPhase(prev, 'progress')) return prev;
      return {
        ...prev,
        phase: 'progress',
        progress: createNativeProgressState(),
      };
    });
    void runNativeInstallation(preferencesSnapshot, token);
  }, [nativeAdapter, handleStartSimulatedProgress, runNativeInstallation]);

  const handleCancelInstallation = useCallback(() => {
    if (!nativeAdapter || isCancelling) return;
    setIsCancelling(true);
    void Promise.resolve(nativeAdapter.cancelInstallation())
      .then((response) => {
        const cancelRequested = (response as { cancelRequested?: boolean } | undefined)
          ?.cancelRequested;
        if (
          cancelRequested === false &&
          nativeRunTokenRef.current > 0 &&
          isMountedRef.current
        ) {
          setIsCancelling(false);
        }
      })
      .catch(() => {
        if (isMountedRef.current) setIsCancelling(false);
      });
  }, [nativeAdapter, isCancelling]);

  const handleUpdateProgress = useCallback((nextProgress: SetupProgressState) => {
    setState((prev) => {
      if (prev.phase !== 'progress') return prev;
      return {
        ...prev,
        progress: nextProgress,
      };
    });
  }, []);

  const handleContinueToCompletion = useCallback(() => {
    setState((prev) => {
      if (!canTransitionToPhase(prev, 'complete')) return prev;
      return {
        ...prev,
        phase: 'complete',
      };
    });
    setTransitionDirection('forward');
  }, []);

  const handleFinishPreview = useCallback(() => {
    setState((prev) => {
      if (!canTransitionToPhase(prev, 'finished')) return prev;
      return {
        ...prev,
        phase: 'finished',
      };
    });
    setTransitionDirection('forward');
  }, []);

  const handleLaunchInstalledApp = useCallback(async () => {
    if (!nativeAdapter) {
      return { ok: false, message: 'Launch is only available in the desktop setup host.' };
    }
    try {
      const result = await nativeAdapter.launchInstalledApplication();
      if (result && result.launched === true) return { ok: true };
      return {
        ok: false,
        message: result?.reason || 'The installed application could not be launched.',
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error && error.message
            ? error.message
            : 'The installed application could not be launched.',
      };
    }
  }, [nativeAdapter]);

  const handleFinishSetup = useCallback(async () => {
    if (nativeAdapter) {
      if (typeof nativeAdapter.closeInstaller !== 'function') {
        return { ok: false, message: 'Close this setup window to finish.' };
      }
      try {
        await nativeAdapter.closeInstaller();
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message:
            error instanceof Error && error.message
              ? error.message
              : 'Setup could not close automatically. Close this window to finish.',
        };
      }
    }
    handleFinishPreview();
    return { ok: true };
  }, [handleFinishPreview, nativeAdapter]);

  const handleReturnToStart = useCallback(() => {
    nativeRunTokenRef.current += 1;
    setIsBootDissolving(false);
    setInstallNotice(null);
    setCompletedInstall(null);
    setNativeInstallFinished(false);
    setIsCancelling(false);
    setTransitionDirection('from-boot');
    setState((prev) =>
      createInitialInstallerState(prev.sessionId + 1, 'boot', defaultInstallationPath)
    );
  }, [defaultInstallationPath]);

  const renderWizardPhase = (phaseToRender: Exclude<InstallerPhase, 'boot'>) => {
    switch (phaseToRender) {
      case 'legal':
        return (
          <LegalConsentScreen
            consent={state.legalConsent}
            onUpdateConsent={handleUpdateLegalConsent}
            onContinue={handleContinueFromLegal}
          />
        );

      case 'permissions':
        return (
          <PermissionsScreen
            acknowledged={state.acknowledgedPermissions}
            onToggleAcknowledged={handleToggleAcknowledged}
            onBack={handleBackToLegal}
            onContinue={handleContinueFromPermissions}
          />
        );

      case 'preferences':
        return (
          <PreferencesScreen
            preferences={state.preferences}
            nativeAdapter={nativeAdapter}
            installNotice={installNotice}
            onUpdatePreferences={handleUpdatePreferences}
            onBack={handleBackToPermissions}
            onContinue={handleStartInstallation}
          />
        );

      case 'progress':
        return (
          <ProgressScreen
            sessionId={state.sessionId}
            preferences={state.preferences}
            legalConsent={state.legalConsent}
            progress={state.progress}
            onUpdateProgress={handleUpdateProgress}
            onCancel={nativeAdapter ? handleCancelInstallation : undefined}
            isCancelling={isCancelling}
            nativePending={
              Boolean(nativeAdapter) &&
              state.progress.isComplete &&
              !nativeInstallFinished
            }
            onContinueToCompletion={handleContinueToCompletion}
          />
        );

      case 'complete':
        return (
          <CompletionScreen
            preferences={state.preferences}
            legalConsent={state.legalConsent}
            isNative={Boolean(nativeAdapter)}
            installResult={completedInstall}
            onLaunch={handleLaunchInstalledApp}
            onFinish={handleFinishSetup}
          />
        );

      case 'finished':
        return <FinishedScreen onReturnToStart={handleReturnToStart} />;
    }
  };

  // During 'boot', we pre-mount Step 1 ('legal') directly underneath the BootScreen veil
  // so every icon, font, glass surface, and background texture is already rendered at t=0.
  // When boot reaches 100%, BootScreen dissolves away without mounting or flashing a single component!
  const isBootPhase = state.phase === 'boot';
  const activeWizardPhase: Exclude<InstallerPhase, 'boot'> =
    state.phase === 'boot' ? 'legal' : state.phase;

  const isPrewarmedFirstStep =
    activeWizardPhase === 'legal' && transitionDirection === 'from-boot';

  return (
    <PersistentInstallerWindow
      transitionDirection={transitionDirection}
      overlay={
        isBootPhase || isBootDissolving ? (
          <BootScreen
            key={`boot-${state.sessionId}`}
            onComplete={handleBootComplete}
            isDissolving={!isBootPhase && isBootDissolving}
          />
        ) : undefined
      }
    >
      <div
        key={`wizard-${activeWizardPhase}`}
        aria-hidden={isBootPhase ? true : undefined}
        inert={isBootPhase ? true : undefined}
        className={`flex-1 min-h-0 flex flex-col justify-between overflow-hidden ${
          isPrewarmedFirstStep
            ? `no-stagger-flash ${
                isBootPhase
                  ? 'prewarmed-under-boot pointer-events-none select-none'
                  : 'revealed-from-boot'
              }`
            : ''
        }`}
      >
        {renderWizardPhase(activeWizardPhase)}
      </div>
    </PersistentInstallerWindow>
  );
}
