import { RequestError } from "./errors.mjs";
import { photoIds } from "../editor/photos.mjs";
import { verifyNewPhotos } from "./photo-store.mjs";
import initial from "../editor/content.json";
import {validate} from "../editor/schema.mjs";
import {decodePdf} from "../editor/pdf.mjs";

const documentKey = "portfolio/published.json";
// Bound the complete incoming request, independent of word or character counts.
const maxPayload = 5 * 1024 * 1024;
const tooLarge = () => new RequestError(413, "This update exceeds 5 MiB. If you selected a CV, try a smaller PDF.");
export async function load(bucket) {
  const object = await bucket.get(documentKey);
  if (!object) return { revision:"initial", content:initial, cv:null };
  const data = await object.json();
  return {...data,revision:object.etag};
}

async function boundedJson(request) {
  if (Number(request.headers.get("content-length")) > maxPayload) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400,"Missing changes.");
  const decoder = new TextDecoder();
  let bytes = 0, body = "";
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > maxPayload) {
      await reader.cancel();
      throw tooLarge();
    }
    body += decoder.decode(value,{stream:true});
  }
  try { return JSON.parse(body + decoder.decode()); }
  catch { throw new RequestError(400,"Invalid changes."); }
}

// CV objects are immutable. Only the single conditional write to published.json
// makes a complete revision visible, so a failed save cannot change the current CV.
export async function save(bucket, current, request, owner) {
  const draft = await boundedJson(request);
  const conflict = () => new RequestError(409,"The live version changed. Reload before publishing.");
  if (typeof draft?.revision !== "string") throw new RequestError(400,"Missing version.");
  if (draft.revision !== current.revision) throw conflict();
  let content, pdf;
  try {
    content = validate(draft.content);
    if (draft.pdf !== "" && draft.pdf !== undefined) pdf = decodePdf(draft.pdf);
  } catch (error) { throw new RequestError(400,error.message); }
  await verifyNewPhotos(bucket,photoIds(current.content),photoIds(content));
  let cv = current.cv;
  if (pdf) {
    cv = "cv/" + crypto.randomUUID() + ".pdf";
    await bucket.put(cv,pdf,{httpMetadata:{contentType:"application/pdf"}});
  }
  const onlyIf = current.revision === "initial"
    ? new Headers({"If-None-Match":"*"}) : {etagMatches:current.revision};
  const result = await bucket.put(documentKey,JSON.stringify({
    content,cv,owner,updated:new Date().toISOString()
  }),{onlyIf,httpMetadata:{contentType:"application/json"}});
  if (!result) {
    // Only a definite precondition failure proves the new upload is unused.
    if (pdf) await bucket.delete(cv);
    throw conflict();
  }
  return {revision:result.etag};
}
