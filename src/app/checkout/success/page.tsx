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
    // Pin the redirect host to a literal "localhost" + the original port rather
    // than deriving it from the (client-controlled) Host header, so a crafted
    // Host can never steer this dev-only redirect to an external origin.
    const port = host.slice("127.0.0.1".length);
    const localhostHost = `localhost${port}`;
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
