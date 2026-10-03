interface Props {
  href: string;
  label: string;
  ariaLabel: string;
}

// ファネル（絵柄・プラン選択）から、ブラウザバックに頼らず 1 つ前へ戻る導線。
// 文言は親のサーバーページが翻訳して渡す（同期コンポーネントに保つ）。
export default function FunnelBackLink({ href, label, ariaLabel }: Props) {
  return (
    <nav aria-label={ariaLabel} className="mx-auto mb-4 w-full max-w-2xl">
      <a
        href={href}
        className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-ink-2 underline underline-offset-4 hover:text-ink"
      >
        <span aria-hidden>←</span>
        {label}
      </a>
    </nav>
  );
}
