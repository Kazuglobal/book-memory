// テスト用の PNG を組み立てる。CRC は正しい値を入れる（アプリが検査する）。
import { pngCrc32 } from "@/lib/pngUpload";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function pngChunk(type: string, data: number[] | Uint8Array = []): Uint8Array {
  const body = Uint8Array.from(data);
  const chunk = new Uint8Array(12 + body.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i += 1) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(body, 8);
  view.setUint32(8 + body.length, pngCrc32(chunk, 4, 8 + body.length));
  return chunk;
}

export function ihdr(width: number, height: number): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  data[8] = 8; // bit depth
  data[9] = 6; // RGBA
  return pngChunk("IHDR", data);
}

export function joinBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** 署名 + IHDR + （追加のチャンク）+ IDAT + IEND。 */
export function makePng(
  { width = 800, height = 600, extra = [] as Uint8Array[], idatBytes = 16 } = {}
): Uint8Array {
  return joinBytes(
    Uint8Array.from(SIGNATURE),
    ihdr(width, height),
    ...extra,
    pngChunk("IDAT", new Uint8Array(idatBytes).fill(7)),
    pngChunk("IEND")
  );
}

export function chunkTypes(png: Uint8Array): string[] {
  const types: string[] = [];
  let offset = SIGNATURE.length;
  while (offset + 12 <= png.length) {
    const length = new DataView(png.buffer, png.byteOffset + offset).getUint32(0);
    types.push(String.fromCharCode(...png.subarray(offset + 4, offset + 8)));
    offset += 12 + length;
  }
  return types;
}
