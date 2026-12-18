import { owner, repository } from "../editor/github-site.mjs";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { githubPage } from "../editor/github-page.mjs";

const policy = [
  "default-src 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
  "script-src 'self'", "style-src 'self'", "font-src 'self'", "img-src 'self' data: blob:",
  "connect-src https://api.github.com", "frame-src 'self' blob:",
].join("; ");

function revision(data) {
  return createHash("sha256").update(data).digest("hex").slice(0,12);
}

export async function buildGithub({ shared, template, content, editorHTML, editorCSS }) {
  const read = path => readFileSync(path, "utf8");
  mkdirSync("docs/edit", {recursive:true});
  const {outputFiles} = await build({
    ...shared, entryPoints:["editor/github.mjs"], format:"iife", write:false, minify:true,
  });
  const js = outputFiles[0].text;
  const css = (editorCSS + "\n" + read("editor/github.css")).replaceAll('url("/assets/', 'url("../assets/');
  const gate = read("editor/github-gate.html").replaceAll("{{owner}}", owner).replaceAll("{{repository}}", repository);

  const html = editorHTML
    .replace('<meta charset="utf-8">', `<meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${policy}">
  <meta name="referrer" content="no-referrer">`)
    .replace('href="/editor.css"', `href="editor.css?v=${revision(css)}"`)
    .replace('  <script defer src="/login.js"></script>\n', "")
    .replace('src="/editor.js"', `src="editor.js?v=${revision(js)}"`)
    .replace('<a id="logout" href="/" target="_top">Sign out</a>', '<a id="logout" hidden href="./">Sign out</a>')
    .replaceAll('href="/', 'href="../')
    .replaceAll('src="/', 'src="../')
    .replace('  <main class="shell">', gate + '  <main class="shell" id="editing" hidden>')
    .replaceAll('<h1>Edit your portfolio', '<h1 tabindex="-1">Edit your portfolio')
    .replace('    <div id="feedback"', '    <a id="deployment" hidden target="_blank" rel="noopener noreferrer"></a>\n    <div id="feedback"');

  if (!html.includes('id="editing"') || !html.includes('id="connect"') || html.includes('src="/login.js"')) {
    throw Error("Check the GitHub editor template.");
  }
  writeFileSync("docs/edit/editor.js", js);
  writeFileSync("docs/edit/editor.css", css);
  writeFileSync("docs/edit/index.html", html);
  writeFileSync("docs/edit/content.json", JSON.stringify(content, null, 2) + "\n");
  writeFileSync("docs/index.html", githubPage(template, content, id => "photos/" + id + ".webp"));
}
