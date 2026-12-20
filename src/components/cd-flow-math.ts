export interface FlowPose3D {
  x: number;
  y: number;
  z: number;
  rotY: number;
  rotX: number;
  scale: number;
  /** 0 = full light, 1 = dark background recession */
  dim: number;
  /** Hinged front lid angle (0 = closed, negative = swings open left) */
  lidAngle: number;
  /** 0..1 opacity of the jewel case (fades to 0 after CD lifts out) */
  caseOpacity: number;
  caseOffsetX: number;
  caseOffsetY: number;
  caseOffsetZ: number;
  caseRotY: number;
  /** CD disc resting in tray, lifting off spindle, and settling on showcase slot */
  discVisible: boolean;
  discOffsetX: number;
  discOffsetZ: number;
  discScale: number;
  visible: boolean;
}

const X_KEYS = [0, 1.4, 2.2, 2.86, 3.45];
const Z_KEYS = [0.72, -0.25, -0.98, -1.68, -2.35];
const ROT_Y_KEYS = [0, 0.76, 0.86, 0.94, 1.0];
const SCALE_KEYS = [1, 0.88, 0.79, 0.71, 0.62];
const DIM_KEYS = [0, 0.28, 0.52, 0.74, 1];

export const OPEN_LID_RAD = -2.05; // ~-117deg: clearly opens lid to reveal disc in tray

export interface CoverScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function getCameraZ(stageWidth: number): number {
  if (stageWidth < 640) return 4.25;
  if (stageWidth < 1150) return 3.95;
  return 3.65;
}

/**
 * Exact 2D screen rect (in stageRef pixels) of the centered, closed 3D CD cover,
 * matching CdFlow's PerspectiveCamera (fov=34, y=0.06, z=getCameraZ(stageWidth))
 * and cd-mesh.ts bookletFront (1.2x1.2 at local (0.08, 0, 0.04) on root z=0.72).
 */
export function computeClosedCoverRect(
  stageWidth: number,
  stageHeight: number
): CoverScreenRect {
  const camZ = getCameraZ(stageWidth);
  const coverZ = Z_KEYS[0] + 0.04;
  const dist = camZ - coverZ;
  const visibleHeight = 2 * dist * Math.tan((34 * Math.PI) / 360);
  const pxPerUnit = stageHeight / visibleHeight;
  const size = 1.2 * pxPerUnit;
  const centerX = stageWidth / 2 + 0.08 * pxPerUnit;
  const centerY = stageHeight / 2 + 0.06 * pxPerUnit;

  return {
    left: centerX - size / 2,
    top: centerY - size / 2,
    width: size,
    height: size,
  };
}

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

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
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
      caseOpacity: 1,
      caseOffsetX: 0,
      caseOffsetY: 0,
      caseOffsetZ: 0,
      caseRotY: 0,
      discVisible: false,
      discOffsetX: 0.08,
      discOffsetZ: 0.012,
      discScale: 1,
      visible: false,
    };
  }

  const xScale = compact ? 0.78 : 1;
  const x = sign * lerpKeys(X_KEYS, abs, false) * xScale;
  let z = lerpKeys(Z_KEYS, abs, true);
  const rotY = sign === 0 ? 0 : -sign * lerpKeys(ROT_Y_KEYS, abs, true);
  const scale = lerpKeys(SCALE_KEYS, abs, true);
  let dim = lerpKeys(DIM_KEYS, abs, false);

  let lidAngle = 0;
  let caseOpacity = 1;
  let caseOffsetX = 0;
  let caseOffsetY = 0;
  let caseOffsetZ = 0;
  let caseRotY = 0;
  let discVisible = false;
  let discOffsetX = 0.08;
  let discOffsetZ = 0.012;
  let discScale = 1;

  if (openAmount > 0.001) {
    if (abs < 0.5) {
      const t = openAmount * (1 - abs * 2);
      // Strictly separated, collision-free phases (reversible on close):
      // 1) 0.00 -> 0.34: lid swings wide open while disc stays seated flat on the spindle.
      // 2) 0.34 -> 0.72: disc lifts forward off spindle while the open case moves away
      //    (back, slightly down & right — opposite the disc) and fades out completely.
      // 3) 0.46 -> 1.00: disc glides unobstructed to the left showcase slot (center on mobile).
      const lidOpen = smoothstep(0.0, 0.34, t);
      const discLift = smoothstep(0.34, 0.62, t);
      const caseHide = smoothstep(0.34, 0.72, t);
      const discGlide = smoothstep(0.46, 1.0, t);

      lidAngle = OPEN_LID_RAD * lidOpen;

      const openBalanceX = compact ? 0.12 : 0.2;
      caseOffsetX = openBalanceX * lidOpen + 0.36 * caseHide;
      caseOffsetY = -0.42 * caseHide;
      caseOffsetZ = -1.35 * caseHide;
      caseRotY = -0.14 * caseHide;
      caseOpacity = 1 - caseHide;

      discVisible = t > 0.005;
      const trayX = openBalanceX * lidOpen + 0.08;
      const targetDiscX = compact ? 0 : -0.78;
      discOffsetX = trayX + (targetDiscX - trayX) * discGlide;
      discOffsetZ = 0.012 + 0.16 * discLift + (compact ? 0.04 : 0.08) * discGlide;
      discScale = 1 + (compact ? 0.06 : 0.15) * discGlide;
    } else {
      const neighborHide = smoothstep(0, 0.34, openAmount);
      z -= 1.45 * neighborHide;
      dim = Math.min(1, dim + 0.92 * neighborHide);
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
    caseOpacity,
    caseOffsetX,
    caseOffsetY,
    caseOffsetZ,
    caseRotY,
    discVisible,
    discOffsetX,
    discOffsetZ,
    discScale,
    visible: dim < 0.94,
  };
}
