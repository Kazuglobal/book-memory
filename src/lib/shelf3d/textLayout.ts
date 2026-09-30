/**
 * CJK-aware, measurement-based text wrapping for canvas textures.
 *
 * Pure: no DOM, no globals, no three.js/react/next imports. The only thing it
 * needs from the outside world is a way to measure a string's width.
 *
 * Japanese has no spaces, so the usual `split(/\s+/)` greedy wrapper does not
 * wrap Japanese at all. This module segments the text into atomic units first
 * (whole Latin words, individual CJK characters), then fills lines by measured
 * width while honouring the common 禁則処理 (kinsoku) rules.
 */

export interface TextMeasurer {
  measureWidth(text: string): number;
}

export interface WrapOptions {
  /** Hard cap on the number of returned lines. Overflow is ellipsised. */
  maxLines?: number;
  /** Appended to the final line when the text was truncated. Default "…". */
  ellipsis?: string;
}

/**
 * 行頭禁則: characters that must never START a line.
 * Closing brackets/quotes, small kana, the long-vowel mark, iteration marks and
 * the usual sentence punctuation (both full-width and ASCII).
 */
const NO_LINE_START = new Set(
  Array.from(
    "、。，．・：；？！ゝゞーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ）］｝〉》」』】〕”’" +
      ")]},.!?:;"
  )
);

/**
 * 行末禁則: characters that must never END a line (opening brackets/quotes).
 */
const NO_LINE_END = new Set(Array.from("（［｛〈《「『【〔“‘([{"));

/**
 * Characters that are broken one-by-one. Covers U+3001–U+303F CJK punctuation,
 * U+3040–U+30FF kana, U+31F0–U+31FF kana extensions, U+3400–U+4DBF and
 * U+4E00–U+9FFF ideographs, U+F900–U+FAFF compatibility ideographs,
 * U+FF01–U+FF60 / U+FFE0–U+FFE6 full-width forms and the U+20000–U+2FA1F SIP
 * extension plane. U+3000 (ideographic space) is deliberately excluded — it is
 * handled as whitespace.
 */
const CJK_PATTERN =
  /[、-〿぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿！-｠￠-￦]|[\u{20000}-\u{2FA1F}]/u;

const WHITESPACE_PATTERN = /\s/;

function isCjkChar(char: string): boolean {
  return CJK_PATTERN.test(char);
}

function isWhitespaceChar(char: string): boolean {
  return WHITESPACE_PATTERN.test(char);
}

function trimTrailingWhitespace(text: string): string {
  return text.replace(/\s+$/u, "");
}

function firstChar(text: string): string {
  return Array.from(text)[0] ?? "";
}

function lastChar(text: string): string {
  const chars = Array.from(text);
  return chars[chars.length - 1] ?? "";
}

/**
 * Splits one paragraph (no newlines) into atomic segments.
 *
 * - A Latin run (letters/digits/punctuation with no CJK) plus its trailing
 *   spaces is a single segment, so words are never broken mid-word.
 * - Every CJK character is its own segment.
 */
export function segmentText(paragraph: string): string[] {
  const chars = Array.from(paragraph);
  const segments: string[] = [];
  let buffer = "";
  let index = 0;

  const flush = () => {
    if (buffer !== "") {
      segments.push(buffer);
      buffer = "";
    }
  };

  while (index < chars.length) {
    const char = chars[index];

    if (isWhitespaceChar(char)) {
      let spaces = "";
      while (index < chars.length && isWhitespaceChar(chars[index])) {
        spaces += chars[index];
        index += 1;
      }
      if (buffer !== "") {
        buffer += spaces;
        flush();
      } else if (segments.length > 0) {
        segments[segments.length - 1] += spaces;
      } else {
        segments.push(spaces);
      }
      continue;
    }

    if (isCjkChar(char)) {
      flush();
      segments.push(char);
      index += 1;
      continue;
    }

    buffer += char;
    index += 1;
  }

  flush();
  return segments;
}

