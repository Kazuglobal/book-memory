// 持ち主がアップロードした写真（PNG）の検査と掃除。
//
// ブラウザが縮めて PNG に描き直してから送る（components 側）が、サーバーは送られてきた
// バイト列を信用しない: PNG の署名・チャンクの並び・CRC・寸法・大きさを確かめ、表示に
// 要らないチャンクは捨てる。捨てるものには位置情報などを持ちうる eXIf / tEXt / iTXt /
// zTXt も入る。画素（IDAT）は解凍しない（Workers で重く、表示するのはブラウザ）。
//
// CRC を確かめるのは、壊れたチャンクの扱いがデコーダごとに違うため: 審査する AI が途中で
// 読むのをやめ、ブラウザは最後まで描く、という食い違いを作らせない。

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_EDGE_PX = 2048;
export const MIN_UPLOAD_EDGE_PX = 64;
/**
 * チャンクの数の上限。ブラウザが書き出す PNG は、IDAT を数 KB〜数十 KB ごとに分けても
 * 数百個まで。長さ 0 のチャンクを数十万個並べて検査のメモリを膨らませる入力を止める。
 */
export const MAX_UPLOAD_CHUNKS = 4096;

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

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

/** PNG のチャンクの CRC-32（種類の 4 バイト + データ）。 */
export function pngCrc32(bytes: Uint8Array, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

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

  // 1 回目: 形を確かめながら、残すチャンクの位置だけを数値で覚える（チャンクごとに
  // オブジェクトを作らない）。
  const keptRanges: number[] = [];
  let offset = SIGNATURE.length;
  let chunkCount = 0;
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
    chunkCount += 1;
    if (chunkCount > MAX_UPLOAD_CHUNKS) {
      throw new PngUploadError("notPng");
    }
    const length = readUint32(input, offset);
    const end = offset + 12 + length;
    if (length > MAX_UPLOAD_BYTES || end > input.length) {
      throw new PngUploadError("notPng");
    }
    if (pngCrc32(input, offset + 4, end - 4) !== readUint32(input, end - 4)) {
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
    if (type === "IDAT") {
      // 空の IDAT は絵に何も足さない。数を稼ぐための詰め物として拒否する。
      if (length === 0) throw new PngUploadError("notPng");
      sawData = true;
    }
    if (type === "IEND") {
      if (length !== 0) throw new PngUploadError("notPng");
      sawEnd = true;
    }
    if (KEPT_CHUNKS.has(type)) {
      keptRanges.push(offset, end);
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

  // 2 回目: 残すチャンクだけを 1 つの配列へ写す。
  let total = SIGNATURE.length;
  for (let i = 0; i < keptRanges.length; i += 2) {
    total += keptRanges[i + 1] - keptRanges[i];
  }
  const bytes = new Uint8Array(total);
  bytes.set(input.subarray(0, SIGNATURE.length), 0);
  let cursor = SIGNATURE.length;
  for (let i = 0; i < keptRanges.length; i += 2) {
    bytes.set(input.subarray(keptRanges[i], keptRanges[i + 1]), cursor);
    cursor += keptRanges[i + 1] - keptRanges[i];
  }
  return { bytes, width, height };
}
