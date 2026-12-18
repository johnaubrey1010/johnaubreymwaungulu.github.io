import { encodeCanvas } from "./encode.mjs";
import { maxPhotoBytes, maxPhotoSide, photoHash, photoIds, photoPath } from "./photos.mjs";

const imageUrl = /^data:image\/(webp|jpeg);base64,/;
function toDataURL(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error("Unable to read the photo."));
    reader.readAsDataURL(blob);
  });
}

// Redraw only the visible pixels before upload. Camera metadata stays on the device.
async function prepare(file) {
  if (file.size > 25 * 1024 * 1024) throw Error("Choose an image under 25 MB.");
  if (!["image/jpeg","image/png","image/webp"].includes(file.type)) throw Error("Choose a JPEG, PNG or WebP photo.");
  const img = new Image();
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    img.src = url;
    try { await img.decode(); } catch { throw Error("Could not open this image. Try a different photo."); }
    const longest = Math.max(img.naturalWidth,img.naturalHeight);
    const context = canvas.getContext("2d",{colorSpace:"srgb"});
    if (!longest || !context) throw Error("This browser cannot process the photo.");
    for (const [side, quality] of [[maxPhotoSide,.84],[1600,.76],[1280,.7]]) {
      const scale = Math.min(1, side / longest);
      canvas.width = Math.max(1,Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1,Math.round(img.naturalHeight * scale));
      context.imageSmoothingQuality = "high";
      context.drawImage(img,0,0,canvas.width,canvas.height);
      const blob = await encodeCanvas(canvas,quality);
      if (blob.size <= maxPhotoBytes) return blob;
    }
    throw Error("Try a smaller image so visitors can load the page quickly.");
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

async function upload(id, blob) {
  let result;
  try {
    result = await fetch("/api/photos",{
      method:"POST",credentials:"same-origin",body:blob,
      headers:{"Content-Type":blob.type,"X-Portfolio-Edit":"1"},
    });
  } catch {
    throw Error("Could not upload a photo. Check your connection and try publishing again.");
  }
  const answer = await result.json().catch(()=>({}));
  if (!result.ok || answer.id !== id) throw Error(answer.error || "Unable to save this photo. Please retry.");
}

// Draft previews and backups use local image data. Only referenced files are
// sent on publication. The public route opens after the content save succeeds.
export function createMedia(busy, { path = photoPath, readPhoto } = {}) {
  const pending = new Map();
  const src = id => pending.get(id)?.url ?? path(id);
  async function add(file) {
    const blob = await prepare(file);
    const id = await photoHash(await blob.arrayBuffer());
    if (!pending.has(id)) pending.set(id,{blob,url:await toDataURL(blob)});
    return id;
  }
  function changes(content) {
    const files = new Map();
    for (const id of photoIds(content)) {
      if (pending.has(id)) files.set(id, pending.get(id).blob);
    }
    return files;
  }
  async function publish(content, progress) {
    const files = changes(content);
    let count = 0;
    for (const [id,blob] of files) {
      progress("Uploading photo " + (++count) + " of " + files.size + "…");
      await upload(id,blob);
    }
  }
  async function backup(content) {
    const photos = {};
    for (const id of photoIds(content)) {
      let url = pending.get(id)?.url;
      if (!url && readPhoto) url = await toDataURL(await readPhoto(id));
      if (!url) {
        const res = await fetch(path(id));
        if (!res.ok) throw Error("Unable to include a photo in your backup. Check your connection and retry.");
        url = await toDataURL(await res.blob());
      }
      if (!imageUrl.test(url)) throw Error("Could not read a saved photo.");
      photos[id] = url;
    }
    return photos;
  }
  async function restore(content,photos) {
    const replacements = new Map();
    for (const id of photoIds(content)) {
      const url = photos?.[id];
      const match = typeof url === "string" && imageUrl.exec(url);
      if (!match) throw Error("Invalid photo type.");
      const type = "image/" + match[1];
      const base64 = url.slice(match[0].length);
      if (typeof base64 !== "string" || base64.length > maxPhotoBytes * 4/3) throw Error("Invalid image.");
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i=0; i<binary.length; i++) bytes[i]=binary.charCodeAt(i);
      if (await photoHash(bytes)!==id) throw Error("Invalid photo.");
      replacements.set(id,{blob:new Blob([bytes],{type}),url});
    }
    pending.clear();
    for (const [id,entry] of replacements) pending.set(id,entry);
  }
  function retain(content) {
    const active = photoIds(content);
    for (const id of pending.keys()) if (!active.has(id)) pending.delete(id);
  }
  return {src, add, busy, changes, publish, backup, restore, retain, clear:()=>pending.clear()};
}
