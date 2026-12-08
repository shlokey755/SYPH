import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cleanReactions,
  isValidReaction,
  MAX_REACTION_LENGTH,
  MORE_REACTIONS,
  nextReaction,
  QUICK_REACTIONS,
  reactionLabel,
  sameReactions,
  summarizeReactions,
} from '../../src/utils/reactions.ts';

describe('the panel', () => {
  it('has six quick reactions and no repeats anywhere', () => {
    assert.equal(QUICK_REACTIONS.length, 6);
    const all = [...QUICK_REACTIONS, ...MORE_REACTIONS];
    assert.equal(new Set(all).size, all.length);
  });
  it('offers only reactions that can be stored', () => {
    for (const emoji of [...QUICK_REACTIONS, ...MORE_REACTIONS]) assert.ok(isValidReaction(emoji), emoji);
  });
});

describe('isValidReaction', () => {
  it('accepts a short string without spaces', () => {
    assert.equal(isValidReaction('👍'), true);
    assert.equal(isValidReaction('❤️'), true);
  });
  it('refuses empty, long, spaced and non-string values', () => {
    assert.equal(isValidReaction(''), false);
    assert.equal(isValidReaction('a'.repeat(MAX_REACTION_LENGTH + 1)), false);
    assert.equal(isValidReaction('a'.repeat(MAX_REACTION_LENGTH)), true);
    assert.equal(isValidReaction('👍 👍'), false);
    assert.equal(isValidReaction('👍\n'), false);
    assert.equal(isValidReaction(5), false);
    assert.equal(isValidReaction(null), false);
  });
});

describe('cleanReactions', () => {
  it('keeps well-formed entries only', () => {
    assert.deepEqual(cleanReactions({ a: '👍', b: 3, c: '', d: 'x y', '': '👍' }), { a: '👍' });
  });
  it('is undefined when nothing is left, or for a damaged value', () => {
    assert.equal(cleanReactions({}), undefined);
    assert.equal(cleanReactions({ a: 3 }), undefined);
    assert.equal(cleanReactions(undefined), undefined);
    assert.equal(cleanReactions(['👍']), undefined);
    assert.equal(cleanReactions('👍'), undefined);
  });
});

describe('sameReactions', () => {
  it('ignores the order of keys and treats nothing and empty alike', () => {
    assert.equal(sameReactions({ a: '👍', b: '😂' }, { b: '😂', a: '👍' }), true);
    assert.equal(sameReactions(undefined, {}), true);
  });
  it('sees a changed, added or removed entry', () => {
    assert.equal(sameReactions({ a: '👍' }, { a: '❤️' }), false);
    assert.equal(sameReactions({ a: '👍' }, { a: '👍', b: '👍' }), false);
    assert.equal(sameReactions({ a: '👍' }, undefined), false);
  });
});

describe('nextReaction', () => {
  it('adds a first reaction', () => {
    assert.equal(nextReaction(undefined, '👍'), '👍');
  });
  it('changes to a different one', () => {
    assert.equal(nextReaction('👍', '❤️'), '❤️');
  });
  it('takes it back when the same one is picked again', () => {
    assert.equal(nextReaction('👍', '👍'), null);
  });
  it('leaves things as they are for something that cannot be stored', () => {
    assert.equal(nextReaction('👍', ''), '👍');
    assert.equal(nextReaction(undefined, 'a b'), null);
  });
});

describe('summarizeReactions', () => {
  it('is empty for nothing', () => {
    assert.deepEqual(summarizeReactions(undefined, 'me'), []);
    assert.deepEqual(summarizeReactions({}, 'me'), []);
  });
  it('groups by emoji, most used first, and marks mine', () => {
    const s = summarizeReactions({ a: '❤️', b: '👍', c: '👍', me: '👍' }, 'me');
    assert.deepEqual(s.map((x) => [x.emoji, x.count, x.mine]), [['👍', 3, true], ['❤️', 1, false]]);
    assert.deepEqual(s[0].uids, ['b', 'c', 'me']);
  });
  it('puts ties in panel order, not in order of arrival', () => {
    const s = summarizeReactions({ a: '🙏', b: '👍', c: '😂' });
    assert.deepEqual(s.map((x) => x.emoji), ['👍', '😂', '🙏']);
  });
  it('places an emoji from outside the panel after the panel ones', () => {
    const s = summarizeReactions({ a: '🦄', b: '👍' });
    assert.deepEqual(s.map((x) => x.emoji), ['👍', '🦄']);
  });
  it('is not mine without a uid', () => {
    assert.equal(summarizeReactions({ a: '👍' })[0].mine, false);
  });
});

describe('reactionLabel', () => {
  it('reads out the count and whose it is', () => {
    const [chip] = summarizeReactions({ a: '👍', me: '👍' }, 'me');
    assert.equal(reactionLabel(chip), '👍 from 2 people, including you. Tap to remove yours');
    const [other] = summarizeReactions({ a: '👍' }, 'me');
    assert.equal(reactionLabel(other), '👍 from 1 person. Tap to react the same');
  });
});
