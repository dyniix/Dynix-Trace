/**
 * Low-end device perf mode.
 *
 * The full scene uses two WebGL mesh shaders, a second WebGL seal, SVG blur
 * filters on the sign-in backdrop and dozens of backdrop-filter glass layers.
 * On a weak integrated GPU that turns page switches into a slideshow. When the
 * device looks constrained we pin the UI to the lite tier: static CSS
 * background, no WebGL canvases, no grain/scanline overlays and no
 * backdrop-filter layers (see `html[data-perf="low"]` in index.css).
 *
 * Override for testing or for a user who wants the full scene anyway:
 *   ?perf=low   force lite
 *   ?perf=full  force the full experience
 */

export type PerfTier = "full" | "low";

export type PerfEnvironment = {
  search?: string;
  reducedMotion?: boolean;
  saveData?: boolean;
  hardwareConcurrency?: number | null;
  deviceMemory?: number | null;
};

export function detectLowEnd(env: PerfEnvironment): boolean {
  const params = new URLSearchParams(env.search ?? "");
  const override = params.get("perf");
  if (override === "low") return true;
  if (override === "full") return false;

  if (env.reducedMotion === true) return true;
  if (env.saveData === true) return true;

  const cores = env.hardwareConcurrency;
  if (typeof cores === "number" && Number.isFinite(cores) && cores > 0 && cores <= 4) {
    return true;
  }

  const memory = env.deviceMemory;
  if (typeof memory === "number" && Number.isFinite(memory) && memory > 0 && memory <= 4) {
    return true;
  }

  return false;
}

function readEnvironment(): PerfEnvironment {
  if (typeof window === "undefined" || typeof navigator === "undefined") return {};

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };

  let reducedMotion = false;
  try {
    reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    reducedMotion = false;
  }

  return {
    search: window.location.search,
    reducedMotion,
    saveData: nav.connection?.saveData === true,
    hardwareConcurrency: nav.hardwareConcurrency ?? null,
    deviceMemory: nav.deviceMemory ?? null,
  };
}

let cachedTier: PerfTier | null = null;

/** Resolves the tier once and stamps it on `<html data-perf="…">` for CSS. */
export function applyPerfMode(): PerfTier {
  if (typeof document === "undefined") return "full";
  const tier: PerfTier = detectLowEnd(readEnvironment()) ? "low" : "full";
  cachedTier = tier;
  document.documentElement.dataset.perf = tier;
  return tier;
}

/**
 * Reads the tier stamped by `applyPerfMode`. If the app is mounted without
 * main.tsx (tests, storybook-style harnesses) the DOM attribute still wins so
 * a test can opt into low mode by setting `data-perf="low"` before render.
 */
export function getPerfTier(): PerfTier {
  if (typeof document !== "undefined") {
    const stamped = document.documentElement.dataset.perf;
    if (stamped === "low" || stamped === "full") return stamped;
  }
  if (cachedTier !== null) return cachedTier;
  const tier: PerfTier = detectLowEnd(readEnvironment()) ? "low" : "full";
  cachedTier = tier;
  return tier;
}

export function isPerfLite(): boolean {
  return getPerfTier() === "low";
}
