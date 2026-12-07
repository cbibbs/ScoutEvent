// What the TV is showing now: the report's shape, shared by the TV (which sends it)
// and the phone (which receives it). Pure. Feature 012 design §4c and §4j.

export const NOW_EVENT = "showing";
export const NOW_MAX_IDS = 3;
export const REPORT_HEARTBEAT_MS = 10_000;

export type NowReport = { v: 1; screen: string; ids: string[] };

/** "tv-now:<event id>", the private channel's name. */
export function nowTopic(eventId: string): string {
  void eventId;
  throw new Error("not implemented");
}

/** The last NOW_MAX_IDS distinct ids shown, most recent first; [] when nothing is shown. */
export function pushShown(history: string[], currentId: string | null): string[] {
  void history;
  void currentId;
  throw new Error("not implemented");
}

/** Validates an incoming payload: v 1; screen a short string; 0-3 distinct UUIDs. Anything else is null. */
export function parseReport(payload: unknown): NowReport | null {
  void payload;
  throw new Error("not implemented");
}

/** Whether the TV's heartbeat should send now. */
export function heartbeatDue(lastSentAt: number | null, now: number): boolean {
  void lastSentAt;
  void now;
  throw new Error("not implemented");
}
