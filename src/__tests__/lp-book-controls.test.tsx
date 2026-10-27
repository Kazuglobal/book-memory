// @vitest-environment happy-dom
import React from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Book } from "@/components/lp/omoide/Book";

afterEach(cleanup);
it.each(["ja", "en"] as const)("labels sample book controls in %s and navigates", (locale) => {
  render(<Book locale={locale} />);
  const previous = screen.getByRole("button", { name: locale === "ja" ? "前のページ" : "Previous page" });
  const next = screen.getByRole("button", { name: locale === "ja" ? "次のページ" : "Next page" });
  expect((previous as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(next);
  expect((previous as HTMLButtonElement).disabled).toBe(false);
  const first = screen.getByRole("button", { name: locale === "ja" ? "見開き1へ" : "Go to spread 1" });
  fireEvent.click(first);
  expect(first.getAttribute("aria-pressed")).toBe("true");
  expect((previous as HTMLButtonElement).disabled).toBe(true);
});
