import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {photoControls} from "../editor/photo-controls.mjs";

const {window} = new JSDOM('<form id="fields"></form>');
Object.assign(globalThis,{window, document:window.document});
const form = document.querySelector("form");
const profile = {};
const locks = [];
let edits = 0;
const media = {
  src: id => "blob:" + id,
  busy: value => locks.push(value),
  async add(file) {
    if (file.name === "bad.jpg") throw Error("Image could not be decoded.");
    return file.name[0].repeat(64);
  },
};
const photo = (name, type = "image/jpeg") => new window.File(["test"],name,{type});
const root = photoControls(profile,"profile",()=>{edits++},media);
const projects = photoControls({},"projects",()=>{},media);
form.append(root,projects);
const find = selector => root.querySelector(selector);
const pick = async (input,...files) => {
  Object.defineProperty(input,"files",{value:files,configurable:true});
  input.dispatchEvent(new window.Event("change"));
  await new Promise(resolve => setImmediate(resolve));
};
const edit = (input,value) => {
  input.value = value;
  input.dispatchEvent(new window.Event("input",{bubbles:true}));
};
const click = label => {
  const buttons = [...root.querySelectorAll("button")];
  buttons.find(btn => btn.textContent===label && !btn.disabled).click();
};

const add = find('input[type="file"][multiple]');
assert.equal(add.accept, "image/jpeg,image/png,image/webp");
assert.equal(edits,0);
assert.equal(profile.photos,undefined);
assert.ok(form.checkValidity());
await pick(add,photo("a.jpg"),photo("b.png","image/png"));
assert.deepEqual(locks,[true,false]);
assert.equal(edits,1);
assert.deepEqual(profile.photos.map(p=>p.id),["a".repeat(64),"b".repeat(64)]);
assert.equal(find("legend").textContent,"Homepage photo");
assert.equal(find("img").src,media.src(profile.photos[0].id));
assert.equal(document.activeElement,find("textarea[required]"));
assert.ok(!form.checkValidity());
edit(find("textarea[required]"),"   ");
assert.ok(!find("textarea").checkValidity());
edit(find("textarea[required]"),"First scene");
edit(find("textarea:not([required])"),"January fair");
edit(find(".photo-card:last-child textarea"),"Second scene");
assert.equal(find("img").alt,"First scene");
assert.equal(profile.photos[0].caption,"January fair");
assert.ok(form.checkValidity());

click("Move down");
assert.equal(profile.photos[0].alt,"Second scene");
assert.equal(profile.photos[1].caption,"January fair");
click("Move up");
assert.equal(profile.photos[0].alt,"First scene");
await pick(find("input[type=file]:not([multiple])"),photo("c.webp","image/webp"));
assert.deepEqual(profile.photos[0],{id:"c".repeat(64),alt:"First scene",caption:"January fair"});
const old = structuredClone(profile);
const previousEdits = edits;
await pick(find("input[type=file]:not([multiple])"),photo("bad.jpg"));
assert.deepEqual(profile,old);
assert.equal(find(".photo-error").textContent,"Image could not be decoded.");
await pick(add,photo("d.jpg"),photo("bad.jpg"));
assert.deepEqual(profile,old);
await pick(add,photo("bad.svg","image/svg+xml"));
assert.match(find(".photo-error").textContent,/JPEG/);
await pick(add,photo("c.webp","image/webp"));
assert.match(find(".photo-error").textContent,/already/);
await pick(add,...Array(11).fill(photo("d.jpg")));
assert.match(find(".photo-error").textContent,/12/);
assert.equal(edits,previousEdits);
assert.deepEqual(profile,old);

await pick(projects.querySelector("input[multiple]"),photo("f.jpg"));
assert.equal(projects.querySelector("legend").textContent,"Project cover");
const ids = [...document.querySelectorAll("[id]")].map(n=>n.id);
assert.equal(ids.length,new Set(ids).size);
for (const input of form.querySelectorAll("textarea")) {
  assert.equal(input.labels.length,1);
  assert.ok(!input.hasAttribute("maxlength"));
}
for (const button of form.querySelectorAll("button")) assert.equal(button.type,"button");
window.confirm = () => false;
click("Remove");
assert.deepEqual(profile,old);
window.confirm = () => true;
click("Remove");
click("Remove");
assert.ok(!("photos" in profile));
assert.equal(root.querySelectorAll("img").length,0);
assert.equal(find(".photo-status").textContent,"Default image restored.");
await pick(add,...Array.from("0123456789ab",n=>photo(n + ".jpg")));
assert.equal(profile.photos.length,12);
assert.ok(find("button").disabled);
assert.ok(locks.every((value,i) => value === (i % 2 === 0)));
assert.equal(locks.at(-1),false);
window.close();
console.log("Photo pickers, accessible descriptions, ordering, replacement, limits and errors passed.");
