import { useCallback, useSyncExternalStore } from "react";

/**
 * Tailwind's `lg` (`--breakpoint-lg`), in rem. A media query's rem follows the
 * browser's default font size, as the `lg:` classes do; a px query would not,
 * and the gate and the layout would disagree (design §2e, amended). A unit test
 * pins this to the installed theme and to any override in globals.css.
 */
export const LG_MIN_WIDTH = "64rem";

/**
 * Whether the viewport is at least `minWidth` (a CSS length, e.g. `64rem`) wide (Feature 012 design
 * §2e). `useSyncExternalStore` over `matchMedia`, with a server snapshot of
 * `false`: the server renders "not wide", and the client corrects it after
 * hydration without a mismatch. Used to run the top-up only where there is a
 * grid (Tailwind `lg`), and, negated, the phone's now row.
 */
export function useMinWidth(minWidth: string): boolean {
  const query = `(min-width: ${minWidth})`;
  const subscribe = useCallback(
    (onChange: () => void) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
