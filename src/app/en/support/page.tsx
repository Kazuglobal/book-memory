import { publicPageMetadata } from "@/lib/seo";
import { SupportContent } from "@/app/support/supportContent";

export const metadata = {
  title: "Support",
  ...publicPageMetadata("/en/support"),
};

export default function EnglishSupportPage() {
  return <SupportContent locale="en" />;
}
