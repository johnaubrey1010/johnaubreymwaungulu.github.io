import { getUser } from "@netlify/identity";
import { getStore } from "@netlify/blobs";
import { netlifyBucket } from "../storage.mjs";
import app from "../../dist/server/index.js";

const privatePaths = new Set(["/edit", "/editor.js", "/api/portfolio", "/api/photos"]);

export default async function portfolio(request) {
  const path = new URL(request.url).pathname;
  try {
    const user = privatePaths.has(path) ? await getUser() : null;
    const store = getStore({ name: "portfolio", consistency: "strong" });
    return await app.fetch(request, {
      BUCKET: netlifyBucket(store),
      USER: user,
      PORTFOLIO_EDITOR_EMAIL: process.env.PORTFOLIO_EDITOR_EMAIL,
    });
  } catch (error) {
    console.error("Portfolio service failed", error?.name);
    return new Response("Temporarily unavailable. Please try again.", {
      status: 503,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

export const config = {
  path: [
    "/", "/index.html", "/edit", "/account", "/editor.css", "/editor.js",
    "/api/portfolio", "/api/photos", "/photos/:id", "/john-aubrey-mwaungulu-cv.pdf",
  ],
};
