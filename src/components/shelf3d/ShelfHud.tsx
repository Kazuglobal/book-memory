"use client";

import { useTranslations } from "next-intl";
import RemoveBookButton from "@/components/RemoveBookButton";
import {
  BookOpenIcon,
  ChatBubbleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HeartIcon,
} from "@/components/Icons";
import type { ShelfSortKey } from "@/lib/shelfSort";

export interface HudBook {
  id: string;
  title: string;
  authorName: string | null;
  likeCount: number;
  commentCount: number;
  status: string;
  publicShareUuid?: string | null;
  unread: boolean;
}

interface Props {
  book: HudBook | null;
  index: number;
  total: number;
  reading: boolean;
  spread: number;
  spreadTotal: number;
  loading: boolean;
  error: string | null;
  canManage: boolean;
  /** 見本の棚（LP）: 並べ替え・いいね/コメント数・共有リンクを出さない。 */
  demo?: boolean;
  /** 実際の本棚では表紙を隠さず、舞台には最小限の操作だけを置く。 */
  shelfControlsOnly?: boolean;
  /** 自動送り中だけ渡される。押すと自動送りを止める（WCAG 2.2.2）。 */
  onStopAutoplay?: () => void;
  removing: boolean;
  removeError: string | null;
  sortKey: ShelfSortKey;
  unreadCount: number;
  onSortChange(key: ShelfSortKey): void;
  onBrowseBy(step: number): void;
  onBrowseTo(index: number): void;
  onRead(): void;
  onClose(): void;
  onTurn(direction: 1 | -1): void;
  onRetry(): void;
  onRemove(): void;
}

function RoundButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-paper-card/90 text-ink shadow-book backdrop-blur transition-opacity hover:opacity-80 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function ChevronLeft() {
  return <ChevronLeftIcon className="h-[18px] w-[18px]" size={18} />;
}

function ChevronRight() {
  return <ChevronRightIcon className="h-[18px] w-[18px]" size={18} />;
}

