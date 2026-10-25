import { getTranslations } from "next-intl/server";
import type { ShelfLink } from "@/types";

interface Props {
  shelf: ShelfLink;
  // false: 本は棚の参加者のものだが、棚には並んでいない（AI 審査で自動公開
  // されなかった、または持ち主が共有を非公開にした）。棚には行けるが、自分の
  // 本はそこにないことを先に伝えて「消えた」と誤解させない。
  onShelf: boolean;
  // 完成した本の持ち主ページでは、ページ内でいちばん目立つ導線として出す。
  prominent?: boolean;
}

// F-4+: 本を作った参加者が、完成した本からそのまま「みんなの本棚」へ行ける導線。
export default async function ShelfReturnLink({
  shelf,
  onShelf,
  prominent = false,
}: Props) {
  const t = await getTranslations("book.shelfReturn");
  return (
    <nav
      className={prominent ? "shelf-return shelf-return--prominent" : "shelf-return"}
      aria-label={t("aria")}
    >
      {prominent && onShelf && <p className="shelf-return__lead">{t("onShelfLead")}</p>}
      {!onShelf && <p className="shelf-return__note">{t("notOnShelf")}</p>}
      <a href={`/shelf/${shelf.shareUuid}`} className="shelf-return__link">
        {t("link", { name: shelf.name })}
      </a>
    </nav>
  );
}
