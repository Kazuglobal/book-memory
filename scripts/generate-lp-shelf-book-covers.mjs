#!/usr/bin/env node
// Generates one unique cover illustration per book shown on the LP's shared
// bookshelf (ShelfScene.tsx) — 5 "everyone's books" + 3 classes x 7 books =
// 26 covers total, each depicting that specific memory so every book on the
// shelf looks genuinely different (gpt-image-2, quality "medium").
//
// Usage:
//   node --env-file=.env.local scripts/generate-lp-shelf-book-covers.mjs [--force] [--only=<name>]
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

const CAST = `Recurring characters that may appear (keep designs identical whenever shown):
- a small brown shiba inu dog with cream-colored chest, wearing a bright yellow bandana around its neck
- Yuki: a Japanese schoolgirl, short black bob hair, navy track jacket over a school uniform
- Mika: a Japanese schoolgirl, long dark hair in a low ponytail, beige cardigan
- Nao: a Japanese schoolgirl, glasses, shoulder-length hair, school blazer or track jersey`;

const STYLE = `Style: soft hand-painted Japanese children's picture book watercolor, warm pastel palette, visible paper grain, loose gentle brushwork, storybook composition, cropped close so it reads well as a small book-cover thumbnail. Setting: a Japanese public middle school in 1998, nostalgic late-90s Japan. Absolutely no text, no letters, no captions, no watermark, no panel borders.`;

const DIR = "public/lp/covers/books";

