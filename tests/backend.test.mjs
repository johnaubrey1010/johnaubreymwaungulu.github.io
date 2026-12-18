import { memoryR2 } from "./bucket.mjs";
import { test } from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import worker from "../dist/server/index.js";

const base = "https://portfolio.example";
const cvPath = "/john-aubrey-mwaungulu-cv.pdf";
const api = "/api/portfolio";
const email = "owner@example.org";
const owner = { id: "site-owner", email };
const visitor = { id: "reader", email: "visitor@example.org" };
const editHeaders = { Origin: base, "X-Portfolio-Edit": "1", "Content-Type": "application/json" };

function site() {
  const env = { BUCKET: memoryR2(), PORTFOLIO_EDITOR_EMAIL: email };
  const get = (path, identity = null, headers = {}) => worker.fetch(new Request(base + path, { headers }), {
    ...env, USER: identity,
  });
  const put = (payload, headers = {}, identity = owner) => worker.fetch(new Request(base + api, {
    method: "PUT", headers: { ...editHeaders, ...headers },
    body: typeof payload === "string" ? payload : JSON.stringify({ pdf: "", ...payload }),
  }), { ...env, USER: identity });
  const upload = (image, identity, headers = {}) => worker.fetch(new Request(base + "/api/photos", {
    method: "POST", headers: { ...editHeaders, "Content-Type": "image/webp", ...headers }, body: image,
  }), { ...env, USER: identity });
  async function read() {
    const result = await get(api, owner);
    assert.equal(result.status, 200);
    const document = await result.json();
    assert.ok(Object.hasOwn(document, "revision"));
    assert.ok(document.content?.profile?.given);
    return document;
  }
  async function cv() {
    const result = await get(cvPath);
    assert.equal(result.status, 200);
    assert.match(result.headers.get("Content-Type"), /^application\/pdf/);
    const bytes = Buffer.from(await result.arrayBuffer());
    assert.equal(bytes.toString("ascii", 0, 5), "%PDF-");
    return bytes;
  }
  return { get, put, read, cv, upload };
}

test("Visitors can view the default page and CV without seeing private settings or source", async () => {
  const { get, cv } = site();
  const home = await get("/");
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /John Aubrey/);
  assert.match(html, /Mwaungulu/);
  assert.ok(html.includes(cvPath.slice(1)));
  assert.ok(!html.includes(email));
  assert.doesNotMatch(html, /PORTFOLIO_EDITOR_EMAIL|id="workspace"/);
  await cv();
  for (const path of ["/netlify.toml", "/editor/content.json", "/.env", "/server/index.js", "/portfolio.zip", "/content.json"]) {
    assert.ok([401, 403, 404].includes((await get(path)).status), path);
  }
});

test("The editor requires the owner’s authenticated identity", async () => {
  const { get, put, read } = site();
  const signedOut = await get("/edit");
  assert.equal(signedOut.status, 200);
  const prompt = await signedOut.text();
  assert.match(prompt, /id="account"/);
  assert.match(prompt, /src="\/login.js"/);
  assert.match(await (await get("/account")).text(), /id="account"/);
  assert.ok(!prompt.includes(email));
  assert.doesNotMatch(prompt, /<form\b/i);
  assert.equal((await get("/edit", visitor)).status, 403);
  const signedIn = await get("/edit", owner);
  assert.equal(signedIn.status, 200);
  assert.match(await signedIn.text(), /<form\b/i);
  const draft = await read();
  for (const [identity, status] of [[{}, 401], [visitor, 403]]) {
    assert.equal((await get(api, identity)).status, status);
    assert.equal((await put(draft, {}, identity)).status, status);
  }
  for (const half of Object.keys(owner)) {
    const incomplete = { [half]: owner[half] };
    assert.ok([401,403].includes((await get(api, incomplete)).status));
    assert.ok([401,403].includes((await put(draft, {}, incomplete)).status));
  }
  assert.deepEqual(await read(), draft);
});

test("Client-supplied identity headers cannot authenticate an editor", async () => {
  const { get, put, read } = site();
  const forged = {
    "oai-authenticated-user-id": owner.id, "oai-authenticated-user-email": owner.email,
    "x-user-id": owner.id, "x-user-email": owner.email,
  };
  const draft = await read();
  assert.equal((await get(api, null, forged)).status, 401);
  assert.equal((await get("/editor.js", null, forged)).status, 401);
  assert.equal((await put(draft, forged, null)).status, 401);
  assert.equal((await put(draft, forged, visitor)).status, 403);
  assert.deepEqual(await read(), draft);
});

