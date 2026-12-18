// Exercise the deployed bundle against a disposable test bucket without network access.
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import worker from "../dist/server/index.js";
import {memoryR2} from "./bucket.mjs";

const base = "https://portfolio.example";
const env = { PORTFOLIO_EDITOR_EMAIL:"owner@example.org", BUCKET:memoryR2() };
const call = (path, opts={}) => worker.fetch(new Request(new URL(path,base), {
  ...opts, headers:{ "Origin":base, ...opts.headers },
}),{ ...env, USER:{ id:"local-user", email:env.PORTFOLIO_EDITOR_EMAIL } });
const html = await (await call("/edit")).text();
const script = await (await call("/editor.js")).text();
const {window} = new JSDOM(html, {url:base+"/edit",runScripts:"outside-only"});
const {document} = window;
const tick = () => new Promise(resolve=>setTimeout(resolve,10));
const writes = [];
const localFetch = (path, options) => {
  if (options?.method === "PUT") writes.push({path, bytes:Buffer.byteLength(options.body)});
  return call(path, options);
};
Object.assign(window,{fetch:localFetch,structuredClone,TextEncoder,TextDecoder,confirm:()=>true});
window.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
window.HTMLDialogElement.prototype.close = function() { this.open = false; };
window.eval(script);
await tick();
const find = selector=>document.querySelector(selector);
assert.ok(!find("#workspace").hidden,find("#feedback").textContent);

// Check all sections, including the collapsed entries and optional website fields.
const controls = document.querySelectorAll('textarea,input:not([type]),input[type="text"],input[type="email"],input[type="url"]');
assert.ok(controls.length > 0);
for (const input of controls) {
  assert.ok(!input.hasAttribute("maxlength"), input.name + " has a character limit");
}

// Exercise long text in multiple sections and the former combined 256 KiB limit.
// Distinct start and end markers also detect accidental truncation in rendered HTML.
function prose(field, length) {
  return "Start " + field + ". " + "Science clubs in Malawi. ".repeat(Math.ceil(length/25)) + "End " + field + ".";
}
const edits = {
  "profile.lead":prose("profile.lead",1000),
  "projects.0.summary":prose("projects.0.summary",9000),
  "projects.0.body":prose("projects.0.body",260000),
  "experience.intro":prose("experience.intro",1100),
  "contact.intro":prose("contact.intro",1100),
};
for (const key of ["intro","bio","education","training","tools","languages","interests"]) {
  edits["about."+key] = prose("about."+key,2000);
}
for (const [name,value] of Object.entries(edits)) {
  const input = find('[name="'+name+'"]');
  assert.ok(input,"Missing field " + name);
  input.value = value;
  input.dispatchEvent(new window.Event("input",{bubbles:true}));
}
function assertRendered(html, stage) {
  for (const [name,value] of Object.entries(edits)) {
    assert.ok(html.includes(value), stage + " truncated or changed " + name);
  }
}
find("#preview").click();
assert.ok(find("#viewer").open,find("#feedback").textContent);
assertRendered(find("iframe").srcdoc,"Preview");
assert.equal(writes.length,0);
find("#close").click();
find("#apply").click();
await tick();
assert.ok(find("#feedback").textContent.includes("Published."),find("#feedback").textContent);
assert.equal(writes.length,1);
assert.equal(writes[0].path,"/api/portfolio");
assert.ok(writes[0].bytes > 256 * 1024);

const readback = await call("/api/portfolio");
assert.equal(readback.status,200);
const {content} = await readback.json();
for (const [name,value] of Object.entries(edits)) {
  const stored = name.split(".").reduce((record, key) => record[key], content);
  assert.ok(stored === value, name + " did not round-trip exactly");
  assert.ok(stored.endsWith("End " + name + "."));
  assert.ok(find('[name="'+name+'"]').value === value, "Editor altered " + name + " after saving");
}
const publicPage = await worker.fetch(new Request(base+"/"),env);
assert.equal(publicPage.status,200);
assertRendered(await publicPage.text(),"Public page");
window.close();
console.log("Bundled editor and API passed with a single " + writes[0].bytes + "-byte update.");
