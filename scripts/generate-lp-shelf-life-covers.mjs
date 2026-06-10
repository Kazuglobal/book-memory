#!/usr/bin/env node
// Generates 26 new shelf-book cover illustrations (one per book on the LP's
// shared bookshelf, ShelfScene.tsx) depicting each person's CURRENT job/life
// — replacing the earlier "1998 school memory" covers — so the shelf reads
// as "everyone's life journey since graduation" (gpt-image-2, quality "medium").
//
// Usage:
//   node --env-file=.env.local scripts/generate-lp-shelf-life-covers.mjs [--force] [--only=<name>]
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
const REQUEST_TIMEOUT_MS = 180_000;
const SIZE = "1024x1536";

const args = new Set(process.argv.slice(2));
const FORCE = args.has("--force");
const ONLY = [...args]
  .filter((arg) => arg.startsWith("--only="))
  .map((arg) => arg.slice("--only=".length))[0];

const STYLE = `Style: soft hand-painted Japanese children's picture book watercolor, warm pastel palette, visible paper grain, loose gentle brushwork, storybook composition, cropped close so it reads well as a small book-cover thumbnail. Setting: present-day Japan, warm everyday-life atmosphere, gentle nostalgic-but-modern mood. Absolutely no text, no letters, no captions, no watermark, no panel borders, no readable signage.`;

const DIR = "public/lp/covers/life";

