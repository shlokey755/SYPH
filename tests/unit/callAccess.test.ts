import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACCESS_STEPS,
  accessStepText,
  grantedSteps,
  missingSteps,
  nextAccessStep,
  parseAsked,
  reaskRevoked,
  serializeAsked,
  usesMediaAudioPermission,
} from '../../src/utils/callAccess.ts';

const off = { android: true, native: true, alerts: false, ringtone: false, overApps: false, fullScreen: false };
const allOn = { alerts: true, ringtone: true, overApps: true, fullScreen: true };
const access = (patch: Partial<typeof off> = {}) => ({ ...off, ...patch });

describe('what is missing (missingSteps)', () => {
  it('lists all four: call alerts first, then ringtone, display over other apps, full-screen alerts', () => {
    assert.deepEqual(missingSteps(access()), ['notifications', 'ringtone', 'overApps', 'fullScreen']);
  });

  it('lists only what is off', () => {
    assert.deepEqual(missingSteps(access({ alerts: true })), ['ringtone', 'overApps', 'fullScreen']);
    assert.deepEqual(missingSteps(access({ ringtone: true })), ['notifications', 'overApps', 'fullScreen']);
    assert.deepEqual(missingSteps(access({ overApps: true })), ['notifications', 'ringtone', 'fullScreen']);
    assert.deepEqual(missingSteps(access({ fullScreen: true })), ['notifications', 'ringtone', 'overApps']);
  });

  it('is empty when all four are on', () => {
    assert.deepEqual(missingSteps(access(allOn)), []);
  });

  it('leaves out the settings pages in a build without the native helper (Expo Go, an older APK)', () => {
    assert.deepEqual(missingSteps(access({ native: false })), ['ringtone']);
  });

  it('is empty on iOS and web', () => {
    assert.deepEqual(missingSteps(access({ android: false })), []);
  });
});

describe('the next thing to ask (nextAccessStep)', () => {
  it('goes through them in order on a first start', () => {
    assert.equal(nextAccessStep(access(), []), 'notifications');
    assert.equal(nextAccessStep(access(), ['notifications']), 'ringtone');
    assert.equal(nextAccessStep(access(), ['notifications', 'ringtone']), 'overApps');
    assert.equal(nextAccessStep(access(), ['notifications', 'ringtone', 'overApps']), 'fullScreen');
  });

  it('does not ask again for one that was asked, even if it is still off', () => {
    assert.equal(nextAccessStep(access(), [...ACCESS_STEPS]), null);
    assert.equal(nextAccessStep(access({ alerts: true, ringtone: true }), ['overApps']), 'fullScreen');
  });

  it('skips one the person turned on in the meantime', () => {
    assert.equal(nextAccessStep(access({ alerts: true, overApps: true }), ['ringtone']), 'fullScreen');
  });

  it('asks only about a permission that is new to this phone', () => {
    // A phone last asked by a build from before the call-alerts step is asked about that one only, and only if it is off.
    assert.equal(nextAccessStep(access(), ['ringtone', 'overApps', 'fullScreen']), 'notifications');
    assert.equal(nextAccessStep(access({ alerts: true }), ['overApps', 'fullScreen']), 'ringtone');
  });

  it('has nothing to ask when all are on', () => {
    assert.equal(nextAccessStep(access(allOn), []), null);
  });
});

describe('what is remembered on the phone (parseAsked, serializeAsked)', () => {
  it('round-trips, in the usual order and without repeats', () => {
    assert.equal(serializeAsked(['fullScreen', 'ringtone', 'ringtone']), '["ringtone","fullScreen"]');
    assert.deepEqual(parseAsked(serializeAsked(['overApps', 'ringtone'])), ['ringtone', 'overApps']);
  });

  it('treats nothing, rubbish and unknown names as "none asked"', () => {
    assert.deepEqual(parseAsked(null), []);
    assert.deepEqual(parseAsked(undefined), []);
    assert.deepEqual(parseAsked(''), []);
    assert.deepEqual(parseAsked('not json'), []);
    assert.deepEqual(parseAsked('{"ringtone":true}'), []);
    assert.deepEqual(parseAsked('["ringtone","camera",7]'), ['ringtone']);
  });
});

