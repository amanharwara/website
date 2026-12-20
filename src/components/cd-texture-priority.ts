import { shortestDelta } from "./cd-flow-math.ts";

/** Stable circular distance order, with the focused cover first. */
export function textureLoadOrder(count: number, focusIndex: number): number[] {
  return Array.from({ length: count }, (_, i) => i).sort(
    (a, b) =>
      Math.abs(shortestDelta(a, focusIndex, count)) -
      Math.abs(shortestDelta(b, focusIndex, count)),
  );
}
