import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const STRIPE_ENV = {
  STRIPE_SECRET_KEY: "sk_test_123",
  STRIPE_PRICE_LIGHT: "price_light",
  STRIPE_PRICE_STANDARD: "price_standard",
  STRIPE_PRICE_PREMIUM: "price_premium",
  STRIPE_WEBHOOK_SECRET: "whsec_123",
};

const LEGAL_ENV = {
  LEGAL_SELLER_NAME: "思い出絵本スタジオ",
  LEGAL_OPERATOR_NAME: "山田花子",
  LEGAL_ADDRESS: "東京都千代田区1-2-3",
  LEGAL_CONTACT_EMAIL: "support@example.com",
  LEGAL_ADDRESS_NOTE: "番地は請求があれば遅滞なく開示します。",
  LEGAL_PHONE_NOTE: "電話番号は請求があれば遅滞なく開示します。",
};

function stubEnv(entries: Record<string, string>) {
  for (const [key, value] of Object.entries(entries)) {
    vi.stubEnv(key, value);
  }
}

function stubRequiredEnv() {
  stubEnv({
    ...STRIPE_ENV,
    ...LEGAL_ENV,
  });
}

describe("appConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("reads legal disclosure values from environment variables", async () => {
    stubRequiredEnv();

    const { getLegalDisclosure } = await import("@/lib/appConfig");

    expect(getLegalDisclosure()).toEqual({
      sellerName: LEGAL_ENV.LEGAL_SELLER_NAME,
      operatorName: LEGAL_ENV.LEGAL_OPERATOR_NAME,
      address: LEGAL_ENV.LEGAL_ADDRESS,
      contactEmail: LEGAL_ENV.LEGAL_CONTACT_EMAIL,
      addressNote: LEGAL_ENV.LEGAL_ADDRESS_NOTE,
      phoneNote: LEGAL_ENV.LEGAL_PHONE_NOTE,
    });
  });

  it("reports the missing legal env key clearly", async () => {
    stubRequiredEnv();
    vi.stubEnv("LEGAL_SELLER_NAME", "");

    const { getLegalDisclosure } = await import("@/lib/appConfig");

    expect(() => getLegalDisclosure()).toThrow(/LEGAL_SELLER_NAME/);
  });

  it("reports missing Stripe webhook secret clearly", async () => {
    stubRequiredEnv();
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");

    const { getStripeWebhookSecret } = await import("@/lib/appConfig");

    expect(() => getStripeWebhookSecret()).toThrow(/STRIPE_WEBHOOK_SECRET/);
  });

  it("reports missing Stripe price IDs clearly", async () => {
    stubRequiredEnv();
    vi.stubEnv("STRIPE_PRICE_STANDARD", "");

    const { getStripePrices } = await import("@/lib/appConfig");

    expect(() => getStripePrices()).toThrow(/STRIPE_PRICE_STANDARD/);
  });

  it("getBaseUrl returns NEXT_PUBLIC_BASE_URL when configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://app.example.com");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(getBaseUrl()).toBe("https://app.example.com");
    expect(getBaseUrl("http://attacker.example.com/api/checkout")).toBe(
      "https://app.example.com"
    );
  });

  it("getBaseUrl rejects a configured Windows path", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "C:\\Users\\s1598\\edosaki");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(() => getBaseUrl()).toThrow(/NEXT_PUBLIC_BASE_URL/);
  });

  it("getBaseUrl rejects a configured value without http scheme", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "localhost:3000");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(() => getBaseUrl()).toThrow(/NEXT_PUBLIC_BASE_URL/);
  });

  it("getBaseUrl falls back to request origin when NEXT_PUBLIC_BASE_URL is not set", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
    vi.stubEnv("NODE_ENV", "development");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(getBaseUrl("http://localhost:3000/api/checkout")).toBe(
      "http://127.0.0.1:3000"
    );
  });

  it("getBaseUrl returns localhost default when no env var and no requestUrl (development)", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
    vi.stubEnv("NODE_ENV", "development");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(getBaseUrl()).toBe("http://localhost:3000");
  });

  it("getBaseUrl throws in non-development when NEXT_PUBLIC_BASE_URL is not set", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
    vi.stubEnv("NODE_ENV", "production");

    const { getBaseUrl } = await import("@/lib/appConfig");

    expect(() => getBaseUrl()).toThrow("NEXT_PUBLIC_BASE_URL");
    expect(() => getBaseUrl("http://attacker.example.com/api/checkout")).toThrow(
      "NEXT_PUBLIC_BASE_URL"
    );
  });

  it("renders the legal page using configured disclosure values", async () => {
    stubRequiredEnv();

    const { default: LegalPage } = await import("@/app/legal/page");
    const markup = renderToStaticMarkup(LegalPage());

    expect(markup).toContain(LEGAL_ENV.LEGAL_SELLER_NAME);
    expect(markup).toContain(LEGAL_ENV.LEGAL_OPERATOR_NAME);
    expect(markup).toContain(LEGAL_ENV.LEGAL_ADDRESS);
    expect(markup).toContain(LEGAL_ENV.LEGAL_CONTACT_EMAIL);
    expect(markup).toContain(LEGAL_ENV.LEGAL_PHONE_NOTE);
    expect(markup).not.toContain("記載してください");
  });

  it("renders the privacy page with the configured contact email", async () => {
    stubRequiredEnv();

    const { default: PrivacyPage } = await import("@/app/legal/privacy/page");
    const markup = renderToStaticMarkup(PrivacyPage());

    expect(markup).toContain("プライバシーポリシー");
    expect(markup).toContain(LEGAL_ENV.LEGAL_CONTACT_EMAIL);
    expect(markup).not.toContain("準備中の草案");
  });

  it("reuses the legal disclosure page for /legal/tokusho", async () => {
    stubRequiredEnv();

    const { default: TokushoPage } = await import("@/app/legal/tokusho/page");
    const markup = renderToStaticMarkup(TokushoPage());

    expect(markup).toContain(LEGAL_ENV.LEGAL_SELLER_NAME);
    expect(markup).toContain(LEGAL_ENV.LEGAL_CONTACT_EMAIL);
    expect(markup).not.toContain("準備中");
  });
});
