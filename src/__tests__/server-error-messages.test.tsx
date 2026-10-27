// @vitest-environment happy-dom
// UX-06: when the server answers with an HTML error page, the screen must say
// that the action failed — not blame the reader's connection.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import ShareDialog from "@/components/ShareDialog";

function htmlServerError(): Response {
  return new Response("<html><body>Internal Server Error</body></html>", {
    status: 500,
    headers: { "content-type": "text/html" },
  });
}

describe("server errors are not reported as network errors", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("ShareDialog says the link could not be created", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlServerError()));
    renderWithIntl(<ShareDialog bookId="clxbookabcdefghijklmnop" existingUuid={null} />);

    fireEvent.click(screen.getByRole("button", { name: "共有リンクをつくる" }));

    expect(await screen.findByText("共有リンクの作成に失敗しました")).toBeTruthy();
    expect(screen.queryByText("通信エラーが発生しました")).toBeNull();
  });
});
