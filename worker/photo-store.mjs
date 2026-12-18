import { checkJpeg } from "./jpeg.mjs";
import { RequestError } from "./errors.mjs";

import {maxPhotoBytes as maxBytes, maxPhotoSide as maxSide, photoPattern as photoId, photoHash} from "../editor/photos.mjs";
const photoKey = id => "photos/" + id;

function invalid() {
  throw new RequestError(400, "Choose a still WebP photo without embedded metadata.");
}

function tooLarge() {
  throw new RequestError(413, "Choose a smaller photo. The upload limit is 1.5 MB.");
}

async function readPhoto(request) {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!["image/webp","image/jpeg"].includes(type)) throw new RequestError(415, "Upload a WebP or JPEG photo.");
  if (Number(request.headers.get("content-length")) > maxBytes) tooLarge();
  if (!request.body) invalid();
  // The declared length may be missing. Stop reading as soon as the actual limit is exceeded.
  const reader = request.body.getReader();
  const data = new Uint8Array(maxBytes);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return {bytes:data.subarray(0,length),type};
    if (length + value.byteLength > maxBytes) {
      await reader.cancel();
      tooLarge();
    }
    data.set(value, length);
    length += value.byteLength;
  }
}

function checkSize(width, height) {
  if (!width || !height || width > maxSide || height > maxSide) {
    throw new RequestError(400, "Use a photo no larger than 1920 pixels on either side.");
  }
}

// Accept a single VP8 or VP8L frame, with an optional VP8X canvas and ALPH plane.
// Enforce exact chunk boundaries and reject all metadata, animation and unknown chunks.
// This checks the container and image headers, not the compressed pixel stream.
export function checkWebP(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = at => String.fromCharCode(...bytes.subarray(at, at + 4));
  const u24 = at => bytes[at] | bytes[at + 1] << 8 | bytes[at + 2] << 16;
  if (bytes.length < 20 || tag(0) !== "RIFF" || tag(8) !== "WEBP" ||
      view.getUint32(4, true) !== bytes.length - 8) invalid();

  let cursor = 12;
  function chunk() {
    if (cursor + 8 > bytes.length) invalid();
    const type = tag(cursor);
    const size = view.getUint32(cursor + 4, true);
    const start = cursor + 8;
    cursor = start + size + (size & 1);
    if (!size || cursor > bytes.length || ((size & 1) && bytes[cursor - 1] !== 0)) invalid();
    return { type, start, size };
  }

  let frame = chunk();
  let canvasWidth, canvasHeight, alpha = false;
  if (frame.type === "VP8X") {
    const { start, size } = frame;
    // Bit 4 indicates alpha. All other flags and reserved bytes must be zero.
    if (size !== 10 || (view.getUint32(start, true) & ~0x10) !== 0) invalid();
    alpha = bytes[start] === 0x10;
    canvasWidth = u24(start + 4) + 1;
    canvasHeight = u24(start + 7) + 1;
    checkSize(canvasWidth, canvasHeight);
    frame = chunk();
  }

  const hasPlane = frame.type === "ALPH";
  if (hasPlane) {
    const { start, size } = frame;
    const flags = bytes[start];
    // Reject reserved bits, undefined preprocessing and unknown compression methods.
    if (!alpha || size < 2 || (flags & 0xe2) !== 0) invalid();
    if (!(flags & 1) && size !== canvasWidth * canvasHeight + 1) invalid();
    frame = chunk();
  }

  if (cursor !== bytes.length) invalid();
  const { start, size } = frame;
  let width, height;
  if (frame.type === "VP8 ") {
    if (size <= 10 || hasPlane !== alpha || u24(start + 3) !== 0x2a019d) invalid();
    const header = u24(start);
    const partition = header >>> 5;
    if ((header & 0x19) !== 0x10 || !partition || partition >= size - 10) invalid();
    width = view.getUint16(start + 6, true);
    height = view.getUint16(start + 8, true);
  } else if (frame.type === "VP8L") {
    if (size <= 5 || bytes[start] !== 0x2f || hasPlane) invalid();
    const bits = view.getUint32(start + 1, true);
    if (bits >>> 29 || (canvasWidth && alpha !== Boolean(bits & 0x10000000))) invalid();
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
  } else invalid();
  checkSize(width, height);
  if (canvasWidth && (width !== canvasWidth || height !== canvasHeight)) invalid();
}

export async function storePhoto(bucket, request) {
  const {bytes,type} = await readPhoto(request);
  if (type === "image/jpeg") checkJpeg(bytes);
  else checkWebP(bytes);
  const id = await photoHash(bytes);
  await bucket.put(photoKey(id), bytes, { httpMetadata: { contentType: type } });
  return id;
}

export async function verifyNewPhotos(bucket, oldIds, newIds) {
  const added = [];
  for (const id of newIds) {
    if (typeof id !== "string" || !photoId.test(id)) {
      throw new RequestError(400, "Select a valid photo before publishing.");
    }
    if (!oldIds.has(id)) added.push(id);
  }
  for (let i = 0; i < added.length; i += 4) {
    const results = await Promise.all(added.slice(i, i + 4).map(id => bucket.head(photoKey(id))));
    if (results.some(item => !item)) {
      throw new RequestError(400, "A selected photo is missing. Upload it again before publishing.");
    }
  }
}
