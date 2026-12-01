/**
 * stepSlider.ts
 * The maths of the sliders in Me tab > Edges & angles. Pure logic, unit tested in Node.
 * A slider runs from `min` to `max` in whole `step`s; the finger's x position on the track picks the value.
 */

/** The value under a finger at `x` points from the left of a track `width` points wide, snapped to the step and kept in range. */
export function valueFromX(x: number, width: number, min: number, max: number, step: number): number {
  if (!(width > 0) || !(step > 0) || max <= min) return min;
  const ratio = Math.min(1, Math.max(0, x / width));
  const snapped = min + Math.round(((max - min) * ratio) / step) * step;
  return Math.min(max, Math.max(min, snapped));
}

/** Where the thumb sits, 0 (left end) to 1 (right end). */
export function ratioOf(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

/** One step down or up, kept in range. */
export function stepped(value: number, direction: 1 | -1, min: number, max: number, step: number): number {
  return Math.min(max, Math.max(min, value + direction * step));
}
