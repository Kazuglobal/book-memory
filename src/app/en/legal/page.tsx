import { publicPageMetadata } from "@/lib/seo";
import { TokushoContent } from "@/app/legal/tokushoContent";

export const metadata = {
  title: "Legal Disclosure - Omoidana",
  ...publicPageMetadata("/en/legal"),
};

export default function EnglishLegalPage() {
  return <TokushoContent locale="en" />;
}
