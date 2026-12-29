/**
 * Stage 5 database validation harness.
 *
 * Applies the Stage 2 + Stage 4 + Stage 5 migrations against a scratch
 * PostgreSQL (embedded, user-space) with a mocked Supabase environment:
 *   - auth schema (users table, uid(), jwt() reading request.jwt.claims)
 *   - storage schema (buckets + objects with RLS enabled)
 *   - anon / authenticated / supabase_auth_admin roles
 * then runs a behavioral suite simulating student / admin / outsider
 * sessions via SET LOCAL ROLE + request.jwt.claims.
 *
 * Requirements: an embedded postgres (see docs/STAGE-5-TESTING.md):
 *   npm i --prefix /tmp/pgtest embedded-postgres pg
 *   /tmp/pgtest/node_modules/@embedded-postgres/linux-x64/native/bin/initdb \
 *     -D /tmp/pgtest/data -U postgres --auth=trust
 *   .../pg_ctl -D /tmp/pgtest/data -l /tmp/pgtest/pg.log -o "-p 5433" start
 *   node scripts/stage5-db-validate.mjs
 */
import pg from "pg";
import { readFileSync } from "node:fs";

const PG = { host: "127.0.0.1", port: 5433, user: "postgres", database: "postgres" };
const MIG_DIR =
  process.env.STAGE5_MIG_DIR ?? "/home/z/my-project/supabase/migrations";
const MIGRATIONS = [
  "20261228120000_private_auth_security.sql",
  "20261229120000_stage4_question_bank.sql",
  "20261230120000_stage5_listening_module.sql",
];

const S1 = "11111111-1111-1111-1111-111111111111"; // student@example.com
const S2 = "22222222-2222-2222-2222-222222222222"; // student2@example.com
const A1 = "33333333-3333-3333-3333-333333333333"; // admin@example.com (owner)

const Q_MCQ = "aaaaaaaa-0000-0000-0000-000000000001";
const Q_COMPL = "aaaaaaaa-0000-0000-0000-000000000002";
const Q_MATCH = "aaaaaaaa-0000-0000-0000-000000000003";
const Q_MCQM = "aaaaaaaa-0000-0000-0000-000000000004";

