/**
 * A page's picture inside its frame (phone page, desktop spread, the leaf being turned).
 *
 * Every picture is shown whole. On a phone the frame follows the image up to the
 * space reserved for the caption. Desktop spreads have a fixed frame and fill
 * the space around the image with a blurred copy.
 *
 * The blurred copy is decoration only (empty alt, aria-hidden) and uses the same URL, so
 * the browser fetches the image once.
 */
export default function PageArtImage({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="page-photo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" aria-hidden="true" className="page-photo__backdrop" draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="page-photo__image" draggable={false} />
    </div>
  );
}
