"use client";

import { memo, type CSSProperties } from "react";
import { clothPaletteFor } from "@/lib/shelf3d/palette";
import styles from "./shelfArchive.module.css";
import { cssUrl, volumeNumber, type ArchiveBook } from "./types";

export interface TapeElements {
  tape: HTMLDivElement;
  spine: HTMLDivElement;
  cover: HTMLDivElement;
  back: HTMLDivElement;
}

interface Props {
  /** 棚の位置。0..N-1 が本、それ以外は両端を埋める題名のない本。 */
  slot: number;
  /** slot が本の範囲内のときの本。範囲外は null。 */
  book: ArchiveBook | null;
  brand: string;
  anonymous: string;
  register(slot: number, elements: TapeElements | null): void;
}

/** 題名のない本の布。棚の本より淡く、目立たない色だけ。 */
const FILLER_CLOTHS = [
  { cloth: "#cfc6b4", foil: "#8f8572", headband: "#b9ad96" },
  { cloth: "#d8d0c0", foil: "#978d7a", headband: "#c2b6a0" },
  { cloth: "#c4bba8", foil: "#857b68", headband: "#ada18a" },
  { cloth: "#d2cbbd", foil: "#918878", headband: "#bdb29e" },
  { cloth: "#bdb4a1", foil: "#7f7562", headband: "#a69a83" },
  { cloth: "#dcd5c7", foil: "#9b927f", headband: "#c7bca8" },
] as const;

function fillerCloth(slot: number) {
  const index = ((slot * 7 + 3) % FILLER_CLOTHS.length + FILLER_CLOTHS.length) % FILLER_CLOTHS.length;
  return FILLER_CLOTHS[index];
}

/**
 * 棚の本1冊。中身の要素は2面だけ（背表紙と表紙）。位置と陰影は ArcStage が
 * 毎フレーム直接書き込むので、ここは見た目の組み立てだけを持つ。
 */
function ArcTape({ slot, book, brand, anonymous, register }: Props) {
  const palette = book ? clothPaletteFor(book.id) : fillerCloth(slot);
  const style = {
    "--cloth": palette.cloth,
    "--foil": palette.foil,
    "--headband": palette.headband,
  } as CSSProperties;

  const setRefs = (tape: HTMLDivElement | null) => {
    if (!tape) {
      register(slot, null);
      return;
    }
    const spine = tape.querySelector<HTMLDivElement>("[data-face='spine']");
    const cover = tape.querySelector<HTMLDivElement>("[data-face='cover']");
    const back = tape.querySelector<HTMLDivElement>("[data-face='back']");
    if (spine && cover && back) {
      register(slot, { tape, spine, cover, back });
    }
  };

  if (!book) {
    return (
      <div
        ref={setRefs}
        className={`${styles.tape} ${styles.filler}`}
        style={style}
        data-slot={slot}
        data-filler="true"
        data-hidden="true"
      >
        <div className={`${styles.face} ${styles.spine}`} data-face="spine">
          <span className={styles.fillerMark} />
        </div>
        <div className={`${styles.face} ${styles.cover}`} data-face="cover" />
        <div className={`${styles.face} ${styles.back}`} data-face="back" />
      </div>
    );
  }

  const volume = volumeNumber(slot);
  const author = book.authorName || anonymous;

  return (
    <div
      ref={setRefs}
      className={styles.tape}
      style={style}
      data-slot={slot}
      data-tape="true"
      data-hidden="true"
      data-testid={`shelf-archive-tape-${slot}`}
    >
      <div className={`${styles.face} ${styles.spine}`} data-face="spine">
        <span
          className={styles.spineArt}
          style={book.coverImagePath ? { backgroundImage: cssUrl(book.coverImagePath) } : undefined}
        />
        <span className={styles.spineTitle}>{book.title}</span>
        <span className={styles.spineAuthor}>{author}</span>
        <span className={styles.spineVolume}>{volume}</span>
      </div>
      <div className={`${styles.face} ${styles.cover}`} data-face="cover">
        {book.coverImagePath ? (
          <>
            {/* 表紙の絵はそのまま <img>。canvas に描かないので、署名付き URL への
                リダイレクト（別オリジン）でも問題にならない。 */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={styles.coverArt} src={book.coverImagePath} alt="" draggable={false} decoding="async" />
            <span className={`${styles.lbl} ${styles.box} ${styles.coverBadge}`}>No.{volume}</span>
            <span className={styles.coverLabel}>
              <span className={`${styles.lbl} ${styles.coverBrand}`}>{brand}</span>
              <span className={styles.coverTitle}>{book.title}</span>
              <span className={styles.coverAuthor}>{author}</span>
            </span>
          </>
        ) : (
          <span className={styles.coverPlain}>
            <span className={`${styles.lbl} ${styles.coverBrand}`} style={{ color: "inherit" }}>
              {brand}
            </span>
            <span className={styles.coverPlainTitle}>{book.title}</span>
            <span className={styles.coverAuthor} style={{ color: "inherit" }}>
              {author}
            </span>
          </span>
        )}
      </div>
      <div className={`${styles.face} ${styles.back}`} data-face="back" />
    </div>
  );
}

export default memo(ArcTape);
