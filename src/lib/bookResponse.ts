import { bookAssetStorage } from "@/lib/storage";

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
};

export function resolveImagePath(image: ImageLike): string | null {
  if (image.imageStorageKey) {
    return bookAssetStorage.resolvePageImageUrl(image.imageStorageKey);
  }

  return image.imagePath;
}

export function toPageResponse(page: PageLike) {
  return {
    id: page.id,
    pageIndex: page.pageIndex,
    text: page.text,
    imagePath: resolveImagePath(page),
    imageStatus: page.imageStatus,
  };
}

export function toBookResponse<T extends BookLike>(book: T) {
  return {
    id: book.id,
    title: book.title,
    illustrationStyle: book.illustrationStyle,
    status: book.status,
    createdAt: book.createdAt,
    authorName: book.authorName ?? null,
    isLatest: book.isLatest ?? false,
    pages: book.pages.map(toPageResponse),
  };
}
