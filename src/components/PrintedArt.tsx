import type { CSSProperties } from "react";

interface PrintedArtProps {
  src: string;
  alt: string;
  cover?: boolean;
  loading?: "lazy" | "eager";
}

/** Keep the original plate intact. A diffuse copy supplies pigment to the margins. */
export default function PrintedArt({ src, alt, cover, loading }: PrintedArtProps) {
  const background = "url(" + JSON.stringify(src) + ")";
  return (
    <span className={cover ? "printed-art printed-art--cover" : "printed-art"}
      style={{ "--pigment": background } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} loading={loading} draggable={false} decoding="async"
        className={cover ? "shelf-binding__art" : undefined} />
    </span>
  );
}
