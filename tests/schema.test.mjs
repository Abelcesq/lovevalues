/**
 * The privacy wall, checked against a live database.
 *
 * Hard rule 8 and open decision 5 both require that the server be *incapable*
 * of storing a person's answers, not merely uninterested in doing so. These
 * tests are what turns that from a sentence in CLAUDE.md into something a
 * build can fail on.
 *
 * Three checks, in increasing order of how much they prove:
 *
 *   1. No unbounded column exists anywhere. No `text`, no `json`/`jsonb`, no
 *      array. Every character column is varchar(n).
 *   2. Every column is on an allowlist. Adding an `answers` table or a `notes`
 *      column fails the build, so widening the wall has to be a deliberate
 *      edit to this file that a human reviews.
 *   3. A real insert of realistic answer-length prose into the roomiest column
 *      in the database is REJECTED by Postgres. Not a claim about the schema —
 *      the actual round trip.
 *
 * SKIPS ENTIRELY WITHOUT DATABASE_URL, so `npm test` still runs on a machine
 * with no Postgres. That is a deliberate trade and it has a cost worth stating
 * plainly: a green test run does NOT prove the wall holds — it proves it holds
 * *if this file ran*. Read the output. Before deploying a schema change, run
 * it against the real database:
 *
 *   heroku pg:credentials:url -a lovevalues     # then export DATABASE_URL=...
 *   npm test
 */

import assert from 'node:assert/strict';
import test from 'node:test';

const url = process.env.DATABASE_URL;