interface Piece {
  readonly text: string;
  /** Width including trailing spaces (used to advance the pen). */
  readonly width: number;
  /** Width without trailing spaces (used for the overflow test). */
  readonly trimmedWidth: number;
}

function toPiece(text: string, measurer: TextMeasurer): Piece {
  const trimmed = trimTrailingWhitespace(text);
  const width = measurer.measureWidth(text);
  return {
    text,
    width,
    trimmedWidth: trimmed === text ? width : measurer.measureWidth(trimmed),
  };
}

function joinPieces(pieces: readonly Piece[]): string {
  return trimTrailingWhitespace(pieces.map((piece) => piece.text).join(""));
}

function sumWidth(pieces: readonly Piece[]): number {
  return pieces.reduce((total, piece) => total + piece.width, 0);
}

/**
 * Greedy fill of one paragraph, with kinsoku fix-ups applied at the moment a
 * break is taken. Always makes progress (at worst one segment per line), so it
 * terminates even when `maxWidth` is narrower than a single glyph.
 */
function layoutParagraph(
  paragraph: string,
  maxWidth: number,
  measurer: TextMeasurer
): string[] {
  const segments = segmentText(paragraph);
  if (segments.length === 0) return [""];

  const lines: string[] = [];
  let current: Piece[] = [];
  let currentWidth = 0;

  for (const segment of segments) {
    const piece = toPiece(segment, measurer);

    if (current.length === 0) {
      current = [piece];
      currentWidth = piece.width;
      continue;
    }

    if (currentWidth + piece.trimmedWidth <= maxWidth) {
      current.push(piece);
      currentWidth += piece.width;
      continue;
    }

    // --- break here; carry pieces down as kinsoku requires -----------------
    const carried: Piece[] = [];

    // 行頭禁則: pull the previous character down so the new line does not start
    // with a prohibited character. Bounded by `current.length`, and never
    // empties the line, so a prohibited start is allowed rather than looping.
    let head = piece;
    while (current.length > 1 && NO_LINE_START.has(firstChar(head.text))) {
      const moved = current[current.length - 1];
      current = current.slice(0, -1);
      carried.unshift(moved);
      head = moved;
    }

    // 行末禁則: push a trailing opening bracket/quote onto the next line.
    while (
      current.length > 1 &&
      NO_LINE_END.has(
        lastChar(trimTrailingWhitespace(current[current.length - 1].text))
      )
    ) {
      carried.unshift(current[current.length - 1]);
      current = current.slice(0, -1);
    }

    lines.push(joinPieces(current));
    current = [...carried, piece];
    currentWidth = sumWidth(current);
  }

  if (current.length > 0) {
    lines.push(joinPieces(current));
  }

  return lines;
}

function truncateToWidth(
  line: string,
  maxWidth: number,
  measurer: TextMeasurer,
  ellipsis: string
): string {
  const chars = Array.from(line);
  while (chars.length > 0) {
    const candidate = trimTrailingWhitespace(chars.join("")) + ellipsis;
    if (chars.length === 1 || measurer.measureWidth(candidate) <= maxWidth) {
      return candidate;
    }
    chars.pop();
  }
  return ellipsis;
}

/**
 * Wraps `text` to `maxWidth` using measured widths.
 *
 * Works for Japanese and English alike. Explicit newlines are hard breaks.
 * With `options.maxLines`, overflowing content is truncated and the last line
 * gets `options.ellipsis` (default "…") — text is never silently dropped.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measurer: TextMeasurer,
  options?: WrapOptions
): string[] {
  if (text === "") return [];

  const width = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : 0;
  const paragraphs = text.split(/\r\n|\r|\n/u);

  const lines = paragraphs.flatMap((paragraph) =>
    paragraph === "" ? [""] : layoutParagraph(paragraph, width, measurer)
  );

  const maxLines = options?.maxLines;
  if (maxLines != null && maxLines > 0 && lines.length > maxLines) {
    const ellipsis = options?.ellipsis ?? "…";
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = truncateToWidth(
      kept[maxLines - 1],
      width,
      measurer,
      ellipsis
    );
    return kept;
  }

  return lines;
}

/**
 * Adapts anything with a canvas-like `measureText` into a `TextMeasurer`.
 *
 * The adapter reads the context lazily and caches nothing, so the caller must
 * set `ctx.font` before the returned measurer is used.
 */
