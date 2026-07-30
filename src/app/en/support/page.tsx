import { SupportContent } from "@/app/support/supportContent";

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
  return <SupportContent locale="en" />;
}
