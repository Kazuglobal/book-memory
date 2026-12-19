import { GoogleGenAI } from "@google/genai";
import { consumeGeminiQuota } from "./geminiQuota";
import { trackGeminiAttempt } from "./aiUsage";

const TEXT_MODEL = "gemini-3.1-flash-lite-preview";
const IMAGE_MODEL = "gemini-3.1-flash-lite-image";

// Bounds how long a single Gemini text request can hang. Without this, a
// stalled request never resolves or rejects, leaving book generation stuck
// in "writing" forever instead of failing into the existing refund path.
// 180s because full-book JSON generation (up to 30 pages) regularly needs
// more than the previous 120s on the flash-lite model.
export const TEXT_GENERATION_TIMEOUT_MS = 180_000;

// A timed-out request is usually transient (slow model sampling), so retry
// once with a fresh signal before giving up and triggering the refund path.
const MAX_TIMEOUT_RETRIES = 1;

let clientInstance: GoogleGenAI | null = null;

type TextGenerationOptions = {
  skipDailyQuota?: boolean;
  quota?: "interview";
};

function getClient(): GoogleGenAI {
  if (clientInstance) return clientInstance;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is not set");
  }
  clientInstance = new GoogleGenAI({ apiKey });
  return clientInstance;
}

function isTimeoutAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

// Issues one text request with a per-attempt timeout signal. AbortSignal
// instances are single-use, so each retry must create a fresh one.
async function requestTextFromGemini(
  ai: GoogleGenAI,
  prompt: string,
  config: { responseMimeType?: string },
  attempt: number = 1,
  options: TextGenerationOptions = {}
): Promise<string> {
  try {
    // Count every provider attempt, including timeout and JSON-parse retries.
    // Free books have a per-book cap. Interviews have a separate per-call cap.
    if (!options.skipDailyQuota) {
      await consumeGeminiQuota(options.quota);
    }
    const response = await trackGeminiAttempt("text", TEXT_MODEL, () => ai.models.generateContent({
      model: TEXT_MODEL,
      contents: [{ parts: [{ text: prompt }] }],
      config: {
        ...config,
        abortSignal: AbortSignal.timeout(TEXT_GENERATION_TIMEOUT_MS),
      },
    }));
    const text = response.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error("No text in Gemini response");
    }
    return text;
  } catch (error) {
    if (isTimeoutAbortError(error) && attempt <= MAX_TIMEOUT_RETRIES) {
      console.error(
        `[geminiClient] Gemini text request timed out after ${TEXT_GENERATION_TIMEOUT_MS}ms (attempt ${attempt}/${MAX_TIMEOUT_RETRIES + 1}). Retrying with a fresh signal.`
      );
      return requestTextFromGemini(ai, prompt, config, attempt + 1, options);
    }
    throw error;
  }
}

export async function generateText(
  prompt: string,
  options?: TextGenerationOptions
): Promise<string> {
  const ai = getClient();
  const text = await requestTextFromGemini(ai, prompt, {}, 1, options);
  return text.trim();
}

// Gemini occasionally wraps JSON responses in a markdown code fence (```json ... ```)
// even when responseMimeType is set to application/json. Strip that wrapper before
// attempting to parse so we don't treat a well-formed-but-wrapped response as garbage.
function stripJsonCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

/**
 * The first complete top-level JSON object/array in `text`, or null when it is
 * never closed (a truncated response). String-aware, so braces and escaped
 * quotes inside string values do not end the value early.
 */
function firstCompleteJsonValue(text: string): string | null {
  const start = text.search(/[{[]/);
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{" || char === "[") depth += 1;
    else if (char === "}" || char === "]") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}

/**
 * Parses a Gemini JSON response. The model sometimes returns the complete
 * value followed by junk — observed 2026-09-30: a whole book JSON plus one
 * stray "}" — which strict JSON.parse rejects. The complete value is used as
 * is; a truncated response still throws, so the caller retries instead of
 * guessing the missing part.
 */
function parseGeminiJson(text: string): unknown {
  const stripped = stripJsonCodeFence(text);
  try {
    return JSON.parse(stripped);
  } catch (error) {
    const complete = firstCompleteJsonValue(stripped);
    if (complete === null || complete.length === stripped.length) throw error;
    return JSON.parse(complete);
  }
}

const MAX_JSON_PARSE_RETRIES = 2;
const JSON_PARSE_RETRY_DELAY_MS = 1000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJsonFromGemini<T>(
  ai: GoogleGenAI,
  prompt: string,
  attempt: number = 1,
  options: { skipDailyQuota?: boolean } = {}
): Promise<T> {
  const text = await requestTextFromGemini(
    ai,
    prompt,
    {
      responseMimeType: "application/json",
    },
    1,
    options
  );

  try {
    return parseGeminiJson(text) as T;
  } catch {
    console.error(
      `[geminiClient] Failed to parse Gemini JSON response on attempt ${attempt}/${MAX_JSON_PARSE_RETRIES + 1}. Response length: ${text.length}.`
    );

    if (attempt > MAX_JSON_PARSE_RETRIES) {
      throw new Error("Gemini応答のJSONパースに失敗しました");
    }

    await delay(JSON_PARSE_RETRY_DELAY_MS * Math.pow(2, attempt - 1));
    return requestJsonFromGemini<T>(ai, prompt, attempt + 1, options);
  }
}

export async function generateTextWithJson<T>(
  prompt: string,
  options?: { skipDailyQuota?: boolean }
): Promise<T> {
  const ai = getClient();
  return requestJsonFromGemini<T>(ai, prompt, 1, options);
}

// Reading one image is far quicker than writing a book; do not let an upload
// hang for the three minutes a full-book request may take.
const IMAGE_REVIEW_TIMEOUT_MS = 45_000;

/**
 * One multimodal request: a prompt plus one image, answered as JSON. Used to
 * review a photo the owner uploads. No retries: the caller fails closed and
 * the owner can simply try again.
 */
export async function generateJsonFromImage<T>(
  prompt: string,
  image: { bytes: Uint8Array; mimeType: "image/png" }
): Promise<T> {
  const ai = getClient();
  await consumeGeminiQuota();
  const response = await trackGeminiAttempt("image_review", TEXT_MODEL, () => ai.models.generateContent({
    model: TEXT_MODEL,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: image.mimeType,
              data: Buffer.from(image.bytes).toString("base64"),
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      abortSignal: AbortSignal.timeout(IMAGE_REVIEW_TIMEOUT_MS),
    },
  }));
  const text = response.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("No text in Gemini response");
  }
  return parseGeminiJson(text) as T;
}

export { getClient, IMAGE_MODEL };
