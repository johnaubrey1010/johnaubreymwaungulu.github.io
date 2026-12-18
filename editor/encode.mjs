// Some sRGB canvases include an ICC profile. Keep only the image and
// transparency chunks from a fresh canvas export, never the source file.
async function stripWebP(blob) {
  const data = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(data.buffer);
  const chunks = [data.subarray(0,12)];
  let total = 12;
  for (let start=12; start<data.length;) {
    const type = String.fromCharCode(...data.subarray(start,start+4));
    const size = view.getUint32(start+4,true);
    const end = start+8+size+(size&1);
    if (end>data.length) throw Error("Could not convert this photo.");
    if (["VP8X","VP8L","VP8 ","ALPH"].includes(type)) {
      if (type==="VP8X") data[start+8] &= 0x10;
      chunks.push(data.subarray(start,end));
      total += end-start;
    }
    start = end;
  }
  view.setUint32(4,total-8,true);
  return new Blob(chunks,{type:"image/webp"});
}

async function stripJpeg(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const parts = [bytes.subarray(0,2)];
  let p = 2;
  while (bytes[p] === 0xff && bytes[p+1] >= 0xe0 && bytes[p+1] <= 0xef) {
    const end = p + 2 + (bytes[p+2]<<8) + bytes[p+3];
    if (!(end>p+3 && end<=bytes.length)) throw Error("Could not prepare this JPEG.");
    if (bytes[p+1] === 0xe0) parts.push(bytes.subarray(p,end));
    p = end;
  }
  parts.push(bytes.subarray(p));
  return new Blob(parts,{type:"image/jpeg"});
}

export async function encodeCanvas(canvas,quality) {
  const encode = type => new Promise(resolve => canvas.toBlob(resolve,type,quality));
  const webp = await encode("image/webp");
  if (webp?.type === "image/webp") return stripWebP(webp);
  // Browsers without a WebP encoder return a PNG by default. Flatten to
  // white before JPEG export to avoid black patches on transparent images.
  const ctx = canvas.getContext("2d");
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  const jpeg = await encode("image/jpeg");
  if (jpeg?.type === "image/jpeg") return stripJpeg(jpeg);
  throw Error("Could not export a photo on this device. Please try another browser.");
}
