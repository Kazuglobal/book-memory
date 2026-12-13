// Browsers use a single byte range for MP4 playback and scrubbing. Some
// ASSETS implementations return the full file even when a range was sent.
export async function serveFilm(request, assets) {
  const response = await assets.fetch(request);
  if (response.status !== 200) return response;
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  const range = request.headers.get("range");
  const validator = request.headers.get("if-range");
  const match = range?.match(/^bytes=(\d*)-(\d*)$/i);
  if (request.method !== "GET" || !match || (!match[1] && !match[2]) ||
      (validator && validator !== headers.get("etag") && validator !== headers.get("last-modified"))) {
    return new Response(response.body, { headers });
  }
  // The binding can omit Content-Length even when the outgoing response has it.
  const length = Number(headers.get("content-length"));
  const file = length ? null : await response.arrayBuffer();
  const size = file ? file.byteLength : length;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    if (!file) await response.body?.cancel();
    return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  // Stream the common initial bytes=0- request. Only partial reads need
  // a slice of the public film.
  const body = start === 0 && end === size - 1
    ? file ?? response.body
    : new Uint8Array(file ?? await response.arrayBuffer(), start, end - start + 1);
  return new Response(body, { status: 206, headers });
}
