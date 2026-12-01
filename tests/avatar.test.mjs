/**
 * Profile photos — the checks that run before a file is stored.
 *
 * WHY THESE AND NOT "DOES UPLOAD WORK". An upload endpoint on a dating
 * product is the place where a file host and an image host diverge, and both
 * failures are silent:
 *
 *   · A declared Content-Type is whatever the client decided to say. Trusting
 *     it turns a profile-photo feature into hosting for arbitrary content on
 *     our domain.
 *   · A phone photo carries the GPS coordinates of where it was taken, which
 *     for a photo of yourself is usually your home. Nothing on screen shows
 *     it is there. Publishing that on a dating profile is a stalking vector.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
  ALLOWED_AVATAR_TYPES,
  MAX_AVATAR_BYTES,
  checkAvatar,
  sniffImageType,
} from "../lib/avatar.ts";

const pad = (head, length = 64) => {
  const b = new Uint8Array(length);
  b.set(head, 0);
  return b;
};

const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = pad([
  0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
]);

test("the real image formats are recognised", () => {
  assert.equal(sniffImageType(JPEG), "image/jpeg");
  assert.equal(sniffImageType(PNG), "image/png");
  assert.equal(sniffImageType(WEBP), "image/webp");
});

test("a file that merely CLAIMS to be an image is refused", () => {
  // The whole reason sniffing exists. These all arrive with an
  // image/jpeg Content-Type if the sender wants them to.
  const cases = {
    html: [0x3c, 0x21, 0x44, 0x4f, 0x43, 0x54, 0x59, 0x50, 0x45], // <!DOCTYPE
    pdf: [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
    zip: [0x50, 0x4b, 0x03, 0x04],
    elf: [0x7f, 0x45, 0x4c, 0x46],
    script: [0x23, 0x21, 0x2f, 0x62, 0x69, 0x6e], // #!/bin
  };
  for (const [name, head] of Object.entries(cases)) {
    assert.equal(sniffImageType(pad(head)), null, `${name} must be refused`);
    assert.equal(checkAvatar(pad(head)).ok, false, `${name} must be refused`);
  }
});

test("a near-miss signature is not good enough", () => {
  // RIFF without WEBP is a WAV or an AVI, not an image.
  const riffWav = pad([
    0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45,
  ]);
  assert.equal(sniffImageType(riffWav), null);

  // PNG's signature is eight bytes for a reason; the first four are not it.
  assert.equal(sniffImageType(pad([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])), null);
});

test("a truncated file does not throw", () => {
  // A read that is cut off must be refused, never crash the route.
  for (const n of [0, 1, 3, 11]) {
    const tiny = new Uint8Array(n);
    assert.doesNotThrow(() => sniffImageType(tiny));
    assert.equal(sniffImageType(tiny), null);
  }
});

test("an empty file is refused with something a person can read", () => {
  const r = checkAvatar(new Uint8Array(0));
  assert.equal(r.ok, false);
  assert.match(r.ok === false ? r.message : "", /empty/i);
});

test("an oversized image is refused, and the message says the limit", () => {
  const big = pad([0xff, 0xd8, 0xff, 0xe0], MAX_AVATAR_BYTES + 1);
  const r = checkAvatar(big);
  assert.equal(r.ok, false);
  assert.match(r.ok === false ? r.message : "", /\d+\s*MB/i);
});

test("a file exactly at the limit is allowed", () => {
  // Off-by-one at a boundary turns away a legitimate photo.
  const atLimit = pad([0xff, 0xd8, 0xff, 0xe0], MAX_AVATAR_BYTES);
  assert.equal(checkAvatar(atLimit).ok, true);
});

test("a valid image passes and reports its true type", () => {
  const r = checkAvatar(PNG);
  assert.equal(r.ok, true);
  assert.equal(r.ok && r.type, "image/png");
  assert.ok(ALLOWED_AVATAR_TYPES.includes(r.ok ? r.type : ""));
});

test("the limit is a sane size for a phone photo", () => {
  // Too small turns away ordinary photos; too large is a memory problem on
  // a small dyno, since the file is buffered to be sniffed.
  assert.ok(MAX_AVATAR_BYTES >= 4 * 1024 * 1024);
  assert.ok(MAX_AVATAR_BYTES <= 10 * 1024 * 1024);
});

test("SVG is not an accepted image type", () => {
  // Deliberate. An SVG is a document that can carry script, and serving one
  // from our own domain is a cross-site scripting hole wearing a picture
  // frame. It is absent from the allowlist and unrecognised by the sniffer.
  assert.ok(!ALLOWED_AVATAR_TYPES.includes("image/svg+xml"));
  const svg = pad([0x3c, 0x73, 0x76, 0x67]); // <svg
  assert.equal(sniffImageType(svg), null);
});
