// Wrangler bundles the custom Worker entry separately from the OpenNext
// server bundle. The `server-only` package is a Next.js build-time guard and
// has no runtime behavior, so the Worker alias intentionally resolves it to
// this empty module.
