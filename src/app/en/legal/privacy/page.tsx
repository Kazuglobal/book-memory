import { PrivacyContent } from "@/app/legal/privacy/privacyContent";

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
  return <PrivacyContent locale="en" />;
}
