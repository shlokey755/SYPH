import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TAB_ORDER,
  TAB_SWIPE_FLICK_DISTANCE,
  TAB_SWIPE_FLICK_SPEED,
  TAB_SWIPE_START,
  TAB_SWIPE_TRIGGER,
  adjacentTab,
  shouldClaimTabSwipe,
  tabSwipeTriggers,
} from '../../src/utils/tabSwipe.ts';

describe('shouldClaimTabSwipe', () => {
  it('claims a clear sideways swipe in either direction', () => {
    assert.equal(shouldClaimTabSwipe(TAB_SWIPE_START + 1, 0), true);
    assert.equal(shouldClaimTabSwipe(-(TAB_SWIPE_START + 1), 3), true);
    assert.equal(shouldClaimTabSwipe(60, 20), true);
  });

  it('leaves taps, tiny movements and scrolling alone', () => {
    assert.equal(shouldClaimTabSwipe(0, 0), false);
    assert.equal(shouldClaimTabSwipe(TAB_SWIPE_START, 0), false);
    assert.equal(shouldClaimTabSwipe(10, 0), false);
    assert.equal(shouldClaimTabSwipe(40, 40), false, 'a diagonal drag is not a swipe');
    assert.equal(shouldClaimTabSwipe(30, 20), false, 'less than twice as sideways as vertical');
    assert.equal(shouldClaimTabSwipe(5, 200), false, 'scrolling a list');
  });
});

describe('tabSwipeTriggers', () => {
  it('switches after a long enough drag, either way', () => {
    assert.equal(tabSwipeTriggers(TAB_SWIPE_TRIGGER, 0, 0.1), true);
    assert.equal(tabSwipeTriggers(-TAB_SWIPE_TRIGGER - 40, 10, 0), true);
  });

  it('does not switch after a short, slow drag', () => {
    assert.equal(tabSwipeTriggers(TAB_SWIPE_TRIGGER - 1, 0, 0.1), false);
    assert.equal(tabSwipeTriggers(20, 0, 0), false);
  });

  it('switches after a short quick flick, but not a short slow one', () => {
    assert.equal(tabSwipeTriggers(TAB_SWIPE_FLICK_DISTANCE, 0, TAB_SWIPE_FLICK_SPEED), true);
    assert.equal(tabSwipeTriggers(-TAB_SWIPE_FLICK_DISTANCE, 0, -TAB_SWIPE_FLICK_SPEED), true);
    assert.equal(tabSwipeTriggers(TAB_SWIPE_FLICK_DISTANCE - 1, 0, 2), false);
    assert.equal(tabSwipeTriggers(TAB_SWIPE_FLICK_DISTANCE, 0, TAB_SWIPE_FLICK_SPEED - 0.1), false);
  });

  it('does not switch when the finger ended up more up or down than sideways', () => {
    assert.equal(tabSwipeTriggers(70, 90, 1), false);
    assert.equal(tabSwipeTriggers(70, 70, 1), false);
  });

  it('copes with unreadable numbers', () => {
    assert.equal(tabSwipeTriggers(NaN, 0, 0), false);
    assert.equal(tabSwipeTriggers(80, Infinity, 0), false);
    assert.equal(tabSwipeTriggers(80, 0, NaN), false);
  });
});

describe('adjacentTab', () => {
  it('lists the tabs in the order of the tab bar', () => {
    assert.deepEqual([...TAB_ORDER], ['index', 'me', 'add']);
  });

  it('brings in the tab on the right when the finger moves left, and the tab on the left when it moves right', () => {
    assert.equal(adjacentTab('index', -80), 'me');
    assert.equal(adjacentTab('me', -80), 'add');
    assert.equal(adjacentTab('add', 80), 'me');
    assert.equal(adjacentTab('me', 80), 'index');
  });

  it('does not wrap around at either end', () => {
    assert.equal(adjacentTab('index', 80), null);
    assert.equal(adjacentTab('add', -80), null);
  });

  it('gives nothing for an unknown tab or no movement', () => {
    assert.equal(adjacentTab('settings', -80), null);
    assert.equal(adjacentTab('', 80), null);
    assert.equal(adjacentTab('me', 0), null);
    assert.equal(adjacentTab('me', NaN), null);
  });
});
