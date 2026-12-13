import { expect, test } from "@playwright/test";

// The root route follows Accept-Language. /en always selects English.
test.use({ locale: "ja-JP" });

for (const locale of ["ja", "en"]) {
  test(`plays the film on demand and keeps the native controls (${locale})`, async ({ page }) => {
    test.setTimeout(90_000);
    const mobile = locale === "ja";
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(mobile ? { width: 375, height: 812 } : { width: 1366, height: 820 });
    const requests: string[] = [];
    page.on("request", request => {
      if (request.url().endsWith("/film/omoidana.mp4")) requests.push(request.url());
    });
    await page.goto(mobile ? "/" : "/en", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".omoide-root")).toHaveAttribute("lang", locale);
    await page.locator('a[href="#film"]').click();
    const player = page.locator("#film video");
    await expect(player).toBeInViewport();
    await expect(player).toHaveAttribute("preload", "none");
    expect(requests).toHaveLength(0);
    await page.locator("#film button").click();
    await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20000 }).toBeGreaterThan(.1);
    const state = await player.evaluate((v: HTMLVideoElement) => {
      v.pause();
      return {
        duration: v.duration, controls: v.controls, inline: v.playsInline,
        english: v.textTracks[1].mode === "showing",
        width: v.videoWidth, height: v.videoHeight,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    expect(state).toMatchObject({
      inline: true, controls: true, english: locale === "en", width: 1280, height: 720, overflow: false,
    });
    expect(state.duration).toBeCloseTo(45, 1);
    await player.evaluate((v: HTMLVideoElement) => { v.currentTime = 42; });
    await expect.poll(() => player.evaluate((v: HTMLVideoElement) => !v.seeking && v.readyState >= 2)).toBe(true);
    if (locale === "en") {
      await expect.poll(() => player.evaluate((v: HTMLVideoElement) => {
        const cue = v.textTracks[1].activeCues?.[0] as VTTCue | undefined;
        return cue?.text;
      })).toContain("Omoidana");
    }
  });
}
