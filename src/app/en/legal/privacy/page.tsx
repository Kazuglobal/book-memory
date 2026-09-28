import { publicPageMetadata } from "@/lib/seo";
import { PrivacyContent } from "@/app/legal/privacy/privacyContent";

export const metadata = {
  title: "Privacy Policy - Omoidana",
  ...publicPageMetadata("/en/legal/privacy"),
};

export default function EnglishPrivacyPage() {
  return <PrivacyContent locale="en" />;
}