describe('what is on right now (grantedSteps)', () => {
  it('lists every step that is on, in the usual order', () => {
    assert.deepEqual(grantedSteps(access(allOn)), ['notifications', 'ringtone', 'overApps', 'fullScreen']);
    assert.deepEqual(grantedSteps(access({ ringtone: true, fullScreen: true })), ['ringtone', 'fullScreen']);
    assert.deepEqual(grantedSteps(access()), []);
  });

  it('counts only what a build with the native helper can read', () => {
    assert.deepEqual(grantedSteps(access({ ...allOn, native: false })), ['ringtone']);
  });

  it('is empty on iOS and web', () => {
    assert.deepEqual(grantedSteps(access({ ...allOn, android: false })), []);
  });
});

describe('asking again after Android switched one off (reaskRevoked)', () => {
  it('forgets that the person was asked about a step that was on last time and is off now', () => {
    const asked = ['notifications', 'ringtone', 'overApps', 'fullScreen'] as const;
    const wasOn = ['ringtone', 'overApps', 'fullScreen'] as const;
    // Android 14 switched full-screen alerts off by itself.
    const now = access({ alerts: true, ringtone: true, overApps: true, fullScreen: false });
    assert.deepEqual(reaskRevoked(asked, wasOn, now), ['notifications', 'ringtone', 'overApps']);
    assert.equal(nextAccessStep(now, reaskRevoked(asked, wasOn, now)), 'fullScreen');
  });

  it('leaves a "Not now" alone: a step that was never on is not asked again', () => {
    const asked = ['notifications', 'ringtone', 'overApps', 'fullScreen'] as const;
    assert.deepEqual(reaskRevoked(asked, [], access()), [...asked]);
    assert.deepEqual(reaskRevoked(asked, ['ringtone'], access({ ringtone: true })), [...asked]);
    assert.equal(nextAccessStep(access(), reaskRevoked(asked, [], access())), null);
  });

  it('leaves alone a step that is still on, and one that cannot be read in this build', () => {
    assert.deepEqual(reaskRevoked(['overApps'], ['overApps'], access({ overApps: true })), ['overApps']);
    assert.deepEqual(reaskRevoked(['overApps'], ['overApps'], access({ native: false })), ['overApps']);
  });

  it('asks again only once: after the question the step is remembered as asked and, if still off, as not on', () => {
    const asked = ['fullScreen'] as const;
    const now = access({ alerts: true, ringtone: true, overApps: true });
    const afterRevoke = reaskRevoked(asked, ['fullScreen'], now);
    assert.deepEqual(afterRevoke, []);
    // The next start has saved "on" from the state at that start (fullScreen off), so there is nothing to revoke.
    assert.deepEqual(reaskRevoked(['fullScreen'], grantedSteps(now), now), ['fullScreen']);
  });
});

describe('which audio permission Android has', () => {
  it('uses the audio-only permission from Android 13 (API 33) and read-storage before', () => {
    assert.equal(usesMediaAudioPermission(33), true);
    assert.equal(usesMediaAudioPermission(35), true);
    assert.equal(usesMediaAudioPermission(32), false);
    assert.equal(usesMediaAudioPermission(26), false);
  });
});

describe('the wording', () => {
  it('has a title, an explanation and a button for every step', () => {
    for (const step of ACCESS_STEPS) {
      const text = accessStepText(step);
      assert.ok(text.title.length > 0 && text.message.length > 20 && text.action.length > 0);
    }
  });

  it('names each permission the way Android does, and says it can be changed later in the phone settings', () => {
    assert.match(accessStepText('notifications').title, /call alerts/i);
    assert.match(accessStepText('ringtone').title, /ringtone/i);
    assert.match(accessStepText('overApps').title, /over other apps/i);
    assert.match(accessStepText('fullScreen').title, /full-screen/i);
    for (const step of ACCESS_STEPS) assert.match(accessStepText(step).message, /phone's settings/);
  });

  it('opens a settings page for the three switches and asks directly for the ringtone', () => {
    assert.equal(accessStepText('notifications').action, 'Open settings');
    assert.equal(accessStepText('ringtone').action, 'Allow');
    assert.equal(accessStepText('overApps').action, 'Open settings');
    assert.equal(accessStepText('fullScreen').action, 'Open settings');
  });
});
