import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CALLS_CHANNEL_ID,
  CALL_PUSH_TTL_SECONDS,
  MAX_MIRROR_MUTED,
  MAX_MIRROR_TOKENS,
  MESSAGES_CHANNEL_ID,
  OLD_MESSAGE_CHANNEL_IDS,
  MISSED_CALL_PUSH_TTL_SECONDS,
  allowsCallPush,
  allowsMessagePush,
  buildCallEndedPushes,
  buildCallPushes,
  buildGroupCallPushes,
  buildMessagePushes,
  buildMissedCallPushes,
  chunk,
  groupCallEndedTokens,
  isExpoPushToken,
  missedCallText,
  mirrorFromSettings,
  mirrorKey,
  parsePushMode,
  verifiedTokens,
} from '../../src/utils/push.ts';

const T = (n: string) => `ExponentPushToken[${n}]`;

describe('push mode', () => {
  it('defaults to client and accepts relay / off', () => {
    assert.equal(parsePushMode(undefined), 'client');
    assert.equal(parsePushMode(''), 'client');
    assert.equal(parsePushMode('nonsense'), 'client');
    assert.equal(parsePushMode(' Relay '), 'relay');
    assert.equal(parsePushMode('OFF'), 'off');
    assert.equal(parsePushMode('client'), 'client');
  });
});

describe('token validation', () => {
  it('accepts Expo tokens and rejects everything else', () => {
    assert.equal(isExpoPushToken(T('abc123')), true);
    assert.equal(isExpoPushToken('ExpoPushToken[xyz]'), true);
    assert.equal(isExpoPushToken('fcm-raw-token'), false);
    assert.equal(isExpoPushToken('ExponentPushToken[]'), false);
    assert.equal(isExpoPushToken('ExponentPushToken[a b]'), false);
    assert.equal(isExpoPushToken(undefined), false);
    assert.equal(isExpoPushToken(42), false);
  });
});

describe('mirror from private settings', () => {
  it('turns an empty settings document into "on, no devices, nothing muted"', () => {
    assert.deepEqual(mirrorFromSettings({}), {
      tokens: [],
      notificationsEnabled: true,
      mutedChats: [],
      alertTokens: [],
    });
  });

  it('only an explicit false switches notifications off', () => {
    assert.equal(mirrorFromSettings({ notificationsEnabled: false }).notificationsEnabled, false);
    assert.equal(mirrorFromSettings({ notificationsEnabled: true }).notificationsEnabled, true);
  });

  it('keeps the newest devices, drops junk and duplicates', () => {
    const tokens = ['junk', T('1'), T('2'), T('2'), T('3'), T('4'), T('5'), T('6'), T('7')];
    const mirror = mirrorFromSettings({ expoPushTokens: tokens });
    assert.equal(mirror.tokens.length, MAX_MIRROR_TOKENS);
    assert.deepEqual(mirror.tokens, [T('3'), T('4'), T('5'), T('6'), T('7')]);
  });

  it('caps muted chats and ignores empty ids', () => {
    const muted = Array.from({ length: MAX_MIRROR_MUTED + 10 }, (_, i) => `chat${i}`);
    const mirror = mirrorFromSettings({ mutedChats: ['', ...muted] });
    assert.equal(mirror.mutedChats.length, MAX_MIRROR_MUTED);
    assert.equal(mirror.mutedChats.at(-1), `chat${MAX_MIRROR_MUTED + 9}`);
    assert.equal(mirror.mutedChats.includes(''), false);
  });

  it('mirrorKey ignores ordering but notices real changes', () => {
    const a = mirrorFromSettings({ expoPushTokens: [T('1'), T('2')], mutedChats: ['x', 'y'] });
    const b = mirrorFromSettings({ expoPushTokens: [T('2'), T('1')], mutedChats: ['y', 'x'] });
    assert.equal(mirrorKey(a), mirrorKey(b));
    assert.notEqual(mirrorKey(a), mirrorKey(mirrorFromSettings({ expoPushTokens: [T('1')], mutedChats: ['x', 'y'] })));
    assert.notEqual(mirrorKey(a), mirrorKey({ ...a, notificationsEnabled: false }));
  });
});

describe('who gets notified', () => {
  const on = { notificationsEnabled: true, mutedChats: ['muted'] };

  it('messages respect the switch and the per-chat mute', () => {
    assert.equal(allowsMessagePush(on, 'open'), true);
    assert.equal(allowsMessagePush(on, 'muted'), false);
    assert.equal(allowsMessagePush({ ...on, notificationsEnabled: false }, 'open'), false);
  });

  it('calls ignore the chat mute but respect the switch', () => {
    assert.equal(allowsCallPush(on), true);
    assert.equal(allowsCallPush({ notificationsEnabled: false }), false);
  });

  it('only tokens the registry assigns to this user are used', () => {
    const owners = new Map<string, string | undefined>([
      [T('mine'), 'alice'],
      [T('moved'), 'bob'], // the phone now belongs to someone else
      [T('gone'), undefined], // no registry entry
    ]);
    assert.deepEqual(verifiedTokens('alice', [T('mine'), T('moved'), T('gone'), T('unknown'), 'junk', T('mine')], owners), [T('mine')]);
  });
});

