import { RequestError } from "./errors.mjs";

function invalid() {
  throw new RequestError(400, "Use a standard JPEG photo without extra metadata, up to 1920 pixels on either side.");
}

// Browser exports sometimes include one small RGB display profile in APP2.
function checkColour(profile) {
  if (profile.length < 132 || profile.length > 8192) invalid();
  const view = new DataView(profile.buffer, profile.byteOffset, profile.length);
  const tag = at => String.fromCharCode(...profile.subarray(at, at + 4));
  if (view.getUint32(0) !== profile.length || tag(12) !== "mntr" || tag(16) !== "RGB " ||
      tag(20) !== "XYZ " || tag(36) !== "acsp") invalid();
  const count = view.getUint32(128);
  if (!count || count > 32 || 132 + count * 12 > profile.length) invalid();
  for (let pos = 132; pos < 132 + count * 12; pos += 12) {
    const start = view.getUint32(pos + 4), length = view.getUint32(pos + 8);
    if (start < 132 + count * 12 || length < 8 || start + length > profile.length) invalid();
  }
}

// Strict single-scan baseline container and header checks, not pixel decoding.
export function checkJpeg(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) invalid();
  const word = pos => bytes[pos] * 256 + bytes[pos + 1];
  const components = new Map(), quant = new Set(), tables = new Set();
  let cursor = 2, colour = false;
  while (cursor + 4 <= bytes.length) {
    if (bytes[cursor] !== 0xff) invalid();
    const marker = bytes[cursor + 1], end = cursor + 2 + word(cursor + 2);
    const start = cursor + 4;
    if (end <= start || end > bytes.length) invalid();
    const size = end - start;
    const prefix = str => size >= str.length && String.fromCharCode(...bytes.subarray(start, start + str.length)) === str;
    if (marker === 0xe0) {
      if (cursor !== 2 || size !== 14 || !prefix("JFIF\0") || bytes[start + 5] !== 1 ||
          bytes[start + 6] > 2 || bytes[start + 7] > 2 || word(start + 12) !== 0) invalid();
    } else if (marker === 0xe2) {
      if (colour || !prefix("ICC_PROFILE\0\x01\x01")) invalid();
      checkColour(bytes.subarray(start + 14, end));
      colour = true;
    } else if (marker === 0xdb) {
      for (let p = start; p < end; p += 65) {
        if (p + 65 > end || bytes[p] > 3 || bytes.subarray(p + 1, p + 65).includes(0)) invalid();
        quant.add(bytes[p]);
      }
    } else if (marker === 0xc4) {
      let p = start;
      while (p < end) {
        const id = bytes[p++];
        if ((id & ~0x11) || p + 16 > end) invalid();
        let symbols = 0, available = 1;
        for (let i = 0; i < 16; i++) {
          const count = bytes[p++];
          available = 2 * available - count;
          if (available <= 0) invalid();
          symbols += count;
        }
        if (!symbols || symbols > (id < 16 ? 12 : 162) || p + symbols > end) invalid();
        tables.add(id);
        p += symbols;
      }
    } else if (marker === 0xc0) {
      const height = word(start + 1), width = word(start + 3), count = bytes[start + 5];
      if (components.size || bytes[start] !== 8 || !width || !height || width > 1920 || height > 1920 ||
          ![1,3].includes(count) || size !== 6 + 3 * count) invalid();
      for (let p = start + 6; p < end; p += 3) {
        if (components.has(bytes[p]) || ![0x11,0x12,0x21,0x22].includes(bytes[p + 1])) invalid();
        components.set(bytes[p], bytes[p + 2]);
      }
    } else if (marker === 0xda) {
      if (!components.size || bytes[start] !== components.size || size !== 4 + 2 * components.size ||
          word(end - 3) !== 63 || bytes[end - 1] !== 0) invalid();
      for (let p = start + 1; p < end - 3; p += 2) {
        const id = bytes[p], pair = bytes[p + 1];
        if (!quant.has(components.get(id)) || !tables.has(pair >> 4) || !tables.has(16 + (pair & 15))) invalid();
        components.delete(id);
      }
      if (end + 2 >= bytes.length || word(bytes.length - 2) !== 0xffd9) invalid();
      // The only in-band 0xff bytes permitted in this canvas subset are byte-stuffed.
      for (let p = end; p < bytes.length - 2; p++) {
        if (bytes[p] === 0xff && bytes[++p] !== 0) invalid();
      }
      return;
    } else invalid(); // No EXIF, comments, progressive frames or other markers.
    cursor = end;
  }
  invalid();
}
