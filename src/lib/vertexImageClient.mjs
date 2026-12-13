import { sign } from "node:crypto";

export const IMAGE_MODEL = "gemini-nano-banana-3";

let client;
const tokenUrl = "https://oauth2.googleapis.com/token";

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

async function getAccessToken(account, signal) {
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "RS256", typ: "JWT" });
  const claims = encode({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: tokenUrl,
    iat: now,
    exp: now + 3600,
  });
  const payload = header + "." + claims;
  const signature = sign("RSA-SHA256", Buffer.from(payload), account.private_key);
  const response = await fetch(tokenUrl, {
    method: "POST",
    signal,
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: payload + "." + signature.toString("base64url"),
    }),
  });
  if (!response.ok) throw new Error("Vertex OAuth failed: HTTP " + response.status);
  const { access_token } = await response.json();
  if (!access_token) throw new Error("Vertex OAuth returned no access token");
  return access_token;
}

export function getImageClient() {
  if (client) return client;
  const project = process.env.VERTEX_IMAGE_PROJECT_ID?.trim();
  if (!project) throw new Error("VERTEX_IMAGE_PROJECT_ID is required for image generation");
  const raw = process.env.VERTEX_IMAGE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("VERTEX_IMAGE_SERVICE_ACCOUNT_JSON is required for image generation");

  let account;
  try {
    account = JSON.parse(raw);
  } catch {
    // JSON parser errors can include excerpts from the secret.
    throw new Error("VERTEX_IMAGE_SERVICE_ACCOUNT_JSON must contain valid JSON");
  }
  if (
    account?.type !== "service_account" ||
    ![account.project_id, account.client_email, account.private_key].every(
      (field) => typeof field === "string" && field.trim()
    )
  ) {
    throw new Error("Expected a Google Cloud service account with project_id, client_email and private_key");
  }

  const endpoint = "https://aiplatform.googleapis.com/v1/projects/" +
    encodeURIComponent(project) + "/locations/global/publishers/google/models/" +
    IMAGE_MODEL + ":generateContent";
  client = {
    models: {
      /** @param {import("@google/genai").GenerateContentParameters} request
       * @returns {Promise<import("@google/genai").GenerateContentResponse>} */
      async generateContent({ model, contents, config }) {
        if (model !== IMAGE_MODEL) throw new Error("Unexpected Vertex image model");
        const { abortSignal, ...generationConfig } = config ?? {};
        const token = await getAccessToken(account, abortSignal);
        const response = await fetch(endpoint, {
          method: "POST",
          signal: abortSignal,
          headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({ contents, generationConfig }),
        });
        if (!response.ok) throw new Error("Vertex image generation failed: HTTP " + response.status);
        return response.json();
      },
    },
  };
  return client;
}
