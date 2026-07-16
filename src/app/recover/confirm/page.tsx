interface Props {
  searchParams: Promise<{ token?: string }>;
}

export default async function RecoveryConfirmPage({ searchParams }: Props) {
  const { token = "" } = await searchParams;

  return (
    <div className="max-w-xl mx-auto py-8 px-4 flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-sumi mb-2">絵本へのアクセスを復元しますか？</h1>
        <p className="text-sm text-sumi-light">
          下のボタンを押すと、購入時のメールアドレスに紐づく絵本をこのブラウザで開けるようになります。
        </p>
      </div>
      <form method="post" action="/api/books/recover/redeem">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="w-full rounded-xl bg-sumi text-washi px-4 py-3 font-semibold">
          絵本へのアクセスを復元する
        </button>
      </form>
    </div>
  );
}
