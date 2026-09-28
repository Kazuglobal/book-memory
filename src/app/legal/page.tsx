import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { TokushoContent } from "./tokushoContent";

export const metadata: Metadata = {
  title: "特定商取引法に基づく表記 — おもいだな",
  description: "おもいだなの販売事業者情報と取引条件",
  ...publicPageMetadata("/legal"),
};

// The unprefixed route stays a synchronous ja page instead of resolving the
// cookie locale via getLocale(): every localized entry point (footer, checkout,
// language switch) already sends en visitors to /en/legal via
// localizedPathname, and an async page cannot be rendered by the existing
// synchronous characterization tests that pin this markup byte-for-byte.
export default function LegalPage() {
  return <TokushoContent locale="ja" />;
}
