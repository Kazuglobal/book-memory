import { headers } from "next/headers";
import { redirect } from "next/navigation";
import CheckoutSuccessClient from "./CheckoutSuccessClient";

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const host = (await headers()).get("host") ?? "";
  if (process.env.NODE_ENV === "development" && host.startsWith("127.0.0.1:")) {
    const localhostHost = host.replace("127.0.0.1", "localhost");
    const params = new URLSearchParams();
    const resolvedSearchParams = await searchParams;
    for (const [key, value] of Object.entries(resolvedSearchParams)) {
      if (Array.isArray(value)) {
        for (const item of value) params.append(key, item);
      } else if (value !== undefined) {
        params.set(key, value);
      }
    }
    const query = params.toString();
    redirect(
      `http://${localhostHost}/checkout/success${query ? `?${query}` : ""}`
    );
  }

  return <CheckoutSuccessClient />;
}
