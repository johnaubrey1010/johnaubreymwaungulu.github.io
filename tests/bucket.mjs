// Each test gets a separate bucket. Compare ETags at commit time, after any async reads.
export function memoryR2() {
  const entries = new Map();
  let sequence = 0;
  return {
    async head(key) {
      return entries.get(key)?.metadata ?? null;
    },
    async get(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      const { data, metadata } = entry;
      const payload = new Response(data.slice(0));
      return {
        ...metadata, size: data.byteLength, body: payload.body,
        json: () => payload.json(), text: () => payload.text(),
        arrayBuffer: () => payload.arrayBuffer(),
      };
    },
    async put(key, value, options = {}) {
      const data = await new Response(value).arrayBuffer();
      const current = entries.get(key)?.metadata;
      const condition = options.onlyIf ?? {};
      const match = condition.etagMatches ?? condition.get?.("If-Match");
      const exclude = condition.etagDoesNotMatch ?? condition.get?.("If-None-Match");
      const matches = tag => current && ["*", current.etag, current.httpEtag].includes(tag);
      if ((match && !matches(match)) || (exclude && matches(exclude))) return null;
      const etag = "revision-" + ++sequence;
      const metadata = { etag, httpEtag: '"' + etag + '"', httpMetadata: options.httpMetadata };
      entries.set(key, { data, metadata });
      return metadata;
    },
    async delete(key) {
      for (const target of [key].flat()) entries.delete(target);
    },
  };
}
