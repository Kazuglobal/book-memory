import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { PrivacyContent } from "./privacyContent";

export const metadata: Metadata = {
  title: "プライバシーポリシー — おもいだな",
  description: "個人情報の取扱いについて",
  ...publicPageMetadata("/legal/privacy"),
};

// Synchronous ja page by design — see the note in src/app/legal/page.tsx.
export default function PrivacyPage() {
  return <PrivacyContent locale="ja" />;
}