function SortToggle({
  sortKey,
  onChange,
  label,
  options,
}: {
  sortKey: ShelfSortKey;
  onChange: (key: ShelfSortKey) => void;
  label: string;
  options: { key: ShelfSortKey; label: string }[];
}) {
  return (
    <div
      className="pointer-events-auto inline-flex rounded-full border border-line bg-paper-card/85 p-1 shadow-book backdrop-blur"
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          onClick={() => onChange(option.key)}
          aria-pressed={sortKey === option.key}
          className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
            sortKey === option.key ? "bg-ink text-white" : "text-ink-3 hover:text-ink"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 3D の上に重ねる操作系。canvas 自体は読み上げも Tab 移動もできないので、
 * 「いま何を見ているか」と「次に何ができるか」は必ず DOM 側に置く。
 */
export default function ShelfHud({
  book,
  index,
  total,
  reading,
  spread,
  spreadTotal,
  loading,
  error,
  canManage,
  demo = false,
  shelfControlsOnly = false,
  onStopAutoplay,
  removing,
  removeError,
  sortKey,
  unreadCount,
  onSortChange,
  onBrowseBy,
  onBrowseTo,
  onRead,
  onClose,
  onTurn,
  onRetry,
  onRemove,
}: Props) {
  const t = useTranslations("shelfView");

  if (reading) {
    return (
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            // 狭い画面で右の書名に押されると、1文字ずつ縦に折れて読めなくなる。
            className="pointer-events-auto inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-line bg-paper-card/90 px-4 py-2 text-sm font-bold text-ink shadow-book backdrop-blur transition-opacity hover:opacity-80"
          >
            <ChevronLeft />
            {t("shelf3d.close")}
          </button>
          {book && (
            <div className="flex min-w-0 items-center gap-2">
              <p className="pointer-events-none min-w-0 max-w-[16rem] truncate rounded-full bg-paper-card/85 px-4 py-2 text-right text-sm font-bold text-ink shadow-book backdrop-blur">
                {book.title}
              </p>
              {/* 3D の中では いいね・コメント・読み上げ が使えない。
                  共有ページへの導線を必ず残しておく。 */}
              {!demo && book.publicShareUuid && (
                <a
                  href={`/share/${book.publicShareUuid}`}
                  className="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-paper-card/90 px-3 py-2 text-xs font-bold text-ink shadow-book backdrop-blur transition-opacity hover:opacity-80"
                >
                  <HeartIcon className="h-3.5 w-3.5 text-accent" />
                  {t("shelf3d.openSharePage")}
                </a>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-4">
          <div className="pointer-events-auto">
            <RoundButton label={t("shelf3d.previousPage")} onClick={() => onTurn(-1)} disabled={spread <= 0}>
              <ChevronLeft />
            </RoundButton>
          </div>
          {/* 読み上げ用のアナウンスは別に出しているので、ここは
              視覚表示に徹する（role=status を二重に置かない）。 */}
          <p
            className="rounded-full bg-paper-card/85 px-4 py-2 text-sm font-bold tabular-nums text-ink shadow-book backdrop-blur"
            data-testid="shelf3d-spread"
          >
            {t("shelf3d.spread", { current: spread + 1, total: spreadTotal + 1 })}
          </p>
          <div className="pointer-events-auto">
            <RoundButton label={t("shelf3d.nextPage")} onClick={() => onTurn(1)} disabled={spread >= spreadTotal}>
              <ChevronRight />
            </RoundButton>
          </div>
        </div>
      </div>
    );
  }

  if (shelfControlsOnly) {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 sm:p-5">
        <SortToggle
          sortKey={sortKey}
          onChange={onSortChange}
          label={t("sort.label")}
          options={[
            { key: "newest", label: t("sort.newest") },
            { key: "name", label: t("sort.name") },
          ]}
        />
        <p className="rounded-full bg-paper-card/90 px-3 py-1.5 text-xs font-bold tabular-nums text-ink-3 shadow-book backdrop-blur">
          {t("shelf3d.position", { index: total === 0 ? 0 : index + 1, total })}
        </p>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-6">
      {/* 書名は棚板の茶色に重なるので、下半分だけ紙色へ落とす。
          3Dの絵を隠しすぎない濃さに留めている。 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[32%] bg-gradient-to-t from-paper-deep/75 via-paper-deep/25 to-transparent"
      />

      <div className="relative flex items-start justify-between gap-3">
        {demo ? (
          onStopAutoplay ? (
            <button
              type="button"
              onClick={onStopAutoplay}
              className="pointer-events-auto rounded-full border border-line bg-paper-card/85 px-3 py-1.5 text-xs font-bold text-ink-2 shadow-book backdrop-blur transition-opacity hover:opacity-80"
              data-testid="shelf3d-stop-autoplay"
            >
              {t("shelf3d.stopAutoplay")}
            </button>
          ) : (
            <span />
          )
        ) : (
          <SortToggle
            sortKey={sortKey}
            onChange={onSortChange}
            label={t("sort.label")}
            options={[
              { key: "newest", label: t("sort.newest") },
              { key: "name", label: t("sort.name") },
            ]}
          />
        )}
        <div className="flex flex-col items-end gap-2">
          <p className="rounded-full bg-paper-card/80 px-3 py-1.5 text-xs font-bold tabular-nums text-ink-3 shadow-book backdrop-blur">
            {t("shelf3d.position", { index: total === 0 ? 0 : index + 1, total })}
          </p>
          {unreadCount > 0 && (
            <p
              className="rounded-full bg-accent/10 px-3 py-1.5 text-xs font-bold text-accent-deep"
              role="status"
            >
              {t("unreadNotice", { count: unreadCount })}
            </p>
          )}
        </div>
      </div>

      <div className="relative flex items-end justify-between gap-4">
        {/* 書名は棚板や背表紙の上に来ることがあるので、文字だけを
            紙の面に載せる。全面スクリムで暗くするより3Dが死なない。 */}
        {/* 見本の棚（LP）は舞台が低いので、狭い画面ではカードを小さくして
            手前に出た本の表紙を隠さない。 */}
        <div
          className={
            demo
              ? "max-w-[13rem] space-y-2 rounded-2xl bg-paper/85 px-3.5 py-3 backdrop-blur-sm sm:max-w-sm sm:space-y-3 sm:rounded-3xl sm:px-5 sm:py-4"
              : "max-w-md space-y-3 rounded-3xl bg-paper/80 px-5 py-4 backdrop-blur-sm"
          }
        >
          {book ? (
            <>
              <div className="flex items-center gap-2">
                {book.unread && (
                  <span className="rounded-full bg-accent-strong px-2.5 py-1 text-xs font-bold text-white shadow-md">
                    {t("card.unread")}
                  </span>
                )}
                {book.status === "partial" && (
                  <span className="rounded-full bg-gold-soft px-2.5 py-1 text-xs font-bold text-[#7d6533]">
                    {t("card.partial")}
                  </span>
                )}
              </div>
              <h2
                className={`app-display leading-snug text-ink drop-shadow-sm ${
                  demo ? "text-base sm:text-2xl" : "text-2xl sm:text-3xl"
                }`}
              >
                {book.title}
              </h2>
              <p className="text-sm text-ink-2">
                {book.authorName || t("card.anonymous")}
              </p>
              {!demo && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-paper-card/90 px-2.5 py-1 text-xs font-bold text-ink shadow-book backdrop-blur">
                    <HeartIcon className="h-3.5 w-3.5 text-accent" />
                    {book.likeCount}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-paper-card/90 px-2.5 py-1 text-xs font-bold text-ink shadow-book backdrop-blur">
                    <ChatBubbleIcon className="h-3.5 w-3.5 text-ink-3" />
                    {book.commentCount}
                  </span>
                </div>
              )}

              <div className="pointer-events-auto flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onRead}
                  disabled={loading}
                  className={`btn-primary inline-flex items-center gap-2 ${
                    demo ? "whitespace-nowrap !px-3.5 !py-2 text-xs sm:!px-5 sm:!py-2.5 sm:text-sm" : ""
                  }`}
                  data-testid="shelf3d-read"
                >
                  <BookOpenIcon className="h-4 w-4" />
                  {loading ? t("shelf3d.opening") : t("shelf3d.read")}
                </button>
                {!demo && book.publicShareUuid && (
                  <a
                    href={`/share/${book.publicShareUuid}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper-card px-4 py-2 text-xs font-bold text-ink transition-opacity hover:opacity-80"
                  >
                    <ChatBubbleIcon className="h-3.5 w-3.5 text-ink-3" />
                    {t("shelf3d.openSharePage")}
                  </a>
                )}
                {canManage && (
                  <RemoveBookButton
                    key={book.id}
                    bookId={book.id}
                    title={book.title}
                    authorName={book.authorName}
                    disabled={removing}
                    variant="pill"
                    onConfirm={onRemove}
                  />
                )}
              </div>

              {error && (
                <p className="pointer-events-auto text-sm font-bold text-[#9d3328]" role="alert">
                  {error}{" "}
                  <button type="button" onClick={onRetry} className="underline">
                    {t("shelf3d.retry")}
                  </button>
                </p>
              )}
              {removeError && (
                <p className="text-sm font-bold text-[#9d3328]" role="alert">
                  {removeError}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-3">{t("shelf3d.hint")}</p>
          )}
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-3">
          <div className="flex items-center gap-2">
            <RoundButton label={t("shelf3d.previousBook")} onClick={() => onBrowseBy(-1)} disabled={index <= 0}>
              <ChevronLeft />
            </RoundButton>
            <RoundButton label={t("shelf3d.nextBook")} onClick={() => onBrowseBy(1)} disabled={index >= total - 1}>
              <ChevronRight />
            </RoundButton>
          </div>
          <p className="hidden text-xs font-bold uppercase tracking-wider text-ink-3 sm:block">
            {t("shelf3d.hint")}
          </p>
        </div>
      </div>

      {/* 棚の目盛り。押せば直接その本まで飛べる。高さ 24px（WCAG 2.5.8）を
          下の余白（sm:p-6）の中に収め、上の操作列とは重ねない。 */}
      {total > 1 && (
        <div className="pointer-events-auto absolute inset-x-4 bottom-0 hidden items-center gap-[2px] sm:flex">
          {Array.from({ length: total }, (_, tick) => (
            <button
              key={tick}
              type="button"
              onClick={() => onBrowseTo(tick)}
              aria-label={t("shelf3d.jumpTo", { index: tick + 1 })}
              aria-current={tick === index ? "true" : undefined}
              className={`h-6 flex-1 border-l ${
                tick === index ? "border-accent" : "border-ink-3/25"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
