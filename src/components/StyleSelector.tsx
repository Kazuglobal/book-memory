"use client";

import { useState } from "react";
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
  { preview: React.ReactNode; gradient: string; border: string }
> = {
  watercolor: {
    preview: <WatercolorPreview />,
    gradient: "from-sky/20 to-sky/5",
    border: "border-sky",
  },
  storybook: {
    preview: <StorybookPreview />,
    gradient: "from-sunshine/20 to-sunshine/5",
    border: "border-sunshine",
  },
  showa_retro: {
    preview: <ShowaRetroPreview />,
    gradient: "from-coral/20 to-coral/5",
    border: "border-coral",
  },
  ukiyoe: {
    preview: <UkiyoePreview />,
    gradient: "from-mint/20 to-mint/5",
    border: "border-mint",
  },
  manga: {
    preview: <MangaPreview />,
    gradient: "from-charcoal/10 to-charcoal/5",
    border: "border-charcoal",
  },
  oil_painting: {
    preview: <OilPaintingPreview />,
    gradient: "from-coral/20 to-coral/5",
    border: "border-coral",
  },
  pencil_sketch: {
    preview: <PencilSketchPreview />,
    gradient: "from-charcoal/10 to-charcoal/5",
    border: "border-charcoal",
  },
  pixel_art: {
    preview: <PixelArtPreview />,
    gradient: "from-candy/20 to-candy/5",
    border: "border-candy",
  },
  anime_fantasy: {
    preview: <AnimeFantasyPreview />,
    gradient: "from-sky/20 to-sky/5",
    border: "border-sky",
  },
  ink_wash: {
    preview: <InkWashPreview />,
    gradient: "from-charcoal/10 to-charcoal/5",
    border: "border-charcoal",
  },
  crayon: {
    preview: <CrayonPreview />,
    gradient: "from-sunshine/20 to-sunshine/5",
    border: "border-sunshine",
  },
  pop_art: {
    preview: <PopArtPreview />,
    gradient: "from-candy/20 to-candy/5",
    border: "border-candy",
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
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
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
              className={`flex flex-col items-center gap-2 p-4 rounded-3xl border-3 transition-all
                bg-gradient-to-b ${preview.gradient}
                ${
                  isSelected
                    ? `${preview.border} shadow-book-hover scale-105`
                    : "border-transparent hover:border-lavender-light hover:shadow-book-hover hover:animate-wiggle"
                }`}
            >
              <div className="w-14 h-14 flex items-center justify-center bg-white rounded-2xl shadow-sm">
                {preview.preview}
              </div>
              <span className="text-base font-bold text-charcoal">
                {style.label}
              </span>
              <span className="text-xs text-charcoal-light text-center">
                {style.description}
              </span>
            </button>
          );
        })}
      </div>

      <button
        onClick={handleNext}
        disabled={!selected}
        className="btn-primary text-xl self-center disabled:opacity-50"
      >
        この絵柄でプランを選ぶ →
      </button>
    </div>
  );
}