if (!url) {
  test('schema guards SKIPPED — no DATABASE_URL set', { skip: true }, () => {});
} else {
  const pg = (await import('pg')).default;
  const isLocal = /localhost|127\.0\.0\.1|@\/|host=\/|\/tmp/.test(url);
  const client = new pg.Client({
    connectionString: url,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
  });
  await client.connect();

  /* Every column this database is permitted to have. Deliberately exhaustive:
     the point is that an addition fails until someone edits this list. */
  const ALLOWED = new Set([
    'users.id',
    'users.name',
    'users.email',
    'users.emailVerified',
    'users.image',
    'users.password_hash',
    'users.created_at',
    'accounts.id',
    'accounts.userId',
    'accounts.type',
    'accounts.provider',
    'accounts.providerAccountId',
    'accounts.refresh_token',
    'accounts.access_token',
    'accounts.id_token',
    'accounts.expires_at',
    'accounts.token_type',
    'accounts.scope',
    'accounts.session_state',
    'sessions.id',
    'sessions.userId',
    'sessions.sessionToken',
    'sessions.expires',
    'verification_token.identifier',
    'verification_token.token',
    'verification_token.expires',
    'subscriptions.id',
    'subscriptions.userId',
    'subscriptions.plan',
    'subscriptions.status',
    'subscriptions.trial_ends_at',
    'subscriptions.current_period_end',
    'subscriptions.stripe_customer_id',
    'subscriptions.stripe_subscription_id',
    /* db/004 — Stripe's "paid until a date, then it stops" state, which is
       not the same as canceled. lib/plan.ts promises that time already paid
       for is honoured; this is what keeps that true. */
    'subscriptions.cancel_at_period_end',
    'subscriptions.created_at',
    'subscriptions.updated_at',
    /* THE MEMBER PROFILE, added 2026-11-13 with db/002.
       This is the first data about a person this database has ever held
       beyond identity and billing, and it is here because matching members on
       their values cannot work against data that lives in one browser.
       Every entry is a fact someone would tell a stranger across a table.
       There is deliberately no bio, no notes, and nothing from the four
       modules — if a future diff adds one, this list is where it has to be
       argued for. */
    'member_profiles.user_id',
    'member_profiles.display_name',
    /* db/003. The one free-text column, varchar(400) — small enough that a
       person's written answers cannot fit. A SECOND free-text column is how a
       bounded schema stops being one; argue for it in the migration. */
    'member_profiles.about_me',
    /* db/008 — where the profile photo lives. The URL, never the bytes: an
       image is the largest thing a member could put in this database, and
       the privacy wall check fails on any column that could hold one. */
    'member_profiles.avatar_url',
    'member_profiles.gender',
    'member_profiles.seeking',
    'member_profiles.city',
    'member_profiles.country',
    'member_profiles.date_of_birth',
    'member_profiles.religion',
    'member_profiles.relationship_type',
    'member_profiles.wants_children',
    'member_profiles.visible_in_matching',
    'member_profiles.created_at',
    'member_profiles.updated_at',
    /* db/005 — the way back in. A HASH of the reset token, never the token:
       the table must be worthless to anyone who reads it. */
    'password_resets.token_hash',
    'password_resets.user_id',
    'password_resets.expires_at',
    'password_resets.used_at',
    'password_resets.created_at',
    /* db/006 — the right to generate one reflection, moved off the browser
       and onto the server where the payment is actually confirmed. */
    'report_credits.id',
    'report_credits.user_id',
    'report_credits.kind',
    'report_credits.reason',
    'report_credits.stripe_session_id',
    'report_credits.granted_at',
    'report_credits.consumed_at',
    /* db/007 — the safety layer, built before anyone can see anyone. */
    'connections.id','connections.requester_id','connections.addressee_id',
    'connections.status','connections.created_at','connections.responded_at',
    'blocks.blocker_id','blocks.blocked_id','blocks.created_at',
    'reports.id','reports.reporter_id','reports.reported_id','reports.reason',
    'reports.detail','reports.status','reports.created_at','reports.resolved_at',
    'member_activities.user_id',
    'member_activities.activity',
    'schema_migrations.filename',
    'schema_migrations.applied_at',
  ]);

  /* Restricted to OUR tables. Heroku installs pg_stat_statements into `public`
     on every Postgres plan, and scanning it made this suite fail on production
     for a column that is not ours and holds no user data. See
     scripts/our-tables.mjs. */
  const { OUR_TABLES_CTE } = await import('../scripts/our-tables.mjs');
  const { rows: columns } = await client.query(`
    ${OUR_TABLES_CTE}
    SELECT c.table_name, c.column_name, c.data_type, c.character_maximum_length
    FROM information_schema.columns c
    JOIN ours o ON o.table_name = c.table_name
    WHERE c.table_schema = 'public'
    ORDER BY c.table_name, c.ordinal_position
  `);

  test('the database has columns to inspect', () => {
    assert.ok(columns.length > 0, 'no tables found — has the migration been run?');
  });

  test('no unbounded column exists anywhere', () => {
    /* `text`, `json` and `jsonb` have no length ceiling; an array column would
       let prose in through the side door. None of them belong in a database
       that must not be able to hold an answer. */
    const FORBIDDEN_TYPES = new Set(['text', 'json', 'jsonb', 'ARRAY', 'xml', 'bytea']);
    const offenders = columns
      .filter((c) => FORBIDDEN_TYPES.has(c.data_type))
      .map((c) => `${c.table_name}.${c.column_name} (${c.data_type})`);

    assert.deepEqual(
      offenders,
      [],
      `unbounded column(s) found — a person's answers would fit in these:\n  ${offenders.join('\n  ')}`,
    );
  });

  test('every character column has an explicit length ceiling', () => {
    const unbounded = columns
      .filter((c) => c.data_type.includes('character') && c.character_maximum_length === null)
      .map((c) => `${c.table_name}.${c.column_name}`);

    assert.deepEqual(unbounded, [], `character column(s) with no length limit: ${unbounded}`);
  });

  test('no column outside the allowlist exists', () => {
    const unexpected = columns
      .map((c) => `${c.table_name}.${c.column_name}`)
      .filter((key) => !ALLOWED.has(key));

    assert.deepEqual(
      unexpected,
      [],
      'Column(s) not on the allowlist:\n  ' +
        unexpected.join('\n  ') +
        '\n\nIf this is a deliberate schema change, add it to ALLOWED in this file — ' +
        'and while you are there, confirm it cannot hold a user’s answers.',
    );
  });

  test('Postgres actually REJECTS answer-length prose', async () => {
    /* The proof, not the claim. Roughly what one honest Roots answer looks
       like — well short of a full four-module transcript, and already far too
       big for anything in this database. */
    const answer =
      'They did not argue in front of us, which I used to think was a kindness. ' .repeat(40);
    assert.ok(answer.length > 2500, 'test fixture is too short to be meaningful');

    /* `image` at varchar(2048) is the roomiest non-token column in the schema.
       If prose will not fit here, it will not fit anywhere a careless writer
       would reach for first. */
    await assert.rejects(
      () => client.query('INSERT INTO users (email, image) VALUES ($1, $2)', ['wall@test.local', answer]),
      /value too long/i,
      'the database accepted answer-length prose — the privacy wall is not holding',
    );
  });

  test('a normal user record still inserts fine', async () => {
    /* The wall must stop prose without stopping the product. */
    await client.query('DELETE FROM users WHERE email = $1', ['ok@test.local']);
    await client.query('INSERT INTO users (name, email) VALUES ($1, $2)', [
      'Alex Rivera',
      'ok@test.local',
    ]);
    const { rows } = await client.query('SELECT name FROM users WHERE email = $1', [
      'ok@test.local',
    ]);
    assert.equal(rows[0].name, 'Alex Rivera');
    await client.query('DELETE FROM users WHERE email = $1', ['ok@test.local']);
  });

  test.after(async () => {
    await client.end();
  });
}
