import { NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/appConfig";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { createBookOwnerCookie } from "@/lib/bookOwnership";
import {
  consumeRecoveryToken,
  findRecoverableBooks,
  verifyRecoveryToken,
} from "@/lib/bookRecovery";
import { checkBookRecoveryRateLimit, getClientKey } from "@/lib/rateLimit";

export async function POST(request: Request) {
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    const rateLimit = await checkBookRecoveryRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.redirect(
        `${getBaseUrl(request.url)}/recover?error=invalid`
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    const token = contentType.includes("application/json")
      ? String((await readJsonObject(request)).token ?? "")
      : new URLSearchParams(await request.text()).get("token") ?? "";
    const verified = verifyRecoveryToken(token);
    if (!verified) {
      return NextResponse.redirect(
        `${getBaseUrl(request.url)}/recover?error=invalid`
      );
    }

    const books = await findRecoverableBooks(verified.email);
    if (books.length === 0) {
      return NextResponse.redirect(
        `${getBaseUrl(request.url)}/recover?error=notfound`
      );
    }

    const consumed = await consumeRecoveryToken(token);
    if (!consumed) {
      return NextResponse.redirect(
        `${getBaseUrl(request.url)}/recover?error=invalid`
      );
    }

    const response = NextResponse.redirect(
      `${getBaseUrl(request.url)}/library?recovered=${books.length}`
    );
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    for (const book of books) {
      const cookie = createBookOwnerCookie(book.id, book.ownerTokenSalt);
      response.cookies.set(cookie.name, cookie.value, cookie.options);
    }
    return response;
  } catch (error) {
    return internalServerError(error, "api.books.recover.redeem.POST");
  }
}
