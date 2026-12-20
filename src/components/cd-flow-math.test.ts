import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OPEN_LID_RAD,
  computeClosedCoverRect,
  computeFlowPose3D,
  shortestDelta,
  wrapIndex,
} from "./cd-flow-math.ts";

test("focused closed CD is straight-on, centered, and full brightness", () => {
  const pose = computeFlowPose3D(0, 0, false);
  assert.equal(pose.x, 0);
  assert.equal(pose.rotY, 0);
  assert.equal(pose.rotX, 0);
  assert.equal(pose.dim, 0);
  assert.equal(pose.lidAngle, 0);
  assert.equal(pose.caseOpacity, 1);
  assert.equal(pose.discVisible, false);
  assert.equal(pose.visible, true);
});

test("side CDs mirror symmetrically in 3D and hide past 4 slots", () => {
  const left = computeFlowPose3D(-1, 0, false);
  const right = computeFlowPose3D(1, 0, false);
  assert.equal(left.x, -right.x);
  assert.equal(left.rotY, -right.rotY);
  assert.equal(left.z, right.z);
  assert.ok(left.rotY > 0.7 && right.rotY < -0.7);

  const far = computeFlowPose3D(4, 0, false);
  assert.equal(far.visible, false);
});

test("opening swings lid open first, moves case away cleanly, then settles disc without collision", () => {
  // Phase 1 (t <= 0.34): lid swings open while disc stays flat in tray (never collides with lid)
  const lidOpenPhase = computeFlowPose3D(0, 0.34, false);
  assert.equal(lidOpenPhase.lidAngle, OPEN_LID_RAD);
  assert.equal(lidOpenPhase.caseOpacity, 1);
  assert.equal(lidOpenPhase.discVisible, true);
  assert.equal(lidOpenPhase.discOffsetZ, 0.012);

  // Phase 2 (t = 0.72): case has already moved away (back/down/right) and faded out completely
  const caseAway = computeFlowPose3D(0, 0.72, false);
  assert.equal(caseAway.caseOpacity, 0);
  assert.ok(caseAway.caseOffsetZ < -1.0);
  assert.ok(caseAway.caseOffsetY < -0.3);
  assert.ok(caseAway.caseOffsetX > 0.4);

  // Phase 3 (t = 1): fully open — case hidden, disc showcased on left (desktop) / center (mobile)
  const openDesktop = computeFlowPose3D(0, 1, false);
  assert.equal(openDesktop.lidAngle, OPEN_LID_RAD);
  assert.equal(openDesktop.caseOpacity, 0);
  assert.equal(openDesktop.discVisible, true);
  assert.ok(openDesktop.discOffsetX < -0.6);
  assert.ok(openDesktop.discOffsetZ > 0.15);
  assert.ok(openDesktop.discScale > 1.05);

  const openMobile = computeFlowPose3D(0, 1, true);
  assert.equal(openMobile.caseOpacity, 0);
  assert.equal(Math.abs(openMobile.discOffsetX) < 0.01, true);

  const neighbor = computeFlowPose3D(1, 1, false);
  assert.ok(neighbor.z < -1);
  assert.ok(neighbor.dim > 0.8);
});

test("revolving helpers wrap cleanly across start/end seam without visible pop", () => {
  assert.equal(wrapIndex(-1, 8), 7);
  assert.equal(wrapIndex(8, 8), 0);
  assert.equal(shortestDelta(7, 0, 8), -1);
  assert.equal(shortestDelta(0, 7, 8), 1);
  // Item crossing the seam behind the back (|delta| >= 3.8) is already hidden
  assert.equal(computeFlowPose3D(3.8, 0, false).visible, false);
});

test("computeClosedCoverRect projects a square centered on the focused CD cover", () => {
  const desktop = computeClosedCoverRect(993, 410);
  assert.equal(desktop.width, desktop.height);
  assert.ok(desktop.width > 240 && desktop.width < 320);
  // Shifted slightly right of stage center because of the left CD spine
  assert.ok(desktop.left + desktop.width / 2 > 993 / 2);
  // Shifted slightly down because camera y = +0.06
  assert.ok(desktop.top + desktop.height / 2 > 410 / 2);

  const mobile = computeClosedCoverRect(390, 320);
  assert.equal(mobile.width, mobile.height);
  assert.ok(mobile.width < desktop.width);
});
