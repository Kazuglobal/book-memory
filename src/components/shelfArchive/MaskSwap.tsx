"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import styles from "./shelfArchive.module.css";

const SWAP_MS = 650;
const SWAP_EASE = "cubic-bezier(.2,.8,.2,1)";

interface Entry {
  id: number;
  /** 出ていく途中の行は、そのときの中身を写して持つ。 */
  snapshot: ReactNode;
  leaving: boolean;
  direction: number;
  entering: boolean;
}

interface Props {
  /** これが変わると、新しい行が下（または上）から差し込まれる。 */
  swapKey: string;
  /** +1 = 次の本へ（新しい行は下から）、-1 = 前の本へ。 */
  direction: number;
  reducedMotion: boolean;
  className?: string;
  itemClassName?: string;
  children: ReactNode;
}

/**
 * 覆いの中で文字を差し替える。古い行は今いる位置から反対側へ抜け、
 * 新しい行が同時に滑り込む（不透明度は使わない）。
 */
export default function MaskSwap({
  swapKey,
  direction,
  reducedMotion,
  className = "",
  itemClassName = "",
  children,
}: Props) {
  const [entries, setEntries] = useState<Entry[]>(() => [
    { id: 0, snapshot: null, leaving: false, direction: 0, entering: false },
  ]);
  const keyRef = useRef(swapKey);
  const childrenRef = useRef<ReactNode>(children);
  const nextId = useRef(1);

  useLayoutEffect(() => {
    if (keyRef.current === swapKey) {
      childrenRef.current = children;
      return;
    }
    const snapshot = childrenRef.current;
    keyRef.current = swapKey;
    childrenRef.current = children;
    const id = nextId.current;
    nextId.current += 1;
    const dir = direction === 0 ? 1 : Math.sign(direction);
    setEntries((previous) => {
      const fresh: Entry = { id, snapshot: null, leaving: false, direction: dir, entering: !reducedMotion };
      if (reducedMotion) {
        return [fresh];
      }
      return [
        ...previous.map((entry) =>
          entry.leaving ? entry : { ...entry, leaving: true, direction: dir, snapshot }
        ),
        fresh,
      ];
    });
  }, [children, direction, reducedMotion, swapKey]);

  const remove = (id: number) => {
    setEntries((previous) => previous.filter((entry) => entry.id !== id));
  };

  return (
    <span className={`${styles.mask} ${className}`}>
      {entries.map((entry) => (
        <MaskItem
          key={entry.id}
          entry={entry}
          className={`${styles.maskItem} ${itemClassName}`}
          onLeft={remove}
        >
          {entry.leaving ? entry.snapshot : children}
        </MaskItem>
      ))}
    </span>
  );
}

function MaskItem({
  entry,
  className,
  onLeft,
  children,
}: {
  entry: Entry;
  className: string;
  onLeft(id: number): void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const onLeftRef = useRef(onLeft);
  onLeftRef.current = onLeft;

  // 入ってくる
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !entry.entering || typeof node.animate !== "function") {
      return;
    }
    const animation = node.animate(
      [{ transform: `translateY(${entry.direction * 105}%)` }, { transform: "translateY(0)" }],
      { duration: SWAP_MS, easing: SWAP_EASE, fill: "both" }
    );
    // 次の切り替えで途中キャンセルされたときの AbortError を未処理リジェクションにしない。
    void animation.finished?.catch(() => {});
    // 入場は1回だけ。entering と direction はこの行の一生で変わらない。
  }, []);

  // 出ていく（今の位置から）
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !entry.leaving) {
      return;
    }
    const id = entry.id;
    if (typeof node.animate !== "function") {
      onLeftRef.current(id);
      return;
    }
    const current = getComputedStyle(node).transform;
    node.getAnimations().forEach((animation) => {
      void animation.finished?.catch(() => {});
      animation.cancel();
    });
    const animation = node.animate(
      [
        { transform: current && current !== "none" ? current : "translateY(0)" },
        { transform: `translateY(${-entry.direction * 105}%)` },
      ],
      { duration: SWAP_MS, easing: SWAP_EASE, fill: "both" }
    );
    void animation.finished?.catch(() => {});
    animation.onfinish = () => onLeftRef.current(id);
    return () => {
      animation.onfinish = null;
    };
  }, [entry.direction, entry.id, entry.leaving]);

  return (
    <span ref={ref} className={className} aria-hidden={entry.leaving || undefined}>
      {children}
    </span>
  );
}
