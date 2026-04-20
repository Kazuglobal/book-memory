export type ViewerSpread =
  | { kind: "cover"; leftIndex: null; rightIndex: null }
  | { kind: "spread"; leftIndex: number; rightIndex: number | null };

export type ViewerTurnKind =
  | "forward"
  | "backward"
  | "cover-open"
  | "cover-close";

export type ViewerTurnFace =
  | { kind: "cover" }
  | { kind: "inside-cover" }
  | { kind: "page"; pageIndex: number; layout: "left" | "right" | "single" };

export interface ViewerTurnSpec {
  kind: ViewerTurnKind;
  overlaySide: "left" | "right" | "full";
  commitPage: number;
  underlayPage: number;
  frontFace: ViewerTurnFace;
  backFace: ViewerTurnFace;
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

export function getSpreadNarrationText(
  leftPage: { narration?: string | null } | null,
  rightPage: { narration?: string | null } | null
): string {
  return [leftPage?.narration, rightPage?.narration]
    .filter((value): value is string => Boolean(value))
    .join(" ");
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

  if (newPage > currentPage) {
    const currentLeft = getDesktopLeftIndex(currentPage);
    const newLeft = getDesktopLeftIndex(newPage);

    return {
      kind: "forward",
      overlaySide: "right",
      commitPage: newPage,
      underlayPage: newPage,
      frontFace: { kind: "page", pageIndex: currentLeft + 1, layout: "right" },
      backFace: { kind: "page", pageIndex: newLeft, layout: "left" },
    };
  }

  const currentLeft = getDesktopLeftIndex(currentPage);
  const newLeft = getDesktopLeftIndex(newPage);
  const newRight = newLeft + 1 < totalPages ? newLeft + 1 : newLeft;

  return {
    kind: "backward",
    overlaySide: "left",
    commitPage: newPage,
    underlayPage: newPage,
    frontFace: { kind: "page", pageIndex: currentLeft, layout: "left" },
    backFace: { kind: "page", pageIndex: newRight, layout: "right" },
  };
}

export function getShelfRows<T>(items: T[], rowSize: number = 4): T[][] {
  const rows: T[][] = [];

  for (let index = 0; index < items.length; index += rowSize) {
    rows.push(items.slice(index, index + rowSize));
  }

  return rows;
}
