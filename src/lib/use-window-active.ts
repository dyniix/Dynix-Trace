import { useEffect, useState } from "react";

/**
 * True only while the page is visible AND the app window has focus.
 * Used to pause ambient GPU work (shader fields, drifting particles)
 * while the user is alt-tabbed, minimized or viewing another window.
 */
export function isWindowActive(): boolean {
  if (typeof document === "undefined") return true;
  if (document.visibilityState === "hidden") return false;
  if (typeof document.hasFocus === "function") return document.hasFocus();
  return true;
}

export function useWindowActive(): boolean {
  const [active, setActive] = useState<boolean>(isWindowActive);

  useEffect(() => {
    const update = () => setActive(isWindowActive());
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
    };
  }, []);

  return active;
}
