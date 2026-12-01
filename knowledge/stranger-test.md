# The stranger test — how to run it

Written 2026-12-01, when the CEO chose to run it. `CLAUDE.md` has called this
the only thing that matters since July.

## What is being tested

Not whether the software works. That was verified end to end on 2026-12-01: a
fresh account can go splash → sign up → checkout → begin → four modules →
reflection without hitting a wall.

**The claim under test is: the reflection tells a person something true about
themselves that they did not already have words for.**

That is the whole product. Everything else — the captcha, Stripe, the member
profile, the safety layer — is scaffolding around it, and none of it matters
if the answer is no.

## The one thing that will ruin the test

**A stranger's verdict never reaches you.** Yes / Partly / No and whatever
they type about what was wrong are written to `sectionResonance` in *their*
browser's localStorage and go nowhere else. Nothing posts them. That is not a
bug — it is the local-first architecture working as designed — but it means an
unattended test produces no data at all.

So, two options, and the first is better:

**Sit with them.** A call with their screen shared, or in person. You record
the verdicts yourself. For the first few testers this is not a workaround, it
is the better instrument: you learn where they hesitated, what they re-read,
and which sentence made them go quiet. A form never tells you that.

**Or build capture first.** Doable, and deliberately not built yet: the
correction text can quote Roots content, so it cannot be collected silently
without crossing the privacy wall. It would need explicit consent and a
bounded column. Worth building at tester five, not tester one.

## Before you invite anyone

1. **Comp them.** If Stripe is live they hit $29.99 at the end of an hour's
   unpaid favour — which also measures the wrong thing: whether a friend will
   pay to help you, not whether the method is true.

   They sign up first, then:
   ```
   heroku run "npm run db:comp -- --email them@example.com --grant" -a lovevalues
   ```

2. **Check the site is ready.** Open this in a browser:

   **https://lovevalues.com/api/auth-status**

   You want `"readyForStranger": true`. It means a session secret, a
   database that answers, the schema current, and an engine key present.

   Never use `heroku config:get ANTHROPIC_API_KEY` — that prints the key to
   your screen, which is how three keys have had to be rotated already.
   This endpoint answers in booleans for exactly that reason.

   **The caveat matters.** `synthesisEngine: true` means a key is PRESENT. It
   does not mean the key is valid, unexpired, or has credit. The endpoint
   deliberately does not check, because a health check that calls a frontier
   model costs money every time anyone loads it.

3. **Do the whole run yourself first, on production.** This is the only real
   confirmation, and it is worth the hour. Comp your own account, answer the
   four modules properly, and generate a reflection. It proves the key works,
   rehearses the comp flow, and means the first time anything surprises you it
   is not while a stranger is watching.

3. **Tell them the time honestly.** The method itself says 30 to 120 minutes.
   Someone who budgeted twenty minutes will rush the answers, and shallow
   answers produce a shallow reflection — which tests nothing.

## Who

Not a close friend, and not someone who wants you to succeed. Both will tell
you it was amazing. The test needs someone who will say "this part is wrong"
without worrying about your feelings.

Best: someone single or recently out of something, who has never done values
work, and who owes you nothing.

## What to ask afterwards — in this order

Ask these **after** they have read the whole reflection, not during.

**Open first, before you bias them:**

1. "Tell me what that was like." — Say nothing else. Let the silence run.
2. "Was there anything in it that landed?" — If they reach for a specific
   sentence, that is the strongest possible signal.

**Then the decisive one:**

3. **"Did it tell you anything about yourself you did not already know?"**

   This is the test. Warm, true and already obvious to them is a *failure* —
   a pleasant one, and still a failure. The product's claim is new language,
   not a flattering mirror.

**Then section by section, with the screen open:**

4. For each of the six — core values, how you run, how you present, what
   works and what gets in the way, your special attribute, practices — ask
   **Yes / Partly / No**, and for anything not Yes: "what specifically?"

   Write the verdicts down yourself. They are not reaching you otherwise.

**Then the commercial question, asked carefully:**

5. "If you had found this yourself, would you have paid $29.99 for it?"

   Do not ask "would you pay?" — everyone says yes to a friend. Ask it in the
   past conditional, about the thing they just read.

**Last:**

6. "What would have made it worth twice as much?"

## What counts as a pass

Decide this **before** you run it, so the result cannot be argued with
afterwards. A suggested bar:

- **Pass** — at least four of six sections Yes, and a specific answer to
  question 3. They can name something they now have words for.
- **Partial** — they recognise themselves but learned nothing new. The engine
  reflects well and does not yet analyse. Fixable, and the fix is the method,
  not the code.
- **Fail** — sections come back No, or the reflection describes someone else.
  Then the problem is upstream of everything built since August.

## Afterwards

Write what happened into `CLAUDE.md` under Honest status, including if it went
badly. The line that currently reads *"Nobody has read a reflection and said
whether it was true"* is the one this replaces, and replacing it with
something flattering would make the whole file untrustworthy.

One tester is not proof. It is the difference between zero and one, which is
the largest proportional step this project has left.
