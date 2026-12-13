import { afterEach, expect, it, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";

const { constructed, sdk } = vi.hoisted(() => {
  const constructed = vi.fn();
  class GoogleGenAI {
    constructor(options: unknown) {
      constructed(options);
    }
    models = {
      generateContent: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }),
    };
  }
  return { constructed, sdk: { GoogleGenAI } };
});
vi.mock("@google/genai", () => sdk);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.resetModules();
});

it("keeps text on the Developer API and sends images to the configured billing project", async () => {
  vi.stubEnv("GEMINI_API_KEY", "text-only-key");
  vi.stubEnv("GOOGLE_GENAI_USE_VERTEXAI", "true");
  vi.stubEnv("VERTEX_IMAGE_PROJECT_ID", "book-image-test");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const credentials = {
    client_email: "test@example.invalid",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  };
  vi.stubEnv("VERTEX_IMAGE_SERVICE_ACCOUNT_JSON", JSON.stringify({
    type: "service_account", project_id: "identity-project", ...credentials,
  }));
  const { generateText } = await import("@/lib/geminiClient");
  const { getImageClient, IMAGE_MODEL } = await import("@/lib/vertexImageClient.mjs");
  expect(await generateText("hello", { skipDailyQuota: true })).toBe("ok");
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: "image-token" }))
    .mockResolvedValueOnce(Response.json({ candidates: [] }));
  vi.stubGlobal("fetch", fetchMock);
  await getImageClient().models.generateContent({
    model: IMAGE_MODEL,
    contents: [{ role: "user", parts: [{ text: "draw" }] }],
    config: { responseModalities: ["IMAGE"] },
  });
  expect(constructed).toHaveBeenNthCalledWith(1, { vertexai: false, apiKey: "text-only-key" });
  expect(fetchMock.mock.calls[0][0]).toBe("https://oauth2.googleapis.com/token");
  const [url, options] = fetchMock.mock.calls[1];
  expect(url).toContain("/projects/book-image-test/locations/global/publishers/google/models/");
  expect(options.headers.Authorization).toBe("Bearer image-token");
  expect(JSON.parse(options.body).generationConfig.responseModalities).toEqual(["IMAGE"]);
  expect(IMAGE_MODEL).toBe("gemini-nano-banana-3");
});

it("prevents image requests from using the text key when Cloud credentials are missing", async () => {
  vi.stubEnv("VERTEX_IMAGE_PROJECT_ID", "book-image-test");
  vi.stubEnv("GEMINI_API_KEY", "text-only-key");
  vi.stubEnv("VERTEX_IMAGE_SERVICE_ACCOUNT_JSON", "");
  const { getImageClient } = await import("@/lib/vertexImageClient.mjs");
  expect(getImageClient).toThrow("VERTEX_IMAGE_SERVICE_ACCOUNT_JSON");
  expect(constructed).not.toHaveBeenCalled();
});
