# Deploying Love Values to Heroku

Everything below is run by you, from PowerShell, in the repo folder. Paste any
error back and it can be diagnosed.

**Before you start, one thing worth being clear about:** deploying does not move
user answers onto a server. This app is local-first — each person's answers stay
in their own browser. What deploying gives you is a URL other people can reach,
real HTTPS (which the microphone requires), and your API key living on Heroku
rather than your laptop. Storing answers server-side is a separate, larger
decision — see `skills/legal-duty-of-care/SKILL.md`.

---

## 1. One-time setup

Install the Heroku CLI from <https://devcenter.heroku.com/articles/heroku-cli>,
then:

```powershell
heroku login
```

## 2. Create the app

**Already done — the live app is `lovevalues`**, serving
`lovevalues-172d325682b4.herokuapp.com` and `www.lovevalues.com`. This section
is kept for reference only.

⚠️ There is also a leftover app called **`lovevalues-app`** from a first
attempt. It is NOT the live app, it receives no deploys, and config set on it
does nothing — which cost real time on 2026-07-27 when `NEXT_PUBLIC_SITE_URL`
and the API key were both set on the wrong one, and again when it turned out to
be holding `www.lovevalues.com` and blocking the real app from claiming it.
Check `git remote -v` if ever in doubt: the `heroku` remote points at the live
app.

```powershell
cd "$env:USERPROFILE\OneDrive\Desktop\CODING PROJECTS\lovevalues"
git pull                                   # get the latest branch
heroku create lovevalues                   # already done — the live app is `lovevalues`
```

That adds a `heroku` git remote automatically. Confirm:

```powershell
git remote -v
```

## 3. Configure

```powershell
heroku config:set ANTHROPIC_API_KEY=sk-ant-... -a lovevalues
heroku config:set NEXT_PUBLIC_SITE_URL=https://www.lovevalues.com -a lovevalues
```

The Anthropic key is read server-side only, in `app/api/synthesize/route.ts`.
Never give it a `NEXT_PUBLIC_` prefix — that would ship it to the browser.

**Use a key created for this app**, not the one `mytaskapp` uses. If one leaks
you rotate one app instead of two, and per-key spend tells you what a synthesis
actually costs — which is the input to whether $29.99 is the right price.

## 4. Deploy — from GitHub, not from your laptop

**Changed 2026-08-02. There is no longer a deploy command to run.**

The `lovevalues` app is connected to `Abelcesq/lovevalues` on GitHub and deploys
`claude/new-app-voice-input-0q1w0a` automatically. Every push to that branch
builds and goes live on its own. The dashboard is at
<https://dashboard.heroku.com/apps/lovevalues/deploy/github>.

**Why this replaced `git push heroku`, so nobody re-introduces it:** the local
repo lived inside `OneDrive`, which holds file handles open while it syncs.
Git's automatic `gc` could not delete `.git/objects` directories, prompted
`Deletion of directory '.git/objects/00' failed. Should I try again? (y/n)` in a
loop, and the interrupted pull left the branch pointer five commits behind
`origin`. `git push heroku` then reported **"Everything up-to-date"** — truthful
and completely misleading, because the local branch genuinely had nothing new.
Five commits, including a production bug fix, sat undeployed while every
indicator said success.

Deploying from GitHub removes the laptop from the path entirely.

**Two buttons, both in the browser, both on that Deploy tab:**

| | What it does |
|---|---|
| **Manual deploy → Deploy Branch** | Builds and releases the branch right now. Use it for the first deploy after connecting, and any time you want to choose the moment. |
| **Automatic deploys** | Every future push to the branch deploys itself. |

> ⚠️ **Enabling automatic deploys does not deploy what is already there.** It
> only fires on *new* pushes. After connecting the repo, click **Deploy Branch**
> once, or the commits already on GitHub sit there indefinitely while the page
> reads "Automatically deploys from …". This is the trap on 2026-08-02.

Heroku's Node buildpack installs dependencies, runs `next build`, then starts
the process in the `Procfile`.

**If the build fails on a missing TypeScript type**, the buildpack pruned dev
dependencies too early:

```powershell
heroku config:set NPM_CONFIG_PRODUCTION=false -a lovevalues
```

then click **Deploy Branch** again.

**What success looks like.** The build log streams for one to three minutes in
the browser and ends with `Verifying deploy... done.` The **Activity** tab keeps
every release with the commit it came from, which is the fastest way to answer
"is my fix actually live?"

