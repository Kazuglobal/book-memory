export type GenerationPhase =
  | "writing"
  | "illustrating"
  | "finishing"
  | "done"
  | "failed";

export type GenerationPageStatus = {
  pageIndex: number;
  imageStatus: string;
};

export type GenerationStatusPayload = {
  status: string;
  phase: GenerationPhase;
  totalPages: number;
  completedPages: number;
  failedPages: number;
  activePages: number;
  progressPercent: number;
  startedAt: string;
  pages: GenerationPageStatus[];
};

type GenerationStatusInput = {
  status: string;
  createdAt: Date | string;
  pages: GenerationPageStatus[];
};

export function buildGenerationStatusPayload(
  book: GenerationStatusInput
): GenerationStatusPayload {
  const totalPages = book.pages.length;
  const completedPages = book.pages.filter(
    (page) => page.imageStatus === "completed"
  ).length;
  const failedPages = book.pages.filter(
    (page) => page.imageStatus === "failed"
  ).length;
  const activePages = book.pages.filter(
    (page) => page.imageStatus === "generating"
  ).length;
  const finishedPages = completedPages + failedPages;
  const phase = resolveGenerationPhase(book.status, totalPages, finishedPages);

  return {
    status: book.status,
    phase,
    totalPages,
    completedPages,
    failedPages,
    activePages,
    progressPercent: getProgressPercent(
      phase,
      totalPages,
      finishedPages,
      book.createdAt
    ),
    startedAt:
      book.createdAt instanceof Date ? book.createdAt.toISOString() : book.createdAt,
    pages: book.pages,
  };
}

function resolveGenerationPhase(
  status: string,
  totalPages: number,
  finishedPages: number
): GenerationPhase {
  if (status === "failed") {
    return "failed";
  }

  if (status === "completed" || status === "partial") {
    return "done";
  }

  if (totalPages === 0) {
    return "writing";
  }

  if (finishedPages >= totalPages) {
    return "finishing";
  }

  return "illustrating";
}

function getProgressPercent(
  phase: GenerationPhase,
  totalPages: number,
  finishedPages: number,
  startedAt: Date | string
): number {
  if (phase === "done") {
    return 100;
  }

  if (phase === "failed") {
    if (totalPages === 0) {
      return 0;
    }

    return Math.max(10, Math.round((finishedPages / totalPages) * 100));
  }

  if (phase === "writing") {
    return getWritingProgressPercent(startedAt);
  }

  if (phase === "finishing") {
    return 95;
  }

  return Math.max(15, Math.round((finishedPages / totalPages) * 90));
}

function getWritingProgressPercent(startedAt: Date | string): number {
  const startedAtMs =
    startedAt instanceof Date ? startedAt.getTime() : Date.parse(startedAt);

  if (!Number.isFinite(startedAtMs)) {
    return 10;
  }

  const elapsedMs = Math.max(0, Date.now() - startedAtMs);
  const progressFromElapsedTime = Math.floor(elapsedMs / 6000);
  return Math.min(35, 10 + progressFromElapsedTime);
}