describe('notification content', () => {
  it('direct message: sender is the title, preview is the body', () => {
    const [m] = buildMessagePushes({
      conversationId: 'a_b', isGroup: false, senderName: 'Alice', preview: 'hello there', tokens: [T('1')],
    });
    assert.equal(m.title, 'Alice');
    assert.equal(m.body, 'hello there');
    assert.equal(m.channelId, MESSAGES_CHANNEL_ID);
    assert.equal(m.priority, 'high');
    assert.deepEqual(m.data, { type: 'message', conversationId: 'a_b' });
    assert.equal(m.ttl, undefined);
  });

  it('group message: group name is the title, body names the sender', () => {
    const [m] = buildMessagePushes({
      conversationId: 'g1', isGroup: true, groupName: 'Hostel', senderName: 'Alice', preview: 'Photo', tokens: [T('1')],
    });
    assert.equal(m.title, 'Hostel');
    assert.equal(m.body, 'Alice: Photo');
  });

  it('falls back to sensible text when names or previews are blank', () => {
    const [m] = buildMessagePushes({ conversationId: 'g1', isGroup: true, senderName: ' ', preview: '', tokens: [T('1')] });
    assert.equal(m.title, 'Group');
    assert.equal(m.body, 'New message: New message');
  });

  it('one message per device', () => {
    const list = buildMessagePushes({ conversationId: 'c', isGroup: false, senderName: 'A', preview: 'x', tokens: [T('1'), T('2')] });
    assert.deepEqual(list.map((m) => m.to), [T('1'), T('2')]);
  });

  it('call push rings on the calls channel and expires quickly', () => {
    const [m] = buildCallPushes({ callId: 'call9', conversationId: 'a_b', callerName: 'Alice', type: 'video', tokens: [T('1')] });
    assert.equal(m.title, 'Alice');
    assert.equal(m.body, 'Incoming video call');
    assert.equal(m.channelId, CALLS_CHANNEL_ID);
    assert.equal(m.ttl, CALL_PUSH_TTL_SECONDS);
    assert.deepEqual(m.data, { type: 'call', conversationId: 'a_b', callId: 'call9' });
    assert.equal(buildCallPushes({ callId: 'c', conversationId: 'x', callerName: '', type: 'audio', tokens: [T('1')] })[0].body, 'Incoming voice call');
  });

  it('missed-call push uses the messages channel, not the ringtone one, and keeps for a day', () => {
    const [m] = buildMissedCallPushes({ callId: 'call9', conversationId: 'a_b', callerName: 'Alice', type: 'video', tokens: [T('1')] });
    assert.equal(m.title, 'Alice');
    assert.equal(m.body, 'Missed video call');
    assert.equal(m.channelId, MESSAGES_CHANNEL_ID);
    assert.equal(m.ttl, MISSED_CALL_PUSH_TTL_SECONDS);
    assert.ok(MISSED_CALL_PUSH_TTL_SECONDS >= 3600);
    // tapping it opens the chat (the app reads conversationId); the type tells it apart from a ring
    assert.deepEqual(m.data, { type: 'missed-call', conversationId: 'a_b', callId: 'call9' });
    assert.equal(buildMissedCallPushes({ callId: 'c', conversationId: 'x', callerName: ' ', type: 'audio', tokens: [T('1')] })[0].title, 'Someone');
    assert.equal(buildMissedCallPushes({ callId: 'c', conversationId: 'x', callerName: 'A', type: 'audio', tokens: [T('1'), T('2')] }).length, 2);
    assert.equal(missedCallText('audio'), 'Missed voice call');
  });
});

describe('batching', () => {
  it('splits into groups of at most 100', () => {
    const groups = chunk(Array.from({ length: 250 }, (_, i) => i));
    assert.deepEqual(groups.map((g) => g.length), [100, 100, 50]);
    assert.deepEqual(chunk([]), []);
  });
});

describe('group call push', () => {
  it('names the group, says who started it, rings on the calls channel for 45 s', async () => {
    const { buildGroupCallPushes, GROUP_CALL_PUSH_TTL_SECONDS } = await import('../../src/utils/push.ts');
    const [m, n] = buildGroupCallPushes({
      callId: 'call7', conversationId: 'g1', groupName: 'Hostel', callerName: 'Alice', type: 'video', tokens: [T('1'), T('2')],
    });
    assert.equal(m.title, 'Hostel');
    assert.equal(m.body, 'Alice started a video call');
    assert.equal(m.channelId, CALLS_CHANNEL_ID);
    assert.equal(m.ttl, GROUP_CALL_PUSH_TTL_SECONDS);
    assert.equal(m.ttl, 45);
    // `group` tells a phone that rings natively (SYPH closed) that the call's key is the group one.
    assert.deepEqual(m.data, { type: 'call', conversationId: 'g1', callId: 'call7', group: '1' });
    assert.equal(n.to, T('2'));
  });

  it('falls back to sensible text and says "voice" for audio', async () => {
    const { buildGroupCallPushes } = await import('../../src/utils/push.ts');
    const [m] = buildGroupCallPushes({ callId: 'c', conversationId: 'g', callerName: ' ', type: 'audio', tokens: [T('1')] });
    assert.equal(m.title, 'Group');
    assert.equal(m.body, 'Someone started a voice call');
  });
});

