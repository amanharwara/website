export type PlatformId = "windows" | "apple" | "linux";

export function detectDesktopPlatform(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
): PlatformId | null {
  const target = platform || userAgent;
  const isMobile =
    /Android|iPhone|iPad|iPod/i.test(userAgent) ||
    (/Mac/i.test(target) && maxTouchPoints > 1);
  if (isMobile) return null;
  if (/Win/i.test(target)) return "windows";
  if (/Mac/i.test(target)) return "apple";
  if (/Linux/i.test(target)) return "linux";
  return null;
}

export function orderPlatforms<T extends { id: PlatformId }>(
  items: readonly T[],
  detected: PlatformId | null,
  narrow: boolean,
): T[] {
  if (!detected) return [...items];
  const primary = items.find((item) => item.id === detected);
  if (!primary) return [...items];
  const others = items.filter((item) => item.id !== detected);
  if (narrow || others.length !== 2) return [primary, ...others];
  return [others[0], primary, others[1]];
}