const JOBS = [
  // ---- 「みんなの絵本」 featured row (5) ----
  {
    name: "featured-rooftop-shiba",
    relPath: `${DIR}/featured-rooftop-shiba.webp`,
    prompt: `Picture-book cover illustration: close-up of the small brown shiba inu with the yellow bandana wrapped snugly in a navy track jacket, sitting on a school rooftop with autumn culture-festival bunting fluttering above. ${CAST} ${STYLE}`,
  },
  {
    name: "featured-track-nao",
    relPath: `${DIR}/featured-track-nao.webp`,
    prompt: `Picture-book cover illustration: Nao, a Japanese schoolgirl with glasses and a track jersey, mid-stride running on a school running track at sunrise, determined expression, long morning shadows. ${CAST} ${STYLE}`,
  },
  {
    name: "featured-music-room-piano",
    relPath: `${DIR}/featured-music-room-piano.webp`,
    prompt: `Picture-book cover illustration: a kind elderly Japanese male music teacher playing an upright piano in a school music room at sunset, warm orange light streaming through tall windows, sheet music on the stand. ${STYLE}`,
  },
  {
    name: "featured-summer-library",
    relPath: `${DIR}/featured-summer-library.webp`,
    prompt: `Picture-book cover illustration: two Japanese schoolgirls (Yuki and Mika) sitting together at a wooden library table by a tall window in summer, books stacked between them, soft afternoon light and dust motes in the air. ${CAST} ${STYLE}`,
  },
  {
    name: "featured-graduation-morning",
    relPath: `${DIR}/featured-graduation-morning.webp`,
    prompt: `Picture-book cover illustration: a quiet school entrance hallway with rows of shoe lockers, a single school bag hanging on a hook, cherry blossoms drifting past the windows on an early graduation morning. ${STYLE}`,
  },
  // ---- 3年A組 (7) ----
  {
    name: "classA-pool-faucet",
    relPath: `${DIR}/classA-pool-faucet.webp`,
    prompt: `Picture-book cover illustration: close-up of an old chrome water faucet by a school swimming pool, water droplets catching the sunlight, blue tiled poolside and rippling water in the background. ${STYLE}`,
  },
  {
    name: "classA-crescent-gate",
    relPath: `${DIR}/classA-crescent-gate.webp`,
    prompt: `Picture-book cover illustration: a school's front gate at dusk under a thin crescent moon, a couple of small student silhouettes walking home, soft purple-blue evening sky. ${STYLE}`,
  },
  {
    name: "classA-commute-dog",
    relPath: `${DIR}/classA-commute-dog.webp`,
    prompt: `Picture-book cover illustration: a small brown dog sitting calmly on a quiet residential street corner along a school commute route, morning sunlight, telephone poles and low houses in the background. ${STYLE}`,
  },
  {
    name: "classA-snowy-busstop",
    relPath: `${DIR}/classA-snowy-busstop.webp`,
    prompt: `Picture-book cover illustration: a snowy morning at a small bus stop near a school, gentle snow falling, fresh footprints in the snow, a school bag resting on the bench. ${STYLE}`,
  },
  {
    name: "classA-science-medaka",
    relPath: `${DIR}/classA-science-medaka.webp`,
    prompt: `Picture-book cover illustration: a glass tank of small killifish (medaka) on a sunny windowsill in a school science classroom, light filtering through the water, plants and pebbles inside the tank. ${STYLE}`,
  },
  {
    name: "classA-nickname-note",
    relPath: `${DIR}/classA-nickname-note.webp`,
    prompt: `Picture-book cover illustration: a small folded handwritten note covered in doodles and nicknames, lying open on a wooden school desk, classroom softly blurred in the background, warm afternoon light. ${STYLE}`,
  },
  {
    name: "classA-rainy-umbrellas",
    relPath: `${DIR}/classA-rainy-umbrellas.webp`,
    prompt: `Picture-book cover illustration: two colorful umbrellas leaning together against a school wall in gentle rain, puddles on the ground reflecting soft light. ${STYLE}`,
  },
  // ---- 3年B組 (7) ----
  {
    name: "classB-balcony-stars",
    relPath: `${DIR}/classB-balcony-stars.webp`,
    prompt: `Picture-book cover illustration: view from a home balcony at night, laundry hanging quietly, looking up at a sky full of stars above distant city lights. ${STYLE}`,
  },
  {
    name: "classB-radio-calisthenics",
    relPath: `${DIR}/classB-radio-calisthenics.webp`,
    prompt: `Picture-book cover illustration: a group of children doing morning radio calisthenics (rajio taiso) in a schoolyard at sunrise, arms raised, long shadows stretching across the ground, summer morning light. ${STYLE}`,
  },
  {
    name: "classB-bento-tamagoyaki",
    relPath: `${DIR}/classB-bento-tamagoyaki.webp`,
    prompt: `Picture-book cover illustration: an open Japanese bento box with golden rolled omelet (tamagoyaki) as the centerpiece, neatly packed rice and small side dishes, soft midday light. ${STYLE}`,
  },
  {
    name: "classB-summer-craft",
    relPath: `${DIR}/classB-summer-craft.webp`,
    prompt: `Picture-book cover illustration: a homemade summer-vacation craft project — a small cardboard robot decorated with paint and bottle caps — sitting on a desk at home, afternoon light through a window. ${STYLE}`,
  },
  {
    name: "classB-jungle-gym",
    relPath: `${DIR}/classB-jungle-gym.webp`,
    prompt: `Picture-book cover illustration: a metal jungle gym in an empty schoolyard at golden hour, long shadows stretching across the sandy ground, warm orange sky. ${STYLE}`,
  },
  {
    name: "classB-pool-key",
    relPath: `${DIR}/classB-pool-key.webp`,
    prompt: `Picture-book cover illustration: an old brass key with a worn wooden tag hanging on a hook beside a school pool entrance, tiled wall background, soft daylight. ${STYLE}`,
  },
  {
    name: "classB-craft-letter",
    relPath: `${DIR}/classB-craft-letter.webp`,
    prompt: `Picture-book cover illustration: a handmade paper letter decorated with crayon drawings, lying on an arts-and-crafts classroom desk next to scissors and a glue stick, warm afternoon light. ${STYLE}`,
  },
  // ---- 3年C組 (7) ----
  {
    name: "classC-art-room-painting",
    relPath: `${DIR}/classC-art-room-painting.webp`,
    prompt: `Picture-book cover illustration: a wooden easel holding an unfinished oil painting in a school art room, a paint palette and brushes on a stool nearby, soft window light. ${STYLE}`,
  },
  {
    name: "classC-library-bookmark",
    relPath: `${DIR}/classC-library-bookmark.webp`,
    prompt: `Picture-book cover illustration: a handmade paper bookmark with pressed flowers resting on an open book at a school library counter, warm afternoon light. ${STYLE}`,
  },
  {
    name: "classC-schoolyard-sakura",
    relPath: `${DIR}/classC-schoolyard-sakura.webp`,
    prompt: `Picture-book cover illustration: a wide view of a schoolyard with one large blooming cherry blossom tree, petals drifting in the breeze, small distant figures of students. ${STYLE}`,
  },
  {
    name: "classC-chalkboard-doodle",
    relPath: `${DIR}/classC-chalkboard-doodle.webp`,
    prompt: `Picture-book cover illustration: an empty classroom in late afternoon light, a small chalk doodle drawing in the corner of the chalkboard, rows of empty wooden desks. ${STYLE}`,
  },
  {
    name: "classC-shoe-locker-letter",
    relPath: `${DIR}/classC-shoe-locker-letter.webp`,
    prompt: `Picture-book cover illustration: a school shoe locker (geta-bako) with a folded paper letter peeking out of one cubby, soft entryway light, indoor shoes visible in neighboring cubbies. ${STYLE}`,
  },
  {
    name: "classC-health-room-window",
    relPath: `${DIR}/classC-health-room-window.webp`,
    prompt: `Picture-book cover illustration: a calm school health room (nurse's office) with a curtained bed, a window looking out over a green schoolyard, soft afternoon light. ${STYLE}`,
  },
  {
    name: "classC-closing-ceremony",
    relPath: `${DIR}/classC-closing-ceremony.webp`,
    prompt: `Picture-book cover illustration: students seen from behind, standing in rows in a school gymnasium during a closing-ceremony assembly, sunlight streaming through high windows above. ${STYLE}`,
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
      "OPENAI_API_KEY is not set. Run with: node --env-file=.env.local scripts/generate-lp-shelf-book-covers.mjs"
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
