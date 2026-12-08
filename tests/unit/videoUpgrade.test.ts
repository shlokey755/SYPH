import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  allowedUpgradeStatuses,
  callTypeAfterUpgrade,
  canRequestVideo,
  canUpgradeMove,
  FRESH_PROGRESS,
  isFinishedUpgrade,
  isFreshUpgrade,
  nextUpgradeStep,
  OFFER_WAIT_MS,
  UPGRADE_TIMEOUT_MS,
  upgradeButtonLabel,
  upgradeNotice,
  upgradePrompt,
  upgradeRole,
  type UpgradeRequest,
  type UpgradeRole,
  type UpgradeStatus,
} from '../../src/utils/videoUpgrade.ts';

const sdp = (type: 'offer' | 'answer') => ({ type, sdp: 'v=0' });
const doc = (status: UpgradeStatus, extra: Partial<UpgradeRequest> = {}): UpgradeRequest => ({
  from: 'alice',
  status,
  createdAtMs: 0,
  ...extra,
});
const NOW = 1_000_000;

describe('who may move the request where', () => {
  it('lets whoever asks start, when there is none or the last one ended without video', () => {
    for (const from of [null, 'declined', 'cancelled', 'failed'] as const) {
      for (const role of ['requester', 'responder'] as UpgradeRole[]) {
        assert.deepEqual(allowedUpgradeStatuses(role, from), ['requested'], `${role} from ${from}`);
      }
    }
  });
  it('lets only the other person agree or refuse', () => {
    assert.deepEqual(allowedUpgradeStatuses('responder', 'requested'), ['accepted', 'declined']);
    assert.deepEqual(allowedUpgradeStatuses('requester', 'requested'), ['cancelled']);
  });
  it('lets only the person who asked send the offer, and only the other answer it', () => {
    assert.ok(canUpgradeMove('requester', 'accepted', 'offered'));
    assert.ok(!canUpgradeMove('responder', 'accepted', 'offered'));
    assert.ok(canUpgradeMove('responder', 'offered', 'answered'));
    assert.ok(!canUpgradeMove('requester', 'offered', 'answered'));
  });
  it('lets either side give up a switch that is going nowhere', () => {
    assert.ok(canUpgradeMove('requester', 'accepted', 'cancelled'));
    assert.ok(canUpgradeMove('requester', 'offered', 'cancelled'));
    assert.ok(canUpgradeMove('responder', 'accepted', 'failed'));
    assert.ok(canUpgradeMove('responder', 'offered', 'failed'));
  });
  it('closes a switch that gave video', () => {
    for (const role of ['requester', 'responder'] as UpgradeRole[]) assert.deepEqual(allowedUpgradeStatuses(role, 'answered'), []);
  });
  it('knows which attempts are over', () => {
    for (const status of ['answered', 'declined', 'cancelled', 'failed'] as const) assert.ok(isFinishedUpgrade(status), status);
    for (const status of ['requested', 'accepted', 'offered'] as const) assert.ok(!isFinishedUpgrade(status), status);
  });
  it('names the role from who asked', () => {
    assert.equal(upgradeRole({ from: 'alice' }, 'alice'), 'requester');
    assert.equal(upgradeRole({ from: 'alice' }, 'bob'), 'responder');
  });
});

describe('the security rules say the same', () => {
  const rules = readFileSync('firestore.rules', 'utf8');
  const fn = rules.slice(rules.indexOf('function validUpgradeMove'), rules.indexOf('match /videoUpgrade/'));
  const other = fn.indexOf('request.auth.uid != before.from');
  const asker = fn.indexOf('request.auth.uid == before.from');
  assert.ok(other > 0 && asker > other, 'both roles are in the rule');

  /** Every "before -> after" the rule allows inside one role's section. */
  const moves = (section: string): string[] => {
    const found: string[] = [];
    for (const m of section.matchAll(/before\.status == '(\w+)' && after\.status (==|in) (\[[^\]]*\]|'\w+')/g)) {
      const targets = m[3].match(/\w+/g)!;
      for (const to of targets) found.push(`${m[1]}>${to}`);
    }
    return found.sort();
  };
  const fromUtil = (role: UpgradeRole): string[] =>
    (['requested', 'accepted', 'offered'] as const)
      .flatMap((from) => allowedUpgradeStatuses(role, from).map((to) => `${from}>${to}`))
      .sort();

  it('lets the other member make exactly the moves the app allows them', () => {
    assert.deepEqual(moves(fn.slice(other, asker)), fromUtil('responder'));
  });
  it('lets the person who asked make exactly the moves the app allows them', () => {
    assert.deepEqual(moves(fn.slice(asker)), fromUtil('requester'));
  });
  it('lets a finished attempt that gave no video be replaced', () => {
    assert.match(fn, /before\.status in \['declined', 'cancelled', 'failed'\] && after\.status == 'requested'/);
  });
});

