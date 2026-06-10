#!/usr/bin/env node
// Generates the LP shared-bookshelf cover illustrations with the OpenAI
// Images API (gpt-image-2, quality "medium"). Each "scene" id (assigned by
// CoverScene.tsx::pickScene based on the book title) gets one consistent
// illustration depicting that memory, reusing the same shiba-inu cast as the
// flip-book so the whole LP feels like one world.
//
// Usage:
//   node --env-file=.env.local scripts/generate-lp-shelf-covers.mjs [--force] [--only=<name>]
// Requires OPENAI_API_KEY. Model override: OPENAI_IMAGE_MODEL.

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");

const PRIMARY_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";
const FALLBACK_MODEL = "gpt-image-1";
const QUALITY = "medium";
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 4000;
const CONCURRENCY = 1;
const REQUEST_TIMEOUT_MS = 180_000;

const args = new Set(process.argv.slice(2));
const FORCE = args.has("--force");
const ONLY = [...args]
  .filter((arg) => arg.startsWith("--only="))
  .map((arg) => arg.slice("--only=".length))[0];

const CAST = `Recurring characters that may appear (keep designs identical whenever shown):
- a small brown shiba inu dog with cream-colored chest, wearing a bright yellow bandana around its neck
- Yuki: a Japanese schoolgirl, short black bob hair, navy track jacket over a school uniform
- Mika: a Japanese schoolgirl, long dark hair in a low ponytail, beige cardigan
- Nao: a Japanese schoolgirl, glasses, shoulder-length hair, school blazer
Setting: a Japanese public school in 1998. Nostalgic late-90s Japan.`;

const STYLE = `Style: soft hand-painted Japanese children's picture book watercolor, warm pastel palette, visible paper grain, loose gentle brushwork, storybook composition, cropped close so it reads well as a small book-cover thumbnail. Absolutely no text, no letters, no captions, no watermark, no panel borders.`;

const SIZE = "1024x1536";

