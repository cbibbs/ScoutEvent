// An authenticated "is this object gone?" check, made as the owner (Feature
// 006 T3.7; design §3c, Decision 3). It tells three answers apart, because
// deletion must never read "could not check" as "gone" (CONSTITUTION
// principle 2):
//   known   - the check ran; every name asked about that is not in `present`
//             is absent.
//   denied  - the database refused (42501: not the owner, or the function
//             cannot see storage).
//   unknown - anything else: PGRST202 before the migration applies, any other
//             error, an error with no code, a thrown transport failure, or an
//             answer that is not an array of strings.
//
// It is a database function because the Storage API cannot do it: in a
// private bucket a hidden object answers "not found" exactly as an absent one
// does, and the SDK's exists() maps an expired session's 400 to false.
//
// Not used for the `photos` bucket in Feature 006: the public probe in
// deletePhotos stays until the display-copy privacy flip.

export interface PresenceDb {
  rpc(
    fn: "owner_objects_present",
    args: { p_bucket: string; p_names: string[] },
  ): PromiseLike<{
    data?: unknown;
    error?: { message: string; code?: string } | null;
  }>;
}

export type PresenceResult =
  | { status: "known"; present: Set<string> }
  | { status: "denied" }
  | { status: "unknown" };

// Names per call. The function accepts 1,000; a smaller request body keeps a
// failure bounded.
export const PRESENCE_CHUNK = 100;

export async function objectsPresent(
  db: PresenceDb,
  bucket: string,
  names: string[],
): Promise<PresenceResult> {
  const present = new Set<string>();
  for (let i = 0; i < names.length; i += PRESENCE_CHUNK) {
    const chunk = names.slice(i, i + PRESENCE_CHUNK);
    let res: Awaited<ReturnType<PresenceDb["rpc"]>>;
    try {
      res = await db.rpc("owner_objects_present", {
        p_bucket: bucket,
        p_names: chunk,
      });
    } catch {
      return { status: "unknown" };
    }
    if (res.error) {
      // One failed chunk makes the whole answer unusable: a partial set
      // would read the unchecked names as absent.
      return res.error.code === "42501"
        ? { status: "denied" }
        : { status: "unknown" };
    }
    const data = res.data;
    if (!Array.isArray(data) || !data.every((n) => typeof n === "string")) {
      return { status: "unknown" };
    }
    const asked = new Set(chunk);
    for (const n of data as string[]) if (asked.has(n)) present.add(n);
  }
  return { status: "known", present };
}
