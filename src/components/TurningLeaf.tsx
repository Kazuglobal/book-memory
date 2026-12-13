import type { ReactNode } from "react";

/**
 * Builds the segmented paper mesh: the leaf is split into vertical strips
 * chained root→tip. The root strip carries the main rotation
 * (var(--turn-angle)) around the spine; every joint adds a small relative
 * rotation (var(--turn-joint)), which bows the paper while it turns. Each
 * strip clips out its slice of the full front/back faces; face visibility
 * is resolved separately for each strip as it crosses the spine.
 */
export function buildMesh(
  count: number,
  anchor: "left" | "right",
  front: ReactNode,
  back: ReactNode
): ReactNode {
  let node: ReactNode = null;

  for (let i = count - 1; i >= 0; i--) {
    const shift = (i / count) * 100;
    const frontTransform =
      anchor === "left"
        ? `translateX(-${shift}%)`
        : `translateX(${shift}%)`;
    const backTransform =
      anchor === "left"
        ? `rotateY(180deg) translateX(${shift}%)`
        : `rotateY(180deg) translateX(-${shift}%)`;

    node = (
      <div
        key={i}
        className={`sample-leaf__seg ${
          i === 0 ? "sample-leaf__seg--root" : "sample-leaf__seg--joint"
        } ${i === count - 1 ? "sample-leaf__seg--tip" : ""}`.trim()}
        style={i === 0 ? { width: `${100 / count}%` } : undefined}
      >
        <div className="sample-leaf__clip">
          <div
            className="sample-leaf__face sample-leaf__face--front"
            style={{ width: `calc(${count * 100}% - ${(count - 1) * 3}px)`, transform: frontTransform }}
          >
            {front}
          </div>
          <div
            className="sample-leaf__face sample-leaf__face--back"
            style={{ width: `calc(${count * 100}% - ${(count - 1) * 3}px)`, transform: backTransform }}
          >
            {back}
          </div>
        </div>
        {node}
      </div>
    );
  }

  return node;
}