const JOBS = [
  {
    name: "dog",
    relPath: "public/lp/covers/dog.webp",
    prompt: `Picture-book cover illustration: the small brown shiba inu with the yellow bandana sits proudly on a school rooftop railing, autumn sky and distant school buildings behind. ${CAST} ${STYLE}`,
  },
  {
    name: "cherry",
    relPath: "public/lp/covers/cherry.webp",
    prompt: `Picture-book cover illustration: a school gate framed by blooming cherry blossom trees on a graduation morning, pink petals drifting in the air, empty path leading toward the school entrance. ${CAST} ${STYLE}`,
  },
  {
    name: "pool",
    relPath: "public/lp/covers/pool.webp",
    prompt: `Picture-book cover illustration: a school swimming pool on a bright summer day, blue rippling water, a chrome faucet and tiled poolside in the foreground, lane ropes stretching into the distance. ${CAST} ${STYLE}`,
  },
  {
    name: "books",
    relPath: "public/lp/covers/books.webp",
    prompt: `Picture-book cover illustration: a cozy school library corner, tall wooden bookshelves full of colorful books, warm afternoon sunlight through a window, a reading nook with cushions. ${CAST} ${STYLE}`,
  },
  {
    name: "sun",
    relPath: "public/lp/covers/sun.webp",
    prompt: `Picture-book cover illustration: a wide summer schoolyard under a big bright sun, long shadows on the ground, festival bunting fluttering, a feeling of late-afternoon nostalgia. ${CAST} ${STYLE}`,
  },
  {
    name: "night",
    relPath: "public/lp/covers/night.webp",
    prompt: `Picture-book cover illustration: the school building silhouette at night under a starry sky with a bright crescent moon, a few lit classroom windows glowing warmly. ${CAST} ${STYLE}`,
  },
  {
    name: "music",
    relPath: "public/lp/covers/music.webp",
    prompt: `Picture-book cover illustration: a school music room at golden hour, an upright piano with open sheet music, sunlight streaming across the wooden floor, music stands nearby. ${CAST} ${STYLE}`,
  },
  {
    name: "bento",
    relPath: "public/lp/covers/bento.webp",
    prompt: `Picture-book cover illustration: an open Japanese bento box on a classroom desk, neatly arranged rice, tamagoyaki, and vegetables, soft midday light from a nearby window. ${CAST} ${STYLE}`,
  },
  {
    name: "runner",
    relPath: "public/lp/covers/runner.webp",
    prompt: `Picture-book cover illustration: a school running track and field under a clear sky, lane lines curving into the distance, a track jacket draped over the railing, energetic morning atmosphere. ${CAST} ${STYLE}`,
  },
  {
    name: "school",
    relPath: "public/lp/covers/school.webp",
    prompt: `Picture-book cover illustration: a warm Japanese classroom interior, wooden desks and chairs, a chalkboard with soft chalk smudges, large windows letting in afternoon light. ${CAST} ${STYLE}`,
  },
  {
    name: "snow",
    relPath: "public/lp/covers/snow.webp",
    prompt: `Picture-book cover illustration: a quiet snowy morning at a school bus stop, soft falling snow, footprints in fresh snow, warm light from a nearby window contrasting the cold blue scene. ${CAST} ${STYLE}`,
  },
  {
    name: "mountain",
    relPath: "public/lp/covers/mountain.webp",
    prompt: `Picture-book cover illustration: a school field-trip view from a bus window, layered mountains and forests rolling by under a soft sky, a sense of journey and excitement. ${CAST} ${STYLE}`,
  },
  {
    name: "umbrella",
    relPath: "public/lp/covers/umbrella.webp",
    prompt: `Picture-book cover illustration: a rainy school day, a row of colorful umbrellas drying by the school entrance, gentle rain falling outside the covered walkway, puddles reflecting soft light. ${CAST} ${STYLE}`,
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isModelNotFound(status, body) {
  if (status !== 400 && status !== 404) return false;
  const msg = body?.error?.message ?? "";
  return /model/i.test(msg) && /(not found|does not exist|invalid|access)/i.test(msg);
}

async function callImagesApi(apiKey, model, job) {
  const response = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      prompt: job.prompt,
      size: SIZE,
      quality: QUALITY,
      output_format: "webp",
      output_compression: 85,
      n: 1,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
    // fall through with body=null
  }

  return { status: response.status, ok: response.ok, body };
}

async function generateOne(apiKey, state, job, attempt = 1) {
  const outputPath = path.join(ROOT, job.relPath);
  if (!FORCE && fs.existsSync(outputPath)) {
    console.log(`[skip] ${job.name} already exists (use --force to regenerate)`);
    return { ok: true, skipped: true };
  }

  try {
    const { status, ok, body } = await callImagesApi(apiKey, state.model, job);

    if (!ok) {
      if (state.model !== FALLBACK_MODEL && isModelNotFound(status, body)) {
        console.warn(
          `[warn] model "${state.model}" unavailable (${body?.error?.message ?? status}); falling back to "${FALLBACK_MODEL}"`
        );
        state.model = FALLBACK_MODEL;
        return generateOne(apiKey, state, job, attempt);
      }
      throw new Error(`HTTP ${status}: ${body?.error?.message ?? "unknown error"}`);
    }

    const b64 = body?.data?.[0]?.b64_json;
    if (!b64) {
      throw new Error("No b64_json image data in response");
    }

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const buf = Buffer.from(b64, "base64");
    fs.writeFileSync(outputPath, buf);
    console.log(`[ok]   ${job.name} → ${job.relPath} (${Math.round(buf.length / 1024)} KB)`);
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (attempt <= MAX_RETRIES) {
      const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      console.error(`[warn] ${job.name} attempt ${attempt} failed: ${msg}. retry in ${delay}ms`);
      await sleep(delay);
      return generateOne(apiKey, state, job, attempt + 1);
    }
    console.error(`[fail] ${job.name} all attempts failed: ${msg}`);
    return { ok: false, error: msg };
  }
}

async function runInChunks(items, worker, concurrency) {
  const results = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const chunk = items.slice(i, i + concurrency);
    results.push(...(await Promise.all(chunk.map(worker))));
  }
  return results;
}

async function main() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error(
      "OPENAI_API_KEY is not set. Run with: node --env-file=.env.local scripts/generate-lp-shelf-covers.mjs"
    );
    process.exit(1);
  }

  const targetJobs = ONLY ? JOBS.filter((job) => job.name === ONLY) : JOBS;
  if (targetJobs.length === 0) {
    console.error(`No job matched --only=${ONLY}. Available: ${JOBS.map((j) => j.name).join(", ")}`);
    process.exit(1);
  }

  const state = { model: PRIMARY_MODEL };
  console.log(`[start] ${targetJobs.length} image(s), model=${state.model}, quality=${QUALITY}, force=${FORCE}`);

  const results = await runInChunks(targetJobs, (job) => generateOne(apiKey, state, job), CONCURRENCY);

  const failed = results.filter((r) => !r.ok);
  const skipped = results.filter((r) => r.skipped).length;
  console.log(`[done] created=${results.length - failed.length - skipped}, skipped=${skipped}, failed=${failed.length}`);
  if (failed.length > 0) process.exit(2);
}

main().catch((error) => {
  console.error("[fatal]", error);
  process.exit(1);
});
