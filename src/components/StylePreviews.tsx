import type { CSSProperties } from "react";

type PreviewProps = {
  className?: string;
};

type PreviewImageProps = PreviewProps & {
  title: string;
  src: string;
  variant: string;
  position?: string;
};

function PreviewImage({
  className = "",
  title,
  src,
  variant,
  position = "center",
}: PreviewImageProps) {
  return (
    <span
      className={`style-preview style-preview--${variant} ${className}`.trim()}
      role="img"
      aria-label={`${title}の絵柄プレビュー`}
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
      title="水彩画"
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
      title="絵本風"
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
      title="昭和レトロ"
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
      title="浮世絵風"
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
      title="マンガ風"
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
      title="油絵風"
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
      title="鉛筆スケッチ"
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
      title="ドット絵"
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
      title="ファンタジーアニメ調"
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
      title="水墨画"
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
      title="クレヨン画"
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
      title="ポップアート"
      src="/style-previews/pop-art.png"
      variant="pop-art"
      position="center"
    />
  );
}
