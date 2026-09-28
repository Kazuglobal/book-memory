import { TokushoContent } from "@/app/legal/tokushoContent";

export const metadata = {
  title: "Legal Disclosure - Omoidana",
  alternates: {
    canonical: "/en/legal",
    languages: {
      ja: "/legal",
      en: "/en/legal",
    },
  },
};

export default function EnglishLegalPage() {
  return <TokushoContent locale="en" />;
}
