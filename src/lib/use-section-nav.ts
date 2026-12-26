import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type SectionNavEntry = {
  readonly id: string;
  readonly label: string;
};

/**
 * Lightweight scroll-spy + jump navigation for a long in-window document
 * (Docs sections, Evidence report panels).
 *
 * - Tracks which section heading has crossed the reading line inside the
 *   scroll container on a requestAnimationFrame tick.
 * - Scrolls to a section with scrollIntoView, honoring reduced motion.
 * - Never assumes layout APIs that tests/older engines may omit.
 */
export function useSectionNav(
  containerRef: RefObject<HTMLElement | null>,
  entries: readonly SectionNavEntry[],
  options: { enabled?: boolean; reducedMotion?: boolean } = {},
) {
  const { enabled = true, reducedMotion = false } = options;
  const [activeId, setActiveId] = useState<string>(entries[0]?.id ?? "");
  const frameRef = useRef<number | null>(null);

  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!container || typeof document === "undefined") return;
    // Before layout exists (or in a non-visual test DOM) keep the first entry.
    if (container.clientHeight === 0) return;
    const firstId = entries[0]?.id ?? "";
    // A fully visible document has no scroll state to spy on.
    if (container.scrollHeight <= container.clientHeight + 4) {
      setActiveId((previous) => (previous === firstId ? previous : firstId));
      return;
    }
    const containerTop = container.getBoundingClientRect().top;
    // Keep the reading line close to the top edge: a tall reading line can
    // already touch the following section when a short section is scrolled to
    // the top after a rail click.
    const readingLine = Math.min(72, container.clientHeight * 0.18);
    let current = firstId;
    for (const entry of entries) {
      const element = document.getElementById(entry.id);
      if (!element || typeof element.getBoundingClientRect !== "function") continue;
      const top = element.getBoundingClientRect().top - containerTop;
      if (top <= readingLine) current = entry.id;
    }
    // Short final sections never cross the reading line; at the bottom of the
    // scroll range the last entry is the one being read.
    if (container.scrollTop + container.clientHeight >= container.scrollHeight - 2) {
      const lastId = entries[entries.length - 1]?.id;
      if (lastId !== undefined) current = lastId;
    }
    setActiveId((previous) => (previous === current ? previous : current));
  }, [containerRef, entries]);

  useEffect(() => {
    if (!enabled) return;
    const container = containerRef.current;
    if (!container) return;
    setActiveId(entries[0]?.id ?? "");
    const schedule = () => {
      if (frameRef.current !== null) return;
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        frameRef.current = window.requestAnimationFrame(() => {
          frameRef.current = null;
          measure();
        });
      } else {
        measure();
      }
    };
    measure();
    container.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      container.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (
        frameRef.current !== null &&
        typeof window !== "undefined" &&
        typeof window.cancelAnimationFrame === "function"
      ) {
        window.cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = null;
    };
  }, [containerRef, enabled, entries, measure]);

  const scrollToSection = useCallback(
    (id: string) => {
      const element = typeof document !== "undefined" ? document.getElementById(id) : null;
      if (!element) return;
      setActiveId(id);
      if (typeof element.scrollIntoView === "function") {
        element.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
      }
    },
    [reducedMotion],
  );

  return { activeId, scrollToSection };
}
