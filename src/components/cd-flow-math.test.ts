import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OPEN_LID_RAD,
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

test("opening focused CD swings lid to OPEN_LID_RAD, moves left on desktop, and recedes neighbors", () => {
  const center = computeFlowPose3D(0, 1, false);
  const neighbor = computeFlowPose3D(1, 1, false);
  assert.equal(center.lidAngle, OPEN_LID_RAD);
  assert.equal(center.rotY, 0);
  assert.equal(center.rotX, 0);
  assert.ok(center.x < -0.5);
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
