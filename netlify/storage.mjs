// Keep the SDK's opaque ETag (including quotes) for subsequent conditional writes.
function details(etag, httpMetadata = {}) {
  if (!etag || typeof etag !== "string") throw new Error("Missing Netlify Blobs ETag.");
  return { etag, httpEtag: etag.startsWith('"') ? etag : '"' + etag + '"', httpMetadata };
}

function condition(onlyIf) {
  if (onlyIf === undefined) return {};
  if (onlyIf instanceof Headers && onlyIf.get("If-None-Match") === "*" &&
      !onlyIf.has("If-Match")) return { onlyIfNew: true };
  if (typeof onlyIf?.etagMatches === "string" && onlyIf.etagMatches &&
      onlyIf.etagMatches !== "*" && Object.keys(onlyIf).length === 1) {
    return { onlyIfMatch: onlyIf.etagMatches };
  }
  throw new Error("Unsupported portfolio write condition.");
}

// The function injects getStore({ name: "portfolio", consistency: "strong" }).
export function netlifyBucket(store) {
  return {
    async get(key) {
      const item = await store.getWithMetadata(key, { type: "stream" });
      if (!item) return null;
      const response = new Response(item.data);
      return {
        ...details(item.etag, item.metadata),
        body: response.body,
        json: () => response.json(),
        arrayBuffer: () => response.arrayBuffer(),
      };
    },

    async head(key) {
      const item = await store.getMetadata(key);
      return item ? details(item.etag, item.metadata) : null;
    },

    async put(key, data, { onlyIf, httpMetadata } = {}) {
      // A photo may be a small view into a larger upload buffer.
      const payload = ArrayBuffer.isView(data)
        ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
        : data;
      const result = await store.set(key, payload, { metadata: httpMetadata, ...condition(onlyIf) });
      // Only a definite precondition failure permits the caller to delete a staged CV.
      if (result.modified === false && onlyIf !== undefined) return null;
      if (!result.modified) throw new Error("Netlify Blobs did not confirm the write.");
      return details(result.etag, httpMetadata);
    },

    delete: key => store.delete(key),
  };
}
