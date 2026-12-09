/**
 * Text size for a big number so it never wraps or spills out of its box: the more digits, the smaller the type.
 * A digit in the mono font is about 0.62 times the font size wide (see widthEstimate).
 */
export function numberSizePx(digitCount: number): number {
  if (digitCount <= 3) return 72;
  if (digitCount === 4) return 56;
  if (digitCount === 5) return 44;
  if (digitCount === 6) return 36;
  return 28;
}
/** Tailwind classes for that size. Written out in full so the build can see them. */
export function numberSizeClass(digitCount: number): string {
  const px = numberSizePx(digitCount);
  return px === 72 ? "text-[72px]" : px === 56 ? "text-[56px]" : px === 44 ? "text-[44px]" : px === 36 ? "text-[36px]" : "text-[28px]";
}
/** About how wide the digits will be, in pixels. */
export const widthEstimate = (digitCount: number): number => Math.round(digitCount * numberSizePx(digitCount) * 0.62);
