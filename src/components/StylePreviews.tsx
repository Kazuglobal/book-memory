"use client";

import type { CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import type { IllustrationStyle } from "@/lib/constants";
import { pickText } from "@/lib/i18n";

type PreviewProps = {
  className?: string;
};

type PreviewImageProps = PreviewProps & {
  styleKey: IllustrationStyle;
  src: string;
  variant: string;
  position?: string;
};

function PreviewImage({
  className = "",
  styleKey,
  src,
  variant,
  position = "center",
}: PreviewImageProps) {
  const t = useTranslations("styleSelect");
  const locale = useLocale();
  const styleName = pickText(ILLUSTRATION_STYLES[styleKey].label, locale);
  return (
    <span
      className={`style-preview style-preview--${variant} ${className}`.trim()}
      role="img"
      aria-label={t("previewAlt", { styleName })}
      style={{ "--style-preview-position": position } as CSSProperties}
    >
      <img src={src} alt="" aria-hidden="true" draggable={false} />
    </span>
  );
}

export function WatercolorPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="watercolor"
      src="/style-previews/watercolor.png"
      variant="watercolor"
      position="center"
    />
  );
}

export function StorybookPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="storybook"
      src="/style-previews/storybook.png"
      variant="storybook"
      position="center"
    />
  );
}

export function ShowaRetroPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="showa_retro"
      src="/style-previews/showa-retro.png"
      variant="showa-retro"
      position="center"
    />
  );
}

export function UkiyoePreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="ukiyoe"
      src="/style-previews/ukiyoe.png"
      variant="ukiyoe"
      position="center"
    />
  );
}

export function MangaPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="manga"
      src="/style-previews/manga.png"
      variant="manga"
      position="center"
    />
  );
}

export function OilPaintingPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="oil_painting"
      src="/style-previews/oil-painting.png"
      variant="oil-painting"
      position="center"
    />
  );
}

export function PencilSketchPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="pencil_sketch"
      src="/style-previews/pencil-sketch.png"
      variant="pencil-sketch"
      position="center"
    />
  );
}

export function PixelArtPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="pixel_art"
      src="/style-previews/pixel-art.png"
      variant="pixel-art"
      position="center"
    />
  );
}

export function AnimeFantasyPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="anime_fantasy"
      src="/style-previews/anime-fantasy.png"
      variant="anime-fantasy"
      position="center"
    />
  );
}

export function InkWashPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="ink_wash"
      src="/style-previews/ink-wash.png"
      variant="ink-wash"
      position="center"
    />
  );
}

export function CrayonPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="crayon"
      src="/style-previews/crayon.png"
      variant="crayon"
      position="center"
    />
  );
}

export function PopArtPreview({ className = "" }: PreviewProps) {
  return (
    <PreviewImage
      className={className}
      styleKey="pop_art"
      src="/style-previews/pop-art.png"
      variant="pop-art"
      position="center"
    />
  );
}
