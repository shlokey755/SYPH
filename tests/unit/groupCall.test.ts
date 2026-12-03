import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_PARTICIPANTS,
  PEER_EXPIRE_MS,
  PEER_FIRST_SEEN_MAX_AGE_MS,
  POINTER_FRESH_MS,
  RING_END_SLACK_MS,
  RING_WINDOW_MS,
  callHeadline,
  canJoin,
  createPresenceTracker,
  gridLayout,
  isCallLive,
  participantCountLabel,
  ringMayBeLive,
  shouldRing,
  tileMode,
  type PeerDoc,
} from '../../src/utils/groupCall.ts';

const call = (over = {}) => ({
  id: 'c1', type: 'audio' as const, startedBy: 'alice', startedByName: 'Alice', startedAt: 1_000_000, beat: 1_000_000, ...over,
});
const peer = (uid: string, over: Partial<PeerDoc> = {}): PeerDoc => ({
  uid, sid: `${uid}-s1`, username: uid, joinedAtMs: 1000, lastSeenMs: 1000, cameraOff: false, muted: false, ...over,
});

describe('group call limits', () => {
  it('video is capped lower than audio', () => {
    assert.equal(MAX_PARTICIPANTS.audio, 6);
    assert.equal(MAX_PARTICIPANTS.video, 4);
  });

  it('canJoin counts you plus the others already there', () => {
    assert.equal(canJoin('video', 3), true); // you would be the 4th
    assert.equal(canJoin('video', 4), false);
    assert.equal(canJoin('audio', 5), true);
    assert.equal(canJoin('audio', 6), false);
  });
});

describe('call in progress and ringing', () => {
  const t0 = 1_000_000;

  it('a call is live while its beat is fresh', () => {
    assert.equal(isCallLive(call(), t0 + POINTER_FRESH_MS), true);
    assert.equal(isCallLive(call(), t0 + POINTER_FRESH_MS + 1), false);
    assert.equal(isCallLive(null, t0), false);
    assert.equal(isCallLive(undefined, t0), false);
  });

  it('rings others only during the first seconds', () => {
    assert.equal(shouldRing(call(), 'bob', t0 + 1000, false), true);
    assert.equal(shouldRing(call(), 'bob', t0 + RING_WINDOW_MS, false), true);
    assert.equal(shouldRing(call(), 'bob', t0 + RING_WINDOW_MS + 1, false), false);
  });

  it('never rings the person who started it, or someone who already dealt with it', () => {
    assert.equal(shouldRing(call(), 'alice', t0 + 1000, false), false);
    assert.equal(shouldRing(call(), 'bob', t0 + 1000, true), false);
  });

  it('never rings a dead call', () => {
    assert.equal(shouldRing(call({ beat: t0 - 500_000, startedAt: t0 }), 'bob', t0 + 1000, false), false);
    assert.equal(shouldRing(undefined, 'bob', t0, false), false);
  });
});

