import assert from "node:assert/strict";
import { test } from "node:test";
import { computeFlowCard } from "./cd-flow-math.ts";

test("focused closed CD is straight-on, bright, and unobstructed", () => {
  const pose = computeFlowCard(0, 0, 1280);
  assert.equal(pose.dim, 0);
  assert.equal(pose.opacity, 1);
  assert.equal(pose.lidAngle, 0);
  assert.equal(pose.zIndex, 100);
  assert.match(pose.transform, /rotateY\(0\.00deg\) rotateX\(0\.00deg\)/);
});

test("side CDs mirror symmetrically and dim with distance", () => {
  const left = computeFlowCard(-1, 0, 1280);
  const right = computeFlowCard(1, 0, 1280);
  assert.equal(left.dim, right.dim);
  assert.equal(left.zIndex, right.zIndex);
  assert.ok(left.transform.includes("rotateY(42.00deg)"));
  assert.ok(right.transform.includes("rotateY(-42.00deg)"));

  const far = computeFlowCard(4, 0, 1280);
  assert.equal(far.opacity, 0);
  assert.equal(far.interactive, false);
});

test("opening focused CD swings lid to -142deg on straight tray and fades neighbors", () => {
  const center = computeFlowCard(0, 1, 1280);
  const neighbor = computeFlowCard(1, 1, 1280);
  assert.equal(center.lidAngle, -142);
  assert.match(center.transform, /rotateY\(0\.00deg\) rotateX\(0\.00deg\)/);
  assert.ok(neighbor.opacity < 0.2);
  assert.ok(neighbor.dim > 0.7);
});