export function createCanvasMeasurer(ctx: {
  measureText(text: string): { width: number };
}): TextMeasurer {
  return {
    measureWidth: (text: string) => ctx.measureText(text).width,
  };
}

export interface FitFontSizeOptions {
  maxWidth: number;
  maxHeight: number;
  lineHeightRatio: number;
  /** Candidate font sizes; walked largest → smallest. */
  sizes: number[];
  /** Optional hard cap on line count (e.g. 4 lines for a cover title). */
  maxLines?: number;
  measurerForSize: (size: number) => TextMeasurer;
}

export interface FittedText {
  size: number;
  lines: string[];
}

/**
 * Picks the largest candidate font size whose wrapped text fits the box.
 * If none fit, the smallest size is used and the lines are truncated with an
 * ellipsis so the block still fits `maxHeight`.
 */
export function fitFontSize(text: string, opts: FitFontSizeOptions): FittedText {
  const ladder = (opts.sizes.length > 0 ? [...opts.sizes] : [12]).sort(
    (a, b) => b - a
  );
  const lineHeightRatio = opts.lineHeightRatio > 0 ? opts.lineHeightRatio : 1;
  const hardCap =
    opts.maxLines != null && opts.maxLines > 0 ? opts.maxLines : Infinity;

  const allowedLines = (size: number): number => {
    const byHeight = Math.floor(opts.maxHeight / (size * lineHeightRatio));
    return Math.max(1, Math.min(hardCap, byHeight));
  };

  for (const size of ladder) {
    const measurer = opts.measurerForSize(size);
    const lines = wrapText(text, opts.maxWidth, measurer);
    if (lines.length <= allowedLines(size)) {
      return { size, lines };
    }
  }

  const smallest = ladder[ladder.length - 1];
  const measurer = opts.measurerForSize(smallest);
  const lines = wrapText(text, opts.maxWidth, measurer, {
    maxLines: allowedLines(smallest),
  });
  return { size: smallest, lines };
}

// ---------------------------------------------------------------------------
// Cover titles (2026-09-29)
// ---------------------------------------------------------------------------
//
// A title is not a paragraph: breaking it mid-word ("プログラ／マーの夜") reads
// as a mistake, and a two-word title split over two lines at the largest size
// looks worse than one line slightly smaller. So titles are laid out from
// word-ish units (文節: a word plus its particles / okurigana), prefer fewer
// lines while the type stays comfortably large, and balance the lines.

const HIRAGANA_ONLY = /^[\p{Script=Hiragana}ー]+$/u;
const KANJI_ONLY = /^[\p{Script=Han}々〆ヶ]+$/u;
const ENDS_WITH_KANJI = /[\p{Script=Han}々〆ヶ]$/u;
const ENDS_WITH_KATAKANA = /[\p{Script=Katakana}ー]$/u;
const WHITESPACE_ONLY = /^\s+$/u;

function wordSegments(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: new (locale: string, options: { granularity: "word" }) => { segment(input: string): Iterable<{ segment: string }> } }).Segmenter;
  if (typeof Segmenter === "function") {
    return Array.from(new Segmenter("ja", { granularity: "word" }).segment(text), (part) => part.segment);
  }
  return segmentText(text);
}

