export type ViewerSpread =
  | { kind: "cover"; leftIndex: null; rightIndex: null }
  | { kind: "spread"; leftIndex: number; rightIndex: number | null };

export type ViewerTurnKind =
  | "forward"
  | "backward"
  | "cover-open"
  | "cover-close";

/** What a single desktop half-page (sheet) displays. */
export type ViewerSheetContent =
  | { mode: "text"; pageIndex: number }
  | { mode: "image"; pageIndex: number }
  | { mode: "blank" };

export interface ViewerSheetPair {
  left: ViewerSheetContent;
  right: ViewerSheetContent;
}

export type ViewerTurnFace =
  | { kind: "cover" }
  | { kind: "inside-cover" }
  | { kind: "sheet"; sheet: ViewerSheetContent; side: "left" | "right" }
  | { kind: "page"; pageIndex: number; layout: "single" };

export interface ViewerTurnSpec {
  kind: ViewerTurnKind;
  overlaySide: "left" | "right" | "full";
  commitPage: number;
  underlayPage: number;
  frontFace: ViewerTurnFace;
  backFace: ViewerTurnFace;
  /**
   * Desktop half-page turns only: the static sheets seen beneath the moving
   * leaf. Like a real book, the half not being turned keeps showing its
   * current sheet — forward keeps the old left sheet while the new right
   * sheet waits underneath, and backward keeps the old right sheet.
   */
  underlaySheets?: ViewerSheetPair;
}

/**
 * Desktop spreads alternate like a printed picture book: even spreads put
 * the story text on the left and the illustration on the right, odd spreads
 * mirror it. The content pairing (text of the even page, illustration of the
 * following odd page) never changes — only the sides swap. When the final
 * spread has no illustration page, the picture slot becomes the closing
 * blank (「おしまい」) sheet.
 */
export function getSpreadSheets(
  leftIndex: number,
  totalPages: number
): ViewerSheetPair {
  const textSheet: ViewerSheetContent = { mode: "text", pageIndex: leftIndex };
  const imageSheet: ViewerSheetContent =
    leftIndex + 1 < totalPages
      ? { mode: "image", pageIndex: leftIndex + 1 }
      : { mode: "blank" };
  const mirrored = (leftIndex / 2) % 2 === 1;

  return mirrored
    ? { left: imageSheet, right: textSheet }
    : { left: textSheet, right: imageSheet };
}

export function getViewerSpread(
  currentPage: number,
  totalPages: number,
  isMobile: boolean
): ViewerSpread {
  if (currentPage < 0) {
    return { kind: "cover", leftIndex: null, rightIndex: null };
  }

  if (isMobile) {
    return { kind: "spread", leftIndex: currentPage, rightIndex: null };
  }

  const leftIndex = currentPage % 2 === 0 ? currentPage : currentPage - 1;
  const rightIndex = leftIndex + 1 < totalPages ? leftIndex + 1 : null;
  return {
    kind: "spread",
    leftIndex,
    rightIndex,
  };
}

export function getNextViewerPage(
  currentPage: number,
  totalPages: number,
  isMobile: boolean
): number {
  if (currentPage < 0) {
    return totalPages > 0 ? 0 : -1;
  }

  const increment = isMobile ? 1 : 2;
  return Math.min(currentPage + increment, totalPages - 1);
}

export function getPrevViewerPage(
  currentPage: number,
  isMobile: boolean
): number {
  if (currentPage <= 0) {
    return -1;
  }

  const decrement = isMobile ? 1 : 2;
  return Math.max(currentPage - decrement, 0);
}

export const PROFILE_PAGE = -2;

