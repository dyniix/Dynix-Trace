import React, { useEffect, useRef, useState } from 'react';
import { calculateBootProgress, clampMonotonicProgress } from '../../installer/installerLogic';

interface BootScreenProps {
  onComplete: () => void;
  isDissolving?: boolean;
}

/**
 * SIGNATURE DYNIX BOOT SCREEN — MINIMAL LOGO + LOADING BAR ONLY
 *
 * Renders inside the fixed 860×560 BlueStacks-sized installer window.
 * Contains strictly the DYNIX wordmark and the loading progress bar —
 * zero extra text, zero percentage counters, and zero blueprint/border lines.
 * Pre-decodes the liquid glass texture during initialization and smoothly dissolves
 * into the pre-mounted Step 1 screen with zero flash.
 */
export function BootScreen({ onComplete, isDissolving = false }: BootScreenProps) {
  const [progress, setProgress] = useState<number>(isDissolving ? 100 : 0);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (isDissolving) {
      setProgress(100);
      return;
    }

    completedRef.current = false;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setProgress(100);
      const reducedTimer = window.setTimeout(() => {
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current();
        }
      }, 450);
      return () => window.clearTimeout(reducedTimer);
    }

    const totalDurationMs = 2100;
    const holdAfterCompleteMs = 240;
    const startTime = Date.now();
    let currentPct = 0;
    let completionTimeoutId: number | undefined;

    const tick = () => {
      const elapsed = Date.now() - startTime;
      const calculated = calculateBootProgress(elapsed, totalDurationMs);
      const nextPct = clampMonotonicProgress(currentPct, calculated);
      currentPct = nextPct;
      setProgress(nextPct);

      if (nextPct >= 100 && !completedRef.current) {
        completedRef.current = true;
        window.clearInterval(intervalId);
        completionTimeoutId = window.setTimeout(() => {
          onCompleteRef.current();
        }, holdAfterCompleteMs);
      }
    };

    const intervalId = window.setInterval(tick, 40);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      if (completionTimeoutId !== undefined) {
        window.clearTimeout(completionTimeoutId);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isDissolving]);

  const ContainerTag = isDissolving ? 'div' : 'main';

  return (
    <ContainerTag
      aria-label={isDissolving ? undefined : 'DYNIX boot screen'}
      aria-hidden={isDissolving ? true : undefined}
      className={`window-drag-region absolute inset-0 z-30 glass-boot-surface flex flex-col items-center justify-center overflow-hidden select-none ${
        isDissolving ? 'animate-boot-dissolve pointer-events-none' : ''
      }`}
    >
      {/* Subtle dark-teal radial ambient light behind the wordmark (no lines or borders) */}
      <div
        aria-hidden="true"
        className="animate-boot-ambient pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(400px 200px at 50% 48%, rgba(78, 242, 202, 0.12), rgba(14, 118, 109, 0.04) 55%, transparent 78%)',
        }}
      />

      {/* Strictly ONLY the DYNIX Logo + Loading Bar */}
      <div className="relative z-10 flex flex-col items-center justify-center px-6">
        <div className="animate-boot-logo flex flex-col items-center">
          <div
            className="dynix-wordmark-sweep text-[42px] sm:text-[46px] font-semibold tracking-[0.32em] pl-[0.32em] leading-none"
            style={{
              filter:
                'drop-shadow(0 2px 18px rgba(78, 242, 202, 0.22)) drop-shadow(0 0 32px rgba(255, 255, 255, 0.10))',
            }}
          >
            DYNIX
          </div>
        </div>

        {/* Luminous Liquid Glass Loading Bar */}
        <div className="mt-7 flex flex-col items-center">
          <div
            role={isDissolving ? undefined : 'progressbar'}
            aria-valuenow={isDissolving ? undefined : progress}
            aria-valuemin={isDissolving ? undefined : 0}
            aria-valuemax={isDissolving ? undefined : 100}
            aria-label={isDissolving ? undefined : 'Initializing DYNIX TRACE'}
            className="w-[180px] h-[4px] rounded-full glass-progress-track overflow-hidden"
          >
            <div
              className="h-full glass-progress-fill rounded-full transition-[width] duration-75 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </ContainerTag>
  );
}
