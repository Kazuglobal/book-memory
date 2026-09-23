import { prisma } from "./prisma";
import { bookAssetStorage } from "./storage";

/**
 * Review 2026-09-02, P-2: the free pre-payment cover preview can depict the
 * user, and nothing deleted it. Once the interview's book is finished (or the
 * book is deleted) the preview has served its purpose, so remove the stored
 * image and clear the key. previewGeneratedAt is kept so the one-preview-per-
 * interview rule still holds.
 *
 * Best effort: a failure is logged and never affects the caller's outcome.
 */
export async function purgeInterviewPreview(interviewId: string): Promise<void> {
  try {
    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      select: { previewStorageKey: true },
    });
    const storageKey = interview?.previewStorageKey;
    if (!storageKey) return;

    await bookAssetStorage.deleteInterviewPreviewImage(storageKey);
    await prisma.interview.updateMany({
      where: { id: interviewId, previewStorageKey: storageKey },
      data: { previewStorageKey: null },
    });
  } catch (error) {
    console.error(
      `[ALERT][preview_cleanup_failed] interviewId=${interviewId}`,
      error
    );
  }
}
