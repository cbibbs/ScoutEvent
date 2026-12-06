// An in-memory model of the `photos` table that actually applies filters,
// ordering, limits and updates, so tests exercise the production query code
// against realistic result sets (unlike fakeSupabase, which only records).
// Supports exactly the query shapes this codebase uses on `photos`.

type Row = Record<string, unknown> & { id: string };
type Pred = (r: Row) => boolean;

function cmp(a: unknown, b: unknown): number {
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

/**
 * An ILIKE pattern as a regular expression, the way Postgres reads it: `%` is
 * any run, `_` any one character, and a backslash makes the next character
 * literal. `*` is read as `%`, as PostgREST does in a `like` filter.
 */
export function ilikeToRegExp(pattern: string): RegExp {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\" && i + 1 < pattern.length) {
      out += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    } else if (ch === "%" || ch === "*") out += ".*";
    else if (ch === "_") out += ".";
    else out += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`, "is");
}

// Parses `created_at.gt.X,and(created_at.eq.X,id.gt.Y)` style filters.
export function parseOr(expr: string): Pred {
  const terms: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of expr) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      terms.push(cur);
      cur = "";
    } else cur += ch;
  }
  terms.push(cur);
  const preds = terms.map(parseTerm);
  return (r) => preds.some((p) => p(r));
}
function parseTerm(t: string): Pred {
  if (t.startsWith("and(") && t.endsWith(")")) {
    const inner = t.slice(4, -1).split(",").map(parseTerm);
    return (r) => inner.every((p) => p(r));
  }
  const [col, op, ...rest] = t.split(".");
  const val = rest.join(".");
  return (r) => {
    const c = cmp(r[col], val);
    switch (op) {
      case "gt": return c > 0;
      case "lt": return c < 0;
      case "lte": return c <= 0;
      case "gte": return c >= 0;
      case "eq": return c === 0;
      default: throw new Error(`model: unsupported op ${op}`);
    }
  };
}

export function createModelDb(initial: Row[], opts: { failReads?: boolean; rowCap?: number } = {}) {
  const table: Row[] = initial.map((r) => ({ ...r }));
  // `rowCap` is the provider's max-rows: it truncates a read's rows, never its count.
  const state = { failReads: opts.failReads ?? false, rowCap: opts.rowCap ?? null as number | null };

  const db = {
    from(name: string) {
      if (name !== "photos") throw new Error(`model: unknown table ${name}`);
      let mode: "select" | "update" = "select";
      let patch: Record<string, unknown> = {};
      let head = false;
      let wantCount = false;
      const preds: Pred[] = [];
      const orders: { col: string; asc: boolean }[] = [];
      let lim: number | null = null;
      let returning = false;
      let updateCount = false;

      const run = () => {
        if (state.failReads && mode === "select")
          return { data: null, error: { message: "read failed" }, count: null };
        let rows = table.filter((r) => preds.every((p) => p(r)));
        if (mode === "update") {
          for (const r of rows) Object.assign(r, patch);
          return {
            data: returning ? rows.map((r) => ({ ...r })) : null,
            error: null,
            count: updateCount ? rows.length : null,
          };
        }
        const count = rows.length;
        for (const o of [...orders].reverse())
          rows = [...rows].sort((a, b) => (o.asc ? 1 : -1) * cmp(a[o.col], b[o.col]));
        // stable multi-key sort: apply keys last-to-first
        if (lim !== null) rows = rows.slice(0, lim);
        if (state.rowCap !== null) rows = rows.slice(0, state.rowCap);
        return {
          data: head ? null : rows.map((r) => ({ ...r })),
          error: null,
          count: wantCount ? count : null,
        };
      };

      const b: Record<string, unknown> = {
        select(_cols?: string, o?: { count?: string; head?: boolean }) {
          if (mode === "update") returning = true;
          else {
            head = !!o?.head;
            wantCount = !!o?.count;
          }
          return b;
        },
        update(p: Record<string, unknown>, o?: { count?: string }) {
          mode = "update";
          patch = p;
          updateCount = !!o?.count;
          return b;
        },
        eq(c: string, v: unknown) { preds.push((r) => r[c] === v); return b; },
        gt(c: string, v: unknown) { preds.push((r) => cmp(r[c], v) > 0); return b; },
        gte(c: string, v: unknown) { preds.push((r) => cmp(r[c], v) >= 0); return b; },
        lt(c: string, v: unknown) { preds.push((r) => cmp(r[c], v) < 0); return b; },
        ilike(c: string, pattern: string) {
          const re = ilikeToRegExp(pattern);
          preds.push((r) => typeof r[c] === "string" && re.test(r[c] as string));
          return b;
        },
        abortSignal() { return b; },
        neq(c: string, v: unknown) { preds.push((r) => r[c] !== v); return b; },
        in(c: string, vs: unknown[]) { preds.push((r) => vs.includes(r[c])); return b; },
        or(e: string) { preds.push(parseOr(e)); return b; },
        order(col: string, o?: { ascending?: boolean }) {
          orders.push({ col, asc: o?.ascending !== false });
          return b;
        },
        limit(n: number) { lim = n; return b; },
        returns() { return b; },
        maybeSingle() {
          const r = run();
          return Promise.resolve(
            r.error ? r : { ...r, data: (r.data as unknown[] | null)?.[0] ?? null },
          );
        },
        then(ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) {
          return Promise.resolve(run()).then(ok, bad);
        },
      };
      return b;
    },
  };
  return { db, table, state };
}
