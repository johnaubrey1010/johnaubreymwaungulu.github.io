import { siteRoot } from "./github-site.mjs";
import { cvPath, githubPage, githubPreview } from "./github-page.mjs";
import { validate } from "./schema.mjs";
import { photoHash, photoIds, maxPhotoBytes } from "./photos.mjs";
import { decodePdf } from "./pdf.mjs";
import { checkJpeg } from "../worker/jpeg.mjs";
import { checkWebP } from "../worker/photo-store.mjs";

const encode = text => new TextEncoder().encode(text);
const webp = id => "photos/" + id + ".webp";
const jpeg = id => "photos/" + id + ".jpg";

export function githubEditor(client, template, initialContent, onPublish) {
  const recent = new Map();
  let latestPdf = "";
  function existing(id) {
    if (client.hasFile(webp(id))) return webp(id);
    if (client.hasFile(jpeg(id))) return jpeg(id);
    throw Error("A photo is missing from GitHub. Restore the photo from a backup and try again.");
  }

  return {
    cleanText:"Saved on GitHub",
    hint:"Preview your changes before publishing. Export a copy to keep a private draft on this device.",
    action:"Publish changes",
    confirmation:"Publish to your public GitHub site? Files and earlier versions will remain visible in the repository history.",
    progress:"Saving to GitHub…",
    needsChanges:true,
    load:async () => initialContent,
    readCV:() => client.readFile(cvPath),
    media:{
      path:id => recent.get(id) || siteRoot + existing(id),
      async readPhoto(id) {
        const path = existing(id);
        const bytes = await client.readFile(path);
        if (await photoHash(bytes) !== id) throw Error("Photo verification failed. Please reload the editor.");
        return new Blob([bytes], {type:path.endsWith(".jpg") ? "image/jpeg" : "image/webp"});
      },
    },
    preview(content, _url, src, pdf) {
      // The sandbox cannot dereference the parent page's blob URLs.
      const selected = pdf || latestPdf;
      return githubPreview(template, content, selected ? "data:application/pdf;base64," + selected : "", src);
    },
    async saveTogether(input, pdf, photos, progress, localSource) {
      const content = validate(input);
      const files = new Map();
      const referenced = photoIds(content);
      const paths = new Map();
      for (const id of referenced) {
        const blob = photos.get(id);
        if (!blob) {
          paths.set(id, existing(id));
          continue;
        }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (bytes.length > maxPhotoBytes || await photoHash(bytes) !== id) throw Error("Check your selected photo.");
        let path;
        if (blob.type === "image/webp") {
          checkWebP(bytes);
          path = webp(id);
        } else if (blob.type === "image/jpeg") {
          checkJpeg(bytes);
          path = jpeg(id);
        } else throw Error("Choose a JPEG or WebP photo.");
        paths.set(id, path);
        if (!client.hasFile(path)) files.set(path, bytes);
      }
      if (pdf) files.set(cvPath, decodePdf(pdf));
      files.set("index.html", encode(githubPage(template, content, id => paths.get(id))));
      files.set("edit/content.json", encode(JSON.stringify(content, null, 2) + "\n"));
      progress("Publishing " + files.size + " files together…");
      const commit = await client.publish(files);

      // Keep fresh previews available while Pages deploys the new files.
      if (pdf) latestPdf = pdf;
      for (const id of recent.keys()) if (!referenced.has(id)) recent.delete(id);
      for (const id of photos.keys()) {
        if (referenced.has(id) && localSource) recent.set(id, localSource(id));
      }
      onPublish(commit, files.get(cvPath));
      return "Saved to GitHub. Your public site can take a few minutes to update.";
    },
  };
}