describe('presence tracker', () => {
  it('lists people oldest join first, ties by uid', () => {
    const tracker = createPresenceTracker();
    tracker.update([peer('zed', { joinedAtMs: 5 }), peer('amy', { joinedAtMs: 5 }), peer('bob', { joinedAtMs: 2 })], 10_000);
    assert.deepEqual(tracker.present(10_000).map((p) => p.uid), ['bob', 'amy', 'zed']);
  });

  it('someone who stops refreshing drops out after PEER_EXPIRE_MS on the viewer clock', () => {
    const tracker = createPresenceTracker();
    tracker.update([peer('bob', { lastSeenMs: 100 })], 10_000);
    assert.equal(tracker.present(10_000 + PEER_EXPIRE_MS - 1).length, 1);
    assert.equal(tracker.present(10_000 + PEER_EXPIRE_MS).length, 0);
  });

  it('a refresh keeps them in the call', () => {
    const tracker = createPresenceTracker();
    tracker.update([peer('bob', { lastSeenMs: 100 })], 10_000);
    tracker.update([peer('bob', { lastSeenMs: 200 })], 10_000 + 30_000);
    assert.equal(tracker.present(10_000 + 30_000 + PEER_EXPIRE_MS - 1).length, 1);
  });

  it('an unchanged snapshot does not extend their time', () => {
    const tracker = createPresenceTracker();
    tracker.update([peer('bob', { lastSeenMs: 100 })], 10_000);
    tracker.update([peer('bob', { lastSeenMs: 100 })], 10_000 + 30_000);
    assert.equal(tracker.present(10_000 + PEER_EXPIRE_MS).length, 0);
  });

  it('a deleted document means they left', () => {
    const tracker = createPresenceTracker();
    tracker.update([peer('bob'), peer('cat')], 10_000);
    tracker.update([peer('cat')], 11_000);
    assert.deepEqual(tracker.present(11_000).map((p) => p.uid), ['cat']);
  });

  it('a leftover document from long ago does not count as present', () => {
    const tracker = createPresenceTracker();
    tracker.update([peer('ghost', { lastSeenMs: 1 })], PEER_FIRST_SEEN_MAX_AGE_MS + 10_000);
    assert.equal(tracker.present(PEER_FIRST_SEEN_MAX_AGE_MS + 10_000).length, 0);
  });

  it('a rejoin with a new session counts as fresh again', () => {
    const tracker = createPresenceTracker();
    tracker.update([peer('bob', { sid: 'a', lastSeenMs: 100 })], 10_000);
    tracker.update([peer('bob', { sid: 'b', lastSeenMs: 100 })], 10_000 + PEER_EXPIRE_MS + 5_000);
    assert.equal(tracker.present(10_000 + PEER_EXPIRE_MS + 5_000).length, 1);
    assert.equal(tracker.present(10_000 + PEER_EXPIRE_MS + 5_000)[0].sid, 'b');
  });

  it('an unresolved server time (0) counts as fresh', () => {
    const tracker = createPresenceTracker();
    tracker.update([peer('me', { lastSeenMs: 0, joinedAtMs: 0 })], 50_000);
    assert.equal(tracker.present(50_000).length, 1);
  });

  it('says when the next person would expire, or null', () => {
    const tracker = createPresenceTracker();
    assert.equal(tracker.nextExpiryIn(0), null);
    tracker.update([peer('bob', { lastSeenMs: 1 })], 10_000);
    assert.equal(tracker.nextExpiryIn(10_000 + 1_000), PEER_EXPIRE_MS - 1_000);
    tracker.reset();
    assert.equal(tracker.nextExpiryIn(10_000), null);
  });
});

describe('layout and wording', () => {
  it('grid: one fills the screen, two stack, more make two columns', () => {
    assert.deepEqual(gridLayout(1), { columns: 1, rows: 1 });
    assert.deepEqual(gridLayout(2), { columns: 1, rows: 2 });
    assert.deepEqual(gridLayout(3), { columns: 2, rows: 2 });
    assert.deepEqual(gridLayout(4), { columns: 2, rows: 2 });
    assert.deepEqual(gridLayout(5), { columns: 2, rows: 3 });
    assert.deepEqual(gridLayout(6), { columns: 2, rows: 3 });
    assert.deepEqual(gridLayout(0), { columns: 1, rows: 1 });
  });

  it('headline and count label', () => {
    assert.equal(callHeadline(call()), 'Alice started a voice call');
    assert.equal(callHeadline(call({ type: 'video' })), 'Alice started a video call');
    assert.equal(callHeadline(call({ startedByName: ' ' })), 'Someone started a voice call');
    assert.equal(participantCountLabel(0), 'Waiting for others');
    assert.equal(participantCountLabel(1), '1 person in the call');
    assert.equal(participantCountLabel(3), '3 people in the call');
  });
});

