// @vitest-environment happy-dom
// UX-03: an unexpected server or render error used to fall through to Next's
// unstyled default page with no way back. The boundaries must explain what
// happened, offer a retry and a way home in the reader's language, and never
// show the raw error message (it can carry server details).
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import ErrorPage from "@/app/error";
import GlobalError from "@/app/global-error";

function serverError(): Error {
  return Object.assign(new Error("db password=hunter2 in stack"), { digest: "1234567890" });
}

describe("route error boundary (app/error.tsx)", () => {
  afterEach(() => {
    cleanup();
  });

  it("explains the problem, offers a retry and a way home, and hides the raw message", () => {
    const retry = vi.fn();
    renderWithIntl(<ErrorPage error={serverError()} retry={retry} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "ページを表示できませんでした" })
    ).toBeTruthy();
    expect(screen.getByText("問い合わせ番号: 1234567890")).toBeTruthy();
    expect(screen.queryByText(/hunter2/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "トップに戻る" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "マイライブラリを開く" }).getAttribute("href")).toBe(
      "/library"
    );
  });

  it("speaks English and links to the English pages under the en locale", () => {
    renderWithIntl(<ErrorPage error={serverError()} retry={vi.fn()} />, { locale: "en" });

    expect(
      screen.getByRole("heading", { level: 1, name: "We couldn't show this page" })
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to home" }).getAttribute("href")).toBe("/en");
    expect(
      screen.getByRole("link", { name: "Support & contact" }).getAttribute("href")
    ).toBe("/en/support");
  });

  it("moves focus to the heading so keyboard and screen-reader users notice the change", () => {
    renderWithIntl(<ErrorPage error={new Error("x")} retry={vi.fn()} />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("copes with a thrown value that is not an Error", () => {
    renderWithIntl(<ErrorPage error={"plain string"} retry={vi.fn()} />);
    expect(screen.queryByText(/問い合わせ番号/)).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  });
});

describe("root error boundary (app/global-error.tsx)", () => {
  it("renders its own document in both languages without the raw message", () => {
    const markup = renderToStaticMarkup(<GlobalError error={serverError()} retry={vi.fn()} />);

    expect(markup).toMatch(/^<html lang="ja"/);
    expect(markup).toContain("<body");
    expect(markup).toContain("ページを表示できませんでした");
    expect(markup).toMatch(/We couldn(?:'|&#x27;)t show this page/);
    expect(markup).toContain("1234567890");
    expect(markup).not.toContain("hunter2");
  });
});
