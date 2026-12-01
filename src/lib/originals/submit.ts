// Which submission to call, and what came back (design §3c, "Submitting").
// Pure: the client is passed in, so Vitest can use a fake.

export interface SubmitArgs {
  p_event_id: string;
  p_storage_path: string;
  p_uploader_name: string | null;
  p_width: number | null;
  p_height: number | null;
}

export interface SubmitError {
  message: string;
  code?: string;
}

// The slice of the Supabase client this module uses.
export interface SubmitDb {
  rpc(
    fn: "submit_photo" | "submit_photo_with_original",
    args: SubmitArgs,
  ): PromiseLike<{ data?: unknown; error?: SubmitError | null }>;
}

export interface SubmitResult {
  error: SubmitError | null;
  // A reserved object name. It is a write credential: never log it, render
  // it, or put it in a URL.
  name: string | null;
}

const UUID_TAIL = /^[0-9a-f-]{36}$/;

function reservedNameFor(eventId: string, data: unknown): string | null {
  if (typeof data !== "string") return null;
  const prefix = `${eventId}/`;
  if (!data.startsWith(prefix)) return null;
  return UUID_TAIL.test(data.slice(prefix.length)) ? data : null;
}

export async function submitPhoto(
  db: SubmitDb,
  args: SubmitArgs,
  wantsOriginal: boolean,
): Promise<SubmitResult> {
  if (wantsOriginal) {
    const res = await db.rpc("submit_photo_with_original", args);
    if (!res.error) {
      return { error: null, name: reservedNameFor(args.p_event_id, res.data) };
    }
    // Only PGRST202 means the function did not run. Any other error came
    // from submit_photo() inside it, so the photo was refused: return it,
    // and never submit a second time.
    if (res.error.code !== "PGRST202") return { error: res.error, name: null };
  }
  const res = await db.rpc("submit_photo", args);
  return { error: res.error ?? null, name: null };
}