**After a successful deploy, hard-refresh the browser** (Ctrl+Shift+R). Heroku's
"Welcome to your new app!" placeholder caches, so a normal reload can keep
showing it after your app is live.

**Rolling back** is `heroku releases -a lovevalues`, then
`heroku rollback vNNN -a lovevalues` — worth knowing now that deploys happen
without anyone pressing anything.

**Watch the logs** if anything looks wrong:

```powershell
heroku logs --tail -a lovevalues
```

## 5. Connect lovevalues.com

```powershell
heroku domains:add www.lovevalues.com -a lovevalues
heroku certs:auto:enable -a lovevalues
heroku domains -a lovevalues
```

The last command prints a **DNS target** ending in `.herokudns.com`. In GoDaddy
→ your domain → **DNS**:

| Type | Name | Value |
|---|---|---|
| CNAME | `www` | the `...herokudns.com` target Heroku printed |

### What is already in this domain's DNS (checked 2026-07-27)

Two of these matter, because the zone is not empty and the instructions above
read as though it were.

- **`CNAME · www · lovevalues.com.` already exists.** It is a self-reference
  left over from the GoDaddy default. **Edit** that row rather than adding a
  second `www` — two CNAMEs on the same name is an invalid zone, and GoDaddy
  will either reject it or resolve unpredictably.
- **`A · @ · WebsiteBuilder Site` already exists.** Delete it. It points the
  bare domain at a GoDaddy site-builder page and will otherwise win over the
  forwarding set up below. (Deleting it takes any published GoDaddy Website
  Builder site on this domain offline — check before removing.)

**Do not delete**, whatever a guide elsewhere says:

- both `NS · @ · ns47/ns48.domaincontrol.com` rows — removing these hands the
  domain to nobody,
- `CNAME · bounces.cloud.em`, `bounces.cloud2.em`, `sable.cloud._domainkey`,
  `sable.cloud2._domainkey` — GoDaddy email and DKIM signing; deleting them
  breaks mail delivery and silently sends outbound mail to spam,
- `CNAME · _domainconnect` — how GoDaddy applies automated DNS changes,
- `CNAME · pay` — GoDaddy commerce pay links.

Set the `www` row's TTL to **600 seconds** while making the change. The default
1 hour means every mistake costs an hour to see corrected.

Then handle the apex (`lovevalues.com` with no `www`). GoDaddy cannot CNAME an
apex, so use **Forwarding** → forward `lovevalues.com` to
`https://www.lovevalues.com`, permanent (301), **forward only — not "forward
with masking"**. Masking serves the site inside a hidden frame, which breaks
the padlock and pins the address bar to the apex. Same arrangement as
ezaitask.com.

Certificates take a few minutes. Check with:

```powershell
heroku certs:auto -a lovevalues
```

### HTTPS is forced in `middleware.ts` — and it is not optional here

Heroku serves both `http://` and `https://` on a custom domain and redirects
neither. That is fine for most sites and quietly fatal for this one: **browsers
refuse microphone access on an insecure origin silently.** No prompt, no error,
`getUserMedia` simply does not exist. A visitor on `http://` gets a site that
looks entirely functional with no microphone and nothing explaining why — and
voice is the feature most likely to get an honest answer out of someone.

`middleware.ts` redirects with a 308. Three things in it were found by testing
rather than reasoning, and each would have shipped as a bug:

1. **`next start` sets `x-forwarded-proto: http` itself.** Checking only the
   header redirects local runs to an https URL nothing is listening on, so
   `npm start` breaks on every developer machine. The host is checked too.
2. **`request.nextUrl` reports the server's own socket**, so its hostname is
   `localhost` no matter what the client asked for. Reading the host from
   `nextUrl` produces a check that silently never fires in production. Use the
   `host` header.
3. **Setting `url.host` to a bare hostname does not clear the port** — the URL
   spec only updates the port when the new value carries one. The old port
   survives, and on Heroku that is the internal dyno port, producing
   `https://www.lovevalues.com:3815/`. Clear `url.port` first.

### ⚠️ The apex-forwarding trap — read before adding any webhook

GoDaddy's forwarding converts **POST into GET**. A webhook posted to the apex
therefore arrives as a GET, the endpoint returns 405, and the sender retries
into the void. This cost real debugging time on ezaitask.com.

