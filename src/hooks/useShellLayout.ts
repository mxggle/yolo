import { useEffect, useState } from "react";

/**
 * Below this width the shell stops being two columns (Thread + Canvas) and
 * becomes one, with a top-level switcher.
 *
 * This replaces the old float-over rail, which "solved" a narrow window by
 * having a panel *cover* the page — the one thing a two-column shell must never
 * do. Two usable columns need roughly 380px for the thread plus 500px for the
 * canvas on top of the sidebar; under that, one at a time is the honest answer.
 */
export const SINGLE_COLUMN_MAX = 1100;

/** True when the window is too narrow to show Thread and Canvas side by side. */
export function useSingleColumn(): boolean {
  const [single, setSingle] = useState(
    () => typeof window !== "undefined" && window.innerWidth < SINGLE_COLUMN_MAX
  );
  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${SINGLE_COLUMN_MAX - 1}px)`);
    const apply = () => setSingle(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  return single;
}
