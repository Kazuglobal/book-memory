import { publicPageMetadata } from "@/lib/seo";
import { TermsContent } from "@/app/legal/terms/termsContent";

export const metadata = {
  title: "Terms of Service - Omoidana",
  ...publicPageMetadata("/en/legal/terms"),
};

export default function EnglishTermsPage() {
  return <TermsContent locale="en" />;
}
