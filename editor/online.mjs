import { startEditor } from "./ui.mjs";
import { render } from "./render.mjs";
import template from "./page.html";

let revision;
const endpoint = "/api/portfolio";
const cv = "/john-aubrey-mwaungulu-cv.pdf";

async function request(options) {
  let res;
  try {
    res = await fetch(endpoint,{cache:"no-store", credentials:"same-origin", ...options});
  } catch {
    throw Error("Connection interrupted. Export a copy before reloading, then check the live page.");
  }
  if (res.status === 401 || res.status === 403) {
    throw Error("Please sign in again with your owner account in another tab, then retry here.");
  }
  if (res.status === 409) throw Error("Another edit was published. Export this copy before reloading the latest version.");
  const result = await res.json().catch(() => ({}));
  if (!res.ok || !result.revision) throw Error(result.error || "Could not reach the portfolio. Try again.");
  revision = result.revision;
  return result;
}

startEditor({
  cleanText: "Up to date",
  hint: "Changes stay in this tab until you publish. Export a copy to keep a draft on your device.",
  action: "Publish changes",
  confirmation: "Publish these changes for everyone who visits your portfolio?",
  progress: "Publishing…",
  needsChanges: true,
  async load() { return (await request()).content; },
  async readCV() {
    const res = await fetch(cv,{cache:"no-store"});
    if (!res.ok) throw Error("Could not download your CV. Check your connection and try again.");
    return new Uint8Array(await res.arrayBuffer());
  },
  preview(content, newPdf, photoSrc) {
    let html = render(template,content,false,photoSrc).replace("img-src 'self';", "img-src 'self' data:;");
    if (newPdf) html = html.replaceAll('href="john-aubrey-mwaungulu-cv.pdf"', 'href="' + newPdf + '" download');
    return html;
  },
  async save(content,pdf) {
    await request({
      method:"PUT",
      headers:{"Content-Type":"application/json","X-Portfolio-Edit":"1"},
      body:JSON.stringify({content,pdf,revision}),
    });
    return "Published. Visitors can now see your changes.";
  },
});
