import { BRAND } from "@/data";

/**
 * Phase 5 — the minimal startup screen.
 *
 * It shows the full DYNIX brand name and a thin indeterminate progress bar,
 * nothing else. The bar is deliberately indeterminate: the application has no
 * measurable initialization percentage, so it must not pretend to have one.
 */
export default function LoadingScreen() {
  return (
    <div
      data-testid="loading-screen"
      role="status"
      aria-label="Loading"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black"
    >
      <span className="dynix-load-logo select-none pl-[0.42em] text-3xl font-semibold tracking-[0.42em] text-white/90 sm:text-4xl">
        {BRAND}
      </span>
      <div
        data-testid="loading-bar"
        className="dynix-load-bar-track mt-8 h-[2px] w-40 max-w-[52vw] self-center overflow-hidden rounded-full bg-white/10 sm:w-52"
      >
        <div className="dynix-load-bar h-full w-1/3 rounded-full bg-white/80" />
      </div>
    </div>
  );
}
