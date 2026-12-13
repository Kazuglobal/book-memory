import "@/components/lp/omoide/omoide.css";
import "@/components/lp/omoide/reunion.css";
import { LandingC } from "@/components/lp/omoide/LandingC";
import { publicPageMetadata } from "@/lib/seo";

// English landing page · Variant C "Storybook Shelf" (Claude Design handoff).
// Same composition as `/`, mounted with the EN locale. The in-page language
// switch lets visitors flip to Japanese without leaving the page; the metadata
// below keeps the canonical/hreflang signals pointed at the dedicated routes.
export const metadata = {
  // absolute: the root template ("%s — Omoidana") would add the brand a second
  // time (UX-14).
  title: { absolute: "Omoidana — Turn reunion memories into picture books" },
  description:
    "Answer a few questions, get a beautifully illustrated memory book. Share with your reunion group — shareable link, no expiry, no account needed.",
  ...publicPageMetadata("/en"),
};

export default function EnglishHomePage() {
  return <LandingC initialLang="en" />;
}