test("Writes require a matching origin, editor header and JSON", async () => {
  const { read, put } = site();
  const initial = await read();
  for (const headers of [{ Origin: "" }, { Origin: "https://other.example" }, { "X-Portfolio-Edit": "" }]) {
    assert.equal((await put(initial, headers)).status, 403);
  }
  assert.equal((await put(initial, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await put("{")).status, 400);
  assert.deepEqual(await read(), initial);
});

test("Invalid fields and CV uploads leave public content and the stored revision intact", async () => {
  const { read, put, cv } = site();
  const previous = await read();
  const previousCV = await cv();
  for (const change of [
    { content: {} },
    { content: { ...previous.content, projects: [] } },
    { content: { ...previous.content, contact: { ...previous.content.contact, foundation: "javascript:alert(1)" } } },
    { pdf: "not base64" },
    { pdf: Buffer.from("not a PDF").toString("base64") },
  ]) {
    assert.equal((await put({ ...previous, ...change })).status, 400);
  }
  assert.deepEqual(await read(), previous);
  assert.deepEqual(await cv(), previousCV);
});

test("Publishing persists after reload, escapes text and keeps the public email separate from sign-in", async () => {
  const { get, put, read } = site();
  const draft = await read();
  draft.content.profile.lead = "New & improved <em>profile</em>";
  draft.content.contact.email = visitor.email;
  assert.equal((await put(draft)).status, 200);
  const saved = await read();
  assert.notEqual(saved.revision, draft.revision);
  assert.deepEqual(saved.content, draft.content);
  const html = await (await get("/")).text();
  assert.match(html, /New &amp; improved &lt;em&gt;profile&lt;\/em&gt;/);
  assert.ok(html.includes("mailto:" + draft.content.contact.email));
  assert.ok(!html.includes(email));
  assert.equal((await put(saved, {}, visitor)).status, 403);
});

test("Conflicting first saves and subsequent stale tabs cannot overwrite a newer version", async () => {
  const { read, put } = site();
  const first = await read();
  const second = structuredClone(first);
  first.content.profile.location = "City one";
  second.content.profile.location = "City two";
  const replies = await Promise.all([put(first), put(second)]);
  assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
  const winner = await read();
  assert.deepEqual(winner.content, [first, second][replies.findIndex(r => r.ok)].content);
  const stale = structuredClone(winner);
  winner.content.profile.location = "City three";
  assert.equal((await put(winner)).status, 200);
  assert.equal((await put(stale)).status, 409);
  assert.deepEqual((await read()).content, winner.content);
});

test("Replacing the CV updates the public URL and later text-only saves retain that PDF", async () => {
  const { read, put, cv } = site();
  // A trailing newline changes the bytes without invalidating the original PDF.
  const replacement = Buffer.concat([await cv(), Buffer.from("\n")]);
  const original = await read();
  assert.equal((await put({ ...original, pdf: replacement.toString("base64") })).status, 200);
  assert.deepEqual(await cv(), replacement);
  const next = await read();
  assert.notEqual(next.revision, original.revision);
  next.content.profile.location = "Lilongwe, Malawi";
  assert.equal((await put(next)).status, 200);
  assert.deepEqual(await cv(), replacement);
});

test("The editor fails closed without configuration and pins the site identity after publication", async () => {
  const missing = { BUCKET:memoryR2(), USER:owner };
  const req = new Request(base+api);
  assert.equal((await worker.fetch(req,missing)).status,403);
  const {read,put,get} = site();
  const data = await read();
  assert.equal((await put(data)).status,200);
  const mismatch = {...owner,id:"someone-else"};
  assert.equal((await get(api,mismatch)).status,403);
  assert.equal((await get("/editor.js",mismatch)).status,403);
  const script = await get("/editor.js",owner);
  assert.equal(script.status,200);
  assert.match(script.headers.get("cache-control"),/no-store/);
  assert.doesNotMatch(await script.text(),/PORTFOLIO_EDITOR_EMAIL|owner@example.org/);
});
test("Untrusted content never becomes an iframe source or executable code", async () => {
  const { read, put, get } = site();
  const data = await read();
  data.content.projects[0].body = '## My story\n\n</p><iframe src="https://other.example"></iframe>';
  assert.equal((await put(data)).status,200);
  const response = await get("/");
  assert.match(response.headers.get("content-security-policy"),/frame-ancestors 'none'/);
  const html = await response.text();
  assert.ok(html.includes("&lt;iframe"));
  assert.ok(!html.includes("<iframe"));
  assert.ok(html.includes('href="/edit"'));
});

test("The request size guard still protects the stored version", async () => {
  const { read, put } = site();
  const before = await read();
  const draft = structuredClone(before);
  draft.content.projects[0].body = "x".repeat(5 * 1024 * 1024);
  assert.equal((await put(draft)).status,413);
  assert.deepEqual(await read(),before);
});

test("Bundled photos are public only while published and can be restored from a backup", async () => {
  const { get, read, put, upload } = site();
  const draft = await read();
  const photos = draft.content.about.photos;
  assert.ok(photos.length > 0);
  const backup = new Map();
  for (const { id } of photos) {
    const response = await get("/photos/" + id);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/webp");
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(createHash("sha256").update(bytes).digest("hex"), id);
    backup.set(id, bytes);
  }
  delete draft.content.about.photos;
  assert.equal((await put(draft)).status, 200);
  for (const [id, bytes] of backup) {
    assert.equal((await get("/photos/" + id)).status, 404);
    const result = await upload(bytes, owner);
    assert.equal(result.status, 201);
    assert.equal((await result.json()).id, id);
    assert.equal((await get("/photos/" + id)).status, 404);
  }
  const restored = await read();
  restored.content.about.photos = photos;
  assert.equal((await put(restored)).status, 200);
  for (const [id, bytes] of backup) {
    const response = await get("/photos/" + id);
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  }
});

test("Photo uploads require the owner, remain private until publication and disappear on removal", async () => {
  const { get, read, put, upload } = site();
  const image = Buffer.from("UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoDAAIAAgA0JaACdLoAA5gA/u8pR8TxdvIb/6MP/xpH/GkfDmAAAA==","base64");
  const add = (user,headers={}) => upload(image, user, headers);
  assert.equal((await add({})).status,401);
  assert.equal((await add(visitor)).status,403);
  assert.equal((await add(owner,{Origin:"https://foreign.example"})).status,403);
  assert.equal((await add(owner,{"X-Portfolio-Edit":""})).status,403);
  const added = await add(owner);
  assert.equal(added.status,201);
  const {id} = await added.json();
  const path = "/photos/"+id;
  assert.equal((await get(path)).status,404);
  const data = await read();
  const original = structuredClone(data.content);
  delete original.about.photos;
  const photo = {id,alt:'Science team "in class"',caption:"<script>test</script>"};
  const group = data.content;
  for (const record of [group.profile, group.projects[0], group.highlights[0], group.roles[0], group.experience, group.about, group.contact]) {
    record.photos=[photo];
  }
  data.content.about.photos=[{...photo,id:"1".repeat(64)}];
  assert.equal((await put(data)).status,400);
  data.content.about.photos=[{...photo,alt:""}];
  assert.equal((await put(data)).status,400);
  data.content.about.photos=[photo];
  const saved = await put(data);
  assert.equal(saved.status,200);
  const html = await (await get("/")).text();
  assert.equal(html.split('src="'+path+'"').length-1,7);
  assert.ok(!html.includes("<script>test</script>"));
  assert.ok(html.includes("Science team &quot;in class&quot;"));
  assert.ok(!html.includes("microscope.webp"));
  assert.ok(!html.includes("outreach.webp"));
  const photoRequest = await get(path);
  assert.equal(photoRequest.status,200);
  assert.equal(photoRequest.headers.get("content-type"),"image/webp");
  assert.deepEqual(Buffer.from(await photoRequest.arrayBuffer()),image);
  const cached = {"if-none-match":photoRequest.headers.get("etag")};
  assert.equal((await get(path,null,cached)).status,304);
  const revision = (await saved.json()).revision;
  assert.equal((await put({content:original,revision})).status,200);
  assert.equal((await get(path,null,cached)).status,404);
  const reset = await (await get("/")).text();
  assert.ok(reset.includes("microscope.webp") && reset.includes("outreach.webp"));
});
