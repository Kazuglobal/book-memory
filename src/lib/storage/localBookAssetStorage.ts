import fs from "node:fs/promises";
import path from "node:path";
import type { BookAssetStorage, SavePageImageBytesInput } from "./bookAssetStorage";

export class LocalBookAssetStorage implements BookAssetStorage {
  async savePageImageBytes({
    bookId,
    pageId,
    bytes,
  }: SavePageImageBytesInput): Promise<string> {
    const storageKey = `books/${bookId}/pages/${pageId}.png`;
    const outputPath = path.join(process.cwd(), "public", storageKey);

    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, bytes);

    return storageKey;
  }

  resolvePageImageUrl(storageKey: string): string {
    return `/${storageKey}`;
  }

  async deleteBookAssets(bookId: string): Promise<void> {
    const bookDir = path.join(process.cwd(), "public", "books", bookId);
    await fs.rm(bookDir, { recursive: true, force: true });
  }
}
