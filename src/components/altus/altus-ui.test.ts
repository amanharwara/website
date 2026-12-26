import assert from "node:assert/strict";
import { test } from "node:test";
import { detectDesktopPlatform, orderPlatforms } from "./altus-ui.ts";

test("detectDesktopPlatform identifies desktop OS and skips mobile devices", () => {
  assert.equal(detectDesktopPlatform("Mozilla/5.0", "Windows", 0), "windows");
  assert.equal(detectDesktopPlatform("Mozilla/5.0", "macOS", 0), "apple");
  assert.equal(detectDesktopPlatform("Mozilla/5.0 (X11; Linux x86_64)", "", 0), "linux");
  assert.equal(detectDesktopPlatform("Mozilla/5.0 (Linux; Android 14)", "Linux", 5), null);
  assert.equal(detectDesktopPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X)", "MacIntel", 5), null);
  assert.equal(detectDesktopPlatform("Mozilla/5.0 (FreeBSD)", "FreeBSD", 0), null);
});

test("orderPlatforms centers detected OS on desktop and puts it first on narrow viewports", () => {
  const cards = [{ id: "windows" as const }, { id: "apple" as const }, { id: "linux" as const }];
  assert.deepEqual(
    orderPlatforms(cards, "linux", false).map((c) => c.id),
    ["windows", "linux", "apple"],
  );
  assert.deepEqual(
    orderPlatforms(cards, "linux", true).map((c) => c.id),
    ["linux", "windows", "apple"],
  );
  assert.deepEqual(
    orderPlatforms(cards, null, false).map((c) => c.id),
    ["windows", "apple", "linux"],
  );
});
