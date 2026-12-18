import { readFileSync as read, writeFileSync as write, mkdirSync, copyFileSync, cpSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { buildGithub } from "./github-build.mjs";
import { photoIds } from "../editor/photos.mjs";

process.chdir(fileURLToPath(new URL("..",import.meta.url)));
const text = path => read(path, "utf8");
const content = JSON.parse(text("editor/content.json"));
const cv = "john-aubrey-mwaungulu-cv.pdf";
const template = text("editor/page.html");

// Only static resources belong in public. Netlify serves the current HTML, CV
// and published photos through the function so edits are visible immediately.
for (const destination of ["public","docs"]) {
  mkdirSync(destination,{recursive:true});
  cpSync("source/assets",destination + "/assets",{recursive:true});
  copyFileSync("source/styles.css",destination + "/styles.css");
}
const callback = `if (/^#(?:invite|recovery|confirmation)_token=/.test(location.hash)) {
  location.replace("/account" + location.hash);
}\n`;
write("public/portfolio.js",callback + text("source/portfolio.js"));

// GitHub Pages hosts static assets. Its editor publishes via the GitHub API.
write("docs/.nojekyll","");
copyFileSync("source/portfolio.js","docs/portfolio.js");
copyFileSync("source/" + cv,"docs/" + cv);
mkdirSync("docs/photos",{recursive:true});
const initialPhotos = {};
for (const id of photoIds(content)) {
  const photo = read("initial-photos/" + id + ".webp");
  assert.equal(createHash("sha256").update(photo).digest("hex"),id);
  initialPhotos[id] = photo.toString("base64");
  write("docs/photos/" + id + ".webp",photo);
}

const shared = {
  bundle:true, target:"es2022", platform:"browser",
  loader:{".html":"text"}, legalComments:"none", charset:"utf8",
};
await build({...shared,entryPoints:["editor/netlify-login.mjs"],format:"iife",minify:true,outfile:"public/login.js"});
const editor = await build({...shared,entryPoints:["editor/online.mjs"],format:"iife",write:false,minify:true});
const resources = {
  editorJS:editor.outputFiles[0].text,
  editorHTML:text("editor/editor.html"),
  editorCSS:["editor","form","photo-controls"].map(name => text("editor/" + name + ".css")).join("\n"),
  publicAssets:{["/" + cv]:{type:"application/pdf",data:read("source/" + cv).toString("base64")}},
  initialPhotos,
};
await buildGithub({shared, template, content, editorHTML:resources.editorHTML, editorCSS:resources.editorCSS});
await build({
  ...shared,entryPoints:["worker/index.mjs"],format:"esm",outfile:"dist/server/index.js",
  plugins:[{
    name:"portfolio-assets",
    setup(builder) {
      builder.onResolve({filter:/^portfolio:assets$/},()=>({path:"assets",namespace:"embedded"}));
      builder.onLoad({filter:/.*/,namespace:"embedded"},()=>({contents:JSON.stringify(resources),loader:"json"}));
    },
  }],
});
const server = await import("../dist/server/index.js");
assert.equal(typeof server.default.fetch,"function");
console.log("Built the Netlify app and the GitHub Pages editor.");
