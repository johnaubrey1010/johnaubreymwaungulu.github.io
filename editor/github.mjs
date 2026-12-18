import { editorPath, origin, owner, repo, siteRoot } from "./github-site.mjs";
import { createGithubClient } from "./github-api.mjs";
import { githubEditor } from "./github-publish.mjs";
import { startEditor } from "./ui.mjs";
import { validate } from "./schema.mjs";
import template from "./page.html";

const byId = id => document.getElementById(id);
const form = byId("connect");
const token = byId("token");
const submit = form.querySelector("button");
const status = byId("connection-status");

// A personal Pages origin can be shared by project sites. Keep the editor at
// the canonical path, out of embedded frames, with no credentials on disk.
function enable(ready) {
  token.disabled = submit.disabled = !ready;
}
function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle("error", error);
}

let cvUrl;
function published(commit, cv) {
  const deployment = byId("deployment");
  deployment.href = "https://github.com/" + repo + "/actions?query=branch%3Amain";
  deployment.textContent = "Check GitHub deployment";
  deployment.hidden = false;
  byId("site").href = siteRoot + "?v=" + commit.slice(0, 12);
  if (cv) {
    if (cvUrl) URL.revokeObjectURL(cvUrl);
    cvUrl = URL.createObjectURL(new Blob([cv], {type:"application/pdf"}));
    byId("current-cv").href = cvUrl;
  }
}

async function open(event) {
  event.preventDefault();
  if (token.disabled) return;
  enable(false);
  message("Checking your GitHub account…");
  try {
    const client = createGithubClient(token.value);
    token.value = "";
    const content = validate(await client.load());
    byId("access").remove();
    byId("logout").hidden = false;
    byId("editing").hidden = false;
    await startEditor(githubEditor(client, template, content, published));
    byId("editing").querySelector("h1").focus();
  } catch (error) {
    token.value = "";
    enable(true);
    message(error.message || "Unable to connect. Please try again.", true);
    token.focus();
  }
}

if (location.origin === origin && location.pathname === editorPath + "index.html" && window.top === window) {
  location.replace(editorPath);
} else if (location.origin === origin && location.pathname === editorPath && window.top === window) {
  byId("github-owner").textContent = owner;
  const setup = new URL(byId("token-setup").href);
  setup.searchParams.set("target_name", owner);
  byId("token-setup").href = setup.href;
  form.addEventListener("submit", open);
  enable(true);
  window.addEventListener("pagehide", () => {
    token.value = "";
    document.body.hidden = true;
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });
} else {
  message("Open the editor directly at " + origin + editorPath + ".", true);
}
