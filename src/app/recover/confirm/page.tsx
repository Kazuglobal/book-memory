import { getTranslations } from "next-intl/server";

interface Props {
  searchParams: Promise<{ token?: string }>;
}

export default async function RecoveryConfirmPage({ searchParams }: Props) {
  const { token = "" } = await searchParams;
  const t = await getTranslations("recover.confirm");

  return (
    <div className="max-w-xl mx-auto py-8 px-4 flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-sumi mb-2">{t("title")}</h1>
        <p className="text-sm text-sumi-light">{t("description")}</p>
      </div>
      <form method="post" action="/api/books/recover/redeem">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="w-full rounded-xl bg-sumi text-washi px-4 py-3 font-semibold">
          {t("submit")}
        </button>
      </form>
    </div>
  );
}