describe('Join bar', () => {
  const call = { id: 'c1', type: 'video' as const, startedBy: 'a', startedByName: 'Alice', startedAt: 1_000_000, beat: 1_000_000 };

  it('shows for a live call you are not in', async () => {
    const { showJoinBar } = await import('../../src/utils/groupCall.ts');
    assert.equal(showJoinBar({ call, now: 1_010_000, peersPresent: 2, amInCall: false }), true);
    assert.equal(showJoinBar({ call, now: 1_010_000, peersPresent: null, amInCall: false }), true);
  });

  it('hides when there is no call, it is stale, or you are already in it', async () => {
    const { showJoinBar, POINTER_FRESH_MS } = await import('../../src/utils/groupCall.ts');
    assert.equal(showJoinBar({ call: undefined, now: 1_010_000, peersPresent: 2, amInCall: false }), false);
    assert.equal(showJoinBar({ call, now: 1_000_000 + POINTER_FRESH_MS + 1, peersPresent: 2, amInCall: false }), false);
    assert.equal(showJoinBar({ call, now: 1_010_000, peersPresent: 2, amInCall: true }), false);
  });

  it('an empty presence list hides it once the call is no longer brand new', async () => {
    const { showJoinBar, JOIN_BAR_GRACE_MS } = await import('../../src/utils/groupCall.ts');
    const fresh = { ...call, beat: 1_000_000 + JOIN_BAR_GRACE_MS + 30_000 };
    assert.equal(showJoinBar({ call: fresh, now: 1_000_000 + JOIN_BAR_GRACE_MS + 31_000, peersPresent: 0, amInCall: false }), false);
    // ...but a call that was just started, whose starter has not written presence yet, still shows
    assert.equal(showJoinBar({ call, now: 1_005_000, peersPresent: 0, amInCall: false }), true);
  });
});

describe('end-of-call wording', () => {
  it('has a plain line for every reason', async () => {
    const { groupEndReasonText } = await import('../../src/utils/groupCall.ts');
    for (const reason of ['left', 'permission', 'unsupported', 'full', 'failed'] as const) {
      assert.ok(groupEndReasonText(reason).length > 5);
    }
    assert.equal(groupEndReasonText('full'), 'This call is full');
    assert.match(groupEndReasonText('unsupported'), /Expo Go/);
  });
});

describe('tile content (camera off must never leave a frozen frame)', () => {
  it('live video only when it is a video call, a video track is there and the camera is on', () => {
    assert.equal(tileMode({ isVideoCall: true, hasVideo: true, cameraOff: false }), 'video');
  });

  it('their camera off: a panel with the name', () => {
    assert.equal(tileMode({ isVideoCall: true, hasVideo: true, cameraOff: true }), 'panel');
  });

  it('no video track yet, or a voice call: a panel', () => {
    assert.equal(tileMode({ isVideoCall: true, hasVideo: false, cameraOff: false }), 'panel');
    assert.equal(tileMode({ isVideoCall: false, hasVideo: true, cameraOff: false }), 'panel');
  });
});

describe('ringMayBeLive (does ending a group call have to stop closed phones that may still ring?)', () => {
  it('is true for a call younger than the ring window, and a few seconds past it for the push to arrive', () => {
    assert.equal(ringMayBeLive(1_000_000, 1_000_000), true);
    assert.equal(ringMayBeLive(1_000_000, 1_000_000 + RING_WINDOW_MS), true);
    assert.equal(ringMayBeLive(1_000_000, 1_000_000 + RING_WINDOW_MS + RING_END_SLACK_MS), true);
  });

  it('is false once every phone has stopped ringing by itself', () => {
    assert.equal(ringMayBeLive(1_000_000, 1_000_000 + RING_WINDOW_MS + RING_END_SLACK_MS + 1), false);
    assert.equal(ringMayBeLive(1_000_000, 1_000_000 + 10 * 60_000), false);
  });
});
