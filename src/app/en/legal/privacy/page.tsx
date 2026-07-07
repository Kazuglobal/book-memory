import { getLegalDisclosure } from "@/lib/appConfig";

export const metadata = {
  title: "Privacy Policy - Omoide Ehon",
  alternates: {
    canonical: "/en/legal/privacy",
    languages: {
      ja: "/legal/privacy",
      en: "/en/legal/privacy",
    },
  },
};

export default function EnglishPrivacyPage() {
  const legal = getLegalDisclosure();

  return (
    <article className="mx-auto max-w-3xl space-y-8 py-10">
      <div className="space-y-3">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#707072]">
          Privacy
        </p>
        <h1 className="text-3xl font-black text-[#111111]">Privacy Policy</h1>
        <p className="text-sm leading-7 text-[#52616d]">
          Omoide Ehon processes interview answers, generated book content,
          generated images, contact information (including the email address used
          for purchased-book recovery and group payments), public comments posted
          on share pages (display name and body), hashed anonymous identifiers for
          likes, and payment-related identifiers only to provide the picture book
          service, support users, prevent abuse, and comply with legal
          obligations.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-black text-[#111111]">AI processing</h2>
        <p className="leading-8 text-[#3f4a52]">
          Interview answers and generation prompts may be sent to external AI
          providers (Google Gemini) to create questions, stories, and
          illustrations. Comments posted on share pages are also sent for
          pre-publication content moderation. Do not submit secrets or information
          you do not want processed for book generation.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-black text-[#111111]">Deletion requests</h2>
        <p className="leading-8 text-[#3f4a52]">
          To request deletion, correction, or access to your data, contact us at{" "}
          <a href={`mailto:${legal.contactEmail}`} className="underline">
            {legal.contactEmail}
          </a>
          .
        </p>
      </section>
    </article>
  );
}

