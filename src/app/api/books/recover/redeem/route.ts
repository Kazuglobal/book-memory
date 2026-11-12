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
import { getLocaleFromRequest } from "@/lib/requestLocale";

// This handler receives a browser form POST and finishes by sending the user to
// a GET page (/library or /recover). Use 303 See Other so the browser issues a
// GET on the next hop — NextResponse.redirect defaults to 307, which preserves
// the method and would re-POST to a GET-only App Router page (405), stranding
// the user at the very end of the recovery flow.
function seeOther(request: Request, path: string): NextResponse {
  return NextResponse.redirect(`${getBaseUrl(request.url)}${path}`, {
    status: 303,
  });
}

export async function POST(request: Request) {
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const rateLimit = await checkBookRecoveryRateLimit(getClientKey(request));
    if (!rateLimit.allowed) {
      // Not "invalid": the link is still good and works after the wait.
      return seeOther(request, "/recover?error=busy");
    }

    const contentType = request.headers.get("content-type") ?? "";
    const token = contentType.includes("application/json")
      ? String((await readJsonObject(request)).token ?? "")
      : new URLSearchParams(await request.text()).get("token") ?? "";
    const verified = verifyRecoveryToken(token);
    if (!verified) {
      return seeOther(request, "/recover?error=invalid");
    }

    const books = await findRecoverableBooks(verified.email);
    if (books.length === 0) {
      return seeOther(request, "/recover?error=notfound");
    }

    const consumed = await consumeRecoveryToken(token);
    if (!consumed) {
      return seeOther(request, "/recover?error=invalid");
    }

    const response = seeOther(request, `/library?recovered=${books.length}`);
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    for (const book of books) {
      const cookie = createBookOwnerCookie(book.id, book.ownerTokenSalt);
      response.cookies.set(cookie.name, cookie.value, cookie.options);
    }
    return response;
  } catch (error) {
    return internalServerError(error, "api.books.recover.redeem.POST", locale);
  }
}
