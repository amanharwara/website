export interface FlowPose3D {
  x: number;
  y: number;
  z: number;
  rotY: number;
  rotX: number;
  scale: number;
  /** 0 = full light, 1 = dark background recession */
  dim: number;
  lidAngle: number;
  visible: boolean;
}

const X_KEYS = [0, 1.4, 2.2, 2.86, 3.45];
const Z_KEYS = [0.72, -0.25, -0.98, -1.68, -2.35];
const ROT_Y_KEYS = [0, 0.76, 0.86, 0.94, 1.0];
const SCALE_KEYS = [1, 0.88, 0.79, 0.71, 0.62];
const DIM_KEYS = [0, 0.28, 0.52, 0.74, 1];

export const OPEN_LID_RAD = -2.38; // ~-136deg: clearly open (~85-90%) without laying flat

export function wrapIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return ((Math.round(index) % count) + count) % count;
}

export function shortestDelta(index: number, pos: number, count: number): number {
  if (count <= 0) return 0;
  let d = (((index - pos) % count) + count) % count;
  if (d > count / 2) d -= count;
  return d === 0 ? 0 : d;
}

function lerpKeys(keys: number[], abs: number, smoothFirst: boolean): number {
  if (abs <= 0) return keys[0];
  if (abs >= 4) return keys[4];
  const lo = Math.floor(abs);
  let f = abs - lo;
  if (smoothFirst && lo === 0) f = f * f * (3 - 2 * f);
  return keys[lo] + (keys[lo + 1] - keys[lo]) * f;
}

export function computeFlowPose3D(
  delta: number,
  openAmount: number,
  compact: boolean
): FlowPose3D {
  const abs = Math.abs(delta);
  const sign = delta < 0 ? -1 : delta > 0 ? 1 : 0;

  if (abs >= 3.95) {
    return {
      x: sign * X_KEYS[4],
      y: 0,
      z: Z_KEYS[4],
      rotY: -sign * ROT_Y_KEYS[4],
      rotX: 0,
      scale: SCALE_KEYS[4],
      dim: 1,
      lidAngle: 0,
      visible: false,
    };
  }

  const xScale = compact ? 0.78 : 1;
  let x = sign * lerpKeys(X_KEYS, abs, false) * xScale;
  let z = lerpKeys(Z_KEYS, abs, true);
  const rotY = sign === 0 ? 0 : -sign * lerpKeys(ROT_Y_KEYS, abs, true);
  let scale = lerpKeys(SCALE_KEYS, abs, true);
  let dim = lerpKeys(DIM_KEYS, abs, false);
  let lidAngle = 0;

  if (openAmount > 0.001) {
    if (abs < 0.5) {
      const t = openAmount * (1 - abs * 2);
      // Desktop: shift the opened jewel case left to make room for the tracklist column on the right
      x += (compact ? 0.34 : -0.74) * t;
      z += (compact ? -0.52 : -0.34) * t;
      scale *= 1 - (compact ? 0.2 : 0.14) * t;
      lidAngle = OPEN_LID_RAD * t;
    } else {
      z -= 1.35 * openAmount;
      dim = Math.min(1, dim + 0.75 * openAmount);
    }
  }

  return {
    x,
    y: 0,
    z,
    rotY,
    rotX: 0,
    scale,
    dim,
    lidAngle,
    visible: dim < 0.94,
  };
}
