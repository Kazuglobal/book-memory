import "server-only";
import { getCloudflareEnv, getEmailBinding } from "./cloudflare";

// Audit H-1: minimal email sending abstraction for the book recovery
// magic-link flow. Drivers:
//   - "console":    logs the mail to the server console (local dev default)
//   - "resend":     Resend REST API (EMAIL_FROM + RESEND_API_KEY required)
//   - "cloudflare": Cloudflare Email Service send_email binding (EMAIL + EMAIL_FROM required)
// In production-like environments the driver must be configured explicitly;
// callers treat a null driver as "feature unavailable" (no crash, no send).

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
};

type EmailDriver = "console" | "resend" | "cloudflare";

function isProductionLike(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  );
}

export function getEmailDriver(): EmailDriver | null {
  const configured = (
    process.env.EMAIL_DRIVER?.trim() || getCloudflareEnv()?.EMAIL_DRIVER?.trim()
  )?.toLowerCase();
  if (configured === "console" || configured === "resend" || configured === "cloudflare") {
    return configured;
  }
  if (configured) {
    throw new Error(`Unsupported EMAIL_DRIVER: ${configured}`);
  }
  return isProductionLike() ? null : "console";
}

export function isEmailConfigured(): boolean {
  const driver = getEmailDriver();
  if (driver === null) return false;
  if (driver === "console") return true;
  const fromRaw = process.env.EMAIL_FROM?.trim() || getCloudflareEnv()?.EMAIL_FROM?.trim();
  if (!fromRaw) return false;
  if (driver === "cloudflare") {
    if (!getEmailBinding()) return false;
    try {
      parseCloudflareEmailAddress(fromRaw);
      return true;
    } catch {
      return false;
    }
  }
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

async function sendViaResend(message: EmailMessage): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || getCloudflareEnv()?.EMAIL_FROM?.trim();

  if (!apiKey || !from) {
    throw new Error("EMAIL_DRIVER=resend requires RESEND_API_KEY and EMAIL_FROM");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
      ...(message.replyTo ? { reply_to: message.replyTo } : {}),
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Resend API returned ${response.status}: ${body.slice(0, 200)}`);
  }
}

// Review 2026-09-02, P-4: hosted deployments (staging) keep Workers Logs at
// 100% sampling, and staging may be seeded with production exports. A recovery
// email body contains a bearer magic link, so outside local development the
// console driver logs only that a message was sent — never the link or the
// full recipient address.
function isHostedDeployment(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.DEPLOYMENT_TIER === "staging" ||
    process.env.DEPLOYMENT_TIER === "production"
  );
}

function maskEmail(address: string): string {
  const [local, domain] = address.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`;
}

export function formatConsoleEmail(message: EmailMessage): string {
  if (isHostedDeployment()) {
    return `[email.console] to=${maskEmail(message.to)} subject=${message.subject} (body redacted)`;
  }
  return `[email.console] to=${message.to} subject=${message.subject}\n${message.text}`;
}

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const PLAIN_EMAIL_RE =
  /^[^\x00-\x20\x7f@<>,;"\\()[\]:]+@[^\x00-\x20\x7f@<>,;"\\()[\]:]+\.[^\x00-\x20\x7f@<>,;"\\()[\]:]+$/;
const NAMED_EMAIL_RE =
  /^([^<>]*)<([^\x00-\x20\x7f@<>,;"\\()[\]:]+@[^\x00-\x20\x7f@<>,;"\\()[\]:]+\.[^\x00-\x20\x7f@<>,;"\\()[\]:]+)>$/;

export function parseCloudflareEmailAddress(
  raw: string
): string | { email: string; name: string } {
  if (CONTROL_CHAR_RE.test(raw)) {
    throw new Error("Invalid email address format for Cloudflare Email Service");
  }
  const trimmed = raw.trim();
  if (PLAIN_EMAIL_RE.test(trimmed)) {
    return trimmed;
  }
  const named = trimmed.match(NAMED_EMAIL_RE);
  if (named) {
    let name = named[1].trim();
    if (/^"[^"]*"$/.test(name)) {
      name = name.slice(1, -1).trim();
    }
    const email = named[2].trim();
    return name ? { email, name } : email;
  }
  throw new Error("Invalid email address format for Cloudflare Email Service");
}

async function sendViaCloudflare(message: EmailMessage): Promise<void> {
  const binding = getEmailBinding();
  const fromRaw = process.env.EMAIL_FROM?.trim() || getCloudflareEnv()?.EMAIL_FROM?.trim();

  if (!binding) {
    throw new Error("EMAIL_DRIVER=cloudflare requires the Cloudflare send_email binding EMAIL");
  }
  if (!fromRaw) {
    throw new Error("EMAIL_DRIVER=cloudflare requires EMAIL_FROM");
  }
  if (CONTROL_CHAR_RE.test(message.subject)) {
    throw new Error("Invalid email subject for Cloudflare Email Service");
  }

  const from = parseCloudflareEmailAddress(fromRaw);
  const to = parseCloudflareEmailAddress(message.to);
  const replyTo = message.replyTo ? parseCloudflareEmailAddress(message.replyTo) : undefined;

  await binding.send({
    from,
    to,
    subject: message.subject,
    text: message.text,
    ...(message.html ? { html: message.html } : {}),
    ...(replyTo ? { replyTo } : {}),
  });
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const driver = getEmailDriver();

  if (driver === null) {
    throw new Error("Email sending is not configured (set EMAIL_DRIVER)");
  }

  if (driver === "console") {
    console.info(formatConsoleEmail(message));
    return;
  }

  if (driver === "cloudflare") {
    await sendViaCloudflare(message);
    return;
  }

  await sendViaResend(message);
}
