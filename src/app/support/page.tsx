import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { SupportContent } from "./supportContent";

export const metadata: Metadata = {
  title: "サポート — おもいだな",
  description: "おもいだなのサポート窓口と返金・削除に関する連絡先",
  ...publicPageMetadata("/support"),
};

// Synchronous ja page by design — see the note in src/app/legal/page.tsx.
export default function SupportPage() {
  return <SupportContent locale="ja" />;
}
