import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canPinMessage,
  checkPin,
  cleanPins,
  clampPinIndex,
  MAX_PINS,
  nextPinIndex,
  PIN_PREVIEW_CHARS,
  pinHeading,
  pinPreview,
  pinRefusal,
  visiblePins,
} from '../../src/utils/pins.ts';

const text = (id: string, extra = {}) => ({ id, type: 'text' as const, deletedForEveryone: false, ...extra });

describe('the limit', () => {
  it('is three', () => {
    assert.equal(MAX_PINS, 3);
  });
});

describe('cleanPins', () => {
  it('keeps ids in order and drops repeats and anything that is not an id', () => {
    assert.deepEqual(cleanPins(['a', 'b', 'a', '', 7, null, 'c']), ['a', 'b', 'c']);
  });
  it('never returns more than three, even if the document holds more', () => {
    assert.deepEqual(cleanPins(['a', 'b', 'c', 'd', 'e']), ['a', 'b', 'c']);
  });
  it('treats a missing or damaged value as nothing pinned', () => {
    assert.deepEqual(cleanPins(undefined), []);
    assert.deepEqual(cleanPins('a'), []);
    assert.deepEqual(cleanPins({ 0: 'a' }), []);
  });
});

describe('what can be pinned', () => {
  it('text, links, GIFs and locations', () => {
    for (const type of ['text', 'gif', 'location'] as const) {
      assert.equal(canPinMessage({ type, deletedForEveryone: false }), true, type);
    }
  });
  it('not old photos, voice notes, videos, documents or stickers (their file is gone)', () => {
    for (const type of ['image', 'video', 'audio', 'document', 'sticker'] as const) {
      assert.equal(canPinMessage({ type, deletedForEveryone: false }), false, type);
    }
  });
  it('not a message deleted for everyone', () => {
    assert.equal(canPinMessage({ type: 'text', deletedForEveryone: true }), false);
  });
});

describe('checkPin', () => {
  it('allows a pin while there is room', () => {
    assert.deepEqual(checkPin([], text('a')), { ok: true });
    assert.deepEqual(checkPin(['x', 'y'], text('a')), { ok: true });
  });
  it('refuses a fourth pin', () => {
    assert.deepEqual(checkPin(['x', 'y', 'z'], text('a')), { ok: false, reason: 'full' });
  });
  it('says already pinned before it says full', () => {
    assert.deepEqual(checkPin(['a', 'y', 'z'], text('a')), { ok: false, reason: 'already' });
  });
  it('says unsupported first', () => {
    assert.deepEqual(checkPin([], text('a', { type: 'image' })), { ok: false, reason: 'unsupported' });
  });
  it('has wording for every refusal', () => {
    assert.match(pinRefusal('full'), /up to 3/);
    assert.match(pinRefusal('already'), /already pinned/);
    assert.match(pinRefusal('unsupported'), /cannot be pinned/);
  });
});

describe('visiblePins', () => {
  const m = (id: string, deleted = false) => ({ id, deletedForEveryone: deleted });
  const loaded = new Map([m('a'), m('b', true), m('c')].map((x) => [x.id, x] as const));
  it('keeps pin order, not load order', () => {
    assert.deepEqual(visiblePins(['c', 'a'], loaded).map((x) => x.id), ['c', 'a']);
  });
  it('skips a pin that was deleted, or is not loaded (hidden or gone)', () => {
    assert.deepEqual(visiblePins(['a', 'b', 'missing', 'c'], loaded).map((x) => x.id), ['a', 'c']);
  });
});

describe('pinPreview', () => {
  it('shows the text on one line', () => {
    assert.deepEqual(pinPreview({ type: 'text', text: '  hello\n  there ' }), { kind: 'text', label: 'hello there' });
  });
  it('cuts a long message with an ellipsis', () => {
    const p = pinPreview({ type: 'text', text: 'word '.repeat(60) });
    assert.ok(p.label.length <= PIN_PREVIEW_CHARS);
    assert.ok(p.label.endsWith('…'));
  });
  it('recognises a link', () => {
    assert.equal(pinPreview({ type: 'text', text: 'see https://example.com/a?b=1 ok' }).kind, 'link');
    assert.equal(pinPreview({ type: 'text', text: 'www.example.com' }).kind, 'link');
    assert.equal(pinPreview({ type: 'text', text: 'no link here' }).kind, 'text');
  });
  it('names a GIF and a location', () => {
    assert.deepEqual(pinPreview({ type: 'gif', text: '' }), { kind: 'gif', label: 'GIF' });
    assert.deepEqual(pinPreview({ type: 'location', text: '', location: { expiresAt: 0, pin: true } }), { kind: 'location', label: 'Location' });
    assert.deepEqual(pinPreview({ type: 'location', text: '', location: { expiresAt: 5 } }), { kind: 'location', label: 'Live location' });
  });
  it('never shows an empty line', () => {
    assert.equal(pinPreview({ type: 'text', text: '   ' }).label, 'Message');
  });
});

describe('the strip', () => {
  it('moves to the next pin and wraps to the first', () => {
    assert.equal(nextPinIndex(0, 3), 1);
    assert.equal(nextPinIndex(2, 3), 0);
    assert.equal(nextPinIndex(0, 1), 0);
    assert.equal(nextPinIndex(4, 0), 0);
  });
  it('keeps the shown pin inside the list', () => {
    assert.equal(clampPinIndex(5, 2), 1);
    assert.equal(clampPinIndex(-1, 2), 0);
    assert.equal(clampPinIndex(1, 0), 0);
  });
  it('numbers the heading only when there are several', () => {
    assert.equal(pinHeading(0, 1), 'Pinned message');
    assert.equal(pinHeading(1, 3), 'Pinned message 2 of 3');
    assert.equal(pinHeading(9, 3), 'Pinned message 3 of 3');
  });
});
