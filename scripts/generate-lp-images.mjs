#!/usr/bin/env node
import { GoogleGenAI, Modality } from "@google/genai";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const IMAGE_MODEL = "gemini-3.1-flash-lite-image";
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2500;
const CONCURRENCY = 2;

const args = new Set(process.argv.slice(2));
const FORCE = args.has("--force");
const ONLY = [...args]
  .filter((arg) => arg.startsWith("--only="))
  .map((arg) => arg.slice("--only=".length))[0];

const SHARED_STYLE =
  "soft pastel palette, hand-painted watercolor texture, gentle grain, no text, no letters, no watermark, no people's faces blurred, natural composition";

const JOBS = [
  {
    name: "hero-cover",
    relPath: "public/lp/hero-cover.png",
    prompt: `A soft watercolor illustration of an open picture book lying on a warm wooden table, surrounded by handwritten Japanese memory notes, dried flowers, and a cup of hojicha tea. Soft morning light pours in from a window to the right. Pastel cream, sky-blue, and peach palette. Bird's-eye view. Japanese children's book atmosphere, nostalgic and warm. ${SHARED_STYLE}. Landscape 16:9.`,
  },
  {
    name: "step-01",
    relPath: "public/lp/step-01.png",
    prompt: `A soft watercolor illustration of a single warm wooden bookshelf with one fresh colorful picture book placed on the center shelf, a small plaque labeled with blank space, surrounded by floating pastel stars. Pastel pink and cream palette. Front view. Japanese children's book style. ${SHARED_STYLE}. Square 1:1.`,
  },
  {
    name: "step-02",
    relPath: "public/lp/step-02.png",
    prompt: `A soft watercolor illustration of a smartphone floating in the air showing a friendly invitation message bubble, paper envelopes flying out toward three small picture books. Pastel mint, sky-blue and cream palette. Gentle lighting. Japanese children's book style. ${SHARED_STYLE}. Square 1:1.`,
  },
  {
    name: "step-03",
    relPath: "public/lp/step-03.png",
    prompt: `A soft watercolor illustration of a warm wooden bookshelf gradually filling up with many colorful picture books of varying heights, each with its own cover color. Pastel multi-color palette (peach, mint, sky, lavender). Front view, afternoon golden-hour light. Japanese children's book style. ${SHARED_STYLE}. Square 1:1.`,
  },
  {
    name: "showcase-watercolor",
    relPath: "public/lp/showcase-watercolor.png",
    prompt: `Soft watercolor illustration, gentle pastel colors, hand-painted texture, warm nostalgic atmosphere. A grandfather telling childhood stories to his grandchild while sitting under a blooming cherry tree in spring afternoon. Loose brushwork, pastel pink and cream. ${SHARED_STYLE}. Portrait 3:4.`,
  },
  {
    name: "showcase-storybook",
    relPath: "public/lp/showcase-storybook.png",
    prompt: `Warm children's picture book illustration, soft digital painting, friendly atmosphere, gentle rounded shapes. A group of schoolchildren walking home together along a riverside path in summer afternoon, with dragonflies and a small wooden bridge. Warm gold and green palette. ${SHARED_STYLE}. Portrait 3:4.`,
  },
  {
    name: "showcase-showa",
    relPath: "public/lp/showcase-showa.png",
    prompt: `Japanese Showa-era retro illustration, nostalgic warm tones, vintage 1960s Japanese aesthetic. A family dinner scene around a low chabudai table, steaming rice, hot tea in a kyusu teapot, a small black-and-white television in the background. Muted earth tones, cream and warm brown. ${SHARED_STYLE}. Portrait 3:4.`,
  },
  {
    name: "og",
    // Gemini returns JPEG bytes; the file is served as /og.jpg (UX-14).
    relPath: "public/og.jpg",
    prompt: `A soft watercolor landscape illustration of an open picture book lying on a warm wooden table, with soft morning light, handwritten memory notes, dried flowers, and several small colorful picture books stacked beside it. Pastel cream, sky-blue and peach palette. Calm, warm, nostalgic Japanese children's book atmosphere. Wide landscape composition suitable for social sharing preview. ${SHARED_STYLE}. Landscape 1200x630.`,
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateOne(ai, job, attempt = 1) {
  const outputPath = path.join(ROOT, job.relPath);
  if (!FORCE && fs.existsSync(outputPath)) {
    console.log(`[skip] ${job.name} already exists (use --force to regenerate)`);
    return { ok: true, skipped: true };
  }
  try {
    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: [{ parts: [{ text: job.prompt }] }],
      config: {
        responseModalities: [Modality.IMAGE, Modality.TEXT],
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        const dir = path.dirname(outputPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const buf = Buffer.from(part.inlineData.data, "base64");
        fs.writeFileSync(outputPath, buf);
        const sizeKb = Math.round(buf.length / 1024);
        console.log(`[ok]   ${job.name} → ${job.relPath} (${sizeKb} KB)`);
        return { ok: true };
      }
    }
    throw new Error("No image data in Gemini response");
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (attempt <= MAX_RETRIES) {
      const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      console.error(`[warn] ${job.name} attempt ${attempt} failed: ${msg}. retry in ${delay}ms`);
      await sleep(delay);
      return generateOne(ai, job, attempt + 1);
    }
    console.error(`[fail] ${job.name} all attempts failed: ${msg}`);
    return { ok: false, error: msg };
  }
}

async function runInChunks(items, worker, concurrency) {
  const results = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const chunk = items.slice(i, i + concurrency);
    const chunkResults = await Promise.all(chunk.map(worker));
    results.push(...chunkResults);
  }
  return results;
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("GEMINI_API_KEY is not set. Run with: node --env-file=.env.local scripts/generate-lp-images.mjs");
    process.exit(1);
  }

  const targetJobs = ONLY ? JOBS.filter((job) => job.name === ONLY) : JOBS;
  if (targetJobs.length === 0) {
    console.error(`No job matched --only=${ONLY}. Available: ${JOBS.map((j) => j.name).join(", ")}`);
    process.exit(1);
  }

  console.log(`[start] generating ${targetJobs.length} image(s) with model ${IMAGE_MODEL}`);
  console.log(`[start] concurrency=${CONCURRENCY}, force=${FORCE}`);

  const ai = new GoogleGenAI({ apiKey });
  const results = await runInChunks(targetJobs, (job) => generateOne(ai, job), CONCURRENCY);

  const failed = results.filter((r) => !r.ok);
  const skipped = results.filter((r) => r.skipped).length;
  const created = results.length - failed.length - skipped;
  console.log(`[done] created=${created}, skipped=${skipped}, failed=${failed.length}`);
  if (failed.length > 0) process.exit(2);
}

main().catch((error) => {
  console.error("[fatal]", error);
  process.exit(1);
});