const JOBS = [
  // ---- 「みんなの絵本」 featured row (5) ----
  {
    name: "featured-nurse-dawn",
    relPath: `${DIR}/featured-nurse-dawn.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman in a nurse's uniform stepping out of a hospital's night entrance at dawn after a night shift, soft pink morning light, her shadow long on the pavement, a gentle tired smile. ${STYLE}`,
  },
  {
    name: "featured-ramen-shop",
    relPath: `${DIR}/featured-ramen-shop.webp`,
    prompt: `Picture-book cover illustration: a Japanese man in a happi coat and headband standing proudly behind the counter of a small family ramen shop he inherited, steam rising from a bowl of ramen, warm string lights and wooden counter. ${STYLE}`,
  },
  {
    name: "featured-nursery-teacher",
    relPath: `${DIR}/featured-nursery-teacher.webp`,
    prompt: `Picture-book cover illustration: a young Japanese woman nursery-school teacher crouching down in a sunny schoolyard, surrounded by small children's drawings and toys, warm afternoon light, a watering can and flowerpots nearby. ${STYLE}`,
  },
  {
    name: "featured-programmer-night",
    relPath: `${DIR}/featured-programmer-night.webp`,
    prompt: `Picture-book cover illustration: a Japanese man working late at a desk by a window, laptop glowing softly, a cup of coffee, city lights and stars visible through the window at night, cozy warm desk lamp light. ${STYLE}`,
  },
  {
    name: "featured-flower-shop",
    relPath: `${DIR}/featured-flower-shop.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman opening the shutters of her small flower shop early in the morning, buckets of colorful fresh flowers lined up outside, soft morning sunlight, a hand-lettered chalkboard sign (no readable text). ${STYLE}`,
  },
  // ---- 3年A組 (7) ----
  {
    name: "classA-farmer-field",
    relPath: `${DIR}/classA-farmer-field.webp`,
    prompt: `Picture-book cover illustration: a Japanese man in work clothes and a straw hat standing in a green rice field he inherited from his family, mountains in the background, morning mist, a small tractor nearby. ${STYLE}`,
  },
  {
    name: "classA-travel-agent",
    relPath: `${DIR}/classA-travel-agent.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman in a travel-agency uniform standing in an airport departure lobby, rolling suitcase beside her, large windows showing airplanes and a bright sky, a sense of journeys ahead. ${STYLE}`,
  },
  {
    name: "classA-veterinarian",
    relPath: `${DIR}/classA-veterinarian.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman veterinarian in a white coat gently examining a small dog on an exam table in a cozy animal clinic, morning light through the window, medical charts and pet toys around. ${STYLE}`,
  },
  {
    name: "classA-firefighter",
    relPath: `${DIR}/classA-firefighter.webp`,
    prompt: `Picture-book cover illustration: a Japanese male firefighter in uniform standing beside a red fire truck at night, station lights glowing warmly, a quiet moment before a call, stars in the sky above. ${STYLE}`,
  },
  {
    name: "classA-bakery-morning",
    relPath: `${DIR}/classA-bakery-morning.webp`,
    prompt: `Picture-book cover illustration: a Japanese man in a baker's apron pulling a tray of fresh bread from an oven in a small bakery before sunrise, warm golden light from the oven, loaves and pastries on wooden shelves. ${STYLE}`,
  },
  {
    name: "classA-hairdresser",
    relPath: `${DIR}/classA-hairdresser.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman hairdresser styling a customer's hair in a bright, plant-filled hair salon, mirrors and styling tools around, soft afternoon light through large windows. ${STYLE}`,
  },
  {
    name: "classA-construction",
    relPath: `${DIR}/classA-construction.webp`,
    prompt: `Picture-book cover illustration: a Japanese man in a hard hat and work vest reviewing blueprints at a small construction site he now runs with his father, wooden house frame under construction, warm afternoon sun. ${STYLE}`,
  },
  // ---- 3年B組 (7) ----
  {
    name: "classB-taxi-driver",
    relPath: `${DIR}/classB-taxi-driver.webp`,
    prompt: `Picture-book cover illustration: a Japanese male taxi driver sitting in his taxi at night, city lights and neon reflections glowing through the windshield, a calm content expression, a small charm hanging from the mirror. ${STYLE}`,
  },
  {
    name: "classB-music-teacher",
    relPath: `${DIR}/classB-music-teacher.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman music teacher standing at a piano in an empty after-school music room, golden late-afternoon light, sheet music and instrument cases around the room. ${STYLE}`,
  },
  {
    name: "classB-librarian",
    relPath: `${DIR}/classB-librarian.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman librarian quietly shelving books between tall wooden bookshelves in a calm public library, soft light filtering through high windows, dust motes in the air. ${STYLE}`,
  },
  {
    name: "classB-mechanic",
    relPath: `${DIR}/classB-mechanic.webp`,
    prompt: `Picture-book cover illustration: a Japanese man in mechanic's overalls working under the hood of a car in a small auto-repair garage, tools hanging on a pegboard wall, warm afternoon light from the open garage door. ${STYLE}`,
  },
  {
    name: "classB-fisherman",
    relPath: `${DIR}/classB-fisherman.webp`,
    prompt: `Picture-book cover illustration: a Japanese fisherman standing on the deck of a small fishing boat at sunrise, nets and buoys around him, calm sea and a harbor with other boats in the background. ${STYLE}`,
  },
  {
    name: "classB-caregiver",
    relPath: `${DIR}/classB-caregiver.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman caregiver gently helping an elderly person walk in a sunny corridor of a care facility, warm soft light, plants and handrails along the wall. ${STYLE}`,
  },
  {
    name: "classB-patissier",
    relPath: `${DIR}/classB-patissier.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman pastry chef carefully decorating a cake in a small bright patisserie kitchen, rows of colorful desserts in a glass display case nearby, soft morning light. ${STYLE}`,
  },
  // ---- 3年C組 (7) ----
  {
    name: "classC-illustrator",
    relPath: `${DIR}/classC-illustrator.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman illustrator working at a drawing tablet in a cozy home studio filled with art supplies, plants, and finished artworks pinned to the wall, warm desk lamp light at dusk. ${STYLE}`,
  },
  {
    name: "classC-rice-farmer",
    relPath: `${DIR}/classC-rice-farmer.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman standing in a golden rice paddy at harvest time near her hometown, mountains and a small farmhouse in the background, warm autumn light. ${STYLE}`,
  },
  {
    name: "classC-midwife",
    relPath: `${DIR}/classC-midwife.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman midwife in scrubs sitting quietly in a softly lit hospital nursery at night, rows of bassinets nearby, calm and tender atmosphere. ${STYLE}`,
  },
  {
    name: "classC-it-engineer",
    relPath: `${DIR}/classC-it-engineer.webp`,
    prompt: `Picture-book cover illustration: a Japanese man working from home at a desk by a window with a laptop and second monitor, a cup of tea, houseplants, soft daytime light, a relaxed remote-work atmosphere. ${STYLE}`,
  },
  {
    name: "classC-zakka-shop",
    relPath: `${DIR}/classC-zakka-shop.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman arranging handmade goods and pottery on shelves in her small lifestyle-goods shop before opening, warm string lights, large front window with morning light streaming in. ${STYLE}`,
  },
  {
    name: "classC-pe-teacher",
    relPath: `${DIR}/classC-pe-teacher.webp`,
    prompt: `Picture-book cover illustration: a Japanese woman physical-education teacher in a tracksuit blowing a whistle on a school athletic field during morning assembly, students in neat rows seen from behind, bright morning sky. ${STYLE}`,
  },
  {
    name: "classC-city-hall",
    relPath: `${DIR}/classC-city-hall.webp`,
    prompt: `Picture-book cover illustration: a Japanese man in a shirt and tie working at a city-hall service counter, helping a visitor, neat stacks of forms and a small potted plant on the counter, calm fluorescent-lit interior with warm afternoon light from a window. ${STYLE}`,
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
      "OPENAI_API_KEY is not set. Run with: node --env-file=.env.local scripts/generate-lp-shelf-life-covers.mjs"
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
