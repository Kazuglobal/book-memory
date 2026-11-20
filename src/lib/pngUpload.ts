// 持ち主がアップロードした写真（PNG）の検査と掃除。
//
// ブラウザが縮めて PNG に描き直してから送る（components 側）が、サーバーは送られてきた
// バイト列を信用しない: PNG の署名・チャンクの並び・寸法・大きさを確かめ、表示に要らない
// チャンクは捨てる。捨てるものには位置情報などを持ちうる eXIf / tEXt / iTXt / zTXt も入る。
// 画素（IDAT）は解凍しない（Workers で重く、表示するのはブラウザなので不要）。

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_EDGE_PX = 2048;
export const MIN_UPLOAD_EDGE_PX = 64;

export type PngUploadProblem = "tooLarge" | "notPng" | "badDimensions";

export class PngUploadError extends Error {
  constructor(readonly problem: PngUploadProblem) {
    super(problem);
    this.name = "PngUploadError";
  }
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** 表示に必要なチャンクだけ残す。色の補正（gAMA・sRGB・iCCP など）は捨てても絵は出る。 */
const KEPT_CHUNKS = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

export interface SanitizedPng {
  bytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * PNG として正しい形かを確かめ、要らないチャンクを捨てたバイト列を返す。
 * 形が正しくなければ PngUploadError を投げる（保存しない）。
 */
export function sanitizePngUpload(input: Uint8Array): SanitizedPng {
  if (input.length > MAX_UPLOAD_BYTES) {
    throw new PngUploadError("tooLarge");
  }
  if (
    input.length < SIGNATURE.length + 12 ||
    SIGNATURE.some((byte, index) => input[index] !== byte)
  ) {
    throw new PngUploadError("notPng");
  }

  const kept: Uint8Array[] = [input.subarray(0, SIGNATURE.length)];
  let offset = SIGNATURE.length;
  let width = 0;
  let height = 0;
  let sawHeader = false;
  let sawData = false;
  let sawEnd = false;

  while (offset < input.length) {
    if (sawEnd || offset + 12 > input.length) {
      // IEND の後ろに何か付いている（別のファイルを抱き合わせる手口）か、途中で切れている。
      throw new PngUploadError("notPng");
    }
    const length = readUint32(input, offset);
    const end = offset + 12 + length;
    if (length > MAX_UPLOAD_BYTES || end > input.length) {
      throw new PngUploadError("notPng");
    }
    const type = String.fromCharCode(
      input[offset + 4],
      input[offset + 5],
      input[offset + 6],
      input[offset + 7]
    );

    if (!sawHeader) {
      if (type !== "IHDR" || length !== 13) {
        throw new PngUploadError("notPng");
      }
      width = readUint32(input, offset + 8);
      height = readUint32(input, offset + 12);
      sawHeader = true;
    } else if (type === "IHDR") {
      throw new PngUploadError("notPng");
    }
    if (type === "IDAT") sawData = true;
    if (type === "IEND") {
      if (length !== 0) throw new PngUploadError("notPng");
      sawEnd = true;
    }
    if (KEPT_CHUNKS.has(type)) {
      kept.push(input.subarray(offset, end));
    }
    offset = end;
  }

  if (!sawHeader || !sawData || !sawEnd) {
    throw new PngUploadError("notPng");
  }
  if (
    width < MIN_UPLOAD_EDGE_PX ||
    height < MIN_UPLOAD_EDGE_PX ||
    width > MAX_UPLOAD_EDGE_PX ||
    height > MAX_UPLOAD_EDGE_PX
  ) {
    throw new PngUploadError("badDimensions");
  }

  const total = kept.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(total);
  let cursor = 0;
  for (const part of kept) {
    bytes.set(part, cursor);
    cursor += part.length;
  }
  return { bytes, width, height };
}
