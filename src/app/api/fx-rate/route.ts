import { NextResponse } from "next/server";
import { getUsdPerJpyRate } from "@/lib/fxRate";

// Public, read-only: the day's JPY→USD reference rate behind the approximate
// dollar amounts on English pricing screens. `data: null` means "show no dollar
// figure" — the yen price stays the only price either way.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const rate = await getUsdPerJpyRate();
  return NextResponse.json(
    { success: true, data: rate },
    {
      headers: {
        // Browsers may reuse it for an hour; a null answer is retried sooner.
        "Cache-Control": rate ? "public, max-age=3600" : "public, max-age=300",
      },
    }
  );
}