**Every** webhook URL — Stripe above all — must use `https://www.lovevalues.com/...`,
never the bare apex. Same for any callback URL you register anywhere.

## Common stumbles

**"fatal: not a git repository"** — you are not in the project folder. Every
`git` command has to run from the repo; `heroku` commands work anywhere as long
as they carry `-a <app>`.

```powershell
cd "$env:USERPROFILE\OneDrive\Desktop\CODING PROJECTS\lovevalues"
```

**No `heroku` git remote** — `heroku create` only adds the remote when it is run
*inside* a git repo. If it was run elsewhere, wire it up after the fact:

```powershell
heroku git:remote -a lovevalues
git remote -v          # should now list a heroku remote
```

**The key got set to the placeholder.** Pasting the command with `sk-ant-...`
still left in stores the literal dots, and Heroku happily reports success. The
app then fails at synthesis time with an authentication error that looks like a
code bug. Always read it back:

```powershell
heroku config:get ANTHROPIC_API_KEY -a lovevalues
```

That must print a long `sk-ant-api03-...` string. If it prints `sk-ant-...`,
set it again with the real value.

## 5b. The backend — accounts, sign-in, billing state

Until this is done the app runs device-only: signup still works, but accounts
live in one browser and the Google/Meta buttons say they are not connected.
Everything below is additive — skipping it breaks nothing.

### Add the database

```powershell
heroku addons:create heroku-postgresql:essential-0 -a lovevalues
```

About **$5/month**. This sets `DATABASE_URL` automatically. Then create the
tables:

```powershell
heroku run npm run db:migrate -a lovevalues
```

Safe to re-run — applied migrations are skipped.

> **What this database can and cannot hold.** Identity and billing only. No
> column in it is large enough to store a person's answers — every column is
> a bounded `varchar`, there is no `text` or `jsonb` anywhere, and
> `tests/schema.test.mjs` proves it by trying an answer-length insert and
> requiring Postgres to reject it. That is hard rule 8 enforced at the data
> layer rather than promised. Adding a column that breaks it fails the tests.

### Set the session secret

```powershell
heroku config:set AUTH_SECRET=$([Convert]::ToBase64String((1..32|%{Get-Random -Max 256}))) -a lovevalues
```

This signs session cookies. If it changes, everyone is signed out — which is
harmless, just inconvenient. Never share it.

### Connect Google

From the Google Cloud console (see the walkthrough in chat), with redirect URI
exactly `https://www.lovevalues.com/api/auth/callback/google`:

```powershell
heroku config:set AUTH_GOOGLE_ID=... AUTH_GOOGLE_SECRET=... -a lovevalues
```

### Connect Meta (Facebook **and** Instagram — one integration)

Redirect URI exactly `https://www.lovevalues.com/api/auth/callback/facebook`:

```powershell
heroku config:set AUTH_FACEBOOK_ID=... AUTH_FACEBOOK_SECRET=... -a lovevalues
```

> ⚠️ **The `www.` in both callback URLs is not optional**, for the same reason
> the Stripe webhook needs it: GoDaddy's apex forwarding converts POST to GET,
> and an OAuth callback arriving that way fails with an error that looks
> nothing like a DNS problem.

The buttons switch themselves on as soon as each pair of keys exists — the
signup page asks `/api/auth-status` at runtime, so this needs a restart, not a
rebuild.

### Turn on the captcha (sign-up and sign-in)

Two config vars, from the reCAPTCHA admin console:

```powershell
heroku config:set RECAPTCHA_SITE_KEY=6Lxxxxx -a lovevalues
heroku config:set RECAPTCHA_SECRET_KEY=6Lxxxxx -a lovevalues
```

**Both keys must come from the SAME reCAPTCHA registration.** A site key from
one and a secret from another is the single easiest mistake to make here — the
widget renders perfectly, the person ticks the box, and every verification
comes back `invalid-input-secret`, so nobody can sign up. The two keys for one
registration share their opening characters; if yours do not match, you are
looking at two different keys. Check the logs for `captcha rejected` and the
code will be in there.

**If you registered a v3 (invisible) key, add a third var.** Nothing in a key
says which version it is, so the code assumes v2 — the "I'm not a robot"
checkbox:

```powershell
heroku config:set RECAPTCHA_VERSION=v3 -a lovevalues
```

**The SITE key is read at BUILD time, not at boot.** It is compiled into the
browser bundle, so setting the var is not enough on its own — you need a new
deploy afterwards. Push any commit, or hit "Deploy Branch" in the Heroku
dashboard. The SECRET key is read at runtime and only needs a restart.

