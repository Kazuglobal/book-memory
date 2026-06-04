import { getLegalDisclosure } from "@/lib/appConfig";

export const metadata = {
  title: "Legal Disclosure - Omoide Ehon",
  alternates: {
    canonical: "/en/legal",
    languages: {
      ja: "/legal",
      en: "/en/legal",
    },
  },
};

export default function EnglishLegalPage() {
  const legal = getLegalDisclosure();

  return (
    <article className="mx-auto max-w-3xl space-y-8 py-10">
      <div className="space-y-3">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#707072]">
          Legal
        </p>
        <h1 className="text-3xl font-black text-[#111111]">Legal Disclosure</h1>
        <p className="text-sm leading-7 text-[#52616d]">
          This page provides operator and transaction information for Omoide Ehon.
          Japanese legal disclosures remain authoritative for transactions in Japan.
        </p>
      </div>

      <dl className="grid gap-4 rounded-lg border border-[#e5e5e5] bg-white p-6">
        <div>
          <dt className="text-sm font-bold text-[#707072]">Seller</dt>
          <dd className="text-base text-[#111111]">{legal.sellerName}</dd>
        </div>
        <div>
          <dt className="text-sm font-bold text-[#707072]">Operator</dt>
          <dd className="text-base text-[#111111]">{legal.operatorName}</dd>
        </div>
        <div>
          <dt className="text-sm font-bold text-[#707072]">Address</dt>
          <dd className="text-base text-[#111111]">
            {legal.address}
            {legal.addressNote ? (
              <span className="block text-sm text-[#707072]">{legal.addressNote}</span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className="text-sm font-bold text-[#707072]">Contact</dt>
          <dd className="text-base text-[#111111]">
            <a href={`mailto:${legal.contactEmail}`} className="underline">
              {legal.contactEmail}
            </a>
            {legal.phoneNote ? (
              <span className="block text-sm text-[#707072]">{legal.phoneNote}</span>
            ) : null}
          </dd>
        </div>
      </dl>

      <section className="space-y-4">
        <h2 className="text-xl font-black text-[#111111]">Transaction Terms</h2>
        <div className="grid gap-4 rounded-lg border border-[#e5e5e5] bg-white p-6">
          <div>
            <h3 className="text-sm font-bold text-[#707072]">Prices</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-7 text-[#111111]">
              <li>Light plan, 4 pages: JPY 1,280, tax included</li>
              <li>Standard plan, 6 pages: JPY 2,480, tax included</li>
              <li>Premium plan, 12 pages: JPY 3,980, tax included</li>
              <li>Custom plan, 13 to 40 pages: JPY 380 plus JPY 300 per page, tax included</li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#707072]">Payment Method</h3>
            <p className="text-sm leading-7 text-[#111111]">
              Credit card payments are processed by Stripe.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#707072]">Delivery Timing</h3>
            <p className="text-sm leading-7 text-[#111111]">
              The digital picture book is generated and made available within a few minutes after payment is completed.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#707072]">Refunds and Cancellations</h3>
            <p className="text-sm leading-7 text-[#111111]">
              Because this service provides generated digital content, refunds are not available after generation is completed.
              A full refund will be issued if paid book generation fails or if we confirm a duplicate charge caused by our service.
              Refund posting time depends on the card issuer and payment provider.
            </p>
          </div>
        </div>
      </section>
    </article>
  );
}
