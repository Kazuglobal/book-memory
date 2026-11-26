/**
 * A page's picture inside its frame (phone page, desktop spread, the leaf being turned).
 *
 * A generated picture fills the frame (cropped at the edges, as before). The owner's own
 * photo is not shaped for the frame — the phone frame is wide and short, and a portrait
 * photo lost its subject's face — so it is shown whole, and the space around it is filled
 * by the same photo blurred. The blurred copy is decoration only (empty alt, aria-hidden)
 * and uses the same URL, so the browser fetches the image once.
 */
export default function PageArtImage({
  src,
  alt,
  uploaded,
}: {
  src: string;
  alt: string;
  uploaded?: boolean;
}) {
  if (!uploaded) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt} className="h-full w-full object-cover select-none" draggable={false} />
    );
  }
  return (
    <div className="page-photo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" aria-hidden="true" className="page-photo__backdrop" draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="page-photo__image" draggable={false} />
    </div>
  );
}
