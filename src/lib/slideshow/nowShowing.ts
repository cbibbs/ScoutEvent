// What the TV is showing now: the report's shape, shared by the TV (which sends it)
// and the phone (which receives it). Pure. Feature 012 design §4c and §4j.

export const NOW_EVENT = "showing";
export const NOW_MAX_IDS = 3;
export const REPORT_HEARTBEAT_MS = 10_000;

export type NowReport = { v: 1; screen: string; ids: string[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SCREEN_MAX = 64;

/** "tv-now:<event id>", the private channel's name. */
export function nowTopic(eventId: string): string {
  return `tv-now:${eventId}`;
}

/** The last NOW_MAX_IDS distinct ids shown, most recent first; [] when nothing is shown. */
export function pushShown(history: string[], currentId: string | null): string[] {
  if (currentId === null) return [];
  if (history[0] === currentId) return history;
  return [currentId, ...history.filter((id) => id !== currentId)].slice(0, NOW_MAX_IDS);
}

/** Validates an incoming payload: v 1; screen a short string; 0-3 distinct UUIDs. Anything else is null. */
export function parseReport(payload: unknown): NowReport | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const p = payload as Record<string, unknown>;
  if (p.v !== 1) return null;
  if (typeof p.screen !== "string" || p.screen.length === 0 || p.screen.length > SCREEN_MAX) return null;
  if (!Array.isArray(p.ids) || p.ids.length > NOW_MAX_IDS) return null;
  const ids: string[] = [];
  for (const id of p.ids) {
    if (typeof id !== "string" || !UUID.test(id) || ids.includes(id)) return null;
    ids.push(id);
  }
  return { v: 1, screen: p.screen, ids };
}

/** Whether the TV's heartbeat should send now. */
export function heartbeatDue(lastSentAt: number | null, now: number): boolean {
  return lastSentAt === null || now - lastSentAt >= REPORT_HEARTBEAT_MS;
}
