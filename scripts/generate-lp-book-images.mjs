#!/usr/bin/env node
// Generates the LP flip-book illustrations and style-sample tiles with the
// OpenAI Images API (gpt-image-2, quality "medium"). The flip-book tells one
// consistent story ("屋上のしばいぬ" — the rooftop shiba), so every prompt
// repeats the same character sheet to keep the dog and the girls on-model.
//
// Usage:
//   node --env-file=.env.local scripts/generate-lp-book-images.mjs [--force] [--only=<name>]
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
const CONCURRENCY = 2;

const args = new Set(process.argv.slice(2));
const FORCE = args.has("--force");
const ONLY = [...args]
  .filter((arg) => arg.startsWith("--only="))
  .map((arg) => arg.slice("--only=".length))[0];

// Shared character sheet — repeated verbatim so all pages stay consistent.
const CAST = `Characters (keep identical across the whole book):
- a small brown shiba inu dog with cream-colored chest, wearing a bright yellow bandana around its neck
- Yuki: a Japanese schoolgirl, short black bob hair, navy track jacket over a school uniform
- Mika: a Japanese schoolgirl, long dark hair in a low ponytail, beige cardigan
- Nao: a Japanese schoolgirl, glasses, shoulder-length hair, school blazer
Setting: a Japanese school rooftop during an autumn culture festival, 1998. Nostalgic late-90s Japan.`;

const BOOK_STYLE = `Style: soft hand-painted Japanese children's picture book watercolor, warm pastel autumn palette (amber, cream, soft orange), visible paper grain, loose gentle brushwork, storybook composition. Absolutely no text, no letters, no captions, no watermark, no panel borders.`;

const JOBS = [
  {
    name: "book-cover",
    relPath: "public/lp/book/cover.webp",
    size: "1536x1024",
    prompt: `Picture book cover illustration (image only, no title text). The brown shiba inu with the yellow bandana sits in the middle of a school rooftop, autumn culture-festival bunting and a clear late-afternoon sky behind, three schoolgirls' silhouettes approaching softly from the side. ${CAST} ${BOOK_STYLE}`,
  },
  {
    name: "book-page-01",
    relPath: "public/lp/book/page-01.webp",
    size: "1024x1024",
    prompt: `Storybook page illustration: early morning on the school rooftop on the first day of the culture festival. Behind an old storage shed, the small brown shiba inu with the yellow bandana is half-hidden, looking out timidly. Long soft morning shadows, festival flags just visible over the railing. ${CAST} ${BOOK_STYLE}`,
  },
  {
    name: "book-page-02",
    relPath: "public/lp/book/page-02.webp",
    size: "1024x1024",
    prompt: `Storybook page illustration: two schoolgirls (Yuki and Mika) crouching and peeking carefully around the corner of the rooftop storage shed at the shivering brown shiba inu with the yellow bandana. Gentle, hushed mood, soft autumn light. ${CAST} ${BOOK_STYLE}`,
  },
  {
    name: "book-page-03",
    relPath: "public/lp/book/page-03.webp",
    size: "1024x1024",
    prompt: `Storybook page illustration: close warm scene — the brown shiba inu nervously eating a piece of bread from Mika's open hand while Yuki wraps her navy track jacket around the dog's back. Kneeling on the rooftop floor, tender atmosphere. ${CAST} ${BOOK_STYLE}`,
  },
  {
    name: "book-page-04",
    relPath: "public/lp/book/page-04.webp",
    size: "1024x1024",
    prompt: `Storybook page illustration: Nao with glasses speaking into the microphone in the school broadcast room, an old gray PA speaker horn on the rooftop pole carrying her announcement, festival crowd far below as tiny colorful figures. Slightly trembling, brave mood. ${CAST} ${BOOK_STYLE}`,
  },
  {
    name: "book-page-05",
    relPath: "public/lp/book/page-05.webp",
    size: "1024x1024",
    prompt: `Storybook page illustration: evening golden-hour rooftop. A kind elderly Japanese grandmother in a cardigan crouches with open arms while the brown shiba inu with the yellow bandana runs joyfully to her; the three schoolgirls watch from behind, backlit by a deep orange sunset. ${CAST} ${BOOK_STYLE}`,
  },
  // ---- Style sample tiles (same shiba motif, six different art styles) ----
  {
    name: "style-01-watercolor",
    relPath: "public/lp/styles/01-watercolor.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Soft traditional watercolor painting, loose wet-on-wet washes, pastel palette, white paper margins breathing. No text, no watermark.`,
  },
  {
    name: "style-02-storybook",
    relPath: "public/lp/styles/02-storybook.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Warm flat children's picture-book illustration, rounded friendly shapes, gouache texture, cozy amber palette. No text, no watermark.`,
  },
  {
    name: "style-03-showa-retro",
    relPath: "public/lp/styles/03-showa-retro.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Showa-era retro Japanese illustration, 1960s vintage print feel, muted earth tones, slight halftone grain, nostalgic poster composition. No text, no watermark.`,
  },
  {
    name: "style-04-ukiyoe",
    relPath: "public/lp/styles/04-ukiyoe.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Ukiyo-e woodblock print style, bold outlines, flat color planes, washi paper texture, Hokusai-inspired clouds. No text, no kanji, no watermark.`,
  },
  {
    name: "style-05-manga",
    relPath: "public/lp/styles/05-manga.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Black-and-white manga illustration, clean ink lines, screentone shading, expressive sparkle eyes, speed-line-free calm panel. No text, no speech bubbles, no watermark.`,
  },
  {
    name: "style-06-oil",
    relPath: "public/lp/styles/06-oil.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Classical oil painting, thick impasto brushstrokes, warm chiaroscuro light, rich amber and umber tones, canvas texture. No text, no watermark.`,
  },
  {
    name: "style-07-pencil",
    relPath: "public/lp/styles/07-pencil.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Soft graphite pencil sketch illustration, visible hatching and shading, warm cream paper tone, gentle hand-drawn lines. No text, no watermark.`,
  },
  {
    name: "style-08-pixel",
    relPath: "public/lp/styles/08-pixel.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Cute retro pixel art illustration, limited warm autumn palette, crisp visible pixels, 16-bit game aesthetic. No text, no watermark.`,
  },
  {
    name: "style-09-anime",
    relPath: "public/lp/styles/09-anime.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Vibrant modern anime illustration, clean cel-shaded coloring, glowing late-afternoon light, expressive sparkle highlights. No text, no watermark.`,
  },
  {
    name: "style-10-sumie",
    relPath: "public/lp/styles/10-sumie.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Traditional sumi-e ink wash painting, expressive brush strokes, mostly monochrome with a single warm accent, generous negative space. No text, no kanji, no watermark.`,
  },
  {
    name: "style-11-crayon",
    relPath: "public/lp/styles/11-crayon.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Playful crayon drawing illustration, waxy textured strokes, childlike warm coloring, slightly rough outlines. No text, no watermark.`,
  },
  {
    name: "style-12-popart",
    relPath: "public/lp/styles/12-popart.webp",
    size: "1024x1536",
    prompt: `A small brown shiba inu wearing a yellow bandana sitting on a Japanese school rooftop in autumn. Bold pop art illustration, halftone dot shading, bright saturated complementary colors, thick black outlines, Lichtenstein-inspired. No text, no watermark.`,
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
      size: job.size,
      quality: QUALITY,
      output_format: "webp",
      output_compression: 85,
      n: 1,
    }),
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
      "OPENAI_API_KEY is not set. Run with: node --env-file=.env.local scripts/generate-lp-book-images.mjs"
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
