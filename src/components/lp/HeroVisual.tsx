import Image from "next/image";
import * as fs from "node:fs";
import * as path from "node:path";
import PageTurnBook from "@/components/PageTurnBook";

function heroImageExists(): boolean {
  try {
    return fs.existsSync(path.join(process.cwd(), "public/lp/hero-cover.png"));
  } catch {
    return false;
  }
}

export default function HeroVisual() {
  if (heroImageExists()) {
    return (
      <div className="lp-hero__cover">
        <Image
          src="/lp/hero-cover.png"
          alt="テーブルに置かれた開いた絵本と手書きの思い出メモ、朝の光"
          width={960}
          height={600}
          priority
          className="lp-hero__cover-image"
          sizes="(min-width: 768px) 40vw, 100vw"
        />
      </div>
    );
  }
  return (
    <PageTurnBook
      testId="page-turn-book-hero"
      variant="hero"
      eyebrow="REUNION SHELF"
      title="2026 同期会"
      lines={[
        "最近の仕事",
        "いま大切にしていること",
        "あの頃から変わったこと",
        "次に会うとき話したいこと",
      ]}
    />
  );
}