export function getViewerPageStep(
  current: number, direction: 1 | -1, totalPages: number, isMobile: boolean, profilePosition?: "start" | "end"
): number {
  const lastStoryPage = isMobile ? totalPages - 1 : Math.floor((totalPages - 1) / 2) * 2;
  if (current === PROFILE_PAGE) {
    if (profilePosition === "start") return direction === -1 ? -1 : totalPages > 0 ? 0 : current;
    return direction === -1 ? Math.max(-1, lastStoryPage) : current;
  }
  if (profilePosition === "start" && ((current === -1 && direction === 1) || (current === 0 && direction === -1))) {
    return PROFILE_PAGE;
  }
  if (profilePosition === "end" && direction === 1 && current >= lastStoryPage) return PROFILE_PAGE;
  if (profilePosition === "start" && direction === 1 && current >= lastStoryPage && current >= 0) return current;
  return direction === 1
    ? getNextViewerPage(current, totalPages, isMobile)
    : getPrevViewerPage(current, isMobile);
}

export function getViewerPageLabel(
  currentPage: number,
  totalPages: number,
  isMobile: boolean
): string {
  if (currentPage < 0) {
    return "表紙";
  }

  if (isMobile) {
    return `${currentPage + 1} / ${totalPages}`;
  }

  const spread = getViewerSpread(currentPage, totalPages, false);
  if (spread.kind === "cover") {
    return "表紙";
  }

  if (spread.rightIndex === null) {
    return `${spread.leftIndex + 1} / ${totalPages}`;
  }

  return `${spread.leftIndex + 1}-${spread.rightIndex + 1} / ${totalPages}`;
}

function getDesktopLeftIndex(page: number): number {
  return page % 2 === 0 ? page : page - 1;
}

export function getViewerTurnSpec(
  currentPage: number,
  newPage: number,
  totalPages: number,
  isMobile: boolean
): ViewerTurnSpec | null {
  if (
    newPage === currentPage ||
    newPage < -1 ||
    (totalPages === 0 && newPage >= 0) ||
    newPage >= totalPages
  ) {
    return null;
  }

  if (currentPage < 0 && newPage >= 0) {
    return {
      kind: "cover-open",
      overlaySide: "full",
      commitPage: newPage,
      underlayPage: newPage,
      frontFace: { kind: "cover" },
      backFace: { kind: "inside-cover" },
    };
  }

  if (newPage < 0 && currentPage >= 0) {
    return {
      kind: "cover-close",
      overlaySide: "full",
      commitPage: -1,
      underlayPage: currentPage,
      frontFace: { kind: "inside-cover" },
      backFace: { kind: "cover" },
    };
  }

  if (currentPage < 0 || newPage < 0) {
    return null;
  }

  if (isMobile) {
    return {
      kind: newPage > currentPage ? "forward" : "backward",
      overlaySide: "full",
      commitPage: newPage,
      underlayPage: newPage,
      frontFace: { kind: "page", pageIndex: currentPage, layout: "single" },
      backFace: { kind: "page", pageIndex: newPage, layout: "single" },
    };
  }

  const currentSheets = getSpreadSheets(
    getDesktopLeftIndex(currentPage),
    totalPages
  );
  const newSheets = getSpreadSheets(getDesktopLeftIndex(newPage), totalPages);

  if (newPage > currentPage) {
    return {
      kind: "forward",
      overlaySide: "right",
      commitPage: newPage,
      underlayPage: newPage,
      frontFace: { kind: "sheet", sheet: currentSheets.right, side: "right" },
      backFace: { kind: "sheet", sheet: newSheets.left, side: "left" },
      underlaySheets: { left: currentSheets.left, right: newSheets.right },
    };
  }

  return {
    kind: "backward",
    overlaySide: "left",
    commitPage: newPage,
    underlayPage: newPage,
    frontFace: { kind: "sheet", sheet: currentSheets.left, side: "left" },
    backFace: { kind: "sheet", sheet: newSheets.right, side: "right" },
    underlaySheets: { left: newSheets.left, right: currentSheets.right },
  };
}

export function getShelfRows<T>(items: T[], rowSize: number = 4): T[][] {
  const rows: T[][] = [];

  for (let index = 0; index < items.length; index += rowSize) {
    rows.push(items.slice(index, index + rowSize));
  }

  return rows;
}
