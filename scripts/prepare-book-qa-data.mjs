#!/usr/bin/env node

import { createHmac } from "node:crypto";
import nextEnv from "@next/env";
import { PrismaClient } from "../src/generated/prisma/index.js";

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const prisma = new PrismaClient();

const BOOK_ID = "qa_production_like_book";
const INTERVIEW_ID = "qa_production_like_interview";
const SHARE_UUID = "11111111-2222-4333-8444-555555555555";
const OWNER_SALT = "qa_book_owner_salt";

function signBookOwnerToken(bookId, ownerTokenSalt) {
  const secret = process.env.BOOK_OWNER_SECRET?.trim() || "dev-book-owner-secret";
  return createHmac("sha256", secret)
    .update(`${bookId}:${ownerTokenSalt}`)
    .digest("hex");
}

async function main() {
  const existing = await prisma.book.findUnique({
    where: { id: BOOK_ID },
    include: { shareLinks: true },
  });

  if (!existing) {
    await prisma.interview.upsert({
      where: { id: INTERVIEW_ID },
      update: {},
      create: {
        id: INTERVIEW_ID,
        status: "completed",
        authorName: "QA Reader",
        ownerTokenSalt: "qa_interview_owner_salt",
        turns: {
          create: [
            {
              turnIndex: 0,
              role: "assistant",
              content: "同窓会で一番心に残った景色は？",
            },
            {
              turnIndex: 1,
              role: "user",
              content: "夕暮れの体育館で、友人たちと笑い合った時間です。",
            },
          ],
        },
      },
    });

    await prisma.book.create({
      data: {
        id: BOOK_ID,
        interviewId: INTERVIEW_ID,
        title: "夕暮れの体育館と約束",
        authorName: "QA Reader",
        ownerTokenSalt: OWNER_SALT,
        isLatest: true,
        illustrationStyle: "storybook",
        status: "completed",
        pages: {
          create: [
            {
              id: "qa_page_0",
              pageIndex: 0,
              text: "夕暮れの体育館に、なつかしい声がひびきました。",
              imagePath: "/books/cmnfa2dt2000mkgye6gn772ne/page-00.png",
              imageStorageKey: "books/cmnfa2dt2000mkgye6gn772ne/page-00.png",
              imageStatus: "completed",
            },
            {
              id: "qa_page_1",
              pageIndex: 1,
              text: "古いアルバムを開くと、忘れていた約束が光りました。",
              imagePath: "/books/cmnfa2dt2000mkgye6gn772ne/page-01.png",
              imageStorageKey: "books/cmnfa2dt2000mkgye6gn772ne/page-01.png",
              imageStatus: "completed",
            },
            {
              id: "qa_page_2",
              pageIndex: 2,
              text: "みんなの笑顔は、ページをめくるたびに近くなりました。",
              imagePath: "/books/cmnfa2dt2000mkgye6gn772ne/page-02.png",
              imageStorageKey: "books/cmnfa2dt2000mkgye6gn772ne/page-02.png",
              imageStatus: "completed",
            },
            {
              id: "qa_page_3",
              pageIndex: 3,
              text: "また会おうね、という言葉が小さな星になりました。",
              imagePath: "/books/cmnfa2dt2000mkgye6gn772ne/page-03.png",
              imageStorageKey: "books/cmnfa2dt2000mkgye6gn772ne/page-03.png",
              imageStatus: "completed",
            },
          ],
        },
        shareLinks: {
          create: {
            uuid: SHARE_UUID,
            isPublic: true,
            expiresAt: new Date("2026-12-31T23:59:59.000Z"),
          },
        },
      },
    });
  } else {
    await prisma.shareLink.upsert({
      where: { uuid: SHARE_UUID },
      update: {
        bookId: BOOK_ID,
        isPublic: true,
        expiresAt: new Date("2026-12-31T23:59:59.000Z"),
      },
      create: {
        bookId: BOOK_ID,
        uuid: SHARE_UUID,
        isPublic: true,
        expiresAt: new Date("2026-12-31T23:59:59.000Z"),
      },
    });

    if (!existing.ownerTokenSalt) {
      await prisma.book.update({
        where: { id: BOOK_ID },
        data: { ownerTokenSalt: OWNER_SALT },
      });
    }
  }

  const cookieName = `ehon_owner_${BOOK_ID}`;
  const cookieValue = signBookOwnerToken(BOOK_ID, OWNER_SALT);

  console.log(
    JSON.stringify(
      {
        bookId: BOOK_ID,
        bookUrl: `/book/${BOOK_ID}`,
        shareUuid: SHARE_UUID,
        shareUrl: `/share/${SHARE_UUID}`,
        cookieName,
        cookieValue,
      },
      null,
      2
    )
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
