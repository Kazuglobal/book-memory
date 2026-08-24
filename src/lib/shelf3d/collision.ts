/**
 * 本同士の当たり判定（真上から見た2Dの矩形どうし）。
 *
 * 実行時のガードではなく「レイアウトとモーションの定数が安全か」を
 * テストで証明するための道具として使う。ランタイムで弾く方式だと、
 * 数値がずれたときにアニメーションが途中で固まって原因が分からなくなる。
 */

import { COLLISION_MARGIN } from "./layout";
import type { BookPose } from "./motion";

export interface Footprint {
  x: number;
  z: number;
  yaw: number;
  /** 表紙の横幅の半分。 */
  halfWidth: number;
  /** 厚みの半分。 */
  halfThickness: number;
}

export interface FootprintSource {
  x: number;
  width: number;
  thickness: number;
}

/** スロット位置とポーズから、真上から見た矩形を作る。 */
export function bookFootprint(slot: FootprintSource, pose: BookPose): Footprint {
  return {
    x: slot.x + pose.x,
    z: pose.z,
    yaw: pose.yaw,
    halfWidth: slot.width * 0.5 * pose.scale,
    halfThickness: slot.thickness * 0.5 * pose.scale,
  };
}

type Axis = readonly [number, number];

/** three.js の Y 軸回転に合わせた、ローカル軸のワールド方向。 */
function axesOf(yaw: number): [Axis, Axis] {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  // ローカル +X（表紙の横方向）と ローカル +Z（厚み方向）
  return [
    [cos, -sin],
    [sin, cos],
  ];
}

function projectedRadius(footprint: Footprint, axis: Axis): number {
  const [u, v] = axesOf(footprint.yaw);
  return (
    Math.abs(u[0] * axis[0] + u[1] * axis[1]) * footprint.halfWidth +
    Math.abs(v[0] * axis[0] + v[1] * axis[1]) * footprint.halfThickness
  );
}

/**
 * 分離軸定理。4本の軸のうち1本でも隙間があれば重なっていない。
 * margin は「見た目上ぶつかって見える距離」を吸収するための余白。
 */
export function footprintsOverlap(
  left: Footprint,
  right: Footprint,
  margin: number = COLLISION_MARGIN
): boolean {
  const deltaX = right.x - left.x;
  const deltaZ = right.z - left.z;
  const axes: Axis[] = [...axesOf(left.yaw), ...axesOf(right.yaw)];

  for (const axis of axes) {
    const distance = Math.abs(deltaX * axis[0] + deltaZ * axis[1]);
    const reach =
      projectedRadius(left, axis) + projectedRadius(right, axis) + margin;
    if (distance >= reach) {
      return false;
    }
  }

  return true;
}

/** 最初に見つかった重なりを返す。テストの失敗メッセージ用。 */
export function findOverlappingPair(
  footprints: readonly { id: string; footprint: Footprint }[],
  margin: number = COLLISION_MARGIN
): [string, string] | null {
  for (let i = 0; i < footprints.length; i += 1) {
    for (let j = i + 1; j < footprints.length; j += 1) {
      if (footprintsOverlap(footprints[i].footprint, footprints[j].footprint, margin)) {
        return [footprints[i].id, footprints[j].id];
      }
    }
  }
  return null;
}