Unset both and the forms go back to working exactly as they did before, with
no captcha. That is deliberate: a half-configured check must never be the
thing that stops someone creating an account.

Domains to list in the reCAPTCHA console: `www.lovevalues.com`, and
`localhost` if you want it to work while developing.

### Connect Stripe

Four config vars, and a webhook. **Do the webhook — without it a payment
succeeds at Stripe and this app never finds out.**

**1. In the Stripe dashboard, create three prices** (Products → + Add product):

| Product | Price | Billing |
|---|---|---|
| Love Values membership | $9.99 | Recurring, monthly |
| Values report | $29.99 | One time |
| Updated values report | $9.99 | One time |

Copy each `price_…` id — not the product id. They are different, and a
product id here fails with an unhelpful Stripe error.

**2. Set the keys:**

```powershell
heroku config:set STRIPE_SECRET_KEY=sk_live_... -a lovevalues
heroku config:set STRIPE_PRICE_MONTHLY=price_... -a lovevalues
heroku config:set STRIPE_PRICE_ONCE=price_... -a lovevalues
heroku config:set STRIPE_PRICE_REPORT_UPDATE=price_... -a lovevalues
```

**3. Add the webhook** (Developers → Webhooks → Add endpoint):

```
https://lovevalues.com/api/stripe/webhook
```

⚠️ **The host matters.** Use the one people actually reach. `www` currently
redirects to the apex, and a redirect turns Stripe's POST into a GET with the
body gone — the event arrives empty and the signature cannot match. This is
the same trap as the OAuth callbacks below, and it has now bitten three
different features.

Send these events, and only these:

```
checkout.session.completed
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
invoice.payment_failed
```

**4. Copy the signing secret** Stripe shows (`whsec_…`):

```powershell
heroku config:set STRIPE_WEBHOOK_SECRET=whsec_... -a lovevalues
```

Without it the endpoint answers 503 and refuses every event, which is
deliberate: an unverified webhook is a URL that hands out subscriptions.

**5. Check it.** Stripe's webhook page has a "Send test event" button. A
`checkout.session.completed` should come back **200**. Then:

```powershell
heroku run "npm run db:check" -a lovevalues
```

**6. Switch on the Customer Portal** (Settings → Billing → Customer portal →
Activate). The dashboard's "Manage or cancel membership" button opens it, and
without activation Stripe refuses the session with an error that reads like a
bug in this app. Allow at minimum: cancel subscription, update payment method,
invoice history.

**Test mode first.** Use `sk_test_…` keys and Stripe's `4242 4242 4242 4242`
card before going near live keys. The portal is activated separately in test
and live mode — switching one on does not switch on the other.

#### Gotchas carried over from the EZAITASK build

That project runs this flow in live mode and documented what bit it. Three
apply here and are already handled in code; they are written down because the
symptoms are all silent:

- **`current_period_end` moved.** Stripe's 2026-04-22.dahlia API took it off
  the Subscription root and onto each subscription item. Reading only the root
  does not error — it reads null and stores no renewal date. The webhook reads
  the item first and falls back to the root, because a replayed older event
  still carries the old shape.
- **Requests pin `Stripe-Version`** (`lib/stripe.ts`) so a rolled-forward
  account cannot change the shape underneath us. Webhook EVENTS arrive in
  whatever version the endpoint is set to, which is why the handler accepts
  both.
- **One customer per person.** Checkout passes the stored `customer` id when
  there is one, never the email again. A second `customer_email` makes a
  second Stripe customer, and their invoices, cards and subscriptions then sit
  in two records nothing joins — and the portal, which takes one id, shows
  half their history.

### Switch on password reset (email)

Without this, anyone who forgets their password is locked out permanently.
The flow is built; it needs a way to deliver the link.

1. Create a Resend account, verify the **lovevalues.com** domain (Resend walks
   you through the DNS records), then create an API key.

```powershell
heroku config:set RESEND_API_KEY=re_... -a lovevalues
heroku config:set EMAIL_FROM="Love Values <noreply@lovevalues.com>" -a lovevalues
```

`EMAIL_FROM` must be on a domain verified in Resend. An unverified sender is
rejected with an error that reads exactly like a bad API key.

