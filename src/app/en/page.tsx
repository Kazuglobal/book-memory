import "@/components/lp/omoide/omoide.css";
import { LandingC } from "@/components/lp/omoide/LandingC";

// English landing page · Variant C "Storybook Shelf" (Claude Design handoff).
// Same composition as `/`, mounted with the EN locale. The in-page language
// switch lets visitors flip to Japanese without leaving the page; the metadata
// below keeps the canonical/hreflang signals pointed at the dedicated routes.
export const metadata = {
  title: "Omoide Ehon - Reunion picture books",
  description:
    "Create a shared bookshelf, collect reunion stories, and turn each memory into a private AI-generated picture book.",
  alternates: {
    canonical: "/en",
    languages: {
      ja: "/",
      en: "/en",
    },
  },
};

export default function EnglishHomePage() {
  return <LandingC initialLang="en" />;
}
