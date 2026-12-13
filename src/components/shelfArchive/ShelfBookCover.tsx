import PrintedArt from "../PrintedArt";
import { jacketType } from "@/lib/jacketType";

interface Props {
  cover: string;
  volume: string;
  brand: string;
  title: string;
  author: string;
}

/** The workshop and the curved shelf bind the same book at different sizes. */
export function ShelfBookCover({ cover, volume, brand, title, author }: Props) {
  return (
    <div className="shelf-binding">
      <PrintedArt cover src={cover} alt="" />
      <span className="shelf-binding__badge">No.{volume}</span>
      <span className="shelf-binding__label">
        <span className="shelf-binding__brand">{brand}</span>
        <span className="shelf-binding__title" style={jacketType(title)}>{title}</span>
        <span className="shelf-binding__author">{author}</span>
      </span>
    </div>
  );
}
