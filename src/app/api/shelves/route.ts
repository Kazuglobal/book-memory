import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  checkShelfCreationRateLimit,
  getShelfCreationClientKey,
} from "@/lib/rateLimit";

export async function POST(request: Request) {
  try {
    const rateLimit = checkShelfCreationRateLimit(getShelfCreationClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "本棚を作成しすぎています。少し待ってから再度お試しください" },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        }
      );
    }

    const body = (await request.json()) as { name?: string };
    const name = body.name?.trim() ?? "";

    if (!name) {
      return NextResponse.json(
        { success: false, error: "本棚名を入力してください" },
        { status: 400 }
      );
    }

    const shelf = await prisma.shelf.create({
      data: { name },
    });

    return NextResponse.json({
      success: true,
      data: {
        shelf: {
          id: shelf.id,
          name: shelf.name,
          joinToken: shelf.joinToken,
          shareUuid: shelf.shareUuid,
          createdAt: shelf.createdAt.toISOString(),
        },
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
