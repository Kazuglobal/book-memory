/**
 * A page's picture inside its frame (phone page, desktop spread, the leaf being turned).
 *
 * Every picture is shown whole, and the space around it is filled by the same picture
 * blurred. No frame matches the pictures: the phone frame is wide and short, a desktop
 * half-spread is tall, and the image model returns landscape, portrait and 4:3 pictures
 * at random. Cropping to fill the frame cut off the owner's portrait photos (2026-11-26)
 * and then the heads of people in generated pictures (2026-12-05).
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
