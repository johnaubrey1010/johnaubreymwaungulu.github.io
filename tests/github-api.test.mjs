import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createGithubClient } from "../editor/github-api.mjs";

const repo = "johnaubreymwaungulu/johnaubreymwaungulu.github.io";
const origin = "https://api.github.com";
const git = "/repos/" + repo + "/git/";
const id = 159120203;
const content = "edit/content.json";
const cv = "john-aubrey-mwaungulu-cv.pdf";
const photo = "photos/" + "a".repeat(64) + ".webp";
const bytes = text => new TextEncoder().encode(text);
const ref = sha => ({ object: { sha } });
const objectId = (type, data) => createHash("sha1").update(type + " " + data.length + "\0").update(data).digest("hex");
const page = value => new Map([
  ["index.html", bytes("<h1>" + value + "</h1>")],
  [content, bytes(JSON.stringify({ title: value }))],
]);

// A local Git object store. No GitHub connection or account credentials.
function fixture() {
  const requests = [];
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const seed = new Map([...page("Blantyre 🌿"), [cv, bytes("initial CV")], [photo, bytes("photo")]]);
  const tree = [];
  for (const [path, data] of seed) {
    const sha = objectId("blob", data);
    blobs.set(sha, data);
    tree.push({ type: "blob", path, sha });
  }
  const initial = "1".repeat(40);
  const root = "2".repeat(40);
  trees.set(root, tree);
  commits.set(initial, root);
  const state = {
    requests, initial, root, head: initial, user: {id},
    project: { id:1501804461, owner: {id}, permissions: {push: true}, full_name: repo },
  };

  async function transport(url, options) {
    const path = new URL(url).pathname;
    const method = options.method;
    const body = options.body && JSON.parse(options.body);
    requests.push({path, method, body});
    if (!url.startsWith(origin + "/") || options.redirect !== "error" || options.credentials !== "omit" ||
        options.cache !== "no-store" || options.referrerPolicy !== "no-referrer" ||
        !options.headers.Authorization.startsWith("Bearer github_pat_") || url.includes("github_pat_") ||
        options.body?.includes("github_pat_")) {
      throw Error("Unexpected request settings.");
    }
    if (state.failure) {
      const failure = state.failure(path, method);
      if (failure) return failure;
    }
    const sha = path.split("/").at(-1);
    if (path === "/user") return Response.json(state.user);
    if (path === "/repos/" + repo) return Response.json(state.project);
    if (path === git + "ref/heads/main") return Response.json(ref(state.head));
    if (method === "GET") {
      if (path === git + "commits/" + sha) return Response.json({ tree: { sha: commits.get(sha) } });
      if (url === origin + git + "trees/" + sha + "?recursive=1") return Response.json({ tree: trees.get(sha) });
      if (path === git + "blobs/" + sha) {
        return Response.json({ encoding: "base64", content: Buffer.from(blobs.get(sha)).toString("base64") + "\n" });
      }
    }
    if (method === "POST" && path === git + "blobs") {
      const data = Buffer.from(body.content, body.encoding);
      const key = objectId("blob", data);
      blobs.set(key, data);
      return Response.json({sha:key}, {status:201});
    }
    if (method === "POST" && path === git + "trees") {
      const next = new Map(trees.get(body.base_tree).map(entry => [entry.path, entry]));
      for (const entry of body.tree) next.set(entry.path, entry);
      const key = objectId("tree", JSON.stringify(body));
      trees.set(key, [...next.values()]);
      return Response.json({sha:key}, {status:201});
    }
    if (method === "POST" && path === git + "commits") {
      const key = objectId("commit", JSON.stringify(body));
      commits.set(key, body.tree);
      return Response.json({sha:key}, {status:201});
    }
    if (method === "PATCH" && path === git + "refs/heads/main") {
      state.head = body.sha;
      return Response.json(ref(state.head));
    }
    return new Response(null, {status:404});
  }
  state.client = createGithubClient("github_pat_" + "fixture", transport);
  return state;
}

