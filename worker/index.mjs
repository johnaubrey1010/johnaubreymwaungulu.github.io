import { photoIds } from "../editor/photos.mjs";
import { storePhoto } from "./photo-store.mjs";
import template from "../editor/page.html";
import { render } from "../editor/render.mjs";
import { RequestError } from "./errors.mjs";
import { load, save } from "./storage.mjs";
import { initialPhotos, publicAssets, editorJS, editorCSS, editorHTML } from "portfolio:assets";

const html = "text/html; charset=utf-8";
const js = "text/javascript; charset=utf-8";
const pdfPath = "/john-aubrey-mwaungulu-cv.pdf";
const policy = [
  "default-src 'none'", "base-uri 'none'", "script-src 'self'", "style-src 'self'",
  "font-src 'self'", "img-src 'self' data: blob:", "connect-src 'self'", "frame-src 'self' blob:",
  "form-action 'none'", "object-src 'none'", "frame-ancestors 'none'",
].join("; ");

function reply(body, type, status=200, extra={}) {
  return new Response(body,{status, headers:{
    "Content-Type":type, "X-Content-Type-Options":"nosniff",
    "Cache-Control":"private, no-store", "Content-Security-Policy":policy,
    "Referrer-Policy":"strict-origin-when-cross-origin", "X-Frame-Options":"DENY",
    "Permissions-Policy":"camera=(), microphone=(), geolocation=()", ...extra,
  }});
}
function json(data,status) {
  return reply(JSON.stringify(data),"application/json; charset=utf-8",status);
}
function accessPage(wrongAccount) {
  const heading = wrongAccount ? "Owner access only" : "Edit your portfolio";
  const card = wrongAccount
    ? `<section><img alt="" width="48" height="48" src="/assets/mark.svg">
       <h1>Owner access only</h1><p>Sign in with the account invited to edit this portfolio.</p>
       <a class="start" href="/" id="logout">Sign out</a>
       <a href="/">Back to portfolio</a></section>`
    : '<section id="account"><p>Loading sign-in…</p><noscript>Enable JavaScript to sign in.</noscript></section>';
  return reply(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex,nofollow"><title>${heading}</title>
    <link rel="stylesheet" href="/editor.css"><link rel="icon" href="/assets/mark.svg">
    <script defer src="/login.js"></script></head>
    <body><main class="gate">${card}</main></body></html>`,html,wrongAccount ? 403 : 200);
}

async function privateRoute(request,env,url) {
  // Only the server-side Netlify Identity SDK supplies USER.
  const id = env.USER?.id;
  const email = env.USER?.email?.trim().toLowerCase();
  const expected = env.PORTFOLIO_EDITOR_EMAIL?.trim().toLowerCase();
  const isPage = url.pathname === "/edit";
  if (!id || !email || !expected || email !== expected) {
    if (isPage) return accessPage(Boolean(id));
    throw new RequestError(id ? 403 : 401,"Sign in with the portfolio owner account.");
  }
  if (request.method === "PUT" || request.method === "POST") {
    const origin = request.headers.get("origin");
    const source = request.headers.get("sec-fetch-site");
    if (origin !== url.origin || (source && source !== "same-origin") || request.headers.get("x-portfolio-edit") !== "1") {
      throw new RequestError(403,"Open the editor directly from the portfolio.");
    }
    if (request.method === "PUT" && request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      throw new RequestError(415,"JSON required.");
    }
  }

  const record = await load(env.BUCKET);
  if (record.owner && record.owner !== id) {
    if (isPage) return accessPage(true);
    throw new RequestError(403,"Owner access required.");
  }
  if (isPage) return reply(editorHTML,html);
  if (url.pathname === "/editor.js") return reply(editorJS,js);
  if (url.pathname === "/api/photos") {
    const photoId = await storePhoto(env.BUCKET,request);
    return json({id:photoId},201);
  }
  if (request.method === "PUT") return json(await save(env.BUCKET,record,request,id));
  return json({content:record.content,revision:record.revision});
}

async function route(request,env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === "/api/photos") {
    if (request.method !== "POST") return reply("Method not allowed","text/plain",405,{Allow:"POST"});
    return privateRoute(request,env,url);
  }
  const api = path === "/api/portfolio";
  if (!["GET","HEAD"].includes(request.method) && !(api && request.method === "PUT")) {
    return reply("Method not allowed","text/plain",405,{Allow:api ? "GET, HEAD, PUT":"GET, HEAD"});
  }
  if (path === "/account") return accessPage(false);
  if (path === "/edit/") return reply(null,html,302,{Location:"/edit"});
  if (path === "/editor.css") return reply(editorCSS,"text/css; charset=utf-8");
  if (path === "/edit" || path === "/editor.js" || api) return privateRoute(request,env,url);
  if (path === "/" || path === "/index.html") {
    const {content} = await load(env.BUCKET);
    return reply(render(template,content,true),html);
  }
  // Photos are private until the owner publishes a page referencing them.
  const photo = path.match(/^\/photos\/([a-f0-9]{64})$/);
  if (photo) {
    const {content} = await load(env.BUCKET);
    if (!photoIds(content).has(photo[1])) return reply("Photo unavailable","text/plain",404);
    const original = initialPhotos[photo[1]];
    if (original) return reply(decode(original),"image/webp",200,{"Cache-Control":"private, no-cache"});
    const image = await env.BUCKET.get(path.slice(1));
    if (!image) return reply("Photo unavailable","text/plain",404);
    const type = image.httpMetadata.contentType;
    const headers = {"Cache-Control":"private, no-cache", ETag:image.httpEtag};
    if (request.headers.get("if-none-match") === image.httpEtag) return reply(null,type,304,headers);
    return reply(image.body,type,200,headers);
  }
  if (path === pdfPath) {
    const {cv} = await load(env.BUCKET);
    const file = cv ? (await env.BUCKET.get(cv))?.body : decode(publicAssets[path].data);
    if (!file) throw new RequestError(503,"CV temporarily unavailable.");
    return reply(file,"application/pdf",200,{
      "Content-Disposition":(cv ? "attachment" : "inline") + '; filename="john-aubrey-mwaungulu-cv.pdf"',
      "Content-Security-Policy":"default-src 'none'; sandbox; frame-ancestors 'none'",
    });
  }
  if (Object.hasOwn(publicAssets,path)) {
    const asset = publicAssets[path];
    return reply(decode(asset.data),asset.type,200,{"Cache-Control":"public, max-age=3600","Access-Control-Allow-Origin":"*"});
  }
  return reply("Page not found","text/plain",404);
}

function decode(data) {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i=0; i<binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export default {
  async fetch(request,env) {
    try {
      const response = await route(request,env);
      return request.method === "HEAD" ? new Response(null,response) : response;
    } catch (error) {
      if (error instanceof RequestError) return json({error:error.message},error.status);
      console.error("Portfolio request failed",error?.name);
      return json({error:"Portfolio storage is temporarily unavailable. Please retry."},503);
    }
  },
};
