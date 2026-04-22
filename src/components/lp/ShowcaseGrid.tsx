import Image from "next/image";
import * as fs from "node:fs";
import * as path from "node:path";

type ShowcaseItem = {
  key: "watercolor" | "storybook" | "showa";
  style: string;
  title: string;
  description: string;
  caption: string;
  accent: "peach" | "sky" | "cream";
};

const ITEMS: ShowcaseItem[] = [
  {
    key: "watercolor",
    style: "水彩画",
    title: "やわらかなにじみで、思い出をやさしく。",
    description:
      "淡いパステルの空気感で、記憶の温度をそのまま絵本に閉じ込めます。",
    caption: "水彩画スタイル サンプルページ",
    accent: "peach",
  },
  {
    key: "storybook",
    style: "絵本風",
    title: "人生のひと場面を、物語のように。",
    description:
      "親しみやすい表情とあたたかな色味で、読み返したくなる一冊に仕上がります。",
    caption: "絵本風スタイル サンプルページ",
    accent: "sky",
  },
  {
    key: "showa",
    style: "昭和レトロ",
    title: "あの頃の空気を、そのままに。",
    description:
      "こっくりした色調と素朴な線で、懐かしい空気まで感じる仕上がりです。",
    caption: "昭和レトロスタイル サンプルページ",
    accent: "cream",
  },
];

function resolveImage(key: ShowcaseItem["key"]): string | null {
  const rel = `public/lp/showcase-${key}.png`;
  const abs = path.join(process.cwd(), rel);
  try {
    if (fs.existsSync(abs)) return `/lp/showcase-${key}.png`;
  } catch {
    return null;
  }
  return null;
}

export default function ShowcaseGrid() {
  return (
    <div className="lp-showcase">
      {ITEMS.map((item) => {
        const imageSrc = resolveImage(item.key);
        return (
          <article
            key={item.key}
            className={`lp-showcase__card lp-showcase__card--${item.accent}`}
          >
            <div className="lp-showcase__frame">
              {imageSrc ? (
                <Image
                  src={imageSrc}
                  alt={item.caption}
                  width={480}
                  height={640}
                  className="lp-showcase__image"
                  sizes="(min-width: 768px) 33vw, 100vw"
                />
              ) : (
                <div
                  className="lp-showcase__placeholder"
                  role="img"
                  aria-label={`${item.caption}（画像準備中）`}
                >
                  <span className="lp-showcase__placeholder-label">
                    {item.style}
                  </span>
                  <span className="lp-showcase__placeholder-note">
                    サンプル画像 準備中
                  </span>
                </div>
              )}
            </div>
            <div className="lp-showcase__body">
              <p className="lp-showcase__style">絵本スタイル</p>
              <h3 className="lp-showcase__title">{item.title}</h3>
              <p className="lp-showcase__name">{item.style}</p>
              <p className="lp-showcase__desc">{item.description}</p>
            </div>
          </article>
        );
      })}
    </div>
  );
}
