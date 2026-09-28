import type { Metadata } from "next";
import { SupportContent } from "./supportContent";

export const metadata: Metadata = {
  title: "サポート — おもいだな",
  description: "おもいだなのサポート窓口と返金・削除に関する連絡先",
};

// Synchronous ja page by design — see the note in src/app/legal/page.tsx.
export default function SupportPage() {
  return <SupportContent locale="ja" />;
}
