"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import type { IllustrationStyle } from "@/lib/constants";
import {
  WatercolorPreview,
  StorybookPreview,
  ShowaRetroPreview,
  UkiyoePreview,
  MangaPreview,
  OilPaintingPreview,
  PencilSketchPreview,
  PixelArtPreview,
  AnimeFantasyPreview,
  InkWashPreview,
  CrayonPreview,
  PopArtPreview,
} from "@/components/StylePreviews";

interface Props {
  interviewId: string;
}

const STYLE_PREVIEWS: Record<
  IllustrationStyle,
  { preview: ReactNode; accent: string }
> = {
  watercolor: {
    preview: <WatercolorPreview />,
    accent: "水彩のにじみ",
  },
  storybook: {
    preview: <StorybookPreview />,
    accent: "絵本の紙面",
  },
  showa_retro: {
    preview: <ShowaRetroPreview />,
    accent: "昭和の色味",
  },
  ukiyoe: {
    preview: <UkiyoePreview />,
    accent: "版画の線",
  },
  manga: {
    preview: <MangaPreview />,
    accent: "コマ割り",
  },
  oil_painting: {
    preview: <OilPaintingPreview />,
    accent: "厚い筆跡",
  },
  pencil_sketch: {
    preview: <PencilSketchPreview />,
    accent: "鉛筆の線",
  },
  pixel_art: {
    preview: <PixelArtPreview />,
    accent: "ピクセル表現",
  },
  anime_fantasy: {
    preview: <AnimeFantasyPreview />,
    accent: "幻想的な背景",
  },
  ink_wash: {
    preview: <InkWashPreview />,
    accent: "墨の濃淡",
  },
  crayon: {
    preview: <CrayonPreview />,
    accent: "手描きの温度",
  },
  pop_art: {
    preview: <PopArtPreview />,
    accent: "強い配色",
  },
};

export default function StyleSelector({ interviewId }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<IllustrationStyle | null>(null);

  const handleNext = () => {
    if (!selected) return;
    router.push(`/plan-select/${interviewId}?style=${selected}`);
  };

  return (
    <div className="style-selector">
      <div className="style-selector__grid">
        {(
          Object.entries(ILLUSTRATION_STYLES) as [
            IllustrationStyle,
            (typeof ILLUSTRATION_STYLES)[IllustrationStyle],
          ][]
        ).map(([key, style]) => {
          const preview = STYLE_PREVIEWS[key];
          const isSelected = selected === key;
          return (
            <button
              key={key}
              onClick={() => setSelected(key)}
              className={`style-selector__card ${
                isSelected ? "style-selector__card--selected" : ""
              }`}
            >
              <span className="style-selector__image">
                {preview.preview}
              </span>
              <span className="style-selector__body">
                <span className="style-selector__label">{style.label}</span>
                <span className="style-selector__description">{style.description}</span>
                <span className="style-selector__accent">{preview.accent}</span>
              </span>
            </button>
          );
        })}
      </div>

      <button
        onClick={handleNext}
        disabled={!selected}
        className="style-selector__next"
      >
        この絵柄でプランを選ぶ
      </button>
    </div>
  );
}
