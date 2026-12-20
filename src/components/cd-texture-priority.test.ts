import test from "node:test";
import assert from "node:assert/strict";
import { textureLoadOrder } from "./cd-texture-priority.ts";

test("focus precedes neighbors and opposite cover is last", () => {
  assert.deepEqual(textureLoadOrder(8, 2), [2, 1, 3, 0, 4, 5, 7, 6]);
});
test("priority wraps around the carousel and handles empty lists", () => {
  assert.deepEqual(textureLoadOrder(5, 0), [0, 1, 4, 2, 3]);
  assert.deepEqual(textureLoadOrder(0, 0), []);
});
