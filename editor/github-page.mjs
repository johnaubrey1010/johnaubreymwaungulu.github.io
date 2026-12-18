import { siteRoot } from "./github-site.mjs";
import { render } from "./render.mjs";

export const cvPath = "john-aubrey-mwaungulu-cv.pdf";

// Both the initial build and subsequent browser publications use the same HTML.
export function githubPage(template, content, photoPath) {
  return render(template, content, true, photoPath)
    .replace('href="/edit" rel="nofollow"', 'href="edit/" rel="nofollow"')
    .replace(/^[ \t]+$/gm, "");
}

export function githubPreview(template, content, cv, photoSrc) {
  // A sandboxed srcdoc inherits the editor's /edit/ directory. Resolve all
  // portfolio resources from the site root, including the dynamic covers.
  return render(template.replace(" autofocus>", ">"), content, false, photoSrc)
    .replace(/loading="lazy"(?= decoding="async" src="(?:data:|blob:))/g, 'loading="eager"')
    .replace("img-src 'self';", "img-src 'self' data: blob:;")
    .replace(/(href|src|srcset)="(assets\/|styles\.css"|portfolio\.js")/g, '$1="' + siteRoot + '$2')
    .replace(/href="john-aubrey-mwaungulu-cv\.pdf"(?: download)?/g,
      () => 'href="' + (cv || siteRoot + cvPath) + '" download="' + cvPath + '"');
}
