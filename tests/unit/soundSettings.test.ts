import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { soundSettingsAttempts } from '../../src/utils/soundSettings.ts';

const PACKAGE = 'com.syph.chat';
const CHANNEL = 'messages';

describe('soundSettingsAttempts', () => {
  it('sends the call ringtone to the phone\'s Sound settings', () => {
    assert.deepEqual(soundSettingsAttempts('ringtone', PACKAGE, CHANNEL), [{ action: 'android.settings.SOUND_SETTINGS' }]);
  });

  it("sends the message sound to SYPH's Messages notification page first", () => {
    const [first] = soundSettingsAttempts('messages', PACKAGE, CHANNEL);
    assert.equal(first.action, 'android.settings.CHANNEL_NOTIFICATION_SETTINGS');
    assert.deepEqual(first.extras, [
      { key: 'android.provider.extra.APP_PACKAGE', value: PACKAGE },
      { key: 'android.provider.extra.CHANNEL_ID', value: CHANNEL },
    ]);
  });

  it("falls back to SYPH's notification settings and then the phone's Sound settings", () => {
    const attempts = soundSettingsAttempts('messages', PACKAGE, CHANNEL);
    assert.deepEqual(
      attempts.map((attempt) => attempt.action),
      [
        'android.settings.CHANNEL_NOTIFICATION_SETTINGS',
        'android.settings.APP_NOTIFICATION_SETTINGS',
        'android.settings.SOUND_SETTINGS',
      ],
    );
    assert.deepEqual(attempts[1].extras, [{ key: 'android.provider.extra.APP_PACKAGE', value: PACKAGE }]);
    assert.equal(attempts[2].extras, undefined);
  });

  it('uses the package and channel it is given', () => {
    const [first] = soundSettingsAttempts('messages', 'host.example.app', 'chat');
    assert.deepEqual(first.extras, [
      { key: 'android.provider.extra.APP_PACKAGE', value: 'host.example.app' },
      { key: 'android.provider.extra.CHANNEL_ID', value: 'chat' },
    ]);
  });
});

describe('the Sounds & vibration card in the Me tab', () => {
  const card = readFileSync('src/components/profile/SoundsSection.tsx', 'utf8');
  const code = card.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it("says \"Set SYPH's sound settings\" under the ringtone and under the message sound, and nothing else about the phone's own sound", () => {
    assert.equal((code.match(/Set SYPH's sound settings<\/Text>/g) ?? []).length, 1); // one link component, used twice
    assert.match(code, /settingsLink\('ringtone'/);
    assert.match(code, /settingsLink\('messages'/);
    assert.doesNotMatch(code, /Your phone's own ringtone|Your phone's own notification sound/);
  });

  it('opens the Settings app through the page lists, with the messages channel and the real package', () => {
    assert.match(code, /soundSettingsAttempts\(target, Application\.applicationId \?\? FALLBACK_PACKAGE, MESSAGES_CHANNEL_ID\)/);
    assert.match(code, /Linking\.sendIntent\(attempt\.action, attempt\.extras\)/);
    assert.match(code, /void Linking\.openSettings\(\)/);
  });

  it("is real code: the link is a pressable link and the bottom button still opens the phone's Sound settings", () => {
    assert.match(code, /accessibilityRole="link"/);
    assert.match(code, /onPress=\{\(\) => void openSoundSettings\('ringtone'\)\}/);
  });
});
