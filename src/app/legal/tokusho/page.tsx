import type { Metadata } from "next";
import { metadata as legalMetadata } from "@/app/legal/page";
import { publicPageMetadata } from "@/lib/seo";

// Same page as /legal (the checkout screen links this path). Canonical → /legal.
export const metadata: Metadata = {
  ...legalMetadata,
  ...publicPageMetadata("/legal/tokusho"),
};
export { default } from "@/app/legal/page";
