/**
 * stepSlider.test.ts
 * The slider maths behind Edges & angles (utils/stepSlider.ts).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ratioOf, stepped, valueFromX } from '../../src/utils/stepSlider.ts';

describe('valueFromX', () => {
  it('maps the two ends of the track to min and max', () => {
    assert.equal(valueFromX(0, 200, 0, 100, 5), 0);
    assert.equal(valueFromX(200, 200, 0, 100, 5), 100);
  });

  it('snaps to the nearest step', () => {
    assert.equal(valueFromX(100, 200, 0, 100, 5), 50);
    assert.equal(valueFromX(101, 200, 0, 100, 5), 50);
    assert.equal(valueFromX(106, 200, 0, 100, 5), 55);
  });

  it('keeps a finger outside the track in range', () => {
    assert.equal(valueFromX(-40, 200, 0, 100, 5), 0);
    assert.equal(valueFromX(900, 200, 0, 100, 5), 100);
  });

  it('works for sides (3 to 12, whole numbers)', () => {
    assert.equal(valueFromX(0, 90, 3, 12, 1), 3);
    assert.equal(valueFromX(90, 90, 3, 12, 1), 12);
    assert.equal(valueFromX(45, 90, 3, 12, 1), 8);
  });

  it('works for tilt (0 to 355 in steps of 5)', () => {
    assert.equal(valueFromX(0, 355, 0, 355, 5), 0);
    assert.equal(valueFromX(355, 355, 0, 355, 5), 355);
    assert.equal(valueFromX(180, 360, 0, 355, 5) % 5, 0);
  });

  it('falls back to min for an unusable track', () => {
    assert.equal(valueFromX(50, 0, 0, 100, 5), 0);
    assert.equal(valueFromX(50, 200, 10, 10, 5), 10);
    assert.equal(valueFromX(50, 200, 0, 100, 0), 0);
  });
});

describe('ratioOf', () => {
  it('is 0 at min, 1 at max and proportional between', () => {
    assert.equal(ratioOf(0, 0, 100), 0);
    assert.equal(ratioOf(100, 0, 100), 1);
    assert.equal(ratioOf(25, 0, 100), 0.25);
    assert.equal(ratioOf(7.5, 3, 12), 0.5);
  });

  it('stays within 0 to 1', () => {
    assert.equal(ratioOf(-5, 0, 100), 0);
    assert.equal(ratioOf(500, 0, 100), 1);
    assert.equal(ratioOf(3, 5, 5), 0);
  });
});

describe('stepped', () => {
  it('moves one step and stops at the ends', () => {
    assert.equal(stepped(50, 1, 0, 100, 5), 55);
    assert.equal(stepped(50, -1, 0, 100, 5), 45);
    assert.equal(stepped(100, 1, 0, 100, 5), 100);
    assert.equal(stepped(0, -1, 0, 100, 5), 0);
    assert.equal(stepped(3, -1, 3, 12, 1), 3);
    assert.equal(stepped(12, 1, 3, 12, 1), 12);
  });
});
