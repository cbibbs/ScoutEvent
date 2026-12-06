// Policy tests for supabase/migrations on a throwaway local Postgres.
// Run with `npm run test:db`. See README.md in this folder.
//
// Never connects to a remote database: it starts its own cluster on a
// unix socket inside a temp directory and removes it at the end.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..", "..");
const migrationsDir = path.join(repo, "supabase", "migrations");
const PG_BIN = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
const PORT = process.env.TESTDB_PORT ?? "54329";
const PG_USER = process.env.TESTDB_OS_USER ?? "postgres";
const DB = "scout_test";

const root = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), "scout-testdb-"));
const dataDir = path.join(root, "data");
const sockDir = path.join(root, "sock");
fs.mkdirSync(sockDir);
fs.chmodSync(root, 0o755);

const asPg = (cmd) =>
  process.getuid?.() === 0
    ? ["runuser", ["-u", PG_USER, "--", "sh", "-c", cmd]]
    : ["sh", ["-c", cmd]];

function sh(cmd) {
  const [bin, args] = asPg(cmd);
  return spawnSync(bin, args, { encoding: "utf8" });
}

const psqlArgs = (extra = []) => [
  "-X", "-q", "-t", "-A",
  "-v", "ON_ERROR_STOP=1",
  "-h", sockDir, "-p", PORT, "-U", "postgres", "-d", DB,
  ...extra,
];

function psql(sql, extra = []) {
  return spawnSync("psql", psqlArgs(extra), {
    input: sql,
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: "-c client_min_messages=warning" },
  });
}

function stop() {
  sh(`${PG_BIN}/pg_ctl -D '${dataDir}' -m immediate stop`);
  fs.rmSync(root, { recursive: true, force: true });
}

let started = false;
function fail(msg) {
  console.error(msg);
  if (started) stop();
  else fs.rmSync(root, { recursive: true, force: true });
  process.exit(1);
}
process.on("SIGINT", () => fail("interrupted"));
process.on("SIGTERM", () => fail("terminated"));

// --- cluster -----------------------------------------------------------

if (process.getuid?.() === 0) {
  spawnSync("chown", ["-R", PG_USER, root]);
}
let r = sh(`${PG_BIN}/initdb -D '${dataDir}' -U postgres --auth=trust -E UTF8 --locale=C`);
if (r.status !== 0) fail(`initdb failed:\n${r.stdout}${r.stderr}`);
r = sh(
  `${PG_BIN}/pg_ctl -D '${dataDir}' -w -l '${root}/server.log' ` +
    `-o "-p ${PORT} -k '${sockDir}' -c listen_addresses=''" start`,
);
if (r.status !== 0) fail(`pg_ctl start failed:\n${r.stdout}${r.stderr}`);
started = true;

r = spawnSync("psql", ["-X", "-q", "-h", sockDir, "-p", PORT, "-U", "postgres", "-d", "postgres",
  "-c", `create database ${DB}`], { encoding: "utf8" });
if (r.status !== 0) fail(`create database failed:\n${r.stderr}`);

// --- setup: stubs, every migration twice, helpers, fixtures -----------------

const read = (f) => fs.readFileSync(path.join(here, f), "utf8");
const migrations = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();

function step(label, sql) {
  const res = psql(sql);
  if (res.status !== 0) fail(`SETUP FAILED: ${label}\n${res.stderr}`);
}

step("stubs.sql", read("stubs.sql"));
for (const pass of [1, 2]) {
  for (const m of migrations) {
    step(`migration ${m} (pass ${pass}${pass === 2 ? ", idempotency" : ""})`,
      fs.readFileSync(path.join(migrationsDir, m), "utf8"));
  }
  if (pass === 1) step("after_migrations.sql", read("after_migrations.sql"));
}
step("helpers.sql", read("helpers.sql"));
step("fixtures.sql", read("fixtures.sql"));
console.log(`applied ${migrations.length} migrations twice: ${migrations.join(", ")}\n`);

// --- cases -------------------------------------------------------------

const cases = [];
for (const chunk of read("cases.sql").split(/^-- case: /m).slice(1)) {
  const nl = chunk.indexOf("\n");
  cases.push({ name: chunk.slice(0, nl).trim(), sql: chunk.slice(nl + 1) });
}

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok && detail) console.log(detail.trim().split("\n").map((l) => `        ${l}`).join("\n"));
}

for (const c of cases) {
  const res = psql(`begin;\n${c.sql}\nrollback;\n`);
  record(c.name, res.status === 0, res.stderr.replace(/^psql:<stdin>:\d+: /gm, ""));
}

// --- concurrency: the place cap holds against simultaneous claims ---------------

async function concurrentClaims() {
  const name = "T2.5 claim: simultaneous claims cannot exceed the cap (row lock)";
  const fx = psql(`
    insert into public.event_approver_links (event_id, token, place_limit)
      values (t.id('E2'), 'tok-race', 1);`);
  if (fx.status !== 0) return record(name, false, fx.stderr);
  const claim = (who, hold) => `
    begin;
    select set_config('request.jwt.claims',
      json_build_object('sub', t.id('${who}'), 'role', 'authenticated', 'is_anonymous', true)::text, true);
    set local role authenticated;
    select event_slug from public.claim_approver_place('tok-race');
    ${hold ? "select pg_sleep(1.5);" : ""}
    commit;`;
  const run = (sql) =>
    new Promise((resolve) => {
      const p = spawn("psql", psqlArgs(), { env: { ...process.env, PGOPTIONS: "-c client_min_messages=warning" } });
      let err = "";
      p.stderr.on("data", (d) => (err += d));
      p.on("close", (code) => resolve({ code, err }));
      p.stdin.end(sql);
    });
  const first = run(claim("B", true));
  await new Promise((res) => setTimeout(res, 500));
  const second = run(claim("C", false));
  const [a, b] = await Promise.all([first, second]);
  const n = psql(`select count(*) from public.event_approvers where event_id = t.id('E2');`).stdout.trim();
  const ok = a.code === 0 && b.code !== 0 && /places are full/.test(b.err) && n === "1";
  record(name, ok,
    `first exit ${a.code}, second exit ${b.code} (${b.err.trim()}), memberships: ${n} (expected 1)`);
  psql(`delete from public.event_approver_links where token = 'tok-race';`);
}

