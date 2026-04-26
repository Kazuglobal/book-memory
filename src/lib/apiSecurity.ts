import { NextResponse } from "next/server";

export const MAX_AUTHOR_NAME_LENGTH = 60;
export const MAX_SHELF_NAME_LENGTH = 80;
export const MAX_EMAIL_LENGTH = 254;

export function parseStringField(
  value: unknown,
  options: { maxLength: number }
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed.length > options.maxLength) {
    return null;
  }

  return trimmed;
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

export function internalServerError(error: unknown, context: string) {
  console.error(`[${context}]`, error);
  return NextResponse.json(
    { success: false, error: "サーバーエラーが発生しました" },
    { status: 500 }
  );
}
