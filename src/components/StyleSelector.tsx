"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import type { IllustrationStyle } from "@/lib/constants";
import { pickText } from "@/lib/i18n";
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
  initialStyle?: IllustrationStyle | null;
}

const STYLE_PREVIEWS = {
  watercolor: {
    preview: <WatercolorPreview />,
    accentKey: "watercolor",
  },
  storybook: {
    preview: <StorybookPreview />,
    accentKey: "storybook",
  },
  showa_retro: {
    preview: <ShowaRetroPreview />,
    accentKey: "showaRetro",
  },
  ukiyoe: {
    preview: <UkiyoePreview />,
    accentKey: "ukiyoe",
  },
  manga: {
    preview: <MangaPreview />,
    accentKey: "manga",
  },
  oil_painting: {
    preview: <OilPaintingPreview />,
    accentKey: "oilPainting",
  },
  pencil_sketch: {
    preview: <PencilSketchPreview />,
    accentKey: "pencilSketch",
  },
  pixel_art: {
    preview: <PixelArtPreview />,
    accentKey: "pixelArt",
  },
  anime_fantasy: {
    preview: <AnimeFantasyPreview />,
    accentKey: "animeFantasy",
  },
  ink_wash: {
    preview: <InkWashPreview />,
    accentKey: "inkWash",
  },
  crayon: {
    preview: <CrayonPreview />,
    accentKey: "crayon",
  },
  pop_art: {
    preview: <PopArtPreview />,
    accentKey: "popArt",
  },
} as const satisfies Record<
  IllustrationStyle,
  { preview: ReactNode; accentKey: string }
>;

export default function StyleSelector({ interviewId, initialStyle = null }: Props) {
  const router = useRouter();
  const t = useTranslations("styleSelect");
  const locale = useLocale();
  const [selected, setSelected] = useState<IllustrationStyle | null>(initialStyle);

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
              aria-pressed={isSelected}
              className={`style-selector__card ${
                isSelected ? "style-selector__card--selected" : ""
              }`}
            >
              <span className="style-selector__image">
                {preview.preview}
              </span>
              <span className="style-selector__body">
                <span className="style-selector__label">{pickText(style.label, locale)}</span>
                <span className="style-selector__description">{pickText(style.description, locale)}</span>
                <span className="style-selector__accent">{t(`accents.${preview.accentKey}`)}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="style-selector__footer">
        <p className="style-selector__footer-hint" aria-live="polite">
          {selected
            ? t("footer.selected", {
                styleName: pickText(ILLUSTRATION_STYLES[selected].label, locale),
              })
            : t("footer.pickOne")}
        </p>
        <button
          onClick={handleNext}
          disabled={!selected}
          className="style-selector__next"
        >
          {t("footer.next")}
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
          </svg>
        </button>
      </div>
    </div>
  );
}
