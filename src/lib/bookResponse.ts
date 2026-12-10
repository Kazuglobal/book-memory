import {
  isUploadedAssetStorageKey,
  parsePageImageStorageKey,
} from "@/lib/storage/storageKey";
import { readBookProfile } from "@/lib/bookProfile";

type ImageLike = {
  imagePath: string | null;
  imageStorageKey?: string | null;
};

type PageLike = {
  id: string;
  pageIndex: number;
  text: string;
  imagePath: string | null;
  imageStorageKey?: string | null;
  imageStatus: string;
};

type BookLike = {
  id: string;
  title: string;
  illustrationStyle: string;
  status: string;
  createdAt: Date;
  pages: PageLike[];
  authorName?: string | null;
  isLatest?: boolean;
  profileJson?: string | null;
};

export function resolveImagePath(image: ImageLike): string | null {
  if (image.imageStorageKey) {
    const parsed = parsePageImageStorageKey(image.imageStorageKey);
    if (parsed) {
      // Storage-backed images are only reachable through the access-checked
      // image route; raw storage URLs are never exposed (SEC-007).
      return `/api/books/${parsed.bookId}/pages/${parsed.pageId}/image`;
    }
  }

  // Legacy static URLs bypass ownership/share revocation. Require migration
  // to a canonical storage key before displaying these images.
  return null;
}

export function toPageResponse(page: PageLike) {
  return {
    id: page.id,
    pageIndex: page.pageIndex,
    text: page.text,
    imagePath: resolveImagePath(page),
    imageStatus: page.imageStatus,
    // The reader shows the owner's photo whole instead of cropping it to the frame.
    imageUploaded: isUploadedAssetStorageKey(page.imageStorageKey ?? ""),
  };
}

export function toBookResponse<T extends BookLike>(book: T) {
  const profile = readBookProfile(book.profileJson);
  return {
    id: book.id,
    title: book.title,
    illustrationStyle: book.illustrationStyle,
    status: book.status,
    createdAt: book.createdAt,
    authorName: book.authorName ?? null,
    isLatest: book.isLatest ?? false,
    ...(profile ? { profile } : {}),
    pages: book.pages.map(toPageResponse),
  };
}
