// 持ち主が選んだ写真を、送る前にブラウザで縮めて PNG に描き直す。
//
// - 保存先は PNG だけを扱う（storage/ の鍵が .png）。JPEG や HEIC もここで PNG になる。
// - canvas に描き直すので、位置情報などの付帯情報（EXIF）は付いていかない
//   （サーバーも PNG の余分なチャンクを捨てる。lib/pngUpload.ts）。
// - 写真の PNG は重い。上限（サーバーは 4MB）に収まるまで少しずつ小さくする。

/** サーバーの上限（lib/pngUpload.ts の MAX_UPLOAD_BYTES）より少し手前で止める。 */
export const UPLOAD_TARGET_BYTES = 3.5 * 1024 * 1024;
/** 最初に試す長辺。本の絵は画面で 800px ほどにしかならない。 */
export const UPLOAD_START_EDGE_PX = 1536;
const UPLOAD_MIN_EDGE_PX = 480;
const SHRINK_STEP = 0.8;

export type PhotoProblem = "unreadable" | "tooLarge";

export class PhotoUploadError extends Error {
  constructor(readonly problem: PhotoProblem) {
    super(problem);
    this.name = "PhotoUploadError";
  }
}

interface DecodedPhoto {
  source: CanvasImageSource;
  width: number;
  height: number;
  release(): void;
}

async function decode(file: Blob): Promise<DecodedPhoto> {
  if (typeof createImageBitmap === "function") {
    try {
      // from-image: スマホで縦に撮った写真を、撮った向きのまま描く。
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // 下の <img> での読み込みを試す。
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("decode failed"));
      element.src = url;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new PhotoUploadError("unreadable");
  }
}

/** 長辺が edge 以下になる寸法（拡大はしない）。 */
export function fitWithin(width: number, height: number, edge: number): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function toPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/**
 * 写真を PNG にする。読めない写真（壊れている・ブラウザが扱えない形式）と、
 * 小さくしても上限に収まらない写真は PhotoUploadError を投げる。
 */
export async function fileToUploadPng(file: Blob): Promise<Blob> {
  const photo = await decode(file);
  try {
    if (photo.width < 1 || photo.height < 1) {
      throw new PhotoUploadError("unreadable");
    }
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
      throw new PhotoUploadError("unreadable");
    }
    for (let edge = UPLOAD_START_EDGE_PX; edge >= UPLOAD_MIN_EDGE_PX; edge = Math.floor(edge * SHRINK_STEP)) {
      const size = fitWithin(photo.width, photo.height, edge);
      canvas.width = size.width;
      canvas.height = size.height;
      context.drawImage(photo.source, 0, 0, size.width, size.height);
      const blob = await toPngBlob(canvas);
      if (!blob) {
        throw new PhotoUploadError("unreadable");
      }
      if (blob.size <= UPLOAD_TARGET_BYTES) {
        return blob;
      }
    }
    throw new PhotoUploadError("tooLarge");
  } finally {
    photo.release();
  }
}
