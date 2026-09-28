import type { Metadata } from "next";
import { TermsContent } from "./termsContent";

export const metadata: Metadata = {
  title: "利用規約 — おもいでえほん",
  description: "おもいでえほんの利用条件",
};

// Synchronous ja page by design — see the note in src/app/legal/page.tsx.
export default function TermsPage() {
  return <TermsContent locale="ja" />;
}
