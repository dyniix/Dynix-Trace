import React, { memo, useEffect, useRef, useState } from 'react';

export const BACKGROUND_VIDEO_SRC = '/assets/aistudio/1020_c8924374.mp4';

/**
 * Memoized background video for the DYNIX TRACE installer.
 *
 * - Uses native HTML5 video playback.
 * - Supports autoplay, muted, loop, and inline playback.
 * - Respects prefers-reduced-motion.
 * - Handles video loading errors gracefully.
 * - Fills its nearest positioned parent instead of the entire viewport.
 */
export const BackgroundVideo = memo(
  function BackgroundVideo() {
    const videoRef = useRef<HTMLVideoElement | null>(null);

    const [hasVideoError, setHasVideoError] = useState(false);

    const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
      if (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function'
      ) {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      }

      return false;
    });

    const [windowActive, setWindowActive] = useState(() => {
      if (typeof document === 'undefined') return true;
      return (
        document.visibilityState !== 'hidden' &&
        (typeof document.hasFocus !== 'function' || document.hasFocus())
      );
    });

    useEffect(() => {
      if (typeof document === 'undefined') return;
      const update = () => {
        setWindowActive(
          document.visibilityState !== 'hidden' &&
            (typeof document.hasFocus !== 'function' || document.hasFocus())
        );
      };
      update();
      document.addEventListener('visibilitychange', update);
      window.addEventListener('focus', update);
      window.addEventListener('blur', update);
      return () => {
        document.removeEventListener('visibilitychange', update);
        window.removeEventListener('focus', update);
        window.removeEventListener('blur', update);
      };
    }, []);

    useEffect(() => {
      if (
        typeof window === 'undefined' ||
        typeof window.matchMedia !== 'function'
      ) {
        return;
      }

      const mediaQuery = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      );

      const handleMotionChange = (event: MediaQueryListEvent) => {
        setPrefersReducedMotion(event.matches);
      };

      mediaQuery.addEventListener('change', handleMotionChange);

      return () => {
        mediaQuery.removeEventListener('change', handleMotionChange);
      };
    }, []);

    useEffect(() => {
      const videoElement = videoRef.current;

      if (!videoElement || hasVideoError || prefersReducedMotion) {
        return;
      }

      videoElement.defaultMuted = true;
      videoElement.muted = true;

      // Pause decoding while the setup window is unfocused, minimized or
      // hidden; resume the ambient loop when it becomes active again.
      if (!windowActive) {
        videoElement.pause();
        return;
      }

      if (videoElement.paused) {
        const playPromise = videoElement.play();

        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Autoplay may be blocked by browser policy.
          });
        }
      }
    }, [hasVideoError, prefersReducedMotion, windowActive]);

    const showVideo = !hasVideoError && !prefersReducedMotion;

    return (
      <div
        data-testid="installer-background-container"
        aria-hidden="true"
        className="absolute inset-0 z-0 h-full w-full overflow-hidden pointer-events-none select-none"
      >
        {showVideo && (
          <video
            ref={videoRef}
            data-testid="installer-background-video"
            autoPlay={windowActive && !prefersReducedMotion}
            muted
            loop
            playsInline
            preload="auto"
            disablePictureInPicture
            disableRemotePlayback
            tabIndex={-1}
            aria-hidden="true"
            onError={() => setHasVideoError(true)}
            className="block h-full w-full object-cover object-center pointer-events-none select-none"
          >
            <source
              src={BACKGROUND_VIDEO_SRC}
              type="video/mp4"
            />
          </video>
        )}
      </div>
    );
  },
  () => true
);