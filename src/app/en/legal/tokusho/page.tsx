import { publicPageMetadata } from "@/lib/seo";
import { TokushoContent } from "@/app/legal/tokushoContent";

// English mirror of /legal/tokusho, so the checkout screen's Legal Disclosure
// link (localizedPathname("/legal/tokusho", locale)) resolves to an English
// page in the en locale. Same env-backed disclosure data as the ja page.
export const metadata = {
  title: "Legal Disclosure - Omoidana",
  ...publicPageMetadata("/en/legal/tokusho"),
};

export default function EnglishTokushoPage() {
  return <TokushoContent locale="en" />;
}
