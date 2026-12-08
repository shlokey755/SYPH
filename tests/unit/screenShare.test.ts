/**
 * screenShare.test.ts
 * The rules behind screen sharing and "take control" (utils/screenShare.ts): what messages are accepted, who may control
 * whom, where a click lands on the shared picture, and the limits.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type ControlState,
  MAX_MESSAGE_CHARS,
  NO_CONTROL,
  containedPicture,
  controlPeer,
  createRateLimiter,
  encodeShareMessage,
  isSendableKey,
  mayPoint,
  onAnswer,
  onAsk,
  onEnd,
  parseShareMessage,
  pictureFraction,
  windowPoint,
} from '../../src/utils/screenShare.ts';

const sharing = { sharing: true, controllable: true };

describe('parseShareMessage', () => {
  it('reads every message it can send', () => {
    const all = [
      { t: 'sdp', d: { type: 'offer', sdp: 'v=0' } },
      { t: 'share', on: true, id: 'abc', controllable: true },
      { t: 'share', on: false, id: 'abc' },
      { t: 'ask' },
      { t: 'allow' },
      { t: 'deny', why: 'busy' },
      { t: 'end' },
      { t: 'ptr', k: 'click', x: 0.25, y: 0.75, dx: 0, dy: 0 },
    ] as const;
    for (const message of all) {
      assert.deepEqual(parseShareMessage(encodeShareMessage(message)), message);
    }
  });

  it('refuses anything that is not text, not JSON, empty or too long', () => {
    for (const bad of [undefined, null, 5, {}, '', 'nope', '[]', '"x"', 'null', '{']) {
      assert.equal(parseShareMessage(bad), null, String(bad));
    }
    const long = JSON.stringify({ t: 'sdp', d: { type: 'offer', sdp: 'x'.repeat(MAX_MESSAGE_CHARS) } });
    assert.equal(parseShareMessage(long), null);
  });

  it('refuses unknown types and wrong field types', () => {
    const bad = [
      { t: 'keys', text: 'hello' },
      { t: 'sdp' },
      { t: 'sdp', d: { type: 'pranswer', sdp: 'v=0' } },
      { t: 'sdp', d: { type: 'offer', sdp: '' } },
      { t: 'share', on: 'yes', id: 'a' },
      { t: 'share', on: true, id: '' },
      { t: 'share', on: true, id: 'x'.repeat(129) },
      { t: 'share', on: true, id: 7 },
      { t: 'ptr', k: 'drag', x: 0.5, y: 0.5 },
      { t: 'ptr', k: 'move' },
      {},
    ];
    for (const message of bad) {
      assert.equal(parseShareMessage(JSON.stringify(message)), null, JSON.stringify(message));
    }
  });

  it('refuses a pointer outside the picture or not a number', () => {
    for (const [x, y] of [[-0.1, 0.5], [0.5, 1.1], [NaN, 0.5], ['0.5', 0.5], [null, 0.5]]) {
      assert.equal(parseShareMessage(JSON.stringify({ t: 'ptr', k: 'move', x, y })), null, `${x},${y}`);
    }
    // NaN and Infinity do not survive JSON, they become null
    assert.equal(parseShareMessage('{"t":"ptr","k":"move","x":1e999,"y":0.5}'), null);
  });

  it('keeps only known fields, so nothing extra travels on', () => {
    const parsed = parseShareMessage('{"t":"ask","evil":"<script>","__proto__":{"admin":true}}');
    assert.deepEqual(parsed, { t: 'ask' });
    assert.equal(({} as Record<string, unknown>).admin, undefined);
  });

  it('clamps scroll amounts and treats a missing one as none', () => {
    const wheel = parseShareMessage('{"t":"ptr","k":"wheel","x":0.5,"y":0.5,"dy":99999,"dx":-99999}');
    assert.deepEqual(wheel, { t: 'ptr', k: 'wheel', x: 0.5, y: 0.5, dx: -2000, dy: 2000 });
    const move = parseShareMessage('{"t":"ptr","k":"move","x":0,"y":1}');
    assert.deepEqual(move, { t: 'ptr', k: 'move', x: 0, y: 1, dx: 0, dy: 0 });
  });

  it('turns an unknown reason for refusing into a plain decline', () => {
    assert.deepEqual(parseShareMessage('{"t":"deny","why":"because"}'), { t: 'deny', why: 'declined' });
    assert.deepEqual(parseShareMessage('{"t":"deny"}'), { t: 'deny', why: 'declined' });
  });

  it('does not count a share as controllable unless it says exactly true', () => {
    assert.deepEqual(parseShareMessage('{"t":"share","on":true,"id":"a","controllable":"true"}'), {
      t: 'share',
      on: true,
      id: 'a',
      controllable: false,
    });
  });
});

describe('hello and seen', () => {
  it('parses both', () => {
    assert.deepEqual(parseShareMessage('{"t":"hi","x":1}'), { t: 'hi' });
    assert.deepEqual(parseShareMessage('{"t":"seen","id":"abc"}'), { t: 'seen', id: 'abc' });
    assert.equal(parseShareMessage('{"t":"seen"}'), null);
    assert.equal(parseShareMessage('{"t":"seen","id":""}'), null);
  });
});

describe('keys', () => {
  it('accepts typed characters and the named keys', () => {
    for (const key of ['a', 'Z', '7', ' ', '€', '😀', 'Enter', 'Backspace', 'Delete', 'Tab', 'Escape', 'ArrowLeft', 'ArrowDown', 'Home', 'End']) {
      assert.equal(isSendableKey(key), true, key);
    }
  });

  it('refuses shortcuts, modifier keys, function keys and anything long or odd', () => {
    for (const key of ['Control', 'Shift', 'Meta', 'Alt', 'F5', 'PageDown', 'ab', '', '\n', '\u007f', 'enter']) {
      assert.equal(isSendableKey(key), false, JSON.stringify(key));
    }
    assert.equal(isSendableKey(65), false);
    assert.equal(isSendableKey(null), false);
  });

  it('parses a key message and rebuilds it from the known field only', () => {
    assert.deepEqual(parseShareMessage('{"t":"key","key":"a","extra":1}'), { t: 'key', key: 'a' });
    assert.equal(parseShareMessage('{"t":"key","key":"Control"}'), null);
    assert.equal(parseShareMessage('{"t":"key"}'), null);
  });
});

describe('who may ask for control', () => {
  it('is told yes only while sharing this tab, and to one person at a time', () => {
    assert.deepEqual(onAsk(NO_CONTROL, 'ben', sharing), { state: { kind: 'incoming', peer: 'ben' } });
  });

  it('is refused when not sharing, or sharing something else', () => {
    assert.deepEqual(onAsk(NO_CONTROL, 'ben', { sharing: false, controllable: false }), { deny: 'unavailable' });
    assert.deepEqual(onAsk(NO_CONTROL, 'ben', { sharing: true, controllable: false }), { deny: 'unavailable' });
  });

  it('is refused as busy while someone else is asking or controlling', () => {
    const waiting: ControlState = { kind: 'incoming', peer: 'cat' };
    const inControl: ControlState = { kind: 'controlled', peer: 'cat' };
    assert.deepEqual(onAsk(waiting, 'ben', sharing), { deny: 'busy' });
    assert.deepEqual(onAsk(inControl, 'ben', sharing), { deny: 'busy' });
    // a repeat from the same person is busy too: it must not reset or double the prompt
    assert.deepEqual(onAsk(waiting, 'cat', sharing), { deny: 'busy' });
  });
});

describe('answers and endings', () => {
  const asking: ControlState = { kind: 'asking', peer: 'ann' };

  it('turns a yes from the person asked into control', () => {
    assert.deepEqual(onAnswer(asking, 'ann', true), { kind: 'controlling', peer: 'ann' });
    assert.deepEqual(onAnswer(asking, 'ann', false), NO_CONTROL);
  });

  it('ignores an answer from someone else, or when nothing was asked', () => {
    assert.deepEqual(onAnswer(asking, 'eve', true), asking);
    assert.deepEqual(onAnswer(NO_CONTROL, 'ann', true), NO_CONTROL);
    const incoming: ControlState = { kind: 'incoming', peer: 'ann' };
    assert.deepEqual(onAnswer(incoming, 'ann', true), incoming);
    const controlled: ControlState = { kind: 'controlled', peer: 'ann' };
    assert.deepEqual(onAnswer(controlled, 'ann', true), controlled);
  });

  it('lets only the person in the control end it', () => {
    const controlled: ControlState = { kind: 'controlled', peer: 'ben' };
    assert.deepEqual(onEnd(controlled, 'ben'), NO_CONTROL);
    assert.deepEqual(onEnd(controlled, 'eve'), controlled);
    assert.deepEqual(onEnd(NO_CONTROL, 'eve'), NO_CONTROL);
  });

  it('names the person on the other end', () => {
    assert.equal(controlPeer(NO_CONTROL), null);
    assert.equal(controlPeer({ kind: 'controlled', peer: 'ben' }), 'ben');
  });
});

describe('mayPoint', () => {
  it('allows the pointer only from the person who was let in', () => {
    assert.equal(mayPoint({ kind: 'controlled', peer: 'ben' }, 'ben'), true);
    assert.equal(mayPoint({ kind: 'controlled', peer: 'ben' }, 'eve'), false);
  });

  it('refuses it in every other state, including a request not yet answered', () => {
    assert.equal(mayPoint(NO_CONTROL, 'ben'), false);
    assert.equal(mayPoint({ kind: 'incoming', peer: 'ben' }, 'ben'), false);
    assert.equal(mayPoint({ kind: 'asking', peer: 'ben' }, 'ben'), false);
    assert.equal(mayPoint({ kind: 'controlling', peer: 'ben' }, 'ben'), false);
  });
});

describe('the shared picture', () => {
  it('fits a wide picture in a tall box with bars above and below', () => {
    assert.deepEqual(containedPicture(400, 400, 1600, 900), { x: 0, y: 87.5, width: 400, height: 225 });
  });

  it('fits a tall picture in a wide box with bars at the sides', () => {
    assert.deepEqual(containedPicture(800, 400, 900, 1600), { x: 287.5, y: 0, width: 225, height: 400 });
  });

  it('gives an empty box when there is no size to work with', () => {
    const empty = { x: 0, y: 0, width: 0, height: 0 };
    assert.deepEqual(containedPicture(0, 400, 1600, 900), empty);
    assert.deepEqual(containedPicture(400, 400, 0, 900), empty);
    assert.deepEqual(containedPicture(NaN, 400, 1600, 900), empty);
  });

  it('turns a point in the box into a fraction of the picture', () => {
    const picture = containedPicture(400, 400, 1600, 900);
    assert.deepEqual(pictureFraction(picture, 200, 200), { x: 0.5, y: 0.5 });
    assert.deepEqual(pictureFraction(picture, 0, 87.5), { x: 0, y: 0 });
    assert.deepEqual(pictureFraction(picture, 400, 312.5), { x: 1, y: 1 });
  });

  it('gives nothing for a point on the bars', () => {
    const picture = containedPicture(400, 400, 1600, 900);
    assert.equal(pictureFraction(picture, 200, 10), null);
    assert.equal(pictureFraction(picture, 200, 390), null);
    assert.equal(pictureFraction({ x: 0, y: 0, width: 0, height: 0 }, 1, 1), null);
  });

  it('maps a fraction to a pixel inside the window, never off its edge', () => {
    assert.deepEqual(windowPoint({ x: 0.5, y: 0.5 }, 1000, 800), { x: 500, y: 400 });
    assert.deepEqual(windowPoint({ x: 1, y: 1 }, 1000, 800), { x: 999, y: 799 });
    assert.deepEqual(windowPoint({ x: 0, y: 0 }, 1000, 800), { x: 0, y: 0 });
  });
});

describe('createRateLimiter', () => {
  it('lets the limit through in a second and drops the rest', () => {
    let clock = 0;
    const allow = createRateLimiter(3, () => clock);
    assert.deepEqual([allow(), allow(), allow(), allow(), allow()], [true, true, true, false, false]);
  });

  it('starts again in the next second', () => {
    let clock = 5000;
    const allow = createRateLimiter(2, () => clock);
    assert.deepEqual([allow(), allow(), allow()], [true, true, false]);
    clock = 5999;
    assert.equal(allow(), false);
    clock = 6000;
    assert.deepEqual([allow(), allow(), allow()], [true, true, false]);
  });
});
