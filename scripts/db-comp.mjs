/**
 * Give a tester their reflection without charging them.
 *
 *   heroku run "npm run db:comp -- --email sam@example.com" -a lovevalues
 *
 * WHY THIS EXISTS. The stranger test asks someone to spend an hour of their
 * life writing honestly about their parents' marriage and their own worst
 * habits, as a favour. Charging them $29.99 at the end of it is not a test,
 * it is an insult — and it would also measure the wrong thing: whether a
 * friend will pay to help you, not whether the method is true.
 *
 * Switching Stripe off for the duration would work too, and would break
 * billing for everyone else. This grants one credit to one person.
 *
 * MARKED 'unconfigured', NEVER 'paid'. A comped credit must never be
 * reconcilable as revenue — see db/006. If these ever need counting, the
 * reason column is what tells them apart.
 *
 * Dry run by default, like db:prune, and for the same reason: the habit of
 * looking before writing to production is worth more than the keystrokes.
 */

import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const args = process.argv.slice(2);
const read = (flag) => {
  const i = args.findIndex((a) => a === flag || a.startsWith(`${flag}=`));
  if (i === -1) return null;
  const a = args[i];
  return a.includes('=') ? a.split('=').slice(1).join('=') : (args[i + 1] ?? null);
};

const email = read('--email');
const confirm = args.includes('--grant');

const isLocal = /localhost|127\.0\.0\.1|@\/|host=\/|\/tmp/.test(url);
const client = new pg.Client({
  connectionString: url,
  ssl: isLocal ? undefined : { rejectUnauthorized: false },
});
await client.connect();

const mask = (e) => {
  const [n, d] = String(e).split('@');
  return d ? `${n.slice(0, 2)}…@${d}` : '(malformed)';
};

if (!email) {
  console.log(`
Usage:
  npm run db:comp -- --email someone@example.com          (shows, grants nothing)
  npm run db:comp -- --email someone@example.com --grant  (grants one credit)
`);
  await client.end();
  process.exit(0);
}

const { rows } = await client.query(
  `SELECT u.id,
          (SELECT COUNT(*)::int FROM report_credits c
            WHERE c.user_id = u.id AND c.consumed_at IS NULL) AS unspent
     FROM users u WHERE LOWER(u.email) = LOWER($1)`,
  [email.trim()],
);

const user = rows[0];
if (!user) {
  console.log(`
No account for ${mask(email)}.

They need to sign up first — the credit attaches to an account, and there is
nothing yet to attach it to. Ask them to create the account, then run this.
`);
  await client.end();
  process.exit(1);
}

console.log(`\n  account #${user.id}  ${mask(email)}  unspent credits: ${user.unspent}`);

if (!confirm) {
  console.log(`
Nothing granted — this was a dry run. To grant one reflection, free:

  npm run db:comp -- --email ${email} --grant
`);
  await client.end();
  process.exit(0);
}

/* A deterministic key per tester so running this twice does not quietly
   stack credits. The UNIQUE constraint on stripe_session_id does the work;
   the 'comp:' prefix keeps it unmistakably not a Stripe id. */
const key = `comp:${user.id}`;
const res = await client.query(
  `INSERT INTO report_credits (user_id, kind, reason, stripe_session_id)
   VALUES ($1, 'first', 'unconfigured', $2)
   ON CONFLICT (stripe_session_id) DO NOTHING`,
  [user.id, key],
);

if (res.rowCount) {
  console.log(`\n  Granted one free reflection to ${mask(email)}.\n`);
} else {
  console.log(`
  Already comped — this account has had a free reflection granted before.
  If they genuinely need a second, grant it by hand or clear the old row.
`);
}

await client.end();
