import crypto from "crypto";

/**
 * ローカル webhook テスト用スクリプト
 * 使用方法: npx ts-node scripts/test-webhook.ts
 */

const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "whsec_test";
const WEBHOOK_URL = "http://localhost:3000/api/webhooks/stripe";

// テスト用の checkout.session.completed イベント
const mockEvent = {
  id: "evt_test_123",
  object: "event",
  api_version: "2024-04-10",
  created: Math.floor(Date.now() / 1000),
  data: {
    object: {
      id: "cs_test_123",
      object: "checkout.session",
      payment_intent: "pi_test_123",
      metadata: {
        interviewId: "test-interview-id",
        illustrationStyle: "watercolor",
        plan: "basic",
        pageCount: "8",
      },
    },
  },
  type: "checkout.session.completed",
};

async function generateSignature(payload: string): Promise<string> {
  const timestamp = Math.floor(Date.now() / 1000);
  const signedContent = `${timestamp}.${payload}`;

  const signature = crypto
    .createHmac("sha256", STRIPE_WEBHOOK_SECRET)
    .update(signedContent)
    .digest("hex");

  return `t=${timestamp},v1=${signature}`;
}

async function testWebhook() {
  try {
    const payload = JSON.stringify(mockEvent);
    const signature = await generateSignature(payload);

    console.log("📤 Sending webhook test...");
    console.log(`URL: ${WEBHOOK_URL}`);
    console.log(`Signature: ${signature.substring(0, 20)}...`);

    const response = await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "stripe-signature": signature,
      },
      body: payload,
    });

    console.log(`\n✅ Response Status: ${response.status}`);
    const data = await response.json();
    console.log(`📋 Response: ${JSON.stringify(data, null, 2)}`);

    if (response.ok) {
      console.log("\n✨ Webhook test successful!");
    } else {
      console.error("\n❌ Webhook test failed!");
    }
  } catch (error) {
    console.error("❌ Error:", error);
    process.exit(1);
  }
}

testWebhook();
