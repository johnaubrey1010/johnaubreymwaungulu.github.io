import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { cvPath, githubPage, githubPreview } from "../editor/github-page.mjs";
import { githubEditor } from "../editor/github-publish.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url));
const siteRoot = "/";
const template = read("editor/page.html").toString();
const initial = JSON.parse(read("docs/edit/content.json"));
const pathFor = id => "photos/" + id + ".webp";
const toText = bytes => new TextDecoder().decode(bytes);

function fixture() {
  const calls = [];
  const paths = new Map(initial.about.photos.map(({id}) => [pathFor(id),read("initial-photos/" + id + ".webp")]));
  paths.set(cvPath,read("source/" + cvPath));
  const client = {
    hasFile:path => paths.has(path),
    readFile:path => paths.get(path),
    async publish(files) {
      calls.push(files);
      for (const [path, bytes] of files) paths.set(path,bytes);
      return "a".repeat(40);
    },
  };
  return {calls, paths, adapter:githubEditor(client,template,initial,()=>{})};
}

test("The public page links to the gated GitHub editor and matches the built site", () => {
  const html = githubPage(template,initial,pathFor);
  assert.equal(read("docs/index.html").toString(), html);
  assert.ok(html.includes('href="edit/"'));
  const { document } = new JSDOM(read("docs/edit/index.html").toString()).window;
  const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  assert.match(policy, /connect-src https:\/\/api\.github\.com;/);
  assert.match(policy, /form-action 'none'/);
  assert.equal(document.querySelector("#token").type,"password");
  assert.equal(document.querySelector("#token").name,"");
  assert.equal(document.querySelector("#token").disabled,true);
  assert.equal(document.querySelector("#editing").hidden,true);
  assert.doesNotMatch(document.querySelector("iframe").getAttribute("sandbox"), /allow-same-origin/);
  const js = read("docs/edit/editor.js").toString();
  assert.doesNotMatch(js,/localStorage|sessionStorage|document\.cookie|github_pat_[a-zA-Z0-9_]{16}/);
});

test("Editor navigation and assets stay under the renamed GitHub project path", () => {
  const home = "https://johnaubreymwaungulu.github.io" + siteRoot;
  const url = home + "edit/";
  const {document} = new JSDOM(read("docs/edit/index.html").toString(), {url}).window;
  assert.equal(document.querySelector("#site").href,home);
  assert.equal(document.querySelector("#logout").href,url);
  assert.equal(document.querySelector("#current-cv").href,home + cvPath);
  assert.equal(document.querySelector("script").src.split("?")[0],url + "editor.js");
  assert.equal(document.querySelector("link[rel=stylesheet]").href.split("?")[0],url + "editor.css");
  assert.equal(document.querySelector("img").src,home + "assets/mark.svg");
  assert.match(document.querySelector(".guide").textContent,/johnaubreymwaungulu\.github\.io/);
  const {adapter} = fixture();
  const {document:preview} = new JSDOM(adapter.preview(initial, "", adapter.media.path, ""), {url}).window;
  assert.equal(preview.querySelector("a[download]").href,home + cvPath);
  assert.equal(preview.querySelector(".work-gallery img").src,home + pathFor(initial.about.photos[0].id));
});

test("Preview resolves site styles, photos and a replacement PDF from the nested editor", () => {
  const html = githubPreview(template, initial, "blob:temporary", id=>siteRoot+pathFor(id));
  const {document} = new JSDOM(html).window;
  assert.equal(document.querySelector("script").getAttribute("src"), siteRoot + "portfolio.js");
  assert.equal(document.querySelector("link[rel=stylesheet]").getAttribute("href"), siteRoot + "styles.css");
  assert.equal(document.querySelectorAll('a[href="blob:temporary"]').length, 2);
  assert.ok([...document.querySelectorAll("img")].every(el=>el.getAttribute("src").startsWith(siteRoot)));
  assert.equal(document.querySelectorAll('a[download="' + cvPath + '"]').length,2);
  assert.equal(document.querySelector('[href="edit/"]'),null);
});

test("A single publication includes long escaped text, CV and referenced photos only", async () => {
  const { adapter, calls, paths } = fixture();
  const content = structuredClone(await adapter.load());
  const caption = 'Lab <script>alert("test")</script>';
  content.projects[0].body = "Outreach in Malawi. ".repeat(16000) + "Final paragraph.";
  const photo = content.about.photos[0];
  const image = await adapter.media.readPhoto(photo.id);
  paths.delete(pathFor(photo.id));
  content.profile.photos = [{...photo,caption}];
  const pdf = Buffer.from(await adapter.readCV()).toString("base64");
  await adapter.saveTogether(content,pdf,new Map([[photo.id,image],["irrelevant",image]]),()=>{});
  assert.equal(calls.length,1);
  assert.deepEqual([...calls[0].keys()].sort(),["edit/content.json","index.html",cvPath,pathFor(photo.id)].sort());
  const html = toText(calls[0].get("index.html"));
  assert.ok(html.includes(content.projects[0].body));
  assert.ok(html.includes("&lt;script&gt;") && !html.includes(caption));
  assert.deepEqual(JSON.parse(toText(calls[0].get("edit/content.json"))),content);
  assert.equal(Buffer.from(calls[0].get(cvPath)).toString("base64"),pdf);
  await adapter.saveTogether(initial,"",new Map(),()=>{});
  assert.deepEqual([...calls[1].keys()].sort(),["edit/content.json","index.html"]);
});

test("Invalid, missing and changed photo bytes and invalid PDFs do not reach GitHub", async () => {
  const {adapter, paths, calls} = fixture();
  const photo = initial.about.photos[0];
  await assert.rejects(adapter.saveTogether(initial,"",new Map([[photo.id,new Blob(["tampered"])]]),()=>{}),/photo/);
  await assert.rejects(adapter.saveTogether(initial,"ZmFrZQ==",new Map(),()=>{}),/PDF/);
  paths.delete(pathFor(photo.id));
  await assert.rejects(adapter.saveTogether(initial,"",new Map(),()=>{}), /missing/);
  assert.equal(calls.length,0);
});

test("The editor accepts only the current account site and rejects its previous address", () => {
  const oldLogin = "johnaubrey1010";
  const newLogin = "johnaubreymwaungulu";
  const oldHome = "https://" + oldLogin + ".github.io/" + newLogin + ".github.io/";
  const newHome = "https://" + newLogin + ".github.io/";
  const gate = read("docs/edit/index.html").toString();
  const script = read("docs/edit/editor.js").toString();
  assert.ok(!gate.includes(oldLogin) && !script.includes(oldLogin));
  for (const [url,login] of [
    [oldHome + "edit/",null],
    [newHome + "edit/",newLogin],
    [newHome + "edit/?owner=unknown",newLogin],
    [newHome + "different/edit/",null],
    ["https://other.github.io/edit/",null],
    ["https://" + newLogin + ".github.io.example.org/edit/",null],
  ]) {
    const {window} = new JSDOM(gate,{url,runScripts:"outside-only"});
    try {
      window.eval(script);
      const find = id => window.document.getElementById(id);
      assert.equal(find("token").disabled,!login,url);
      if (login) {
        assert.equal(find("github-owner").textContent,login);
        assert.equal(new URL(find("token-setup").href).searchParams.get("target_name"),login);
        assert.equal(find("site").href,newHome);
      }
    } finally {
      window.close();
    }
  }
});
