import BookRecoveryForm from "@/components/BookRecoveryForm";

interface Props {
  searchParams: Promise<{ error?: string }>;
}

const ERROR_MESSAGES: Record<string, string> = {
  invalid:
    "復元リンクが無効か、有効期限（30分）が切れています。もう一度メールアドレスを入力してください。",
  notfound:
    "このメールアドレスでの購入記録が見つかりませんでした。決済時に使ったメールアドレスをご確認ください。",
};

export default async function RecoverPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const errorMessage = error ? ERROR_MESSAGES[error] ?? null : null;

  return (
    <div className="max-w-xl mx-auto py-8 px-4 flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-sumi mb-2">
          購入した絵本を復元する
        </h1>
        <p className="text-sm text-sumi-light">
          Cookieの削除や端末・ブラウザの変更で絵本が見られなくなった場合、購入時のメールアドレスから絵本へのアクセスを復元できます。
        </p>
      </div>

      {errorMessage && (
        <p
          className="text-shu text-sm bg-cream border border-washi-dark rounded-xl px-4 py-3"
          role="alert"
          aria-live="assertive"
        >
          {errorMessage}
        </p>
      )}

      <BookRecoveryForm />
    </div>
  );
}
