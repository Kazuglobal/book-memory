import { prisma } from "@/lib/prisma";
import { FREE_PLAN_KEY } from "@/lib/constants";
import { canEditBookById } from "@/lib/bookOwnership";
import { resolveImagePath } from "@/lib/bookResponse";
import { readBookProfile } from "@/lib/bookProfile";
import { resolveCoverImagePath } from "@/lib/bookCover";
import { getShelfVolumeNumber } from "@/lib/shelfVolume";
import { isUploadedAssetStorageKey } from "@/lib/storage/storageKey";
import { volumeNumber } from "@/components/shelfArchive/types";
import { notFound, redirect } from "next/navigation";
import OwnerBookView from "@/components/ownerBook/OwnerBookView";
import RegenerateCheckoutCard from "@/components/RegenerateCheckoutCard";
import ShelfReturnLink from "@/components/ShelfReturnLink";
import type { BookStatus, PageData, ShelfLink } from "@/types";

interface Props {
  params: Promise<{ bookId: string }>;
}

export default async function BookPage({ params }: Props) {
  const { bookId } = await params;
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    include: {
      pages: { orderBy: { pageIndex: "asc" } },
      // 公開リンクがあればそれを優先（1 冊に公開は 1 つまで。A-8）。共有 API と同じ選び方。
      shareLinks: {
        orderBy: [{ isPublic: "desc" }, { createdAt: "desc" }],
        take: 1,
      },
      // F-4+: 本棚から来た本なら、完成後すぐ「みんなの本棚」へ行けるように。
      interview: {
        select: { shelf: { select: { id: true, shareUuid: true, name: true } } },
      },
      shelfBooks: { select: { shelfId: true } },
      payment: { select: { plan: true } },
    },
  });

  if (!book) {
    notFound();
    return null;
  }

  const editable = await canEditBookById(book.id);

  if (!editable) {
    notFound();
    return null;
  }

  if (book.status === "generating") {
    redirect(`/generate/${bookId}`);
    return null;
  }

  // UX-02: the owner of a failed book gets the failure screen (refund note and
  // "make it again"), not a 404 that blames their cookies.
  if (book.status === "failed") {
    redirect(`/generate/${bookId}`);
    return null;
  }

  const pages: PageData[] = book.pages.map((p) => ({
    id: p.id,
    pageIndex: p.pageIndex,
    text: p.text,
    imagePath: resolveImagePath(p),
    imageStatus: p.imageStatus as PageData["imageStatus"],
    imageUploaded: isUploadedAssetStorageKey(p.imageStorageKey ?? ""),
  }));

  const now = new Date();
  const existingShareLink = book.shareLinks[0] ?? null;
  // 棚と共有ページが「生きている」と見なすリンク: 公開で、期限内。
  const liveShareLink =
    existingShareLink?.isPublic === true && existingShareLink.expiresAt > now
      ? existingShareLink
      : null;
  const existingShareUuid = existingShareLink?.uuid ?? null;
  const existingShareIsPublic = existingShareLink?.isPublic ?? true;

  const interviewShelf = book.interview?.shelf ?? null;
  const shelf: ShelfLink | null = interviewShelf
    ? { shareUuid: interviewShelf.shareUuid, name: interviewShelf.name }
    : null;
  // 棚の公開ページ（shelf/[shareUuid]）と同じ条件: 最新版で、ShelfBook 行と、期限内の
  // 公開 ShareLink が揃った本だけが並ぶ（期限切れの本に No. を付けると、棚に並ぶ別の
  // 本と番号が重なる）。生成中・失敗の本はこのページに来ない（上で
  // redirect / notFound 済み）。再生成で審査に落ちた旧版は ShelfBook が残っても
  // isLatest=false なので棚には出ない（10b-2）。
  const onShelf =
    interviewShelf !== null &&
    book.isLatest &&
    book.shelfBooks.some(({ shelfId }) => shelfId === interviewShelf.id) &&
    liveShareLink !== null;

  // 表紙の「No.」札は、棚に並んでいる本だけ。番号は棚と同じ古い順。
  const volumeLabel =
    onShelf && interviewShelf
      ? volumeNumber(
          (await getShelfVolumeNumber(
            interviewShelf.id,
            { id: book.id, createdAt: book.createdAt },
            now
          )) - 1
        )
      : null;

  const coverImagePath = await resolveCoverImagePath(
    { id: book.id, coverStorageKey: book.coverStorageKey ?? null },
    book.pages
  );

  return (
    // 共有閲覧用の .share-reader-shell は 1 画面固定（スクロール不可）なので使わない。
    // 持ち主のページは、本棚と同じ表紙の場面の下に、本棚への導線・共有設定・
    // 作り直しを縦に並べる。共有設定は OwnerBookView が描く（公開を切り替えたら
    // シートの「いいね・かんそう」とページの再読み込みが追いつくように）。
    // main の上の余白は打ち消して、ヘッダーの真下から始める。
    <div className="owner-book-shell -mt-8 pb-4">
      <OwnerBookView
        book={{
          id: book.id,
          title: book.title,
          authorName: book.authorName ?? null,
          profile: readBookProfile(book.profileJson),
          illustrationStyle: book.illustrationStyle,
          status: book.status as BookStatus,
          createdAt: book.createdAt.toISOString(),
          coverImagePath,
          coverUploaded: isUploadedAssetStorageKey(book.coverStorageKey ?? ""),
          publicShareUuid: liveShareLink?.uuid ?? null,
        }}
        pages={pages}
        editable={editable}
        volumeLabel={volumeLabel}
        shelfName={shelf?.name ?? null}
        share={{ existingUuid: existingShareUuid, existingIsPublic: existingShareIsPublic }}
        shelfCta={
          shelf ? (
            <div className="mt-6">
              <ShelfReturnLink shelf={shelf} onShelf={onShelf} prominent />
            </div>
          ) : null
        }
      >
        {book.isLatest &&
          (book.status === "completed" || book.status === "partial") && (
            <div className="mt-6">
              <RegenerateCheckoutCard
                bookId={book.id}
                illustrationStyle={book.illustrationStyle}
                isFreeBook={book.payment?.plan === FREE_PLAN_KEY}
              />
            </div>
          )}
      </OwnerBookView>
    </div>
  );
}
