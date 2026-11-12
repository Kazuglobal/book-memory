import { getTranslations } from "next-intl/server";
import BookRecoveryForm from "@/components/BookRecoveryForm";

interface Props {
  searchParams: Promise<{ error?: string }>;
}

const ERROR_KEYS = ["invalid", "notfound", "busy"] as const;
type ErrorKey = (typeof ERROR_KEYS)[number];

function toErrorKey(error: string | undefined): ErrorKey | null {
  return ERROR_KEYS.find((key) => key === error) ?? null;
}

export default async function RecoverPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const t = await getTranslations("recover.page");
  const errorKey = toErrorKey(error);
  const errorMessage = errorKey ? t(`errors.${errorKey}`) : null;

  return (
    <div className="max-w-xl mx-auto py-8 px-4 flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-sumi mb-2">{t("title")}</h1>
        <p className="text-sm text-sumi-light">{t("description")}</p>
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
