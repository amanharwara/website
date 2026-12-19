import assert from "node:assert/strict";
import { test } from "node:test";
import { OPEN_LID_RAD, computeFlowPose3D } from "./cd-flow-math.ts";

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

test("opening focused CD swings lid to OPEN_LID_RAD on straight tray and recedes neighbors", () => {
  const center = computeFlowPose3D(0, 1, false);
  const neighbor = computeFlowPose3D(1, 1, false);
  assert.equal(center.lidAngle, OPEN_LID_RAD);
  assert.equal(center.rotY, 0);
  assert.equal(center.rotX, 0);
  assert.ok(center.x > 0);
  assert.ok(neighbor.z < -1);
  assert.ok(neighbor.dim > 0.8);
});
