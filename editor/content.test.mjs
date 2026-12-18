import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { render } from "./render.mjs";
import { validate } from "./schema.mjs";
import { checkPdf, decodePdf } from "./pdf.mjs";
import content from "./content.json" with {type:"json"};
const template = readFileSync(new URL("page.html", import.meta.url),"utf8");
const fresh = () => structuredClone(content);

test("All portfolio sections survive rendering", () => {
  const html = render(template,content);
  assert.deepEqual(validate(content),content);
  assert.equal(html.match(/<details class="project"/g).length,6);
  assert.ok(!html.includes("{{"));
  for (const phrase of ["November 2025","first 13 months","50+","35 active clubs", "sci4allfoundation.org", "Deputy Country Representative"]) assert.ok(html.includes(phrase));
  assert.equal(html.match(/href="john-aubrey-mwaungulu-cv.pdf"/g).length,2);
});
test("Changing name and email updates shared links without changing access", () => {
  const item = fresh();
  item.profile.given = "Alicia";
  item.contact.email = "alicia+work@example.org";
  item.contact.linkedin = "";
  const html = render(template,item);
  assert.ok(html.includes("Alicia Mwaungulu"));
  assert.ok(!html.includes(content.contact.email));
  assert.equal(html.match(/mailto:alicia\+work@example.org/g).length,3);
  assert.ok(!html.includes("linkedin.com"));
});
test("User text remains inert, and only allowlisted attributes can become links or categories", () => {
  const item = fresh();
  item.projects[0].title = '"<img src=x onerror=alert(1)>';
  item.profile.lead = "{{projects}} <script>test</script>";
  const html = render(template,item);
  assert.ok(!html.includes("<img src=x"));
  assert.ok(html.includes("{{projects}} &lt;script&gt;"));
  for (const url of ["javascript:alert(1)","http://test.org","https://account:pass@host.net","data:text/html,hi"]) {
    item.contact.foundation = url;
    assert.throws(()=>render(template,item));
  }
  for (const cover of ["constructor","__proto__","../index","fake"]) {
    const draft = fresh();
    draft.projects[0].cover = cover;
    assert.throws(()=>validate(draft));
  }
});
test("Removing a category also removes its filter", () => {
  const draft = fresh();
  draft.projects = draft.projects.filter(p => p.topic!=="laboratory");
  const html = render(template,draft);
  assert.ok(!html.includes('data-filter="laboratory"'));
  draft.projects[0].topic = "other";
  assert.ok(render(template,draft).includes('data-filter="other"'));
});
test("Reject incomplete fields, missing sections and control characters", () => {
  for (const key of Object.keys(content)) {
    const draft = fresh();
    delete draft[key];
    assert.throws(()=>validate(draft));
  }
  const draft = fresh();
  for (const value of [" ", null, "An invalid\u0000character"]) {
    draft.profile.lead = value;
    assert.throws(()=>validate(draft));
  }
});
test("Reject bogus, active and oversized CV files", () => {
  const bad = s=>new TextEncoder().encode(s);
  for (const bytes of [bad("hello"), bad("%PDF-1.7\n/Type /Page /Java#53cript\n%%EOF"),new Uint8Array(3145729)]) {
    assert.throws(()=>checkPdf(bytes));
  }
  assert.throws(()=>decodePdf("not a PDF"));
});
