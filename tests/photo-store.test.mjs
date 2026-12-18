import assert from "node:assert/strict";
import { test } from "node:test";
import { storePhoto, verifyNewPhotos } from "../worker/photo-store.mjs";
import { RequestError } from "../worker/errors.mjs";

// Tiny libwebp exports: 3×2 solid colour, lossless with and without transparency,
// plus VP8X images with an uncompressed and a compressed alpha plane.
const examples = [
  "UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoDAAIAAgA0JaACdLoAA5gA/u8pR8TxdvIb/6MP/xpH/GkfDmAAAA==",
  "UklGRhwAAABXRUJQVlA4TBAAAAAvAkAAAAdQwChg/wMR0f8A",
  "UklGRhoAAABXRUJQVlA4TA4AAAAvAkAAEAcQEf0LRET/Aw==",
  "UklGRkYAAABXRUJQVlA4WAoAAAAQAAAAAgAAAQAAQUxQSAcAAAAAf39/f39/AFZQOCAYAAAAMAEAnQEqAwACAAIANCWkAANwAP77/VAA",
  "UklGRkgAAABXRUJQVlA4WAoAAAAQAAAADwAADwAAQUxQSAoAAAABB9C/iAhERP8DVlA4IBgAAAAwAQCdASoQABAAAgA0JaQAA3AA/vv9UAA=",
].map(s => Buffer.from(s, "base64"));

function upload(body, type = "image/webp") {
  return new Request("https://portfolio.example/api/photos", {
    method: "POST", headers: { "Content-Type": type }, body,
  });
}

const rejected = status => error => error instanceof RequestError && error.status === status;

test("WebP uploads preserve the image bytes and use a stable SHA-256 key", async () => {
  const objects = new Map();
  const bucket = { async put(key, bytes, options) {
    assert.equal(options.httpMetadata.contentType, "image/webp");
    objects.set(key, Buffer.from(bytes));
  }};
  for (const bytes of examples) {
    const id = await storePhoto(bucket, upload(bytes));
    assert.match(id, /^[a-f0-9]{64}$/);
    assert.deepEqual(objects.get("photos/" + id), bytes);
  }
  const again = await storePhoto(bucket, upload(examples[0]));
  assert.equal(again, "af5d226cb146fefdcb82275e70a7fbb023be58dbc74aa8782ab5425c3865a049");
  assert.equal(objects.size, examples.length);
});

test("Wrong type, oversize bodies and malformed or unsafe containers never reach storage", async () => {
  const bucket = { put() { assert.fail("Unexpected upload"); } };
  await assert.rejects(storePhoto(bucket, upload(examples[0], "image/svg+xml")), rejected(415));
  const tooBig = upload(new Uint8Array(1536 * 1024 + 1));
  await assert.rejects(storePhoto(bucket, tooBig), rejected(413));
  const changed = (index, offset, value) => {
    const copy = Buffer.from(examples[index]);
    copy[offset] = value;
    return copy;
  };
  const trailer = Buffer.concat([examples[0], Buffer.from("EXIF\x02\x00\x00\x00xx")]);
  trailer.writeUInt32LE(trailer.length - 8, 4);
  for (const bytes of [
    Buffer.from("<svg/>"), Buffer.alloc(0), examples[0].subarray(0, -1),
    changed(0, 0, 0), changed(0, 16, 250), changed(0, 23, 0), // RIFF, size, VP8 keyframe
    changed(0, 26, 0), changed(0, 29, 10), // zero width, excessive height
    changed(1, 20, 0), changed(1, 24, 128), changed(1, 22, 63), // VP8L magic, version, width
    changed(3, 20, 0x12), changed(3, 20, 0x18), changed(3, 20, 0x30), // animation, EXIF, ICCP
    changed(3, 24, 3), changed(3, 38, 2), changed(3, 45, 7), // ALPH extent, compression, pad
    changed(4, 24, 14), trailer, // mismatched canvas, appended metadata
  ]) {
    await assert.rejects(storePhoto(bucket, upload(bytes)), rejected(400));
  }
});

test("Only new references are checked, four at a time, and missing photos block publication", async () => {
  const known = "a".repeat(64);
  const added = Array.from({ length: 9 }, (_, i) => String(i).repeat(64));
  const observed = [];
  let running = 0, peak = 0;
  const bucket = { async head(key) {
    observed.push(key);
    peak = Math.max(peak, ++running);
    await Promise.resolve();
    running--;
    return {};
  }};
  await verifyNewPhotos(bucket, new Set([known]), new Set([known, ...added]));
  assert.deepEqual(observed, added.map(id => "photos/" + id));
  assert.ok(peak <= 4);
  await assert.rejects(verifyNewPhotos(bucket, new Set(), new Set(["bad/id"])), rejected(400));
  const missing = { async head() { return null; } };
  await assert.rejects(verifyNewPhotos(missing, new Set(), new Set([known])), rejected(400));
});
