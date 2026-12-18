export const maxSectionPhotos = 12;
export const maxPhotoBytes = 1536 * 1024;
export const maxPhotoSide = 1920;
export const photoPattern = /^[a-f0-9]{64}$/;

export function cleanPhotos(photos) {
  if (!Array.isArray(photos) || photos.length > maxSectionPhotos) {
    throw Error("Choose up to " + maxSectionPhotos + " photos for each group.");
  }
  return photos.map(photo => {
    if (typeof photo?.id !== "string" || !photoPattern.test(photo.id)) throw Error("Invalid photo reference.");
    if (typeof photo.alt !== "string" || !photo.alt.trim()) throw Error("Describe each photo for visitors using a screen reader.");
    if (typeof photo.caption !== "string" || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(photo.caption+photo.alt)) {
      throw Error("Check your photo description and caption.");
    }
    return {id:photo.id,alt:photo.alt.trim(),caption:photo.caption.trim()};
  });
}

// Keep only identifiers and accessible display text in the published document.
export function photoIds(content) {
  const ids = new Set();
  for (const group of Object.values(content)) {
    for (const entry of Array.isArray(group) ? group : [group]) {
      for (const photo of entry.photos ?? []) ids.add(photo.id);
    }
  }
  return ids;
}

export const photoPath = id => "/photos/" + id;

export async function photoHash(bytes) {
  const hash = await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
}