describe('the steps of a switch', () => {
  const asker = (extra = {}) => ({ ...FRESH_PROGRESS, seen: true, ...extra });
  const other = (extra = {}) => ({ ...FRESH_PROGRESS, ...extra });

  it('shows the other person a prompt, once', () => {
    assert.deepEqual(nextUpgradeStep(doc('requested'), 'bob', other(), NOW), { kind: 'ask' });
    assert.deepEqual(nextUpgradeStep(doc('requested'), 'bob', other({ seen: true }), NOW), { kind: 'none' });
  });
  it('shows the person who asked nothing while they wait', () => {
    assert.deepEqual(nextUpgradeStep(doc('requested'), 'alice', asker(), NOW), { kind: 'none' });
  });
  it('does not prompt for a request left over from long ago', () => {
    const old = doc('requested', { createdAtMs: NOW - UPGRADE_TIMEOUT_MS - 1 });
    assert.deepEqual(nextUpgradeStep(old, 'bob', other(), NOW), { kind: 'none' });
    const recent = doc('requested', { createdAtMs: NOW - 1000 });
    assert.deepEqual(nextUpgradeStep(recent, 'bob', other(), NOW), { kind: 'ask' });
  });
  it('treats an unresolved server time as brand new', () => {
    assert.ok(isFreshUpgrade(0, NOW));
    assert.ok(isFreshUpgrade(NOW - UPGRADE_TIMEOUT_MS, NOW));
    assert.ok(!isFreshUpgrade(NOW - UPGRADE_TIMEOUT_MS - 1, NOW));
  });
  it('has the person who asked send the offer once the other agrees', () => {
    assert.deepEqual(nextUpgradeStep(doc('accepted'), 'alice', asker(), NOW), { kind: 'send-offer' });
    assert.deepEqual(nextUpgradeStep(doc('accepted'), 'alice', asker({ offerSent: true }), NOW), { kind: 'none' });
    assert.deepEqual(nextUpgradeStep(doc('accepted'), 'alice', FRESH_PROGRESS, NOW), { kind: 'none' }, 'not a request of mine');
    assert.deepEqual(nextUpgradeStep(doc('accepted'), 'bob', other({ accepted: true, seen: true }), NOW), { kind: 'none' });
  });
  it('has the person who agreed answer the offer, once', () => {
    const offered = doc('offered', { offer: sdp('offer') });
    assert.deepEqual(nextUpgradeStep(offered, 'bob', other({ seen: true, accepted: true }), NOW), { kind: 'answer-offer', sdp: 'v=0' });
    assert.deepEqual(nextUpgradeStep(offered, 'bob', other({ seen: true, accepted: true, handledOffer: true }), NOW), { kind: 'none' });
    assert.deepEqual(nextUpgradeStep(offered, 'bob', other({ seen: true }), NOW), { kind: 'none' }, 'never agreed');
    assert.deepEqual(nextUpgradeStep(doc('offered'), 'bob', other({ seen: true, accepted: true }), NOW), { kind: 'none' }, 'no offer yet');
  });
  it('has the person who asked apply the answer, once', () => {
    const answered = doc('answered', { answer: sdp('answer') });
    assert.deepEqual(nextUpgradeStep(answered, 'alice', asker({ offerSent: true }), NOW), { kind: 'apply-answer', sdp: 'v=0' });
    assert.deepEqual(nextUpgradeStep(answered, 'alice', asker({ offerSent: true, handledAnswer: true }), NOW), { kind: 'none' });
    assert.deepEqual(nextUpgradeStep(answered, 'alice', asker(), NOW), { kind: 'none' }, 'never sent an offer');
    assert.deepEqual(nextUpgradeStep(doc('answered'), 'alice', asker({ offerSent: true }), NOW), { kind: 'none' }, 'no answer in it');
  });
  it('reports how an attempt ended only to someone who took part', () => {
    for (const outcome of ['declined', 'cancelled', 'failed'] as const) {
      assert.deepEqual(nextUpgradeStep(doc(outcome), 'alice', asker(), NOW), { kind: 'ended', outcome });
      assert.deepEqual(nextUpgradeStep(doc(outcome), 'alice', FRESH_PROGRESS, NOW), { kind: 'none' });
    }
  });
  it('is quiet with no request', () => {
    assert.deepEqual(nextUpgradeStep(null, 'alice', FRESH_PROGRESS, NOW), { kind: 'none' });
  });
});

describe('the Switch to video button', () => {
  const base = { connected: true, reconnecting: false, isVideo: false, busy: false, supported: true };
  it('is offered on a connected voice call', () => assert.equal(canRequestVideo(base), true));
  it('is not offered when it cannot work', () => {
    assert.equal(canRequestVideo({ ...base, connected: false }), false);
    assert.equal(canRequestVideo({ ...base, reconnecting: true }), false);
    assert.equal(canRequestVideo({ ...base, isVideo: true }), false);
    assert.equal(canRequestVideo({ ...base, busy: true }), false);
    assert.equal(canRequestVideo({ ...base, supported: false }), false);
  });
  it('labels itself for the screen reader', () => {
    assert.equal(upgradeButtonLabel(false), 'Switch to video');
    assert.match(upgradeButtonLabel(true), /Asking/);
  });
});

describe('wording and timing', () => {
  it('never goes back to voice by itself', () => {
    assert.equal(callTypeAfterUpgrade('audio', true), 'video');
    assert.equal(callTypeAfterUpgrade('audio', false), 'audio');
    assert.equal(callTypeAfterUpgrade('video', false), 'video');
  });
  it('names the other person, or says "The other person"', () => {
    assert.equal(upgradeNotice('declined', 'Asha'), 'Asha stayed on audio');
    assert.equal(upgradeNotice('declined', ' '), 'The other person stayed on audio');
    assert.equal(upgradeNotice('cancelled', 'Asha'), 'Asha cancelled the switch to video');
    assert.equal(upgradeNotice('timeout', 'Asha'), 'Asha did not answer the video request');
    assert.match(upgradeNotice('camera-denied', 'Asha'), /Allow the camera/);
    assert.equal(upgradeNotice('failed', 'Asha'), 'Could not switch to video');
    assert.equal(upgradeNotice('switched', 'Asha'), 'Switched to video');
    assert.match(upgradeNotice('unsupported-peer', 'Asha'), /Asha cannot switch/);
    assert.equal(upgradePrompt('Asha'), 'Asha wants to switch to video');
  });
  it('waits longer for an answer than for an offer that has already been agreed', () => {
    assert.ok(OFFER_WAIT_MS < UPGRADE_TIMEOUT_MS);
  });
});