describe('alerts while SYPH is closed', () => {
  it('has no sounds of its own: messages use the "messages" channel and calls the "calls" one, for every device', () => {
    const [message] = buildMessagePushes({ conversationId: 'c1', isGroup: false, senderName: 'Alice', preview: 'hi', tokens: [T('1')] });
    assert.equal(message.channelId, MESSAGES_CHANNEL_ID);
    assert.equal(message.sound, 'default');
    const [call] = buildCallPushes({ callId: 'k1', conversationId: 'c1', callerName: 'Alice', type: 'audio', tokens: [T('1')] });
    assert.equal(call.channelId, CALLS_CHANNEL_ID);
    assert.deepEqual(call.data, { type: 'call', conversationId: 'c1', callId: 'k1' });
  });

  it('knows the channels of the earlier builds that had SYPH\'s own message tones, so they can be removed', () => {
    assert.equal(OLD_MESSAGE_CHANNEL_IDS.length, 8);
    assert.ok(OLD_MESSAGE_CHANNEL_IDS.includes('messages_pop_buzz'));
    assert.ok(OLD_MESSAGE_CHANNEL_IDS.includes('messages_off_quiet'));
    assert.equal(new Set(OLD_MESSAGE_CHANNEL_IDS).size, OLD_MESSAGE_CHANNEL_IDS.length);
    assert.equal(OLD_MESSAGE_CHANNEL_IDS.includes(MESSAGES_CHANNEL_ID), false);
  });

  it('keeps alert devices only when they are also registered devices', () => {
    const mirror = mirrorFromSettings({
      expoPushTokens: [T('1'), T('2')],
      closedAlertTokens: [T('2'), T('gone'), T('2')],
    });
    assert.deepEqual(mirror.alertTokens, [T('2')]);
  });

  it('mirrorKey notices a changed alert device', () => {
    const base = mirrorFromSettings({ expoPushTokens: [T('1')], closedAlertTokens: [T('1')] });
    assert.notEqual(mirrorKey(base), mirrorKey(mirrorFromSettings({ expoPushTokens: [T('1')] })));
  });

  it('the call-ended push is silent and carries only the call id', () => {
    const [push] = buildCallEndedPushes({ callId: 'k1', tokens: [T('1')] });
    assert.equal(push.title, undefined);
    assert.equal(push.body, undefined);
    assert.equal(push.sound, undefined);
    assert.equal(push.priority, 'high');
    assert.equal(push.ttl, CALL_PUSH_TTL_SECONDS);
    assert.deepEqual(push.data, { type: 'call-ended', callId: 'k1' });
  });

  it('a missed call uses the messages channel', () => {
    const [push] = buildMissedCallPushes({ callId: 'k1', conversationId: 'c1', callerName: 'A', type: 'audio', tokens: [T('new')] });
    assert.equal(push.channelId, MESSAGES_CHANNEL_ID);
  });
});

describe('group call ended', () => {
  const target = (uid: string, over: Record<string, unknown> = {}) => ({
    uid,
    tokens: [T(`${uid}-phone`)],
    notificationsEnabled: true,
    mutedChats: [] as string[],
    alertTokens: [T(`${uid}-phone`)],
    ...over,
  });

  it('goes to the devices that ring natively, of everyone who was rung', () => {
    const tokens = groupCallEndedTokens([target('b'), target('c', { alertTokens: [T('c1'), T('c2')] })], 'g1');
    assert.deepEqual(tokens, [T('b-phone'), T('c1'), T('c2')]);
  });

  it('skips a device that cannot ring natively (an older build gets no alert token)', () => {
    assert.deepEqual(groupCallEndedTokens([target('b', { alertTokens: [] })], 'g1'), []);
  });

  it('skips people the ring skipped: account switch off, or this group muted', () => {
    const off = target('b', { notificationsEnabled: false });
    const muted = target('c', { mutedChats: ['g1'] });
    const other = target('d', { mutedChats: ['another-group'] });
    assert.deepEqual(groupCallEndedTokens([off, muted, other], 'g1'), [T('d-phone')]);
  });

  it('ignores people with no push record and drops repeated tokens', () => {
    assert.deepEqual(groupCallEndedTokens([null, undefined, target('b'), target('b')], 'g1'), [T('b-phone')]);
    assert.deepEqual(groupCallEndedTokens([], 'g1'), []);
  });

  it('builds the same silent push a 1-to-1 call uses, so the phone stops either kind', () => {
    const pushes = buildCallEndedPushes({ callId: 'k9', tokens: groupCallEndedTokens([target('b')], 'g1') });
    assert.equal(pushes.length, 1);
    assert.deepEqual(pushes[0].data, { type: 'call-ended', callId: 'k9' });
    assert.equal(pushes[0].title, undefined);
  });
});
