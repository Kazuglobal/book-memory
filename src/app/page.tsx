import "@/components/lp/omoide/omoide.css";
import { getLocale } from "next-intl/server";
import { LandingC } from "@/components/lp/omoide/LandingC";

// Landing page · Variant C "Storybook Shelf" (Claude Design handoff).
export default async function Home() {
  const locale = await getLocale();
  return <LandingC initialLang={locale} />;
}
