import { marketingCopy } from "@/lib/i18n";

export const metadata = {
  title: "Omoide Ehon - Reunion picture books",
  description:
    "Create a shared bookshelf, collect reunion stories, and turn each memory into a private AI-generated picture book.",
  alternates: {
    canonical: "/en",
    languages: {
      ja: "/",
      en: "/en",
    },
  },
};

export default function EnglishHomePage() {
  const copy = marketingCopy.en;

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-3xl flex-col justify-center gap-8 py-14">
      <div className="flex flex-col gap-5">
        <p className="text-sm font-bold uppercase tracking-[0.22em] text-[#4f8a5b]">
          {copy.appName}
        </p>
        <h1 className="text-4xl font-black leading-tight text-[#111111] sm:text-5xl">
          {copy.headline}
        </h1>
        <p className="max-w-2xl text-base leading-8 text-[#3f4a52]">
          {copy.lead}
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <a href="/shelf/new" className="btn-primary">
          {copy.primaryCta}
        </a>
        <a href="/library" className="btn-secondary">
          {copy.secondaryCta}
        </a>
      </div>

      <nav className="flex flex-wrap gap-5 text-sm text-[#707072]" aria-label="Legal">
        <a href="/en/legal" className="underline-offset-4 hover:underline">
          {copy.legal}
        </a>
        <a href="/en/legal/privacy" className="underline-offset-4 hover:underline">
          {copy.privacy}
        </a>
        <a href="/" className="underline-offset-4 hover:underline" hrefLang="ja">
          日本語
        </a>
      </nav>
    </div>
  );
}

