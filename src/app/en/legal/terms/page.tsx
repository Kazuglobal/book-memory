import { TermsContent } from "@/app/legal/terms/termsContent";

export const metadata = {
  title: "Terms of Service - Omoide Ehon",
  alternates: {
    canonical: "/en/legal/terms",
    languages: {
      ja: "/legal/terms",
      en: "/en/legal/terms",
    },
  },
};

export default function EnglishTermsPage() {
  return <TermsContent locale="en" />;
}
