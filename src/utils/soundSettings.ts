/**
 * soundSettings.ts
 * Where the "Set SYPH's sound settings" links in the Me tab take the person: the phone's own Settings app, where the ringtone
 * and the message sound are picked from the sounds already installed on the phone. SYPH has no sounds of its own.
 *
 * Android has a settings page for each case, and an older or customised phone may lack one, so each target is a list of pages to
 * try in order (the first the phone can open wins). No React, no native code: plain Node can test it.
 *
 *   ringtone  The phone's Sound settings, where the call ringtone is chosen (SYPH rings calls with it).
 *   messages  SYPH's own "Messages" notification page (Android 8+), where the message sound is chosen; then SYPH's notification
 *             settings; then the phone's Sound settings.
 */

export type SoundTarget = 'ringtone' | 'messages';

export interface SettingsIntent {
  /** The Android settings action to open. */
  action: string;
  /** Extra values the page needs (which app, which notification channel). */
  extras?: { key: string; value: string }[];
}

const SOUND_SETTINGS = 'android.settings.SOUND_SETTINGS';
const APP_NOTIFICATION_SETTINGS = 'android.settings.APP_NOTIFICATION_SETTINGS';
const CHANNEL_NOTIFICATION_SETTINGS = 'android.settings.CHANNEL_NOTIFICATION_SETTINGS';
const EXTRA_APP_PACKAGE = 'android.provider.extra.APP_PACKAGE';
const EXTRA_CHANNEL_ID = 'android.provider.extra.CHANNEL_ID';

/** The settings pages to try, in order, for this sound. `packageName` is SYPH's Android package, `messagesChannelId` its Messages channel. */
export function soundSettingsAttempts(target: SoundTarget, packageName: string, messagesChannelId: string): SettingsIntent[] {
  if (target === 'ringtone') return [{ action: SOUND_SETTINGS }];
  return [
    {
      action: CHANNEL_NOTIFICATION_SETTINGS,
      extras: [
        { key: EXTRA_APP_PACKAGE, value: packageName },
        { key: EXTRA_CHANNEL_ID, value: messagesChannelId },
      ],
    },
    { action: APP_NOTIFICATION_SETTINGS, extras: [{ key: EXTRA_APP_PACKAGE, value: packageName }] },
    { action: SOUND_SETTINGS },
  ];
}
