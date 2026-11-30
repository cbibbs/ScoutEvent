// A fake Supabase client that records the query-builder chain, so tests can
// assert which filters were actually applied (e.g. `.eq("status", expected)`)
// rather than infer it. Every builder method returns the same recorder; awaiting
// it (or calling maybeSingle/single) resolves with the next queued result.

export type Call = { method: string; args: unknown[] };
export type FakeResult = {
  data?: unknown;
  error?: { message: string } | null;
  count?: number | null;
};

export type Query = { table: string; calls: Call[] };

export function createFakeSupabase(results: FakeResult[] = []) {
  const queries: Query[] = [];
  const queue = [...results];

  function next(): FakeResult {
    const r = queue.shift() ?? { data: null, error: null };
    return { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null };
  }

  const client = {
    from(table: string) {
      const q: Query = { table, calls: [] };
      queries.push(q);
      const builder: Record<string, unknown> = {};
      const record = (method: string) => (...args: unknown[]) => {
        q.calls.push({ method, args });
        return builder;
      };
      for (const m of [
        "select", "update", "eq", "neq", "in", "or", "order", "limit",
        "range", "returns", "is", "gt", "lt", "lte", "gte",
      ]) {
        builder[m] = record(m);
      }
      builder.maybeSingle = () => {
        q.calls.push({ method: "maybeSingle", args: [] });
        return Promise.resolve(next());
      };
      builder.then = (
        onFulfilled: (v: FakeResult) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) => Promise.resolve(next()).then(onFulfilled, onRejected);
      return builder;
    },
  };

  return { client, queries };
}

export function callsOf(q: Query, method: string): unknown[][] {
  return q.calls.filter((c) => c.method === method).map((c) => c.args);
}
