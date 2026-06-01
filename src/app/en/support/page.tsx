import { getSupportConfig } from "@/lib/appConfig";

export const metadata = {
  title: "Support - Omoide Ehon",
  alternates: {
    canonical: "/en/support",
    languages: {
      ja: "/support",
      en: "/en/support",
    },
  },
};

export default function EnglishSupportPage() {
  const support = getSupportConfig();

  return (
    <article className="mx-auto max-w-3xl space-y-8 py-10">
      <header className="space-y-3">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#707072]">
          Support
        </p>
        <h1 className="text-3xl font-black text-[#111111]">Support</h1>
        <p className="text-sm leading-7 text-[#52616d]">
          Contact us about payments, refunds, generation failures, or data deletion.
        </p>
      </header>

      <div className="grid gap-5 rounded-lg border border-[#e5e5e5] bg-white p-6">
        <section>
          <h2 className="text-sm font-bold text-[#707072]">Contact</h2>
          <p className="mt-2 text-sm leading-7 text-[#111111]">
            <a href={`mailto:${support.contactEmail}`} className="underline">
              {support.contactEmail}
            </a>
          </p>
          <p className="text-sm leading-7 text-[#52616d]">
            We aim to send an initial response within {support.responseTargetHours} hours.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-bold text-[#707072]">Refunds</h2>
          <p className="mt-2 text-sm leading-7 text-[#111111]">
            A full refund will be issued if paid book generation fails or if we confirm a duplicate charge caused by our service.
            Refund posting time depends on the card issuer and payment provider.
          </p>
        </section>

        <section>
          <h2 className="text-sm font-bold text-[#707072]">Data Deletion</h2>
          <p className="mt-2 text-sm leading-7 text-[#111111]">
            To request deletion of generated books, share URLs, or submitted content, include the related URL or checkout email address in your message.
          </p>
        </section>
      </div>
    </article>
  );
}
