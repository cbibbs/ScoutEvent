// Select all (Feature 013 design §3, §4, §8). 

/** "Select all shown": the held ids whose image is shown, and how many were left out (§3). */
export function selectShown(
  held: string[],
  isShown: (id: string) => boolean,
): { ids: Set<string>; notShown: number } {
  const ids = new Set<string>();
  for (const id of held) if (isShown(id)) ids.add(id);
  return { ids, notShown: held.length - ids.size };
}

/** Whether to offer "Select all N matching" (US-63, P2). */
export function offerAllMatching(a: {
  owner: boolean;
  selected: number;
  shown: number;
  count: number;
}): boolean {
  return a.owner && a.shown > 0 && a.selected === a.shown && a.count > a.shown;
}
