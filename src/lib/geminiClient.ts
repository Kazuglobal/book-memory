import { GoogleGenAI } from "@google/genai";
import { consumeGeminiQuota } from "./geminiQuota";

const TEXT_MODEL = "gemini-3.1-flash-lite-preview";
const IMAGE_MODEL = "gemini-3.1-flash-image-preview";

// Bounds how long a single Gemini text request can hang. Without this, a
// stalled request never resolves or rejects, leaving book generation stuck
// in "writing" forever instead of failing into the existing refund path.
export const TEXT_GENERATION_TIMEOUT_MS = 120_000;

let clientInstance: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (clientInstance) return clientInstance;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is not set");
  }
  clientInstance = new GoogleGenAI({ apiKey });
  return clientInstance;
}

export async function generateText(prompt: string): Promise<string> {
  await consumeGeminiQuota();
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: TEXT_MODEL,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      abortSignal: AbortSignal.timeout(TEXT_GENERATION_TIMEOUT_MS),
    },
  });
  const text = response.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("No text in Gemini response");
  }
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

const MAX_JSON_PARSE_RETRIES = 2;
const JSON_PARSE_RETRY_DELAY_MS = 1000;
const RAW_RESPONSE_LOG_LENGTH = 500;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJsonFromGemini<T>(
  ai: GoogleGenAI,
  prompt: string,
  attempt: number = 1
): Promise<T> {
  const response = await ai.models.generateContent({
    model: TEXT_MODEL,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      responseMimeType: "application/json",
      abortSignal: AbortSignal.timeout(TEXT_GENERATION_TIMEOUT_MS),
    },
  });
  const text = response.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("No text in Gemini response");
  }

  try {
    return JSON.parse(stripJsonCodeFence(text)) as T;
  } catch {
    const snippet = text.slice(0, RAW_RESPONSE_LOG_LENGTH);
    console.error(
      `[geminiClient] Failed to parse Gemini JSON response on attempt ${attempt}/${MAX_JSON_PARSE_RETRIES + 1}. Raw response (first ${RAW_RESPONSE_LOG_LENGTH} chars): ${snippet}`
    );

    if (attempt > MAX_JSON_PARSE_RETRIES) {
      throw new Error("Gemini応答のJSONパースに失敗しました");
    }

    await delay(JSON_PARSE_RETRY_DELAY_MS * Math.pow(2, attempt - 1));
    return requestJsonFromGemini<T>(ai, prompt, attempt + 1);
  }
}

export async function generateTextWithJson<T>(prompt: string): Promise<T> {
  await consumeGeminiQuota();
  const ai = getClient();
  return requestJsonFromGemini<T>(ai, prompt);
}

export { getClient, IMAGE_MODEL };
