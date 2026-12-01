import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  MAX_AVATAR_BYTES,
  avatarConfigured,
  checkAvatar,
  storeAvatar,
} from "@/lib/avatar";
import { pool, dbConfigured } from "@/lib/db";
import { rateLimit } from "@/lib/rateLimit";

/**
 * Upload or remove the signed-in member's profile photo.
 *
 * The user id comes from the SESSION, as in /api/me — there is no id in the
 * path and none read from the body, so there is no version of this route
 * that can be pointed at someone else's profile.
 *
 * Rate limited: an upload endpoint costs bandwidth and storage on every call,
 * and is the kind of thing that gets found.
 */

export const runtime = "nodejs";

async function userId(): Promise<number | null> {
  const session = await auth();
  const id = Number((session?.user as { id?: string } | undefined)?.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function POST(request: Request) {
  if (!dbConfigured) {
    return NextResponse.json({ error: "Not connected yet." }, { status: 503 });
  }
  const id = await userId();
  if (!id) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  if (!avatarConfigured) {
    return NextResponse.json(
      {
        error: "not_configured",
        message:
          "Photo uploads aren’t switched on yet. Everything else on your profile saves normally.",
      },
      { status: 503 },
    );
  }

  const limited = rateLimit(`avatar:${id}`, 10, 60 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "That’s a lot of photos in a short time. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfter) } },
    );
  }

  let bytes: Uint8Array;
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: "No file was sent." }, { status: 400 });
    }
    /* Checked before reading the whole thing into memory where possible —
       Blob.size is known up front, so a 500 MB upload is refused rather than
       buffered on a dyno with limited memory. */
    if (file.size > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { error: "That image is too large." },
        { status: 413 },
      );
    }
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return NextResponse.json({ error: "Could not read that file." }, { status: 400 });
  }

  /* Sniffed, never trusted — see lib/avatar.ts. */
  const checked = checkAvatar(bytes);
  if (!checked.ok) {
    return NextResponse.json({ error: checked.message }, { status: 400 });
  }

  const stored = await storeAvatar(bytes, checked.type, id);
  if (!stored.ok) {
    return NextResponse.json({ error: stored.message }, { status: 502 });
  }

  await pool.query(
    `INSERT INTO member_profiles (user_id, avatar_url, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (user_id) DO UPDATE
       SET avatar_url = EXCLUDED.avatar_url, updated_at = NOW()`,
    [id, stored.url],
  );

  return NextResponse.json({ ok: true, avatarUrl: stored.url });
}

export async function DELETE() {
  if (!dbConfigured) {
    return NextResponse.json({ error: "Not connected yet." }, { status: 503 });
  }
  const id = await userId();
  if (!id) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  /* Clears the reference. The stored file is left for now: removing it needs
     a destroy call, and a failed destroy that had already cleared the column
     would orphan the file with nothing pointing at it to clean up later.
     Worth doing properly when there is a directory; harmless until then,
     because nobody can reach a URL nothing links to. */
  await pool.query(
    `UPDATE member_profiles SET avatar_url = NULL, updated_at = NOW()
      WHERE user_id = $1`,
    [id],
  );
  return NextResponse.json({ ok: true });
}