Until the key is set, `/forgot` tells people plainly that reset is not
switched on rather than promising an email that will never arrive. That is
deliberate — the alternative is someone refreshing their inbox for an hour.

### Switch on profile photos

Photos cannot live in Postgres (the privacy-wall check fails on any column
that could hold one) and cannot live on the dyno (Heroku discards its
filesystem on every restart, so a photo uploaded Monday is a broken image by
Wednesday). They need an object store.

Cloudinary, because it also does the resize and — more importantly — strips
the EXIF on the way in:

1. cloudinary.com → sign up → Dashboard shows the cloud name, API key and
   API secret.

```powershell
heroku config:set CLOUDINARY_CLOUD_NAME=... -a lovevalues
heroku config:set CLOUDINARY_API_KEY=... -a lovevalues
heroku config:set CLOUDINARY_API_SECRET=... -a lovevalues
```

Until all three are set, the Add-a-photo button says uploads are not switched
on and the rest of the profile saves normally.

**⚠ MODERATION IS NOT BUILT.** A product that accepts photographs from
strangers receives explicit images; that is not a maybe. Nothing inspects
what is in a picture today. It is tolerable only because no member can see
another member's profile yet. Before any directory ships, this needs
Cloudinary's moderation add-on or a human approving each photo.

### When sign-in fails with "Configuration"

Auth.js answers every broken sign-in with the single word `Configuration` and
nothing else — deliberately, so an attacker cannot learn which part of the
setup is missing. The cost is that you cannot either, and it looks identical
to a wrong password. Ask the app instead:

```powershell
curl https://www.lovevalues.com/api/auth-status
```

Booleans only, no secrets. `sessionSecret: false` means `AUTH_SECRET` is not
set on the app serving traffic; `database: false` means `DATABASE_URL` is not,
which leaves **zero** sign-in providers registered and fails every attempt.
`signInWorks: false` is the one to read first. The dyno log says the same at
boot — `heroku logs -a lovevalues | findstr AUTH:`.

### Pin the site's own address

```powershell
heroku config:set AUTH_URL=https://www.lovevalues.com -a lovevalues
```

Without it, Auth.js works out its own URL from the incoming request, and a
dyno's socket reports `localhost:<random port>` — so a redirect can land the
visitor on `localhost:16050`, which their browser reports as
ERR_CONNECTION_REFUSED with nothing pointing at the cause. The `www.` is
load-bearing here for the same reason as the OAuth callbacks above.

**This is the same trap three times now** — the middleware HTTPS redirect, the
member gate, and Auth.js. On Heroku the host is in the `Host` /
`X-Forwarded-Host` header and NEVER in the URL the server sees. Any code that
builds an absolute URL has to read the header.

### Checking it worked

```powershell
heroku run "npm run db:check" -a lovevalues
```

Prints the tables, the number of accounts, and whether the privacy wall still
holds. **Quote the whole command** — `heroku run npm run db:check` unquoted is
split apart and fails with `run: command not found`.

`heroku pg:psql` also works, but only if PostgreSQL is installed on your own
machine; `db:check` needs nothing but the app itself.

Then visit `/signup` and create an account. `heroku pg:psql -a lovevalues -c
"SELECT email, name FROM users"` should show it — **and nothing resembling an
answer**, now or ever.

### Running the schema tests against production

The database tests skip silently when `DATABASE_URL` is unset, so a green local
run does **not** prove the deployed schema is sound. Before and after any schema
change:

```powershell
$env:DATABASE_URL = (heroku config:get DATABASE_URL -a lovevalues)
npm test
```

## 6. Verify

- [ ] Home page loads over `https://www.lovevalues.com`
- [ ] `/journey` runs, answers persist across a refresh
- [ ] **The microphone appears and dictates** — this is the one that proves
      HTTPS is correct end to end. On plain HTTP it silently will not exist.
- [ ] `/support` loads, and "Talk to an external resource" is in the nav
- [ ] `/profile` → *Generate my profile* returns a reflection (needs the key)
- [ ] Open it on a phone. Most of the stranger test will happen there.

## Dyno sizing

Eco dynos sleep after 30 minutes idle, and the first request then waits for a
cold start. For a product asking strangers to be vulnerable, a slow blank screen
is a bad first impression. Basic is the safer choice once you start sending
people to it.

Unlike EZAITASK, this app needs no memory tuning — the gunicorn worker/thread
settings in that Procfile exist to keep Django under the 512MB Eco limit, and
Next.js sits well below it.
