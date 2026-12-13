import { spawn } from "node:child_process";
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";

// Export only anonymous public pages from the chosen production build.
// Start with a fresh directory so an old build cannot contribute extra files.
const root = path.resolve(process.argv[2] || ".");
const out = fileURLToPath(new URL("./.public-front/", import.meta.url));
await mkdir(out);
const origin = "https://omoidana.com";
const server = spawn(process.execPath, [".next/standalone/server.js"], {
  cwd: root,
  windowsHide: true,
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: "18421",
    NEXT_PUBLIC_BASE_URL: origin, NEXT_PUBLIC_SITE_URL: origin,
    LEGAL_SELLER_NAME: "globalbunny",
    LEGAL_OPERATOR_NAME: "特定商取引法に基づく表記に記載の運営者",
    LEGAL_ADDRESS: "ご請求に応じて遅滞なく開示します。",
    LEGAL_CONTACT_EMAIL: "globalbunny77@gmail.com",
  },
});
try {
  const ready = new Promise(resolve => server.stdout.on("data", d => {
    if (d.toString().includes("Ready")) resolve();
  }));
  await Promise.race([ready, once(server, "exit").then(() => { throw Error("Renderer exited"); })]);
  for (const prefix of ["", "/en"]) {
    for (const suffix of ["", "/legal/terms", "/legal/privacy", "/support"]) {
      const route = (prefix + suffix) || "/";
      const res = await fetch("http://127.0.0.1:18421" + route, { redirect: "error" });
      const html = await res.text();
      if (!res.ok || !html.includes("globalbunny77@gmail.com") ||
          (!suffix && !html.includes("/lp/film/omoidana.mp4")) || html.includes("NEXT_HTTP_ERROR_FALLBACK;500")) {
        throw Error("Invalid rendered page: " + route);
      }
      const filename = (route === "/" ? "home" : route.slice(1).replaceAll("/", "-")) + ".html";
      await writeFile(path.join(out, filename), html);
    }
  }
  const staticPath = path.join(root, ".next/static");
  await cp(staticPath, path.join(out, "_next/static"), { recursive: true, filter: async file => {
    const ext = path.extname(file);
    return !ext || file === staticPath || /\.(?:js|css|woff2?|ttf)$/.test(file);
  }});
  await cp(path.join(root, "public/lp"), path.join(out, "lp"), { recursive: true });
  for (const name of ["book-foil.svg", "book-grain.svg", "style-previews"]) {
    await cp(path.join(root, "public", name), path.join(out, name), { recursive: true });
  }
  await cp(path.join(root, "public/og.jpg"), path.join(out, "og.jpg"));
  await cp(path.join(root, ".open-next/assets/favicon.ico"), path.join(out, "favicon.ico"));
} finally {
  server.kill();
}
