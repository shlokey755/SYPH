/**
 * callAccess.ts
 * Pure rules for the permissions SYPH asks for when the app starts. No React, no native code, so plain Node can test it.
 *
 * SYPH rings with the phone's own ringtone and plays the phone's own notification sound. Four things from the person make
 * that, and showing a call over the lock screen or another app, work:
 *   - notifications: on for SYPH, with the ringing channel still at High. Android's own dialog asks for the first (after sign-in,
 *     services/pushService.ts); this step only appears when that can no longer be asked, or the channel was turned down, and
 *     opens the phone's settings page
 *   - ringtone: permission to read audio files, because the ringtone or notification sound the person chose can be a file on
 *     the phone (a normal runtime permission dialog)
 *   - overApps: "Display over other apps" (its own Android settings page)
 *   - fullScreen: "Full-screen call alerts", Android 14 and newer (its own Android settings page)
 * Android does not let an app switch the last two on by itself, so SYPH can only explain and open the page.
 *
 * Each one is asked once per phone, at the start of the app (hooks/useCallAccessPrompt.ts). After that they are changed in
 * the phone's own settings for SYPH; there is no switch in the Me tab. The one exception is a permission that was on and has been
 * switched off since (`reaskRevoked`): that is asked once more, because calls would otherwise stop ringing without a word.
 */

export type AccessStep = 'notifications' | 'ringtone' | 'overApps' | 'fullScreen';

/** The order they are asked in. Notifications come first: with them off nothing else is seen or heard. */
export const ACCESS_STEPS: readonly AccessStep[] = ['notifications', 'ringtone', 'overApps', 'fullScreen'];

export interface CallAccess {
  /** None of this exists on iOS or web. */
  android: boolean;
  /** This build has the native call helper. Expo Go and an older APK do not, so the settings pages cannot be opened. */
  native: boolean;
  /**
   * A ringing call can be seen and heard: notifications are on for SYPH and the "Incoming calls (ringing)" channel is still at High.
   * True while the person can still be asked by Android's own dialog (the first question comes after sign-in and is not ours).
   */
  alerts: boolean;
  /** SYPH may read the phone's audio files (the ringtone and notification sound). */
  ringtone: boolean;
  /** "Display over other apps" is on for SYPH. */
  overApps: boolean;
  /** Full-screen call alerts are allowed (always true before Android 14). */
  fullScreen: boolean;
}

/** Everything that is off and can be turned on from this build, in the order it is asked. */
export function missingSteps(access: CallAccess): AccessStep[] {
  if (!access.android) return [];
  const missing: AccessStep[] = [];
  if (access.native && !access.alerts) missing.push('notifications');
  if (!access.ringtone) missing.push('ringtone');
  if (access.native && !access.overApps) missing.push('overApps');
  if (access.native && !access.fullScreen) missing.push('fullScreen');
  return missing;
}

/**
 * What is on right now and can be told apart from "cannot tell": the two settings pages and the call alerts are only counted in a
 * build with the native helper, which is the only one that can read them.
 */
export function grantedSteps(access: CallAccess): AccessStep[] {
  if (!access.android) return [];
  const on: AccessStep[] = [];
  if (access.native && access.alerts) on.push('notifications');
  if (access.ringtone) on.push('ringtone');
  if (access.native && access.overApps) on.push('overApps');
  if (access.native && access.fullScreen) on.push('fullScreen');
  return on;
}

/**
 * Forgets that the person was asked about a permission that was on the last time SYPH looked and is off now. Android 14 can switch
 * full-screen alerts off by itself, and the person can switch any of them off later; calls then stop ringing without a word.
 * That is worth one more question. A permission that was never on stays as it is: a "Not now" is not asked again.
 */
export const reaskRevoked = (asked: readonly AccessStep[], wasOn: readonly AccessStep[], access: CallAccess): AccessStep[] => {
  const missing = missingSteps(access);
  return asked.filter((step) => !(wasOn.includes(step) && missing.includes(step)));
};

/**
 * The next thing to ask: the first one that is still off and that the person has not been asked about on this phone yet.
 * Null when nothing is left, so a permission the person turned down is not asked for again.
 */
export const nextAccessStep = (access: CallAccess, asked: readonly AccessStep[]): AccessStep | null =>
  missingSteps(access).find((step) => !asked.includes(step)) ?? null;

/** What is saved on the phone: the steps already asked, as a JSON list. Anything unreadable counts as "none". */
export function parseAsked(raw: string | null | undefined): AccessStep[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return ACCESS_STEPS.filter((step) => parsed.includes(step));
  } catch {
    return [];
  }
}

export const serializeAsked = (asked: readonly AccessStep[]): string => JSON.stringify(ACCESS_STEPS.filter((step) => asked.includes(step)));

/** Android 13 (API 33) replaced "read external storage" with a permission for audio files alone. */
export const usesMediaAudioPermission = (apiLevel: number): boolean => apiLevel >= 33;

export interface AccessText {
  title: string;
  message: string;
  /** The button that goes on to the permission dialog or the settings page. */
  action: string;
}

const LATER = " You can change this later in your phone's settings for SYPH.";

const STEP_TEXT: Record<AccessStep, AccessText> = {
  notifications: {
    title: 'Allow call alerts',
    message:
      'Notifications are off for SYPH, or the "Incoming calls (ringing)" type was turned down from High. A call cannot ring or open full screen until that is back on. The next page has the switch.' +
      LATER,
    action: 'Open settings',
  },
  ringtone: {
    title: "Use your phone's ringtone",
    message:
      "SYPH rings with the ringtone and plays the notification sound you chose in your phone's settings. Android asks to read your audio files so it can play them." +
      LATER,
    action: 'Allow',
  },
  overApps: {
    title: 'Display over other apps',
    message:
      'Lets a call open full screen over whatever you are doing, and shows a small call bubble while you use another app. The next page has a switch for SYPH.' +
      LATER,
    action: 'Open settings',
  },
  fullScreen: {
    title: 'Full-screen call alerts',
    message:
      'Lets a ringing call take over the lock screen. Android 14 and newer keep this off for SYPH until you allow it.' + LATER,
    action: 'Open settings',
  },
};

export const accessStepText = (step: AccessStep): AccessText => STEP_TEXT[step];
