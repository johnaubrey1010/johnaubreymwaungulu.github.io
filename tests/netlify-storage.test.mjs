import assert from "node:assert/strict";
import { test } from "node:test";
import { getStore } from "@netlify/blobs";
import { netlifyBucket } from "../netlify/storage.mjs";

// Run the installed SDK against a local in-memory transport. No network or credentials.
function fixture() {
  const entries = new Map();
  const calls = [];
  let serial = 0;
  const store = getStore({
    name: "portfolio", consistency: "strong", siteID: "test", token: "fixture",
    edgeURL: "https://cache.invalid", uncachedEdgeURL: "https://origin.invalid",
    async fetch(url, options) {
      const { hostname, pathname } = new URL(url);
      assert.equal(hostname, "origin.invalid");
      const method = options.method.toUpperCase();
      calls.push(method);
      const headers = new Headers(options.headers);
      const entry = entries.get(pathname);
      if (method === "PUT") {
        if (headers.get("if-none-match") === "*" && entry) return new Response(null, { status: 412 });
        if (headers.has("if-match") && headers.get("if-match") !== entry?.etag) {
          return new Response(null, { status: 409 });
        }
        const etag = '"' + ++serial + '"';
        const metadata = headers.get("x-amz-meta-user");
        entries.set(pathname, { etag, metadata, body: options.body });
        return new Response(null, { headers: { etag } });
      }
      if (!entry) return new Response(null, { status: 404 });
      if (method === "DELETE") {
        entries.delete(pathname);
        return new Response(null, { status: 204 });
      }
      const responseHeaders = new Headers({ etag: entry.etag });
      if (entry.metadata) responseHeaders.set("x-amz-meta-user", entry.metadata);
      return new Response(method === "HEAD" ? null : entry.body, { headers: responseHeaders });
    },
  });
  return { bucket: netlifyBucket(store), calls };
}

test("Only one first save succeeds, and a stale update cannot overwrite the latest revision", async () => {
  const { bucket } = fixture();
  const key = "portfolio/published.json";
  assert.equal(await bucket.get(key), null);
  const onlyIf = new Headers({ "If-None-Match": "*" });
  const first = await bucket.put(key, '{"version":1}', { onlyIf });
  assert.equal(await bucket.put(key, '{"version":2}', { onlyIf }), null);
  const latest = await bucket.get(key);
  assert.equal(first.etag, latest.etag);
  assert.equal(latest.httpEtag, '"1"');
  const update = { onlyIf: { etagMatches: latest.etag } };
  const saved = await bucket.put(key, '{"version":3}', update);
  assert.notEqual(saved.etag, first.etag);
  assert.equal(await bucket.put(key, '{"version":4}', update), null);
  assert.deepEqual(await (await bucket.get(key)).json(), { version: 3 });
});

test("Image and CV bytes, metadata, conditional read ETags, HEAD and delete survive the adapter", async () => {
  const { bucket, calls } = fixture();
  for (const [key, contentType] of [["photos/123","image/webp"], ["cv/123.pdf","application/pdf"]]) {
    assert.equal(await bucket.head(key), null);
    const bytes = new Uint8Array([7, 0, 255, 43, 98]).subarray(1, 4);
    const saved = await bucket.put(key, bytes, { httpMetadata: { contentType } });
    assert.deepEqual(await bucket.head(key), saved);
    assert.equal(calls.at(-1), "HEAD");
    const read = await bucket.get(key);
    assert.equal(read.httpMetadata.contentType, contentType);
    assert.equal(read.httpEtag, saved.httpEtag);
    assert.deepEqual(new Uint8Array(await new Response(read.body).arrayBuffer()), bytes);
    await bucket.delete(key);
    assert.equal(await bucket.get(key), null);
  }
});

test("Invalid conditions and ambiguous writes never become a definite conflict", async () => {
  const guarded = netlifyBucket({ set() { assert.fail("Unexpected write"); } });
  await assert.rejects(guarded.put("key", "data", { onlyIf: { etagMatches: "" } }), /condition/);
  const unconfirmed = netlifyBucket({ async set() { return { modified: true }; } });
  await assert.rejects(unconfirmed.put("key", "data"), /ETag/);
  const unavailable = netlifyBucket({ async set() { throw new Error("Storage offline"); } });
  await assert.rejects(unavailable.put("key", "data", { onlyIf: { etagMatches: '"1"' } }), /offline/);
});
