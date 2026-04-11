export type ViewerSpread =
  | { kind: "cover"; leftIndex: null; rightIndex: null }
  | { kind: "spread"; leftIndex: number; rightIndex: number | null };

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

export function getShelfRows<T>(items: T[], rowSize: number = 4): T[][] {
  const rows: T[][] = [];

  for (let index = 0; index < items.length; index += rowSize) {
    rows.push(items.slice(index, index + rowSize));
  }

  return rows;
}
