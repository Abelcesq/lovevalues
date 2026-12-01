/**
 * Profile photos.
 *
 * THE FOUR THINGS THAT MATTER HERE, and only one of them is "upload a file".
 *
 * 1. THE FILE TYPE IS SNIFFED, NOT TRUSTED. The Content-Type a browser sends
 *    is whatever the client decided to say. A request claiming image/jpeg can
 *    carry anything at all, so the first bytes are checked against the real
 *    signatures. This is the difference between an image host and a file host
 *    for arbitrary content.
 *
 * 2. LOCATION METADATA IS STRIPPED. A photo taken on a phone usually carries
 *    the GPS coordinates of wherever it was taken — which, for a photo of
 *    yourself, is very often your home. Publishing that on a DATING profile
 *    is a stalking vector, and it is invisible: nothing on screen shows it is
 *    there. The upload is transformed on the way in and metadata is dropped.
 *
 * 3. THE BYTES NEVER TOUCH THIS DATABASE OR THIS DYNO. Postgres is out —
 *    db-check.mjs fails the privacy wall on bytea, and db/001 holds that
 *    nothing here may be big enough to store a person's own content. Local
 *    disk is out — Heroku's filesystem is discarded on every restart and
 *    deploy, so a photo uploaded Monday is a broken image by Wednesday,
 *    silently. An object store holds the file; the database holds the URL.
 *
 * 4. NOTHING IS MODERATED YET, and that is written down rather than hoped
 *    about. See the note on moderation below. It is safe today only because
 *    no member can see another member's profile — there is no directory. It
 *    MUST be solved before one exists.
 *
 * Inert without configuration, like every other integration here: no keys, no
 * uploads, and the page says so instead of failing on click.
 */

export const avatarConfigured = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET,
);

/** 6 MB. A modern phone photo is 2–5 MB; beyond this is not a portrait. */
export const MAX_AVATAR_BYTES = 6 * 1024 * 1024;

export const ALLOWED_AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * What the file actually is, read from its first bytes.
 *
 * Returns null for anything not on the list — including a PDF, an HTML file
 * or a script that merely says it is a JPEG.
 */
export function sniffImageType(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  const b = bytes;

  /* JPEG: FF D8 FF */
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";

  /* PNG: 89 50 4E 47 0D 0A 1A 0A */
  if (
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return "image/png";
  }

  /* WebP: "RIFF" .... "WEBP" */
  const ascii = (i: number) => String.fromCharCode(b[i]);
  if (
    ascii(0) === "R" && ascii(1) === "I" && ascii(2) === "F" && ascii(3) === "F" &&
    ascii(8) === "W" && ascii(9) === "E" && ascii(10) === "B" && ascii(11) === "P"
  ) {
    return "image/webp";
  }

  return null;
}

export type AvatarCheck =
  | { ok: true; type: string }
  | { ok: false; message: string };

/** Everything that can be decided without talking to the store. */
export function checkAvatar(bytes: Uint8Array): AvatarCheck {
  if (bytes.length === 0) {
    return { ok: false, message: "That file looks empty. Please choose another." };
  }
  if (bytes.length > MAX_AVATAR_BYTES) {
    return {
      ok: false,
      message: `That image is too large. Please use one under ${Math.round(
        MAX_AVATAR_BYTES / 1024 / 1024,
      )} MB.`,
    };
  }
  const type = sniffImageType(bytes);
  if (!type) {
    return {
      ok: false,
      message: "That doesn’t look like a JPEG, PNG or WebP image.",
    };
  }
  return { ok: true, type };
}

/**
 * Put the image in the object store and return where it went.
 *
 * MODERATION IS NOT SOLVED. A product that accepts photographs from strangers
 * receives explicit images, and that is not a maybe. Nothing here inspects
 * what is in the picture.
 *
 * It is tolerable TODAY only because no member can see another member's
 * profile — there is no directory, and lib/community.ts is the unused
 * foundation for one. The moment a directory exists, this needs either an
 * automated check (Cloudinary's moderation add-on is the least work) or a
 * human approving every photo before it is visible. Shipping a directory
 * without one would be putting strangers in front of whatever arrives.
 *
 * The transformation is the safety-critical part of this call:
 *   · c_fill,g_face,w_512,h_512 — a square portrait, cropped toward the face
 *   · f_auto,q_auto             — sensible format and weight
 *   and the re-encode is what drops EXIF, including the GPS coordinates that
 *   a phone photo of yourself usually carries from the place you live.
 */
export async function storeAvatar(
  bytes: Uint8Array,
  type: string,
  userId: number,
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  if (!avatarConfigured) {
    return {
      ok: false,
      message: "Photo uploads aren’t switched on yet.",
    };
  }

  const cloud = process.env.CLOUDINARY_CLOUD_NAME!;
  const key = process.env.CLOUDINARY_API_KEY!;
  const secret = process.env.CLOUDINARY_API_SECRET!;

  /* One id per member, overwritten on each upload, so a replaced photo does
     not leave the old one reachable at a URL someone may have kept. */
  const publicId = `avatars/member_${userId}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const transformation = "c_fill,g_face,w_512,h_512,f_auto,q_auto";

  /* Cloudinary signs the alphabetically-ordered parameters plus the secret. */
  const toSign =
    `invalidate=true&overwrite=true&public_id=${publicId}` +
    `&timestamp=${timestamp}&transformation=${transformation}`;
  const { createHash } = await import("node:crypto");
  const signature = createHash("sha1").update(toSign + secret).digest("hex");

  const form = new FormData();
  form.append("file", new Blob([bytes as BlobPart], { type }));
  form.append("api_key", key);
  form.append("timestamp", String(timestamp));
  form.append("public_id", publicId);
  form.append("overwrite", "true");
  /* Without this, the CDN keeps serving the previous photo from cache — the
     member changes their picture and nothing appears to happen. */
  form.append("invalidate", "true");
  form.append("transformation", transformation);
  form.append("signature", signature);

  try {
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${cloud}/image/upload`,
      { method: "POST", body: form, signal: AbortSignal.timeout(20_000) },
    );
    const data = (await res.json()) as {
      secure_url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !data.secure_url) {
      console.error("avatar upload rejected", data.error?.message);
      return {
        ok: false,
        message: "We couldn’t save that photo. Please try another.",
      };
    }
    return { ok: true, url: data.secure_url };
  } catch (error) {
    console.error("avatar upload failed", error);
    return {
      ok: false,
      message: "We couldn’t reach the image service. Please try again.",
    };
  }
}
