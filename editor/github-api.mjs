// All network paths are built here. A signed-in user cannot choose another
// account, repository, branch or API host through editable portfolio content.
import { owner, ownerId, repo, repositoryId } from "./github-site.mjs";
const repoPath = "/repos/" + repo;
// The server's implicit commit identity may contain a private account email.
const identity = { name: "John Aubrey Mwaungulu", email: ownerId + "+" + owner + "@users.noreply.github.com" };
const contentPath = "edit/content.json";
const cvPath = "john-aubrey-mwaungulu-cv.pdf";
const photoPath = /^photos\/[a-f0-9]{64}\.(?:webp|jpg)$/;
const isMedia = path => typeof path === "string" && (path === cvPath || photoPath.test(path));
const allowed = path => path === "index.html" || path === contentPath || isMedia(path);
const stale = () => Error("The GitHub version changed. Export this draft, then reload and check the latest version.");
const incomplete = () => Error("GitHub returned an incomplete portfolio. Check the repository and try again.");

function validSha(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{40}$/.test(value)) throw incomplete();
  return value;
}

// SHA-1 here is the Git object identifier. Compare locally so repeated saves
// and restored backups don't upload unchanged photos over a mobile connection.
async function blobId(bytes) {
  const header = new TextEncoder().encode("blob " + bytes.length + "\0");
  const data = new Uint8Array(header.length + bytes.length);
  data.set(header);
  data.set(bytes, header.length);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", data));
  return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
}

function base64(bytes) {
  let binary = "";
  for (let pos = 0; pos < bytes.length; pos += 16384) {
    binary += String.fromCharCode(...bytes.subarray(pos, pos + 16384));
  }
  return btoa(binary);
}

function apiError(response) {
  const { status, headers } = response;
  if (status === 429 || (status === 403 && (headers.get("x-ratelimit-remaining") === "0" || headers.has("retry-after")))) {
    return Error("GitHub is limiting requests. Wait a few minutes before retrying. Export your draft before closing this tab.");
  }
  if (status === 401) return Error("GitHub could not verify the token. Check whether it expired or was revoked.");
  if (status === 403 || status === 404) {
    return Error("GitHub denied access. Check that the token has Contents read and write access to this portfolio repository.");
  }
  if (status === 409 || status === 422) return stale();
  return Error("GitHub could not confirm this request. Check the repository before retrying.");
}

export function createGithubClient(token, fetchImpl = globalThis.fetch.bind(globalThis)) {
  token = typeof token === "string" ? token.trim() : "";
  if (!/^github_pat_[A-Za-z0-9_]+$/.test(token)) throw Error("Use a fine-grained GitHub token for this portfolio.");
  let snapshot;
  let publishing = false;

  async function request(path, method = "GET", body) {
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2026-03-10",
    };
    if (body) headers["Content-Type"] = "application/json";
    let response;
    try {
      response = await fetchImpl("https://api.github.com" + path, {
        method, headers, body: JSON.stringify(body), redirect: "error",
        credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
      });
    } catch {
      throw Error("GitHub did not respond. Check your connection and the latest version before retrying.");
    }
    if (!response.ok) throw apiError(response);
    try { return await response.json(); }
    catch { throw incomplete(); }
  }

  const git = (path, method, body) => request(repoPath + "/git/" + path, method, body);
  async function head() {
    const ref = await git("ref/heads/main");
    return validSha(ref?.object?.sha);
  }

  async function readBlob(sha) {
    const file = await git("blobs/" + validSha(sha));
    if (file?.encoding !== "base64" || typeof file.content !== "string") throw incomplete();
    try { return Uint8Array.from(atob(file.content), ch => ch.charCodeAt(0)); }
    catch { throw incomplete(); }
  }

  async function load() {
    if (publishing) throw Error("Wait for publishing to finish.");
    snapshot = undefined;
    const user = await request("/user");
    if (user?.id !== ownerId) throw Error("Only the portfolio owner can edit this site.");
    const project = await request(repoPath);
    if (project?.id !== repositoryId || project.owner?.id !== ownerId ||
        project.full_name !== repo || !project.permissions?.push) {
      throw Error("Use the owner’s account with write access to the portfolio repository.");
    }

    const commit = await head();
    const info = await git("commits/" + commit);
    const tree = validSha(info?.tree?.sha);
    const listing = await git("trees/" + tree + "?recursive=1");
    if (listing?.truncated || !Array.isArray(listing?.tree)) throw incomplete();
    const files = new Map();
    for (const entry of listing.tree) {
      if (entry.type === "blob" && allowed(entry.path)) files.set(entry.path, validSha(entry.sha));
    }
    const bytes = await readBlob(files.get(contentPath));
    let content;
    try { content = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes)); }
    catch { throw incomplete(); }
    snapshot = { commit, tree, files };
    return content;
  }

  function hasFile(path) {
    return isMedia(path) && Boolean(snapshot?.files.has(path));
  }

  async function readFile(path) {
    if (!hasFile(path)) throw Error("This portfolio file is unavailable. Check the latest published version.");
    return readBlob(snapshot.files.get(path));
  }

  async function publish(files) {
    if (!snapshot) throw Error("Sign in to GitHub to publish.");
    if (publishing) throw Error("Wait for publishing to finish.");
    if (!(files instanceof Map) || !files.has("index.html") || !files.has(contentPath)) throw incomplete();
    const entries = [...files];
    for (const [path, bytes] of entries) {
      if (!allowed(path) || !(bytes instanceof Uint8Array) || !bytes.length) throw Error("Invalid portfolio file.");
    }

    publishing = true;
    try {
      const base = snapshot;
      if (await head() !== base.commit) throw stale();
      const changes = [];
      for (const [path, bytes] of entries) {
        const sha = await blobId(bytes);
        if (sha === base.files.get(path)) continue;
        const blob = await git("blobs", "POST", { encoding: "base64", content: base64(bytes) });
        if (blob?.sha !== sha) throw incomplete();
        changes.push({ path, type: "blob", mode: "100644", sha });
      }
      if (!changes.length) return base.commit;
      const tree = validSha((await git("trees", "POST", { base_tree: base.tree, tree: changes }))?.sha);
      const commit = validSha((await git("commits", "POST", {
        message: "Update public portfolio", tree, parents: [base.commit], author: identity, committer: identity,
      }))?.sha);
      // GitHub rejects competing commits that arrived after our head check.
      // Only this final fast-forward makes the whole revision live.
      const updated = await git("refs/heads/main", "PATCH", { sha: commit, force: false });
      if (updated?.object?.sha !== commit) throw incomplete();
      const next = new Map(base.files);
      for (const change of changes) next.set(change.path, change.sha);
      snapshot = { commit, tree, files: next };
      return commit;
    } finally {
      publishing = false;
    }
  }

  return { load, hasFile, readFile, publish };
}
