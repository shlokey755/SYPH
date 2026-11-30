/**
 * stepSlider.test.ts
 * The slider maths behind Edges & angles (utils/stepSlider.ts).
 */

import { ratioOf, stepped, valueFromX } from '../../src/utils/stepSlider';

describe('valueFromX', () => {
  it('maps the two ends of the track to min and max', () => {
    expect(valueFromX(0, 200, 0, 100, 5)).toBe(0);
    expect(valueFromX(200, 200, 0, 100, 5)).toBe(100);
  });

  it('snaps to the nearest step', () => {
    expect(valueFromX(100, 200, 0, 100, 5)).toBe(50);
    expect(valueFromX(101, 200, 0, 100, 5)).toBe(50);
    expect(valueFromX(106, 200, 0, 100, 5)).toBe(55);
  });

  it('keeps a finger outside the track in range', () => {
    expect(valueFromX(-40, 200, 0, 100, 5)).toBe(0);
    expect(valueFromX(900, 200, 0, 100, 5)).toBe(100);
  });

  it('works for sides (3 to 12, whole numbers)', () => {
    expect(valueFromX(0, 90, 3, 12, 1)).toBe(3);
    expect(valueFromX(90, 90, 3, 12, 1)).toBe(12);
    expect(valueFromX(45, 90, 3, 12, 1)).toBe(8);
  });

  it('works for tilt (0 to 355 in steps of 5)', () => {
    expect(valueFromX(0, 355, 0, 355, 5)).toBe(0);
    expect(valueFromX(355, 355, 0, 355, 5)).toBe(355);
    expect(valueFromX(180, 360, 0, 355, 5) % 5).toBe(0);
  });

  it('falls back to min for an unusable track', () => {
    expect(valueFromX(50, 0, 0, 100, 5)).toBe(0);
    expect(valueFromX(50, 200, 10, 10, 5)).toBe(10);
    expect(valueFromX(50, 200, 0, 100, 0)).toBe(0);
  });
});

describe('ratioOf', () => {
  it('is 0 at min, 1 at max and proportional between', () => {
    expect(ratioOf(0, 0, 100)).toBe(0);
    expect(ratioOf(100, 0, 100)).toBe(1);
    expect(ratioOf(25, 0, 100)).toBe(0.25);
    expect(ratioOf(7.5, 3, 12)).toBe(0.5);
  });

  it('stays within 0 to 1', () => {
    expect(ratioOf(-5, 0, 100)).toBe(0);
    expect(ratioOf(500, 0, 100)).toBe(1);
    expect(ratioOf(3, 5, 5)).toBe(0);
  });
});

describe('stepped', () => {
  it('moves one step and stops at the ends', () => {
    expect(stepped(50, 1, 0, 100, 5)).toBe(55);
    expect(stepped(50, -1, 0, 100, 5)).toBe(45);
    expect(stepped(100, 1, 0, 100, 5)).toBe(100);
    expect(stepped(0, -1, 0, 100, 5)).toBe(0);
    expect(stepped(3, -1, 3, 12, 1)).toBe(3);
    expect(stepped(12, 1, 3, 12, 1)).toBe(12);
  });
});