// --- T3P.1: the originals migration fails if the bucket is public -------------

function publicBucketRefused() {
  const name = "T3P.1 the originals migration refuses to apply while the bucket is public";
  const file = migrations.find((m) => m.includes("originals_capture"));
  if (!file) return record(name, false, "no originals_capture migration found");
  const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  // Re-applying must never reset a budget an operator has opened.
  psql(`update public.originals_budget set bytes = 123456;`);
  const reapply = psql(sql);
  const kept = psql(`select bytes from public.originals_budget;`).stdout.trim();
  psql(`update public.originals_budget set bytes = 0;`);
  record("T3P.2 re-applying the migration keeps an opened budget", reapply.status === 0 && kept === "123456",
    `exit ${reapply.status}, budget after re-apply: ${kept} (expected 123456) ${reapply.stderr}`);
  const flip = psql(`update storage.buckets set public = true where id = 'originals';`);
  if (flip.status !== 0) return record(name, false, flip.stderr);
  const refused = psql(sql);
  const stillPublic = psql(`select public from storage.buckets where id = 'originals';`).stdout.trim();
  psql(`update storage.buckets set public = false where id = 'originals';`);
  const reapplied = psql(sql);
  const ok = refused.status !== 0 && /originals.*public/i.test(refused.stderr)
    && stillPublic === "t" && reapplied.status === 0;
  record(name, ok,
    `public-bucket apply exit ${refused.status} (${refused.stderr.trim()}); bucket flag after: ${stillPublic} ` +
    `(the migration must not quietly flip it); clean re-apply exit ${reapplied.status} ${reapplied.stderr}`);
}

// --- T3P.16: every run resets the originals bucket's limit and MIME list, never `public` ---

function bucketSettingsReset() {
  const name = "T3P.16 re-applying the file resets the originals bucket's limit and MIME list, and never its public flag";
  const file = migrations.find((m) => m.includes("originals_capture"));
  if (!file) return record(name, false, "no originals_capture migration found");
  const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  const read = () => psql(
    `select file_size_limit || '|' || array_to_string(allowed_mime_types, ',') || '|' || public::text
       from storage.buckets where id = 'originals';`).stdout.trim();
  const expected = "26214400|image/jpeg,image/png,image/heic,image/heif,image/webp|false";
  const before = read();
  const drift = psql(`update storage.buckets set file_size_limit = 1, allowed_mime_types = '{image/gif}'
    where id = 'originals';`);
  if (drift.status !== 0) return record(name, false, drift.stderr);
  const drifted = read();
  const reapply = psql(sql);
  const after = read();
  const ok = before === expected && drifted === "1|image/gif|false" && reapply.status === 0 && after === expected;
  record(name, ok,
    `before: ${before}; drifted: ${drifted}; re-apply exit ${reapply.status} ${reapply.stderr}; ` +
    `after: ${after} (expected ${expected})`);
}

// --- T2.13: the approver tables' explicit grants are the migration's own ----------

function approverGrantsPinned() {
  const name = "T2.13 re-applying the approvers migration restores its explicit grants on a table with no default privileges";
  const file = migrations.find((m) => m.includes("multiple_approvers"));
  if (!file) return record(name, false, "no multiple_approvers migration found");
  const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  // Supabase's default table privileges stand in for the grants the file forgot
  // (stubs.sql reproduces them), so take them away from these two tables and let
  // the file alone put back what it states.
  const strip = psql(`revoke all on public.event_approver_links, public.event_approvers from anon, authenticated;`);
  if (strip.status !== 0) return record(name, false, strip.stderr);
  const reapply = psql(sql);
  const privs = psql(`
    select string_agg(r || '.' || tbl || '.' || p || '=' || has_table_privilege(r, 'public.' || tbl, p)::text, ' ' order by r, tbl, p)
    from unnest(array['anon', 'authenticated']) r,
         unnest(array['event_approver_links', 'event_approvers']) tbl,
         unnest(array['select', 'insert', 'update', 'delete']) p;`).stdout.trim();
  const granted = new Set([
    "anon.event_approver_links.select", "anon.event_approvers.select",
    "authenticated.event_approver_links.select", "authenticated.event_approvers.select",
    "authenticated.event_approver_links.update", "authenticated.event_approver_links.delete",
  ]);
  const expected = [];
  for (const r of ["anon", "authenticated"])
    for (const tbl of ["event_approver_links", "event_approvers"])
      for (const p of ["delete", "insert", "select", "update"])
        expected.push(`${r}.${tbl}.${p}=${granted.has(`${r}.${tbl}.${p}`)}`);
  const want = expected.join(" ");
  record(name, reapply.status === 0 && privs === want,
    `re-apply exit ${reapply.status} ${reapply.stderr}\nafter: ${privs}\nwanted: ${want}`);
}

try {
  await concurrentClaims();
} catch (e) {
  record("concurrency harness", false, String(e));
}

approverGrantsPinned();
publicBucketRefused();
bucketSettingsReset();

stop();
const failed = results.filter((x) => !x.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
if (failed.length) {
  console.log("Failed:\n" + failed.map((f) => `  - ${f.name}`).join("\n"));
  process.exit(1);
}
