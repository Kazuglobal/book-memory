// @vitest-environment happy-dom
import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ALL_SHELF_GROUPS_ID,
  UNGROUPED_SHELF_BOOKS_ID,
  appendShelfGroupQuery,
  buildShelfGroupTabs,
  deserializeShelfGroups,
  filterBooksByShelfGroup,
  parseShelfGroupsInput,
  serializeShelfGroups,
} from "@/lib/shelfGroups";
import type { ArchiveBook } from "@/components/shelfArchive/types";
import ShelfArchive from "@/components/shelfArchive/ShelfArchive";
import { renderWithIntl } from "@/test-utils/intl";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  trackShelfEngagement: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/components/ShelfJoinCta", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
  trackShelfEngagement: mocks.trackShelfEngagement,
}));

function makeBook(index: number, groupName: string | null): ArchiveBook {
  return {
    id: `book_${index}`,
    title: `絵本${index}`,
    authorName: `作者${index}`,
    groupName,
    isLatest: true,
    illustrationStyle: "watercolor",
    status: "completed",
    createdAt: new Date(Date.UTC(2026, 4, index)).toISOString(),
    coverImagePath: null,
    likeCount: 0,
    commentCount: 0,
    publicShareUuid: `share-${index}`,
  };
}

describe("shelfGroups helpers", () => {
  it("parses, deduplicates, and validates class/group lists", () => {
    expect(parseShelfGroupsInput("3年A組、3年B組, 3年A組\n3年C組")).toEqual({
      ok: true,
      groups: ["3年A組", "3年B組", "3年C組"],
    });
    expect(parseShelfGroupsInput(null)).toEqual({ ok: true, groups: [] });
    expect(parseShelfGroupsInput(["a".repeat(31)])).toEqual({
      ok: false,
      code: "tooLong",
    });
    expect(
      parseShelfGroupsInput(Array.from({ length: 13 }, (_, i) => `Class ${i + 1}`))
    ).toEqual({
      ok: false,
      code: "tooMany",
    });
    expect(serializeShelfGroups([])).toBeNull();
    expect(deserializeShelfGroups(serializeShelfGroups(["3年A組", "3年B組"]))).toEqual([
      "3年A組",
      "3年B組",
    ]);
  });

  it("builds tabs with All, configured classes, extra book classes, and Other only when needed", () => {
    expect(buildShelfGroupTabs([], [makeBook(1, null)], { all: "すべて", ungrouped: "その他" })).toEqual(
      []
    );

    const tabs = buildShelfGroupTabs(
      ["3年A組", "3年B組", "3年C組"],
      [makeBook(1, "3年A組"), makeBook(2, "3年A組"), makeBook(3, "3年B組"), makeBook(4, null)],
      { all: "すべて", ungrouped: "その他" }
    );
    expect(tabs.map((t) => [t.id, t.count])).toEqual([
      [ALL_SHELF_GROUPS_ID, 4],
      ["3年A組", 2],
      ["3年B組", 1],
      ["3年C組", 0],
      [UNGROUPED_SHELF_BOOKS_ID, 1],
    ]);

    expect(
      filterBooksByShelfGroup(
        [makeBook(1, "3年A組"), makeBook(2, "3年B組"), makeBook(3, null)],
        "3年B組"
      ).map((b) => b.id)
    ).toEqual(["book_2"]);

    expect(appendShelfGroupQuery("/join/tok?from=shelf", "3年B組")).toBe(
      `/join/tok?from=shelf&group=${encodeURIComponent("3年B組")}`
    );
  });
});

describe("ShelfArchive class/group tabs", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("hides class tabs when a shelf has no configured or assigned groups", () => {
    renderWithIntl(
      <ShelfArchive
        shelfName="同期会 2026"
        books={[makeBook(1, null), makeBook(2, null)]}
        joinHref="/join/tok?from=shelf"
        shareUuid="shelf-uuid"
      />
    );
    expect(screen.queryByTestId("shelf-archive-groups")).toBeNull();
  });

  it("filters books by class tab and shows a class-scoped CTA for empty classes", () => {
    renderWithIntl(
      <ShelfArchive
        shelfName="同期会 2026"
        groups={["3年A組", "3年B組", "3年C組"]}
        books={[makeBook(1, "3年A組"), makeBook(2, "3年A組"), makeBook(3, "3年B組")]}
        joinHref="/join/tok?from=shelf"
        shareUuid="shelf-uuid"
      />
    );

    const bar = screen.getByTestId("shelf-archive-groups");
    expect(bar.textContent).toContain("すべて");
    expect(bar.textContent).toContain("3年A組");
    expect(bar.textContent).toContain("3年B組");
    expect(bar.textContent).toContain("3年C組");

    // Switch to 3年B組 (1 book: 絵本3)
    fireEvent.click(screen.getByRole("button", { name: /3年B組/ }));
    expect(screen.getByRole("button", { name: /3年B組/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("shelf-archive-caption").textContent).toContain("絵本3");

    const addLink = screen.getByRole("link", { name: /絵本をくわえる/ });
    expect(addLink.getAttribute("href")).toBe(
      `/join/tok?from=shelf&group=${encodeURIComponent("3年B組")}`
    );

    // Switch to empty 3年C組: tabs stay visible and empty CTA pre-selects 3年C組
    fireEvent.click(screen.getByRole("button", { name: /3年C組/ }));
    expect(screen.getByTestId("shelf-archive-groups")).toBeTruthy();
    expect(screen.getByTestId("shelf-archive-empty").textContent).toContain("3年C組");
    expect(screen.getByRole("link", { name: /3年C組/ }).getAttribute("href")).toBe(
      `/join/tok?from=shelf&group=${encodeURIComponent("3年C組")}`
    );
  });
});

describe("ShelfJoinForm with shelf groups", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("requires picking a class and submits groupName when groups are configured", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      json: async () => ({ success: true, data: { interviewId: "int_1", firstQuestion: "Q1" } }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const ShelfJoinForm = (await import("@/components/ShelfJoinForm")).default;
    renderWithIntl(
      <ShelfJoinForm
        shelfName="同期会 2026"
        joinToken="550e8400-e29b-41d4-a716-446655440000"
        groups={["3年A組", "3年B組", "3年C組"]}
      />
    );

    fireEvent.change(screen.getByLabelText("表示する名前"), { target: { value: "佐藤花子" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /本棚に公開される/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /18歳以上/ }));

    const submit = screen.getByRole("button", { name: "この名前で参加する" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.click(screen.getByRole("radio", { name: "3年B組" }));
    expect(submit.disabled).toBe(false);

    fireEvent.click(submit);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({
      shelfToken: "550e8400-e29b-41d4-a716-446655440000",
      authorName: "佐藤花子",
      groupName: "3年B組",
    });
  });
});
