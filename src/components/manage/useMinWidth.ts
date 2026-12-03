import { useCallback, useSyncExternalStore } from "react";

/**
 * Whether the viewport is at least `px` CSS pixels wide (Feature 012 design
 * §2e). `useSyncExternalStore` over `matchMedia`, with a server snapshot of
 * `false`: the server renders "not wide", and the client corrects it after
 * hydration without a mismatch. Used to run the top-up only where there is a
 * grid (1024, Tailwind `lg`), and, negated, the phone's now row.
 */
export function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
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