/**
 * Splits a title into units that may not be broken internally:
 * - particles / okurigana (short hiragana runs) join the word before them,
 * - kanji compounds stay together (看護師, 仕事部屋), a one-kanji suffix joins
 *   the katakana word before it (ラーメン屋),
 * - kinsoku: a unit may not start with 行頭禁則 or follow 行末禁則 characters,
 * - Latin words keep their trailing spaces.
 */
export function titleUnits(text: string): string[] {
  const units: string[] = [];
  for (const piece of wordSegments(text)) {
    const previous = units[units.length - 1];
    const attach =
      previous !== undefined &&
      (WHITESPACE_ONLY.test(piece) ||
        NO_LINE_START.has(firstChar(piece)) ||
        NO_LINE_END.has(lastChar(trimTrailingWhitespace(previous))) ||
        (HIRAGANA_ONLY.test(piece) && Array.from(piece).length <= 3) ||
        (KANJI_ONLY.test(piece) && ENDS_WITH_KANJI.test(previous)) ||
        (KANJI_ONLY.test(piece) && Array.from(piece).length === 1 && ENDS_WITH_KATAKANA.test(previous)));
    if (attach) {
      units[units.length - 1] = previous + piece;
    } else {
      units.push(piece);
    }
  }
  return units;
}

/** Best split of `units` into exactly `lineCount` lines: smallest widest line, then longer early lines. */
function balancedLines(
  units: readonly string[],
  lineCount: number,
  maxWidth: number,
  measurer: TextMeasurer
): string[] | null {
  if (lineCount < 1 || lineCount > units.length) return null;
  let best: { lines: string[]; widest: number; firstWidth: number } | null = null;

  const search = (start: number, remaining: number, lines: string[]): void => {
    if (remaining === 1) {
      const all = [...lines, trimTrailingWhitespace(units.slice(start).join(""))];
      const widths = all.map((line) => measurer.measureWidth(line));
      const widest = Math.max(...widths);
      if (widest > maxWidth) return;
      if (
        best === null ||
        widest < best.widest ||
        (widest === best.widest && widths[0] > best.firstWidth)
      ) {
        best = { lines: all, widest, firstWidth: widths[0] };
      }
      return;
    }
    for (let end = start + 1; end <= units.length - (remaining - 1); end += 1) {
      search(end, remaining - 1, [...lines, trimTrailingWhitespace(units.slice(start, end).join(""))]);
    }
  };

  search(0, lineCount, []);
  return best === null ? null : (best as { lines: string[] }).lines;
}

export interface FitTitleOptions extends FitFontSizeOptions {
  /** Smallest size still comfortable for a title; fewer lines win above it. */
  comfortSize: number;
}

/**
 * Lays out a cover title. Picks the fewest lines that still allow a size of at
 * least `comfortSize` (using the largest such size), breaking only between
 * title units and balancing the lines. If no unit-based layout fits (a title
 * too long for the box), falls back to `fitFontSize` (character wrapping with
 * an ellipsis), so text is still never silently dropped.
 */
export function fitTitle(text: string, opts: FitTitleOptions): FittedText {
  const units = titleUnits(text);
  const ladder = [...opts.sizes].sort((a, b) => b - a);
  const hardCap = opts.maxLines != null && opts.maxLines > 0 ? opts.maxLines : 4;
  let largestAnywhere: FittedText | null = null;

  for (let lineCount = 1; lineCount <= Math.min(hardCap, units.length); lineCount += 1) {
    for (const size of ladder) {
      if (lineCount * size * opts.lineHeightRatio > opts.maxHeight) continue;
      const lines = balancedLines(units, lineCount, opts.maxWidth, opts.measurerForSize(size));
      if (!lines) continue;
      if (size >= opts.comfortSize) return { size, lines };
      if (largestAnywhere === null || size > largestAnywhere.size) {
        largestAnywhere = { size, lines };
      }
      break; // the largest size for this line count has been found
    }
  }

  return largestAnywhere ?? fitFontSize(text, opts);
}