test("Owner reads a pinned revision and publishes only changed files in one fast-forward", async () => {
  const state = fixture();
  const {client, requests} = state;
  assert.deepEqual(await client.load(), {title:"Blantyre 🌿"});
  assert.equal(client.hasFile(cv), true);
  assert.equal(client.hasFile(photo), true);
  assert.equal(client.hasFile("edit/content.json"), false);
  assert.deepEqual(await client.readFile(cv), bytes("initial CV"));

  const jpg = "photos/" + "c".repeat(64) + ".jpg";
  const files = page("John’s work");
  files.set(cv, new Uint8Array([64,0,255,8,0]).subarray(1,4));
  files.set(jpg, new Uint8Array(17000).fill(42));
  files.set(photo, bytes("photo"));
  const result = await client.publish(files);
  assert.equal(state.head, result);
  assert.notEqual(result, state.initial);
  const writes = requests.filter(r => r.method !== "GET");
  assert.equal(writes.length, 7);
  const [tree, commit, update] = writes.slice(-3);
  assert.equal(tree.body.base_tree, state.root);
  assert.deepEqual(tree.body.tree.map(x=>x.path), ["index.html", content, cv, jpg]);
  assert.ok(tree.body.tree.every(x => x.mode === "100644" && x.type === "blob"));
  assert.deepEqual(commit.body.parents, [state.initial]);
  assert.deepEqual(commit.body.committer, commit.body.author);
  assert.equal(commit.body.author.email, "159120203+johnaubreymwaungulu@users.noreply.github.com");
  assert.deepEqual(update.body, {sha:result, force:false});
  assert.ok(client.hasFile(jpg));
  assert.deepEqual(await client.readFile(jpg), files.get(jpg));
  assert.deepEqual(await client.readFile(cv), files.get(cv));

  assert.equal(await client.publish(files), result);
  assert.equal(requests.filter(r => r.method !== "GET").length, writes.length);
  await client.publish(page("Next"));
  assert.deepEqual(requests.at(-2).body.parents, [result]);
  assert.deepEqual(await client.load(), {title:"Next"});
  assert.deepEqual(await client.readFile(jpg), files.get(jpg));
});

test("Rejects wrong identities, repositories, permissions and uninitialised writes", async () => {
  assert.throws(() => createGithubClient(""), /fine-grained/);
  for (const mutate of [
    s => s.user.id++,
    s => s.project.owner.id++,
    s => s.project.id++,
    s => s.project.full_name = "other/repository",
    s => s.project.permissions.push = false,
  ]) {
    const s = fixture();
    mutate(s);
    await assert.rejects(s.client.load(), /owner/);
    await assert.rejects(s.client.publish(page("New")), /Sign in/);
    assert.ok(s.requests.every(r => r.method === "GET" && !r.path.startsWith(git)));
  }
});

test("Allows only known public assets and the two required page files", async () => {
  const {client,requests} = fixture();
  await client.load();
  const count = requests.length;
  for (const path of ["edit/login.js", "edit/../cv.pdf", "/index.html", ".github/workflows/test.yml", photo + ".html", 42]) {
    assert.equal(client.hasFile(path), false);
    await assert.rejects(client.readFile(path), /unavailable/);
    await assert.rejects(client.publish(page("New").set(path, bytes("data"))), /Invalid/);
  }
  await assert.rejects(client.publish(new Map()), /incomplete/);
  await assert.rejects(client.publish(page("New").set(cv, null)), /Invalid/);
  assert.equal(requests.length, count);
});

test("Stale edits and a conflicting final ref update never overwrite a newer commit", async () => {
  const s = fixture();
  await s.client.load();
  s.head = "d".repeat(40);
  await assert.rejects(s.client.publish(page("New")), /version changed/);
  assert.ok(s.requests.every(r => r.method === "GET"));
  s.head = s.initial;
  s.failure = (_, method) => method === "PATCH" && new Response(null, {status:422});
  await assert.rejects(s.client.publish(page("Changes").set(cv, bytes("update"))), /version changed/);
  assert.equal(s.head, s.initial);
  assert.deepEqual(await s.client.readFile(cv), bytes("initial CV"));
});

test("GitHub and network errors never expose a raw response or publish a partial edit", async () => {
  for (const [status, expected, headers] of [
    [401, /token/], [403, /denied/], [403, /limiting/, {"x-ratelimit-remaining":"0"}],
    [429, /limiting/], [503, /could not confirm/], [0, /connection/],
  ]) {
    const s = fixture();
    await s.client.load();
    s.failure = (_, method) => {
      if (method !== "POST") return;
      if (!status) throw Error("sensitive network detail");
      return new Response("sensitive server trace", {status,headers});
    };
    await assert.rejects(s.client.publish(page("New")), e => expected.test(e.message) && !e.message.includes("sensitive"));
    assert.equal(s.head,s.initial);
    assert.ok(!s.requests.some(r => r.method === "PATCH"));
  }
});
