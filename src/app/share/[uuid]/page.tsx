import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import ShareBookView from "@/components/ShareBookView";
import { resolveCoverImagePath } from "@/lib/bookResponse";
import { prisma } from "@/lib/prisma";
import { isValidUuid } from "@/lib/validation";

const NOINDEX: Metadata = {
  robots: { index: false, follow: false },
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ uuid: string }>;
}): Promise<Metadata> {
  const { uuid } = await params;
  if (!isValidUuid(uuid)) {
    return NOINDEX;
  }

  let shareLink;
  try {
    const now = new Date();
    shareLink = await prisma.shareLink.findUnique({
      where: { uuid },
      select: {
        isPublic: true,
        expiresAt: true,
        book: {
          select: {
            id: true,
            title: true,
            authorName: true,
            coverStorageKey: true,
            pages: {
              where: { pageIndex: 0 },
              select: { imagePath: true, imageStorageKey: true },
              take: 1,
            },
          },
        },
      },
    });
    if (shareLink && (!shareLink.isPublic || shareLink.expiresAt <= now)) {
      shareLink = null;
    }
  } catch (error) {
    // The page itself still renders (ShareBookView fetches the book
    // client-side); metadata just falls back to the noindex default.
    console.error("[share.generateMetadata]", error);
    return NOINDEX;
  }

  if (!shareLink) {
    return NOINDEX;
  }

  const t = await getTranslations("share.meta");
  const { book } = shareLink;
  const description = book.authorName
    ? t("descriptionWithAuthor", { authorName: book.authorName })
    : t("description");
  const fullTitle = t("fullTitle", { title: book.title });
  const coverImage = resolveCoverImagePath(book, book.pages[0] ?? null);

  return {
    ...NOINDEX,
    title: book.title,
    description,
    openGraph: {
      type: "article",
      title: fullTitle,
      description,
      images: coverImage
        ? [{ url: coverImage, alt: t("coverAlt", { title: book.title }) }]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: coverImage ? [coverImage] : undefined,
    },
  };
}

export default function SharePage() {
  return <ShareBookView />;
}
