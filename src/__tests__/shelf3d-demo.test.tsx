// @vitest-environment happy-dom
// LP 3D shelf queue 2026-09-28, #2: the demo hooks on Shelf3DExperience
// (loadPages / demo / autoAdvanceMs / fallback). The /shelf defaults are pinned
// separately in shelf3d-experience.test.tsx.
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl, withIntl } from "@/test-utils/intl";
import Shelf3DExperience, { type Shelf3DCard } from "@/components/shelf3d/Shelf3DExperience";

vi.mock("@/components/shelf3d/ShelfCanvas", () => ({
  default: () => null,
}));

function sample(id: string, title: string, createdAt: string): Shelf3DCard {
  return {
    id,
    title,
    authorName: "ユキ",
    isLatest: true,
    illustrationStyle: "watercolor",
    status: "completed",
    createdAt,
    coverImagePath: null,
    likeCount: 12,
    commentCount: 4,
    publicShareUuid: null,
  };
}

// Deliberately oldest-first: a demo shelf must keep the given order.
const BOOKS: Shelf3DCard[] = [
  sample("lp_a", "看護師になった私", "2026-01-01T00:00:00.000Z"),
  sample("lp_b", "農家を継いで", "2026-02-01T00:00:00.000Z"),
  sample("lp_c", "タクシー運転手の夜", "2026-03-01T00:00:00.000Z"),
];

const PAGES = [
  { index: 0, text: "はじめのページ", imagePath: "/lp/covers/life/a.webp" },
  { index: 1, text: "つぎのページ", imagePath: "/lp/covers/life/b.webp" },
];

function enableWebgl(enabled: boolean) {
  const context = { getExtension: () => ({ loseContext: () => undefined }) };
  HTMLCanvasElement.prototype.getContext = vi.fn(() =>
    enabled ? (context as unknown as RenderingContext) : null
  ) as unknown as HTMLCanvasElement["getContext"];
}

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
  );
}

// The HUD's title card names the book currently presented.
function presentedTitle(): string {
  return screen.getByTestId("shelf3d-stage").querySelector("h2")?.textContent ?? "";
}

function announcement(): string {
  return screen.getByTestId("shelf3d-announce").textContent ?? "";
}

describe("Shelf3DExperience demo mode (LP)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    stubReducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reads sample pages without the network, share links, counts or read tracking", async () => {
    enableWebgl(true);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const loadPages = vi.fn(async () => PAGES);

    renderWithIntl(
      <Shelf3DExperience shelfName="見本" books={BOOKS} demo loadPages={loadPages} />
    );

    await screen.findByTestId("shelf3d-stage");
    // Given order, not newest-first.
    expect(presentedTitle()).toContain("看護師になった私");
    expect(screen.queryByRole("group", { name: "絵本の並び替え" })).toBeNull();
    expect(screen.queryByText("12")).toBeNull();
    expect(screen.queryByText(/まだ読んでいない絵本/)).toBeNull();
    expect(screen.queryByText(/公開リンクを準備中/)).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);

    fireEvent.click(screen.getByTestId("shelf3d-read"));

    await waitFor(() => expect(screen.getByTestId("shelf3d-spread")).toBeTruthy());
    expect(loadPages).toHaveBeenCalledWith(expect.objectContaining({ id: "lp_a" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(window.localStorage.getItem("ehon_read_books")).toBeNull();
  });

  it("shows the given fallback, not the real shelf's card list, without WebGL", async () => {
    enableWebgl(false);

    renderWithIntl(
      <Shelf3DExperience
        shelfName="見本"
        books={BOOKS}
        demo
        loadPages={async () => PAGES}
        fallback={<p>CSSの本棚</p>}
      />
    );

    expect(await screen.findByText("CSSの本棚")).toBeTruthy();
    expect(screen.queryByText(/3D表示が使えない/)).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("closes the open book and starts from the first one when the book list changes (9d)", async () => {
    enableWebgl(true);
    const view = renderWithIntl(
      <Shelf3DExperience shelfName="3年A組" books={BOOKS} demo loadPages={async () => PAGES} />
    );
    await screen.findByTestId("shelf3d-stage");
    fireEvent.click(screen.getByRole("button", { name: "つぎの絵本" }));
    fireEvent.click(screen.getByTestId("shelf3d-read"));
    await waitFor(() => expect(screen.getByTestId("shelf3d-spread")).toBeTruthy());

    const otherClass = [
      sample("lp_x", "図書館司書になって", "2026-04-01T00:00:00.000Z"),
      sample("lp_y", "漁師になった", "2026-05-01T00:00:00.000Z"),
    ];
    view.rerender(
      withIntl(
        <Shelf3DExperience shelfName="3年B組" books={otherClass} demo loadPages={async () => PAGES} />
      )
    );

    await waitFor(() => expect(screen.queryByTestId("shelf3d-spread")).toBeNull());
    expect(presentedTitle()).toContain("図書館司書になって");
  });

  describe("auto-advance", () => {
    async function renderAuto() {
      vi.useFakeTimers();
      enableWebgl(true);
      renderWithIntl(
        <Shelf3DExperience
          shelfName="見本"
          books={BOOKS}
          demo
          loadPages={async () => PAGES}
          autoAdvanceMs={3000}
        />
      );
      await act(async () => {});
      expect(screen.getByTestId("shelf3d-stage")).toBeTruthy();
    }

    async function tick(ms: number) {
      await act(async () => {
        vi.advanceTimersByTime(ms);
      });
    }

    it("moves to the next book on its own and wraps around", async () => {
      await renderAuto();
      expect(presentedTitle()).toContain("看護師になった私");

      await tick(3000);
      expect(presentedTitle()).toContain("農家を継いで");
      await tick(3000);
      expect(presentedTitle()).toContain("タクシー運転手の夜");
      await tick(3000);
      expect(presentedTitle()).toContain("看護師になった私");
    });

    it("stops for good once the visitor touches the shelf", async () => {
      await renderAuto();

      fireEvent.pointerDown(screen.getByTestId("shelf3d-stage"));
      await tick(10_000);

      expect(presentedTitle()).toContain("看護師になった私");
    });

    it("stops while a book is open", async () => {
      await renderAuto();

      // Opening the book is itself an interaction; the read state also blocks.
      fireEvent.click(screen.getByTestId("shelf3d-read"));
      await tick(0);
      expect(screen.getByTestId("shelf3d-spread")).toBeTruthy();
      await tick(10_000);

      expect(screen.getByTestId("shelf3d-spread")).toBeTruthy();
    });

    it("does not announce every automatic step, and offers a way to stop it (9c)", async () => {
      await renderAuto();

      expect(announcement()).toBe("");
      await tick(3000);
      expect(presentedTitle()).toContain("農家を継いで");
      expect(announcement()).toBe("");

      fireEvent.click(screen.getByTestId("shelf3d-stop-autoplay"));
      await tick(10_000);

      expect(presentedTitle()).toContain("農家を継いで");
      expect(screen.queryByTestId("shelf3d-stop-autoplay")).toBeNull();
      // Once the visitor is in control, selection changes are announced again.
      expect(announcement()).toContain("農家を継いで");
    });

    it("does not run when the visitor prefers reduced motion", async () => {
      stubReducedMotion(true);
      await renderAuto();

      await tick(10_000);

      expect(presentedTitle()).toContain("看護師になった私");
    });
  });
});