let passed = 0, failed = 0;
function report(name, ok, detail = "") {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const admin = new pg.Client(PG);

/** Run fn as a simulated Supabase session inside a fresh transaction. */
async function withUser(runner, session, fn, commit = false) {
  await runner.query("BEGIN");
  if (session.role) await runner.query(`SET LOCAL ROLE ${session.role}`);
  const claims = JSON.stringify({ sub: session.sub, email: session.email, aud: "authenticated" });
  await runner.query("SELECT set_config('request.jwt.claims', $1, true)", [claims]);
  let result;
  try {
    result = await fn(runner);
  } finally {
    await runner.query(commit ? "COMMIT" : "ROLLBACK").catch(() => {});
  }
  return result;
}

async function expectError(session, sql, params = []) {
  try {
    await withUser(admin, session, (c) => c.query(sql, params));
    return { threw: false, message: "" };
  } catch (e) {
    return { threw: true, message: e.message ?? "" };
  }
}

const STUDENT = { role: "student1", email: "student@example.com", sub: S1 };
const STUDENT2 = { role: "student2", email: "student2@example.com", sub: S2 };
const ADMIN = { role: "admin1", email: "admin@example.com", sub: A1 };
const OUTSIDER = { role: "outsider1", email: "outsider@example.com", sub: null };

async function main() {
  await admin.connect();

  // ------------------------------------------------------------------
  // 0. Clean environment + Supabase mocks
  // ------------------------------------------------------------------
  await admin.query(`
    DROP SCHEMA IF EXISTS public CASCADE;
    DROP SCHEMA IF EXISTS private CASCADE;
    DROP SCHEMA IF EXISTS storage CASCADE;
    DROP SCHEMA IF EXISTS auth CASCADE;
    DROP ROLE IF EXISTS supabase_auth_admin;
    DROP ROLE IF EXISTS authenticated;
    DROP ROLE IF EXISTS anon;
    DROP USER IF EXISTS student1;
    DROP USER IF EXISTS student2;
    DROP USER IF EXISTS admin1;
    DROP USER IF EXISTS outsider1;
  `).catch(() => {});

  await admin.query(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE supabase_auth_admin NOLOGIN;
    CREATE USER student1 LOGIN PASSWORD 'x';
    CREATE USER student2 LOGIN PASSWORD 'x';
    CREATE USER admin1 LOGIN PASSWORD 'x';
    CREATE USER outsider1 LOGIN PASSWORD 'x';
    GRANT authenticated TO student1;
    GRANT authenticated TO student2;
    GRANT authenticated TO admin1;
    GRANT authenticated TO outsider1;

    CREATE SCHEMA public;
    GRANT USAGE ON SCHEMA public TO public, anon, authenticated;

    CREATE SCHEMA auth;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text,
      raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
      created_at timestamptz DEFAULT now()
    );
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
    $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
    $$;

    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY,
      name text,
      public boolean DEFAULT false,
      file_size_limit bigint,
      allowed_mime_types text[],
      created_at timestamptz DEFAULT now()
    );
    CREATE TABLE storage.objects (
      id uuid DEFAULT gen_random_uuid(),
      bucket_id text,
      name text,
      owner uuid,
      metadata jsonb,
      created_at timestamptz DEFAULT now()
    );
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    GRANT USAGE ON SCHEMA storage TO anon, authenticated;
    GRANT SELECT ON auth.users TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;
    GRANT SELECT, INSERT, UPDATE ON storage.buckets TO anon, authenticated;
  `);

  // ------------------------------------------------------------------
  // 1. Apply migrations in order
  // ------------------------------------------------------------------
  let migrationOk = true;
  for (const file of MIGRATIONS) {
    try {
      await admin.query(readFileSync(`${MIG_DIR}/${file}`, "utf8"));
      report(`migration applies: ${file}`, true);
    } catch (e) {
      migrationOk = false;
      report(`migration applies: ${file}`, false, e.message);
    }
  }
  if (!migrationOk) {
    console.log("\nMIGRATION FAILED — stopping.");
    await admin.end();
    process.exit(1);
  }

  // ------------------------------------------------------------------
  // 2. Fixtures (committed)
  // ------------------------------------------------------------------
  // Members: auth.users + allowlist are system tables — populated as the
  // superuser (mirrors the Supabase dashboard / service-role path).
  await admin.query(
    `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
      ($1::uuid, 'student@example.com', '{"full_name":"Stu One"}'),
      ($2::uuid, 'student2@example.com', '{}'),
      ($3::uuid, 'admin@example.com', '{}')`,
    [S1, S2, A1],
  );
  await admin.query(
    `INSERT INTO public.allowed_users (email, role, status) VALUES
      ('student@example.com', 'student', 'active'),
      ('student2@example.com', 'student', 'active'),
      ('admin@example.com', 'owner', 'active')`,
  );
  report("fixtures: members + allowlist", true);

  // Question-bank fixtures are seeded as the superuser (mirrors the SQL-editor
  // bulk-seed path; explicit ids + published status need those privileges —
  // the CMS path inserts without id/status, which is tested separately).
  await admin.query("SELECT set_config('request.jwt.claims', $1, false)",
    [JSON.stringify({ sub: A1, email: "admin@example.com" })]);
  await admin.query(
    `INSERT INTO public.qb_questions (id, title, test_type, module, question_type, content, status)
     VALUES
      ('${Q_MCQ}', 'MCQ single', 'academic', 'listening', 'mcq',
       '{"prompt":"Where will they meet?","options":["At the office","At the station","At the cafe","At the hotel"]}', 'draft'),
      ('${Q_COMPL}', 'Form completion', 'academic', 'listening', 'form_completion',
       '{"items":[{"id":"b1","prompt":"Name:"},{"id":"b2","prompt":"Date:"},{"id":"b3","prompt":"Time:"}]}', 'draft'),
      ('${Q_MATCH}', 'Matching speakers', 'academic', 'listening', 'matching',
       '{"items":[{"id":"i1","text":"Books"},{"id":"i2","text":"Photos"},{"id":"i3","text":"Maps"}],"options":[{"id":"o1","text":"Ann"},{"id":"o2","text":"Ben"},{"id":"o3","text":"Cara"}]}', 'draft'),
      ('${Q_MCQM}', 'MCQ multiple', 'academic', 'listening', 'mcq',
       '{"prompt":"Select all items allowed.","options":["Water","Knives","Books","Phones"],"multiple":true}', 'draft')`,
  );
  await admin.query(
    `INSERT INTO public.qb_answers (question_id, answer) VALUES
      ('${Q_MCQ}', '{"selected_index":1}'),
      ('${Q_COMPL}', '{"blanks":{"b1":{"accepted":["Smith"]},"b2":{"accepted":["May 5","5 May"]},"b3":{"accepted":["7:30 pm","19:30"]}}}'),
      ('${Q_MATCH}', '{"mapping":{"i1":"o2","i2":"o1","i3":"o3"}}'),
      ('${Q_MCQM}', '{"selected_indices":[0,2]}')`,
  );
  await admin.query(
    `UPDATE public.qb_questions SET status = 'published'
     WHERE id IN ('${Q_MCQ}', '${Q_COMPL}', '${Q_MATCH}', '${Q_MCQM}')`,
  );
  report("fixtures: questions + answer keys", true);

  const testId = await withUser(admin, ADMIN, async (c) => {
    const t = await c.query(
      `INSERT INTO public.listening_tests (title, description, test_type, default_duration_seconds, config)
       VALUES ('Practice Test One', 'Stage 5 validation test', 'academic', 1800, '{}')
       RETURNING id`,
    );
    const tid = t.rows[0].id;
    await c.query(
      `INSERT INTO public.listening_test_parts (test_id, part_number, title, instructions)
       VALUES ($1::uuid, 1, 'Part One', 'Questions 1-7'), ($1::uuid, 2, 'Part Two', 'Question 8')`,
      [tid],
    );
    const assetId = (
      await c.query(
        `INSERT INTO public.listening_audio_assets
           (storage_path, file_name, mime_type, byte_size, duration_seconds, title)
         VALUES ('tests/t1/part1.mp3', 'part1.mp3', 'audio/mpeg', 1048576, 300.5, 'Part One audio')
         RETURNING id`,
      )
    ).rows[0].id;
    await c.query(
      `INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('listening-audio', 'tests/t1/part1.mp3', $1::uuid)`,
      [A1],
    );
    await c.query(
      `UPDATE public.listening_test_parts SET audio_asset_id = $2::uuid
       WHERE test_id = $1::uuid`,
      [tid, assetId],
    );
    await c.query(
      `INSERT INTO public.listening_part_questions (part_id, question_id, question_number)
       SELECT p.id, q.question_id, q.number
       FROM public.listening_test_parts p
       JOIN (VALUES
         (1, '${Q_MCQ}'::uuid, 1),
         (1, '${Q_COMPL}'::uuid, 2),
         (1, '${Q_MATCH}'::uuid, 5),
         (2, '${Q_MCQM}'::uuid, 8)
       ) AS q(part, question_id, number) ON p.test_id = $1::uuid AND p.part_number = q.part`,
      [tid],
    );
    const pub = await c.query(`SELECT public.listening_set_test_status($1::uuid, 'published') AS r`, [tid]);
    if (pub.rows[0].r.ok !== true) throw new Error("publish failed: " + JSON.stringify(pub.rows[0].r));
    return tid;
  }, true);
  report("fixtures: T1 published via validation-gated RPC", true);

  let t2id = null;
  await withUser(admin, ADMIN, async (c) => {
    // Bulk bank seed (explicit ids + published status) as superuser:
    await c.query(`SET LOCAL ROLE postgres`);
    await c.query(
      `INSERT INTO public.qb_questions (id, title, test_type, module, question_type, content)
       SELECT ('aaaaaaaa-1000-0000-0000-' || lpad(g::text, 12, '0'))::uuid,
              'Band MCQ ' || g, 'academic', 'listening', 'mcq',
              jsonb_build_object('prompt', 'Q' || g, 'options', jsonb_build_array('A','B','C','D'))
       FROM generate_series(1, 40) g`,
    );
    await c.query(
      `INSERT INTO public.qb_answers (question_id, answer)
       SELECT ('aaaaaaaa-1000-0000-0000-' || lpad(g::text, 12, '0'))::uuid,
              jsonb_build_object('selected_index', (g % 4))
       FROM generate_series(1, 40) g`,
    );
    await c.query(
      `UPDATE public.qb_questions SET status = 'published'
       WHERE id::text LIKE 'aaaaaaaa-1000-0000-0000-%'`,
    );
    await c.query(`SET LOCAL ROLE admin1`);
    await c.query("SELECT set_config('request.jwt.claims', $1, true)",
      [JSON.stringify({ sub: A1, email: "admin@example.com" })]);
    const t = await c.query(
      `INSERT INTO public.listening_tests (title, test_type, default_duration_seconds, config)
       VALUES ('Band Table Test', 'academic', 1800, '{}') RETURNING id`,
    );
    const tid = t.rows[0].id;
    await c.query(
      `INSERT INTO public.listening_test_parts (test_id, part_number, title)
       SELECT $1::uuid, g, 'Part ' || g FROM generate_series(1, 4) g`,
      [tid],
    );
    const t2Asset = (
      await c.query(
        `INSERT INTO public.listening_audio_assets
           (storage_path, file_name, mime_type, byte_size, duration_seconds, title)
         VALUES ('tests/t2/all.mp3', 'all.mp3', 'audio/mpeg', 2097152, 1200.0, 'Band test audio')
         RETURNING id`,
      )
    ).rows[0].id;
    await c.query(
      `INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('listening-audio', 'tests/t2/all.mp3', $1::uuid)`,
      [A1],
    );
    await c.query(
      `UPDATE public.listening_test_parts SET audio_asset_id = $2::uuid WHERE test_id = $1::uuid`,
      [tid, t2Asset],
    );
    await c.query(
      `INSERT INTO public.listening_part_questions (part_id, question_id, question_number)
       SELECT p.id,
              ('aaaaaaaa-1000-0000-0000-' || lpad(((p.part_number - 1) * 10 + qn.g)::text, 12, '0'))::uuid,
              (p.part_number - 1) * 10 + qn.g
       FROM public.listening_test_parts p
       CROSS JOIN generate_series(1, 10) qn(g)
       WHERE p.test_id = $1::uuid`,
      [tid],
    );
    const pub = await c.query(`SELECT public.listening_set_test_status($1::uuid, 'published') AS r`, [tid]);
    if (pub.rows[0].r.ok !== true) throw new Error("T2 publish failed: " + JSON.stringify(pub.rows[0].r));
    t2id = tid;
  }, true);
  await admin.query(
    `INSERT INTO public.listening_band_conversions (table_version, raw_min, raw_max, band) VALUES
      (1, 39, 40, 9.0), (1, 34, 38, 8.0), (1, 30, 33, 7.0), (1, 0, 29, 6.0)`,
  );
  report("fixtures: T2 (40 units) published + band table v1", true);

  await withUser(admin, ADMIN, async (c) => {
    await c.query(
      `INSERT INTO public.listening_tests (title, test_type) VALUES ('Draft Test', 'academic')`,
    );
  }, true);

  // ==================================================================
  // 3. Behavioral suite
  // ==================================================================

  // --- visibility ---
  {
    const r = await withUser(admin, STUDENT, (c) =>
      c.query(`SELECT title FROM public.listening_tests ORDER BY title`),
    );
    const titles = r.rows.map((x) => x.title);
    report("student sees published tests, not drafts",
      titles.includes("Practice Test One") && titles.includes("Band Table Test") && !titles.includes("Draft Test"),
      JSON.stringify(titles));
  }
  {
    const r = await withUser(admin, OUTSIDER, (c) =>
      c.query(`SELECT count(*)::int AS n FROM public.listening_tests`),
    );
    report("non-allowlisted user sees zero tests", r.rows[0].n === 0, `count=${r.rows[0].n}`);
  }
  {
    const r = await withUser(admin, STUDENT, (c) =>
      c.query(`SELECT count(*)::int AS n FROM public.qb_answers`),
    );
    report("student cannot read protected answer keys", r.rows[0].n === 0, `count=${r.rows[0].n}`);
  }
  {
    const r = await withUser(admin, ADMIN, (c) =>
      c.query(`SELECT count(*)::int AS n FROM public.qb_answers`),
    );
    report("owner/admin reads answer keys", r.rows[0].n === 44, `count=${r.rows[0].n}`);
  }

  // --- write authorization ---
  {
    const e = await expectError(STUDENT, `INSERT INTO public.listening_tests (title) VALUES ('Sneaky')`);
    report("student cannot create a test", e.threw && /row-level security|permission/i.test(e.message), e.message.slice(0, 80));
  }
  {
    const e = await expectError(STUDENT,
      `INSERT INTO public.listening_audio_assets (storage_path, file_name, mime_type, byte_size)
       VALUES ('x/y.mp3','y.mp3','audio/mpeg',100)`);
    report("student cannot create audio asset metadata", e.threw, e.message.slice(0, 80));
  }
  {
    const e = await expectError(STUDENT,
      `INSERT INTO storage.objects (bucket_id, name) VALUES ('listening-audio', 'hack.mp3')`);
    report("student cannot upload into the private audio bucket", e.threw, e.message.slice(0, 80));
  }
  {
    let threw = false;
    try {
      await withUser(admin, ADMIN, (c) =>
        c.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('listening-audio', 'tests/t1/part2.mp3')`),
      );
    } catch { threw = true; }
    report("owner/admin can upload into the private audio bucket", !threw);
  }
  {
    const dup = await expectError(ADMIN,
      `INSERT INTO public.qb_answers (question_id, answer) VALUES ('${Q_MCQM}', '{"selected_indices":[0,0]}')`);
    report("duplicate mcq multi-indices rejected by key validator", dup.threw, dup.message.slice(0, 60));
  }
  {
    let threw = false;
    try {
      await withUser(admin, ADMIN, (c) =>
        c.query(
          `WITH ins AS (
             INSERT INTO public.qb_questions (title, test_type, module, question_type, content)
             VALUES ('temp multi', 'academic', 'listening', 'mcq',
                     '{"prompt":"x","options":["A","B","C"]}')
             RETURNING id
           )
           INSERT INTO public.qb_answers (question_id, answer)
           SELECT id, '{"selected_indices":[0,2]}'::jsonb FROM ins`,
        ),
      );
    } catch { threw = true; }
    report("multi-correct mcq key {selected_indices} accepted via CMS grants", !threw);
    await admin.query(`DELETE FROM public.qb_questions WHERE title = 'temp multi'`);
  }

  // --- response shape trigger ---
  {
    const out = await withUser(admin, STUDENT, async (c) => {
      const r = await c.query(`SELECT public.listening_start_attempt($1::uuid, 'practice') AS r`, [testId]);
      const attemptId = r.rows[0].r.id;
      let bad = "";
      try {
        await c.query("SAVEPOINT badresp");
        await c.query(
          `INSERT INTO public.listening_attempt_answers (attempt_id, question_id, response)
           VALUES ($1::uuid, '${Q_MCQ}', '{"foo":"bar"}')`,
          [attemptId],
        );
      } catch (e) { bad = e.message; }
      try { await c.query("ROLLBACK TO SAVEPOINT badresp"); } catch { /* ignore */ }
      await c.query(
        `INSERT INTO public.listening_attempt_answers (attempt_id, question_id, response)
         VALUES ($1::uuid, '${Q_MCQ}', '{"selected_index":1}')`,
        [attemptId],
      );
      return { bad };
    });
    report("malformed response rejected by shape trigger", /violates|not valid|structure/i.test(out.bad), out.bad.slice(0, 60));
    report("well-formed response accepted", true);
  }

  // --- attempt lifecycle + scoring ---
  {
    const out = await withUser(admin, STUDENT, async (c) => {
      const start = await c.query(`SELECT public.listening_start_attempt($1::uuid, 'practice') AS r`, [testId]);
      const a = start.rows[0].r;
      const dur = await c.query(
        `SELECT EXTRACT(EPOCH FROM (expires_at - started_at))::int AS secs,
                grace_seconds, duration_seconds, config->>'grace_seconds' AS cfg_grace
         FROM public.listening_attempts WHERE id = $1::uuid`,
        [a.id],
      );
      const resumed = await c.query(
        `SELECT (public.listening_start_attempt($1::uuid, 'practice'))->>'resumed' AS resumed`, [testId]);

      await c.query(
        `INSERT INTO public.listening_attempt_answers (attempt_id, question_id, response) VALUES
          ($1::uuid, '${Q_MCQ}', '{"selected_index":1}'),
          ($1::uuid, '${Q_COMPL}', '{"blanks":{"b1":" smith ","b2":"5 May","b3":"7.30 pm"}}'),
          ($1::uuid, '${Q_MATCH}', '{"mapping":{"i1":"o2","i2":"o1","i3":"o3"}}'),
          ($1::uuid, '${Q_MCQM}', '{"selected_indices":[2,0]}')`,
        [a.id],
      );
      await c.query(`UPDATE public.listening_attempts SET current_part = 2, current_question = 8 WHERE id = $1::uuid`, [a.id]);
      let scoreDenied = false;
      try {
        await c.query("SAVEPOINT sp_score");
        await c.query(`UPDATE public.listening_attempts SET raw_score = 99 WHERE id = $1::uuid`, [a.id]);
      } catch { scoreDenied = true; }
      try { await c.query("ROLLBACK TO SAVEPOINT sp_score"); } catch { /* ignore */ }
      let statusDenied = false;
      try {
        await c.query("SAVEPOINT sp_status");
        await c.query(`UPDATE public.listening_attempts SET status = 'submitted' WHERE id = $1::uuid`, [a.id]);
      } catch { statusDenied = true; }
      try { await c.query("ROLLBACK TO SAVEPOINT sp_status"); } catch { /* ignore */ }

      const submit = await c.query(`SELECT public.listening_submit_attempt($1::uuid) AS r`, [a.id]);
      const dup = await c.query(`SELECT public.listening_submit_attempt($1::uuid) AS r`, [a.id]);
      const events = await c.query(
        `SELECT event_type FROM public.listening_attempt_events WHERE attempt_id = $1::uuid ORDER BY created_at`,
        [a.id],
      );
      return {
        dur: dur.rows[0], resumed: resumed.rows[0].resumed,
        scoreDenied, statusDenied,
        submit: submit.rows[0].r, dup: dup.rows[0].r,
        events: events.rows.map((x) => x.event_type),
      };
    });
    report("start_attempt: expiry math + grace snapshot",
      out.dur.secs === 1800 && out.dur.duration_seconds === 1800
        && out.dur.grace_seconds === 30
        && (out.dur.cfg_grace === null || Number(out.dur.cfg_grace) === 30),
      `secs=${out.dur.secs} grace=${out.dur.grace_seconds} cfg=${out.dur.cfg_grace}`);
    report("start_attempt: resume returns same attempt", out.resumed === "true" || out.resumed === true, String(out.resumed));
    report("student cannot write score columns (privilege denied)", out.scoreDenied);
    report("student cannot write lifecycle status (privilege denied)", out.statusDenied);
    report("scoring: normalization + per-unit marks", out.submit.raw_score === 8 && out.submit.total_marks === 8,
      JSON.stringify({ raw: out.submit.raw_score, total: out.submit.total_marks, band: out.submit.band_score }));
    const s = out.submit.summary ?? {};
    report("scoring: summary counts + part-wise", s.correct === 8 && s.incorrect === 0 && s.unanswered === 0
      && Array.isArray(s.by_part) && s.by_part.length === 2
      && s.by_part[0].total === 7 && s.by_part[1].total === 1,
      JSON.stringify({ correct: s.correct, incorrect: s.incorrect, unanswered: s.unanswered, by_part: s.by_part }));
    report("band unavailable for non-40-mark test", out.submit.band_score === null, String(out.submit.band_score));
    report("duplicate submit is idempotent", out.dup.duplicate === true && out.dup.raw_score === out.submit.raw_score);
    report("events: created + submitted logged", out.events.includes("created") && out.events.includes("submitted"), out.events.join(","));
  }

  // --- partial scoring ---
  {
    const out = await withUser(admin, STUDENT, async (c) => {
      const a = (await c.query(`SELECT public.listening_start_attempt($1::uuid, 'exam') AS r`, [testId])).rows[0].r.id;
      await c.query(
        `INSERT INTO public.listening_attempt_answers (attempt_id, question_id, response) VALUES
          ($1::uuid, '${Q_MCQ}', '{"selected_index":0}'),
          ($1::uuid, '${Q_COMPL}', '{"blanks":{"b1":"Smith"}}'),
          ($1::uuid, '${Q_MCQM}', '{"selected_indices":[0,1,2]}')`,
        [a],
      );
      const r = await c.query(`SELECT public.listening_submit_attempt($1::uuid) AS r`, [a]);
      return r.rows[0].r;
    });
    const s = out.summary ?? {};
    report("scoring: wrong/partial answers counted",
      out.raw_score === 1 && s.correct === 1 && s.incorrect === 2 && s.unanswered === 5,
      JSON.stringify({ raw: out.raw_score, correct: s.correct, incorrect: s.incorrect, unanswered: s.unanswered }));
  }

  // --- cross-student isolation ---
  {
    const attemptId = await withUser(admin, STUDENT, async (c) => {
      const a = (await c.query(`SELECT public.listening_start_attempt($1::uuid, 'practice') AS r`, [testId])).rows[0].r.id;
      await c.query(
        `INSERT INTO public.listening_attempt_answers (attempt_id, question_id, response)
         VALUES ($1::uuid, '${Q_MCQ}', '{"selected_index":1}')`, [a]);
      return a;
    });
    const seen = await withUser(admin, STUDENT2, (c) =>
      c.query(`SELECT count(*)::int AS n FROM public.listening_attempts WHERE id = $1::uuid`, [attemptId]),
    );
    report("student2 cannot read student1 attempt", seen.rows[0].n === 0, `count=${seen.rows[0].n}`);
    const mangled = await withUser(admin, STUDENT2, (c) =>
      c.query(
        `UPDATE public.listening_attempt_answers SET response = '{"selected_index":0}'
         WHERE attempt_id = $1::uuid RETURNING id`,
        [attemptId],
      ),
    );
    report("student2 cannot modify student1 answers (0 rows)", mangled.rowCount === 0, `rows=${mangled.rowCount}`);
    const revErr = await expectError(STUDENT2, `SELECT public.listening_attempt_review($1::uuid)`, [attemptId]);
    report("student2 cannot fetch student1 review", revErr.threw, revErr.message.slice(0, 60));
  }

  // --- expiry enforcement ---
  {
    const out = await withUser(admin, STUDENT, async (c) => {
      const a = (await c.query(`SELECT public.listening_start_attempt($1::uuid, 'exam') AS r`, [testId])).rows[0].r.id;
      await admin.query(`SET LOCAL ROLE postgres`);
      await c.query(`UPDATE public.listening_attempts SET started_at = now() - interval '40 minutes', expires_at = now() - interval '10 minutes' WHERE id = $1::uuid`, [a]);
      await admin.query(`SET LOCAL ROLE student1`);
      await c.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: S1, email: "student@example.com" })]);
      const submit = await c.query(`SELECT public.listening_submit_attempt($1::uuid) AS r`, [a]);
      const status = await c.query(`SELECT status FROM public.listening_attempts WHERE id = $1::uuid`, [a]);
      let lateWrite = false;
      try {
        await c.query("SAVEPOINT sp_late");
        await c.query(
          `INSERT INTO public.listening_attempt_answers (attempt_id, question_id, response)
           VALUES ($1::uuid, '${Q_MCQ}', '{"selected_index":1}')`, [a]);
      } catch { lateWrite = true; }
      try { await c.query("ROLLBACK TO SAVEPOINT sp_late"); } catch { /* ignore */ }
      return { submit: submit.rows[0].r, status: status.rows[0].status, lateWrite };
    });
    report("expired submit: marked expired, not scored",
      out.submit.status === "expired" && out.status === "expired", JSON.stringify(out.submit));
    report("expired attempt rejects answer writes (RLS)", out.lateWrite);
  }

  // --- review ---
  {
    const out = await withUser(admin, STUDENT, async (c) => {
      const a = (await c.query(`SELECT public.listening_start_attempt($1::uuid, 'practice') AS r`, [testId])).rows[0].r.id;
      const before = await c.query(`SELECT (public.listening_attempt_review($1::uuid))->>'review_available' AS rv`, [a]);
      await c.query(
        `INSERT INTO public.listening_attempt_answers (attempt_id, question_id, response)
         VALUES ($1::uuid, '${Q_MCQ}', '{"selected_index":1}')`, [a]);
      await c.query(`SELECT public.listening_submit_attempt($1::uuid)`, [a]);
      const after = await c.query(`SELECT public.listening_attempt_review($1::uuid) AS r`, [a]);
      return { before: before.rows[0].rv, after: after.rows[0].r };
    });
    const items = out.after.items ?? [];
    const q1 = items.find((x) => x.number === 1);
    report("review locked before submission", out.before === "false" || out.before === false);
    report("review after submission exposes answers + correctness",
      out.after.review_available === true && q1 && q1.correct_answer === "1" && q1.is_correct === true,
      JSON.stringify(q1 ?? {}));
  }

  // --- band conversion ---
  {
    const out = await withUser(admin, STUDENT, async (c) => {
      const a = (await c.query(`SELECT public.listening_start_attempt($1::uuid, 'exam') AS r`, [t2id])).rows[0].r.id;
      await c.query(
        `INSERT INTO public.listening_attempt_answers (attempt_id, question_id, response)
         SELECT $1::uuid, ('aaaaaaaa-1000-0000-0000-' || lpad(g::text, 12, '0'))::uuid,
                jsonb_build_object('selected_index', (g % 4))
         FROM generate_series(1, 40) g`,
        [a],
      );
      const r = await c.query(`SELECT public.listening_submit_attempt($1::uuid) AS r`, [a]);
      return r.rows[0].r;
    });
    report("band conversion: perfect 40/40 -> 9.0 with table version",
      out.raw_score === 40 && Number(out.band_score) === 9.0 && out.band_table_version === 1,
      JSON.stringify({ raw: out.raw_score, band: out.band_score, v: out.band_table_version }));
    const out2 = await withUser(admin, STUDENT, async (c) => {
      const a = (await c.query(`SELECT public.listening_start_attempt($1::uuid, 'exam') AS r`, [t2id])).rows[0].r.id;
      await c.query(
        `INSERT INTO public.listening_attempt_answers (attempt_id, question_id, response)
         SELECT $1::uuid, ('aaaaaaaa-1000-0000-0000-' || lpad(g::text, 12, '0'))::uuid,
                jsonb_build_object('selected_index', CASE WHEN g > 34 THEN (g + 1) % 4 ELSE (g % 4) END)
         FROM generate_series(1, 40) g`,
        [a],
      );
      const r = await c.query(`SELECT public.listening_submit_attempt($1::uuid) AS r`, [a]);
      return r.rows[0].r;
    });
    report("band conversion: 34/40 -> 8.0", out2.raw_score === 34 && Number(out2.band_score) === 8.0,
      JSON.stringify({ raw: out2.raw_score, band: out2.band_score }));
  }

  // --- publish gate ---
  {
    const out = await withUser(admin, ADMIN, async (c) => {
      const t = (await c.query(
        `INSERT INTO public.listening_tests (title) VALUES ('Gap Test') RETURNING id`)).rows[0].id;
      const p = (await c.query(
        `INSERT INTO public.listening_test_parts (test_id, part_number, title)
         VALUES ($1::uuid, 1, 'Part One') RETURNING id`, [t])).rows[0].id;
      await c.query(
        `INSERT INTO public.listening_part_questions (part_id, question_id, question_number) VALUES
          ($1::uuid, '${Q_COMPL}', 1),
          ($1::uuid, '${Q_MCQ}', 3)`, [p]);
      const v = await c.query(`SELECT public.listening_validate_test($1::uuid) AS r`, [t]);
      const codes = (v.rows[0].r.issues ?? []).filter((x) => x.severity === "error").map((x) => x.code);
      const pub = await c.query(`SELECT public.listening_set_test_status($1::uuid, 'published') AS r`, [t]);
      return { codes, pub: pub.rows[0].r };
    });
    report("validator detects numbering gap + missing audio",
      out.codes.includes("numbering_gap") && out.codes.includes("part_audio_missing"), out.codes.join(","));
    report("publish refused while validation errors exist", out.pub.ok === false);
  }
  {
    const codes = await withUser(admin, ADMIN, async (c) => {
      const t = (await c.query(
        `INSERT INTO public.listening_tests (title) VALUES ('NoKey Test') RETURNING id`)).rows[0].id;
      const p = (await c.query(
        `INSERT INTO public.listening_test_parts (test_id, part_number, title)
         VALUES ($1::uuid, 1, 'Part One') RETURNING id`, [t])).rows[0].id;
      await c.query(`SET LOCAL ROLE postgres`);
      await c.query(
        `INSERT INTO public.qb_questions (id, title, test_type, module, question_type, content, status)
         VALUES ('aaaaaaaa-0000-0000-0000-000000000098', 'draft q', 'academic', 'listening', 'mcq',
                 '{"prompt":"x","options":["A","B"]}', 'draft')`);
      await c.query(`SET LOCAL ROLE admin1`);
      await c.query("SELECT set_config('request.jwt.claims', $1, true)",
        [JSON.stringify({ sub: A1, email: "admin@example.com" })]);
      await c.query(
        `INSERT INTO public.listening_part_questions (part_id, question_id, question_number)
         VALUES ($1::uuid, 'aaaaaaaa-0000-0000-0000-000000000098', 1)`, [p]);
      const v = await c.query(`SELECT public.listening_validate_test($1::uuid) AS r`, [t]);
      const codes = (v.rows[0].r.issues ?? []).filter((x) => x.severity === "error").map((x) => x.code);
      await c.query(`DELETE FROM public.listening_tests WHERE id = $1::uuid`, [t]);
      await c.query(`DELETE FROM public.qb_questions WHERE id = 'aaaaaaaa-0000-0000-0000-000000000098'`);
      return codes;
    });
    report("validator catches draft question + missing key + missing audio",
      codes.includes("question_not_published") && codes.includes("answer_key_missing") && codes.includes("part_audio_missing"),
      codes.join(","));
  }
  {
    const e = await expectError(STUDENT,
      `SELECT public.listening_set_test_status('00000000-0000-0000-0000-000000000000', 'published')`);
    report("student cannot change test status via RPC", e.threw, e.message.slice(0, 60));
  }
  {
    const e = await expectError(OUTSIDER,
      `SELECT public.listening_start_attempt('00000000-0000-0000-0000-000000000000', 'exam')`);
    report("outsider cannot start an attempt", e.threw, e.message.slice(0, 60));
  }

  // --- one in-progress attempt per (student, test) ---
  {
    let uniqueHeld = false;
    try {
      await admin.query("BEGIN");
      await admin.query(`SELECT set_config('request.jwt.claims', $1, true)`,
        [JSON.stringify({ sub: S1, email: "student@example.com" })]);
      await admin.query(`SELECT public.listening_start_attempt($1::uuid, 'practice')`, [testId]);
      try {
        await admin.query(
          `INSERT INTO public.listening_attempts
             (test_id, student_id, mode, status, started_at, expires_at, duration_seconds)
           VALUES ($1::uuid, $2::uuid, 'practice', 'in_progress', now(), now() + interval '30 minutes', 1800)`,
          [testId, S1],
        );
      } catch (e2) {
        uniqueHeld = /listening_attempts_one_in_progress_idx|duplicate key/i.test(e2.message ?? "");
      }
    } finally {
      await admin.query("ROLLBACK").catch(() => {});
    }
    report("unique index: one in-progress attempt per (student, test)", uniqueHeld);
  }

  // ------------------------------------------------------------------
  await admin.end();
  console.log(`\n=== ${passed} passed, ${failed} failed, ${passed + failed} total ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("HARNESS ERROR:", e);
  process.exit(2);
});
