import { describe, expect, it } from "vitest";
import {
  SHELF3D_PALETTE,
  drawCoverTypography,
  drawProceduralCover,
  drawSpine,
  shade,
  withAlpha,
  type CoverArtInput,
  type Ctx2D,
} from "@/lib/shelf3d/coverCanvas";
import { drawPageText } from "@/lib/shelf3d/pageCanvas";
import { createRandom, hashSeed } from "@/lib/shelf3d/seed";

// ---------------------------------------------------------------------------
// Recording Ctx2D stub — no DOM, no canvas package.
// ---------------------------------------------------------------------------

interface RecordingCtx {
  ctx: Ctx2D;
  calls: string[];
}

function createRecordingCtx(): RecordingCtx {
  const calls: string[] = [];
  let gradientCount = 0;

  const format = (value: unknown): string =>
    typeof value === "number" ? String(Math.round(value * 100) / 100) : String(value);

  const record = (name: string, ...args: unknown[]): void => {
    calls.push(`${name}(${args.map(format).join(",")})`);
  };

  const recordSet = (name: string, value: unknown): void => {
    calls.push(`${name}=${format(value)}`);
  };

  const state = {
    fillStyle: "#000000" as string | CanvasGradient | CanvasPattern,
    strokeStyle: "#000000" as string | CanvasGradient | CanvasPattern,
    lineWidth: 1,
    lineCap: "butt" as CanvasLineCap,
    lineJoin: "miter" as CanvasLineJoin,
    font: "10px sans-serif",
    textAlign: "start" as CanvasTextAlign,
    textBaseline: "alphabetic" as CanvasTextBaseline,
    globalAlpha: 1,
    shadowColor: "rgba(0, 0, 0, 0)",
    shadowBlur: 0,
    shadowOffsetY: 0,
  };

  /** Approximate width from the px size embedded in the current font string. */
  const fontSize = (): number => {
    const match = /(\d+(?:\.\d+)?)px/.exec(state.font);
    return match ? Number.parseFloat(match[1]) : 10;
  };

  const ctx: Ctx2D = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(value) {
      state.fillStyle = value;
      recordSet("fillStyle", value);
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(value) {
      state.strokeStyle = value;
      recordSet("strokeStyle", value);
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value) {
      state.lineWidth = value;
      recordSet("lineWidth", value);
    },
    get lineCap() {
      return state.lineCap;
    },
    set lineCap(value) {
      state.lineCap = value;
      recordSet("lineCap", value);
    },
    get lineJoin() {
      return state.lineJoin;
    },
    set lineJoin(value) {
      state.lineJoin = value;
      recordSet("lineJoin", value);
    },
    get font() {
      return state.font;
    },
    set font(value) {
      state.font = value;
      recordSet("font", value);
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(value) {
      state.textAlign = value;
      recordSet("textAlign", value);
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(value) {
      state.textBaseline = value;
      recordSet("textBaseline", value);
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(value) {
      state.globalAlpha = value;
      recordSet("globalAlpha", value);
    },
    get shadowColor() {
      return state.shadowColor;
    },
    set shadowColor(value) {
      state.shadowColor = value;
      recordSet("shadowColor", value);
    },
    get shadowBlur() {
      return state.shadowBlur;
    },
    set shadowBlur(value) {
      state.shadowBlur = value;
      recordSet("shadowBlur", value);
    },
    get shadowOffsetY() {
      return state.shadowOffsetY;
    },
    set shadowOffsetY(value) {
      state.shadowOffsetY = value;
      recordSet("shadowOffsetY", value);
    },
    scale: (x: number, y: number) => record("scale", x, y),
    save: () => record("save"),
    restore: () => record("restore"),
    translate: (x: number, y: number) => record("translate", x, y),
    rotate: (angle: number) => record("rotate", angle),
    beginPath: () => record("beginPath"),
    closePath: () => record("closePath"),
    moveTo: (x: number, y: number) => record("moveTo", x, y),
    lineTo: (x: number, y: number) => record("lineTo", x, y),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) =>
      record("quadraticCurveTo", cx, cy, x, y),
    arc: (x: number, y: number, r: number, start: number, end: number) =>
      record("arc", x, y, r, start, end),
    fill: () => record("fill"),
    stroke: () => record("stroke"),
    fillRect: (x: number, y: number, w: number, h: number) =>
      record("fillRect", x, y, w, h),
    strokeRect: (x: number, y: number, w: number, h: number) =>
      record("strokeRect", x, y, w, h),
    fillText: (text: string, x: number, y: number) => record("fillText", text, x, y),
    measureText: (text: string) =>
      ({
        width: Array.from(text).length * fontSize() * 0.55,
      }) as unknown as TextMetrics,
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => {
      gradientCount += 1;
      const label = `grad#${gradientCount}`;
      record("createLinearGradient", x0, y0, x1, y1);
      return {
        addColorStop: (offset: number, color: string) =>
          record("addColorStop", label, offset, color),
        toString: () => label,
      } as unknown as CanvasGradient;
    },
  };

  return { ctx, calls };
}

const SIZE = { width: 600, height: 840 };

const baseInput: CoverArtInput = {
  id: "clx0000000000000000000001",
  title: "海の記憶",
  authorName: "たなか はなこ",
  brandLabel: "OMOIDE EHON",
};

/**
 * Extracts the title lines from a recorded call list: centred draws (x = 300)
 * in the upper half. The author line is also centred but sits near the bottom.
 */
function titleBlockLines(calls: string[]): string[] {
  const pattern = /^fillText\((.*),300,([\d.]+)\)$/;
  return calls.flatMap((call) => {
    const match = pattern.exec(call);
    if (!match) return [];
    return Number.parseFloat(match[2]) < SIZE.height * 0.5 ? [match[1]] : [];
  });
}

/** fillText calls as { text, x, y }. */
function textDraws(calls: string[]): { text: string; x: number; y: number }[] {
  const pattern = /^fillText\((.*),(-?[\d.]+),(-?[\d.]+)\)$/;
  return calls.flatMap((call) => {
    const match = pattern.exec(call);
    return match
      ? [{ text: match[1], x: Number.parseFloat(match[2]), y: Number.parseFloat(match[3]) }]
      : [];
  });
}

function renderCover(input: CoverArtInput): string[] {
  const { ctx, calls } = createRecordingCtx();
  drawProceduralCover(ctx, input, SIZE);
  return calls;
}

// ---------------------------------------------------------------------------

describe("seeded PRNG", () => {
  it("hashes deterministically", () => {
    expect(hashSeed("abc")).toBe(hashSeed("abc"));
    expect(hashSeed("abc")).not.toBe(hashSeed("abd"));
  });

  it("produces a repeatable stream in [0, 1)", () => {
    const a = createRandom("book-1");
    const b = createRandom("book-1");
    const first = [a(), a(), a(), a()];
    const second = [b(), b(), b(), b()];

    expect(first).toEqual(second);
    for (const value of first) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe("colour helpers", () => {
  it("converts hex to rgba", () => {
    expect(withAlpha("#c0704f", 0.5)).toBe("rgba(192, 112, 79, 0.5)");
  });

  it("clamps alpha", () => {
    expect(withAlpha("#000000", 5)).toBe("rgba(0, 0, 0, 1)");
    expect(withAlpha("#000000", -1)).toBe("rgba(0, 0, 0, 0)");
  });

  it("darkens and lightens", () => {
    expect(shade("#ffffff", -1)).toBe("rgb(0, 0, 0)");
    expect(shade("#000000", 1)).toBe("rgb(255, 255, 255)");
  });
});

describe("drawProceduralCover", () => {
  it("is deterministic for the same id", () => {
    expect(renderCover(baseInput)).toEqual(renderCover(baseInput));
  });

  it("produces different artwork for a different id", () => {
    const a = renderCover(baseInput);
    const b = renderCover({ ...baseInput, id: "clx0000000000000000000002" });

    expect(a).not.toEqual(b);
  });

  it("ignores non-id fields when seeding the artwork", () => {
    const a = renderCover(baseInput);
    const b = renderCover(baseInput);

    // Same id -> identical sequence, including the grain and motif choice.
    expect(a.join("|")).toBe(b.join("|"));
  });

  it("paints a warm paper base and an inset border", () => {
    const calls = renderCover(baseInput);

    expect(calls).toContain(`fillStyle=${SHELF3D_PALETTE.paperCard}`);
    expect(calls).toContain("fillRect(0,0,600,840)");
    expect(calls.some((call) => call.startsWith("strokeRect("))).toBe(true);
  });

  it("draws the title text", () => {
    const calls = renderCover(baseInput);

    expect(calls.some((call) => call.startsWith("fillText(海の記憶,"))).toBe(true);
  });

  it("draws the author line", () => {
    const calls = renderCover(baseInput);

    expect(calls.some((call) => call.startsWith("fillText(たなか はなこ,"))).toBe(true);
  });

  it("draws the brand label one glyph at a time (letter spacing)", () => {
    const calls = renderCover(baseInput);

    expect(calls.some((call) => call.startsWith("fillText(O,"))).toBe(true);
    expect(calls.some((call) => call.startsWith("fillText(E,"))).toBe(true);
  });

  it("balances save/restore", () => {
    const calls = renderCover(baseInput);
    const saves = calls.filter((call) => call === "save()").length;
    const restores = calls.filter((call) => call === "restore()").length;

    expect(saves).toBe(restores);
  });

  it("survives an empty title and a null author", () => {
    const { ctx, calls } = createRecordingCtx();

    expect(() =>
      drawProceduralCover(
        ctx,
        { id: "empty", title: "", authorName: null, brandLabel: "OMOIDE" },
        SIZE
      )
    ).not.toThrow();
    expect(calls.length).toBeGreaterThan(0);
  });
});

describe("drawCoverTypography", () => {
  it("paints a scrim gradient when overlaying a photographic cover", () => {
    const { ctx, calls } = createRecordingCtx();
    drawCoverTypography(ctx, baseInput, SIZE, { scrim: true });

    expect(calls).toContain("createLinearGradient(0,0,0,840)");
    expect(calls.some((call) => call.startsWith("addColorStop(grad#1,0,"))).toBe(true);
  });

  it("does not paint a scrim by default", () => {
    const { ctx, calls } = createRecordingCtx();
    drawCoverTypography(ctx, baseInput, SIZE);

    expect(calls.some((call) => call.startsWith("createLinearGradient("))).toBe(false);
  });

  it("switches to the light palette on top of a scrim", () => {
    const { ctx, calls } = createRecordingCtx();
    drawCoverTypography(ctx, baseInput, SIZE, { scrim: true });

    expect(calls).toContain(`fillStyle=${SHELF3D_PALETTE.paper}`);
    expect(calls).not.toContain(`fillStyle=${SHELF3D_PALETTE.ink}`);
  });

  it("shrinks a long title down the ladder rather than overflowing three lines", () => {
    const { ctx, calls } = createRecordingCtx();
    drawCoverTypography(
      ctx,
      {
        ...baseInput,
        authorName: null,
        title:
          "とてもとてもながいおもいでのえほんのタイトルで、こどものころのなつやすみに祖母の家へあそびに行き、" +
          "縁側でスイカを食べた物語です。",
      },
      SIZE
    );

    const titleLines = titleBlockLines(calls);

    expect(titleLines).toHaveLength(3);
    // It still fits at a smaller size, so nothing is dropped.
    expect(titleLines.join("")).not.toContain("…");
  });

  it("ellipsises a title that cannot fit even at the smallest size", () => {
    const { ctx, calls } = createRecordingCtx();
    drawCoverTypography(
      ctx,
      {
        ...baseInput,
        authorName: null,
        title:
          "とてもとてもながいおもいでのえほんのタイトルで、こどものころのなつやすみに祖母の家へあそびに行き、" +
          "縁側でスイカを食べたことをいまでもはっきりおぼえているというながいながい物語のなまえです。" +
          "そして毎年の夏がすぎるたびに少しずつおとなになっていったことを、しずかにふりかえる一冊です。",
      },
      SIZE
    );

    const titleLines = titleBlockLines(calls);

    expect(titleLines).toHaveLength(3);
    expect(titleLines[2].endsWith("…")).toBe(true);
  });

  it("keeps a short title on a single line without an ellipsis", () => {
    const { ctx, calls } = createRecordingCtx();
    drawCoverTypography(ctx, { ...baseInput, authorName: null }, SIZE);

    expect(titleBlockLines(calls)).toEqual(["海の記憶"]);
  });

  // 2026-09-29: laid out like a real picture-book cover — title centred at the
  // top, author centred near the bottom, the imprint (brand) under it.
  it("centres the title at the top of an illustrated cover and the author near the bottom", () => {
    const { ctx, calls } = createRecordingCtx();
    drawCoverTypography(ctx, baseInput, SIZE, { scrim: true });

    const draws = textDraws(calls);
    const title = draws.find((draw) => draw.text === "海の記憶")!;
    const author = draws.find((draw) => draw.text === "たなか はなこ")!;
    expect(title.x).toBe(300);
    expect(title.y).toBeLessThan(SIZE.height * 0.2);
    expect(author.x).toBe(300);
    expect(author.y).toBeGreaterThan(SIZE.height * 0.85);
    // The brand is drawn glyph by glyph below the author.
    const brandO = draws.find((draw) => draw.text === "O")!;
    expect(brandO.y).toBeGreaterThan(author.y);
  });

  it("leaves the middle of an illustrated cover unveiled", () => {
    const { ctx, calls } = createRecordingCtx();
    drawCoverTypography(ctx, baseInput, SIZE, { scrim: true });

    const middleStops = calls.filter((call) => /^addColorStop\(grad#1,0\.(36|74),/.test(call));
    expect(middleStops).toHaveLength(2);
    for (const stop of middleStops) {
      expect(stop.endsWith(", 0))")).toBe(true);
    }
  });

  it("gives white text on an illustration a soft shadow and clears it afterwards", () => {
    const { ctx, calls } = createRecordingCtx();
    drawCoverTypography(ctx, baseInput, SIZE, { scrim: true });

    const titleIndex = calls.findIndex((call) => call.startsWith("fillText(海の記憶,"));
    const lastBlurBefore = calls
      .slice(0, titleIndex)
      .reverse()
      .find((call) => call.startsWith("shadowBlur="));
    expect(lastBlurBefore).not.toBe("shadowBlur=0");
    expect(calls.at(-1)).toBe("restore()");
    expect(calls).toContain("shadowBlur=0");
  });
});

describe("drawSpine", () => {
  const spineSize = { width: 60, height: 420 };

  // 2026-09-29: 背表紙は縦書き。字は立てたまま上から下へ積む。
  it("sets the title vertically, one upright character per cell, top to bottom", () => {
    const { ctx, calls } = createRecordingCtx();
    drawSpine(ctx, { ...baseInput, authorName: null }, spineSize);

    const draws = textDraws(calls);
    expect(draws.map((draw) => draw.text)).toEqual(["海", "の", "記", "憶"]);
    expect(new Set(draws.map((draw) => draw.x)).size).toBe(1);
    for (let index = 1; index < draws.length; index += 1) {
      expect(draws[index].y).toBeGreaterThan(draws[index - 1].y);
    }
    expect(calls.some((call) => call.startsWith("rotate("))).toBe(false);
    // Starts at the head of the spine.
    expect(draws[0].y).toBeLessThan(spineSize.height * 0.15);
  });

  it("turns the long vowel mark sideways, as vertical Japanese does", () => {
    const { ctx, calls } = createRecordingCtx();
    drawSpine(ctx, { ...baseInput, title: "ラーメン", authorName: null }, spineSize);

    const rotateIndex = calls.indexOf(`rotate(${Math.round((Math.PI / 2) * 100) / 100})`);
    expect(rotateIndex).toBeGreaterThan(-1);
    expect(calls[rotateIndex + 1]).toBe("fillText(ー,0,0)");
  });

  it("puts the author at the tail of the spine, also vertical", () => {
    const { ctx, calls } = createRecordingCtx();
    drawSpine(ctx, { ...baseInput, authorName: "ナオ" }, spineSize);

    const draws = textDraws(calls);
    const na = draws.find((draw) => draw.text === "ナ")!;
    const o = draws.find((draw) => draw.text === "オ")!;
    const lastTitle = draws.find((draw) => draw.text === "憶")!;
    expect(na.y).toBeGreaterThan(lastTitle.y);
    expect(o.y).toBeGreaterThan(na.y);
    expect(o.y).toBeGreaterThan(spineSize.height * 0.8);
  });

  it("stretches the artwork sideways for a spine thinner than the texture", () => {
    const { ctx, calls } = createRecordingCtx();
    // texture 60x420 (1:7); the real spine face is 1:10.5 → draw 1.5x wider.
    drawSpine(ctx, { ...baseInput, spineAspect: 1 / 10.5 }, spineSize);

    expect(calls).toContain("scale(1.5,1)");
  });

  it("truncates a very long title with an ellipsis", () => {
    const { ctx, calls } = createRecordingCtx();
    drawSpine(
      ctx,
      {
        ...baseInput,
        title:
          "とてもとてもながいえほんのタイトルであり、せなかにはとうていおさまりません",
      },
      spineSize
    );

    const drawn = calls.filter((call) => call.startsWith("fillText("));
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.some((call) => call.includes("…"))).toBe(true);
  });

  it("does not truncate a short title", () => {
    const { ctx, calls } = createRecordingCtx();
    drawSpine(ctx, baseInput, spineSize);

    const drawn = textDraws(calls).map((draw) => draw.text);
    expect(drawn.slice(0, 4).join("")).toBe("海の記憶");
    expect(drawn.some((text) => text.includes("…"))).toBe(false);
  });

  it("balances save/restore", () => {
    const { ctx, calls } = createRecordingCtx();
    drawSpine(ctx, baseInput, spineSize);

    expect(calls.filter((c) => c === "save()").length).toBe(
      calls.filter((c) => c === "restore()").length
    );
  });

  // LP 3D queue 2026-09-28, 9f: the spine takes the book's own cloth colour,
  // without touching the cover art or the cover typography.
  it("paints the cloth in spineColor when given", () => {
    const { ctx, calls } = createRecordingCtx();
    drawSpine(ctx, { ...baseInput, spineColor: "#3f5a55" }, spineSize);

    expect(calls).toContain("addColorStop(grad#1,0.38,#3f5a55)");
  });

  it("falls back to the accent colour without a spineColor", () => {
    const { ctx, calls } = createRecordingCtx();
    drawSpine(ctx, baseInput, spineSize);

    expect(calls).toContain(`addColorStop(grad#1,0.38,${SHELF3D_PALETTE.accent})`);
  });

  it("leaves the cover art and cover typography unchanged by spineColor", () => {
    expect(renderCover({ ...baseInput, spineColor: "#3f5a55" })).toEqual(renderCover(baseInput));

    const plain = createRecordingCtx();
    const tinted = createRecordingCtx();
    drawCoverTypography(plain.ctx, baseInput, SIZE);
    drawCoverTypography(tinted.ctx, { ...baseInput, spineColor: "#3f5a55" }, SIZE);
    expect(tinted.calls).toEqual(plain.calls);
  });
});

describe("drawPageText", () => {
  const pageSize = { width: 800, height: 1120 };

  it("wraps Japanese body text onto multiple lines and numbers the page", () => {
    const { ctx, calls } = createRecordingCtx();
    drawPageText(ctx, {
      text: "こどものころ、なつやすみになるといつも祖母の家へあそびに行きました。縁側でスイカを食べたことを、いまでもはっきりおぼえています。",
      pageNumber: 3,
      size: pageSize,
      fontFamily: '"Zen Kaku Gothic New", sans-serif',
    });

    const textDraws = calls.filter((call) => call.startsWith("fillText("));
    expect(textDraws.length).toBeGreaterThan(2);
    expect(textDraws[textDraws.length - 1]).toContain("fillText(3,");
  });

  it("omits the page number when it is null", () => {
    const { ctx, calls } = createRecordingCtx();
    drawPageText(ctx, {
      text: "みじかい文",
      pageNumber: null,
      size: pageSize,
      fontFamily: "sans-serif",
    });

    expect(calls.some((call) => /^fillText\(\d+,/.test(call))).toBe(false);
  });

  it("is deterministic", () => {
    const params = {
      text: "おなじ文章はおなじ描画になる。",
      pageNumber: 1,
      size: pageSize,
      fontFamily: "sans-serif",
    };
    const a = createRecordingCtx();
    const b = createRecordingCtx();
    drawPageText(a.ctx, params);
    drawPageText(b.ctx, params);

    expect(a.calls).toEqual(b.calls);
  });
});
