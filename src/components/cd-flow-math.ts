export interface FlowCardPose {
  transform: string;
  dim: number;
  opacity: number;
  zIndex: number;
  lidAngle: number;
  interactive: boolean;
}

const Z_KEYS = [96, -20, -120, -210, -280];
const ROT_Y_KEYS = [0, 42, 48, 52, 56];
const ROT_X_KEYS = [0, 3, 3, 3, 3];
const SCALE_KEYS = [1, 0.84, 0.73, 0.63, 0.54];
const DIM_KEYS = [0, 0.24, 0.46, 0.66, 0.85];
const Y_KEYS = [-50, -48, -46, -45, -44];

export function getStepsX(viewportWidth: number): number[] {
  if (viewportWidth >= 1024) return [0, 276, 428, 545, 640];
  if (viewportWidth >= 640) return [0, 235, 365, 465, 540];
  return [0, 165, 265, 345, 410];
}

function lerpKeyframes(keys: number[], abs: number, smoothFirst: boolean): number {
  if (abs <= 0) return keys[0];
  if (abs >= 4) return keys[4];
  const lo = Math.floor(abs);
  let f = abs - lo;
  if (smoothFirst && lo === 0) f = f * f * (3 - 2 * f);
  return keys[lo] + (keys[lo + 1] - keys[lo]) * f;
}

export function computeFlowCard(
  delta: number,
  openAmount: number,
  viewportWidth: number
): FlowCardPose {
  const stepsX = getStepsX(viewportWidth);
  const abs = Math.abs(delta);
  const sign = delta < 0 ? -1 : delta > 0 ? 1 : 0;

  if (abs >= 3.95) {
    return {
      transform: `translate3d(calc(-50% + ${(sign * stepsX[4]).toFixed(1)}px), -44%, -280px) rotateY(${(-sign * 56).toFixed(2)}deg) scale(0.54)`,
      dim: 0.85,
      opacity: 0,
      zIndex: 1,
      lidAngle: 0,
      interactive: false,
    };
  }

  let x = sign * lerpKeyframes(stepsX, abs, false);
  const yPct = lerpKeyframes(Y_KEYS, abs, true);
  let z = lerpKeyframes(Z_KEYS, abs, true);
  const rotY = -sign * lerpKeyframes(ROT_Y_KEYS, abs, true);
  const rotX = lerpKeyframes(ROT_X_KEYS, abs, true);
  let scale = lerpKeyframes(SCALE_KEYS, abs, true);
  let dim = lerpKeyframes(DIM_KEYS, abs, false);
  let opacity = abs > 3.15 ? Math.max(0, 1 - (abs - 3.15) / 0.8) : 1;
  let lidAngle = 0;

  if (openAmount > 0.001) {
    const openShift = viewportWidth >= 1024 ? 104 : viewportWidth >= 640 ? 92 : 52;
    const openScale = viewportWidth >= 640 ? 1 : 0.68;

    if (abs < 0.5) {
      const t = openAmount * (1 - abs * 2);
      x += openShift * t;
      z += 44 * t;
      scale *= 1 - (1 - openScale) * t;
      lidAngle = -142 * t;
    } else {
      z -= 120 * openAmount;
      scale *= 1 - 0.06 * openAmount;
      dim = Math.min(0.92, dim + 0.55 * openAmount);
      opacity *= Math.max(0.1, 1 - 0.88 * openAmount);
    }
  }

  return {
    transform: `translate3d(calc(-50% + ${x.toFixed(2)}px), ${yPct.toFixed(2)}%, ${z.toFixed(2)}px) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
    dim,
    opacity,
    zIndex: Math.round(100 - abs * 18),
    lidAngle,
    interactive: opacity > 0.15,
  };
}
