import { describe, expect, it, vi } from "vitest";

// buildRecoveryEmail is a pure function, but @/lib/bookRecovery also imports
// the Prisma singleton for the token helpers — stub it so importing the module
// never constructs a real client.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { buildRecoveryEmail } from "@/lib/bookRecovery";

const RECOVERY_URL =
  "http://localhost:3000/api/books/recover?token=test-token";

const EXPECTED_JA_SUBJECT = "【おもいでえほん】絵本へのアクセスを復元するリンク";
const EXPECTED_JA_TEXT = [
  "おもいでえほんをご利用いただきありがとうございます。",
  "",
  "以下のリンクを開くと、このメールアドレスで購入された絵本に",
  "このブラウザから再びアクセスできるようになります。",
  "",
  RECOVERY_URL,
  "",
  "リンクの有効期限は30分です。",
  "このメールに心当たりがない場合は、破棄してください。",
].join("\n");

describe("buildRecoveryEmail locales", () => {
  it("defaults to the historical ja subject and body, byte for byte", () => {
    const mail = buildRecoveryEmail({ recoveryUrl: RECOVERY_URL });

    expect(mail.subject).toBe(EXPECTED_JA_SUBJECT);
    expect(mail.text).toBe(EXPECTED_JA_TEXT);
  });

  it("produces the same ja output when locale is passed explicitly", () => {
    const mail = buildRecoveryEmail({ recoveryUrl: RECOVERY_URL }, "ja");

    expect(mail).toEqual(buildRecoveryEmail({ recoveryUrl: RECOVERY_URL }));
  });

  it("builds an English subject for the en locale", () => {
    const mail = buildRecoveryEmail({ recoveryUrl: RECOVERY_URL }, "en");

    expect(mail.subject).toBe(
      "[Omoide Ehon] Link to restore access to your memory books"
    );
  });

  it("builds an English body carrying the same information as ja", () => {
    const mail = buildRecoveryEmail({ recoveryUrl: RECOVERY_URL }, "en");

    expect(mail.text).toBe(
      [
        "Thank you for using Omoide Ehon.",
        "",
        "Open the link below to regain access from this browser to the",
        "memory books purchased with this email address.",
        "",
        RECOVERY_URL,
        "",
        "This link expires in 30 minutes.",
        "If you did not request this email, please disregard it.",
      ].join("\n")
    );
    // Information parity with ja: link, 30-minute expiry, disregard notice.
    expect(mail.text).toContain(RECOVERY_URL);
    expect(mail.text).toContain("30 minutes");
    expect(mail.text).not.toMatch(/[぀-ヿ一-鿿]/);
  });
});
