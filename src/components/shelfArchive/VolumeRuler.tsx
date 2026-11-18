"use client";

import { forwardRef, type KeyboardEvent, type MouseEvent } from "react";
import { nearestIndexOnRuler } from "@/lib/shelfArc/geometry";
import styles from "./shelfArchive.module.css";
import { volumeNumber } from "./types";

interface Props {
  count: number;
  activeIndex: number;
  label: string;
  valueText: string;
  onSelect(index: number): void;
}

/** 目盛りの数字を出す巻。少ない棚は全部、多い棚は 5 冊ごとと最後。 */
function isMajor(index: number, count: number): boolean {
  if (count <= 12) {
    return true;
  }
  return index === 0 || index === count - 1 || (index + 1) % 5 === 0;
}

/**
 * 巻数の物差し（原案の年表の代わり）。点はループが毎フレーム動かすので、
 * ここでは目盛りと操作だけを描く。キーボードでは slider として動く。
 */
const VolumeRuler = forwardRef<HTMLSpanElement, Props>(function VolumeRuler(
  { count, activeIndex, label, valueText, onSelect },
  dotRef
) {
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    onSelect(nearestIndexOnRuler((event.clientX - rect.left) / rect.width, count));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = {
      ArrowRight: activeIndex + 1,
      ArrowUp: activeIndex + 1,
      ArrowLeft: activeIndex - 1,
      ArrowDown: activeIndex - 1,
      Home: 0,
      End: count - 1,
      PageUp: activeIndex + 5,
      PageDown: activeIndex - 5,
    };
    const next = keys[event.key];
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    onSelect(Math.min(count - 1, Math.max(0, next)));
  };

  const majors: number[] = [];
  for (let index = 0; index < count; index += 1) {
    if (isMajor(index, count)) {
      majors.push(index);
    }
  }

  return (
    <div
      className={styles.ruler}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={activeIndex + 1}
      aria-valuetext={valueText}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      data-ruler="true"
      data-testid="shelf-archive-ruler"
    >
      <span className={styles.rulerLine} aria-hidden="true" />
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className={`${styles.tick} ${isMajor(index, count) ? styles.tickMajor : ""}`}
          style={{ left: `${count <= 1 ? 0 : (index / (count - 1)) * 100}%` }}
          aria-hidden="true"
        />
      ))}
      {majors.map((index, order) => {
        const first = index === 0;
        const last = index === count - 1 && count > 1;
        return (
          <span
            key={index}
            className={[
              styles.tickLabel,
              first ? styles.tickLabelFirst : "",
              last ? styles.tickLabelLast : "",
              // 狭い画面では1つおきに隠す（端の2つは残す）。
              !first && !last && order % 2 === 1 ? styles.tickLabelOdd : "",
            ].join(" ")}
            style={{ left: `${count <= 1 ? 0 : (index / (count - 1)) * 100}%` }}
            aria-hidden="true"
          >
            {volumeNumber(index)}
          </span>
        );
      })}
      <span ref={dotRef} className={styles.rulerDot} aria-hidden="true" />
    </div>
  );
});

export default VolumeRuler;
