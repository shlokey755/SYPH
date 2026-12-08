/**
 * phoneShare.ts
 * Pure rules for sharing the phone's screen in a video call (Android; see services/screenCapture.ts).
 *
 * Not to be confused with utils/screenShare.ts, which is the browser's screen share over a data channel. On a phone the
 * screen is captured with Android's own screen-capture permission and sent as the call's video, in place of the camera
 * (RTCRtpSender.replaceTrack): no new negotiation, and the other person's video picture simply switches to the screen.
 *
 * This file imports nothing, so the unit tests can load it directly.
 */

/** Why a share did not start. */
export type ShareFailure = 'denied' | 'busy' | 'unsupported' | 'failed';

/** Reads the error getDisplayMedia rejected with. The native side rejects with a DOMException-style name or a message. */
export function classifyShareError(error: unknown): ShareFailure {
  const text = (() => {
    if (!error) return '';
    if (typeof error === 'string') return error;
    const e = error as { name?: unknown; message?: unknown; code?: unknown };
    return [e.name, e.code, e.message].filter((v) => typeof v === 'string').join(' ');
  })();
  if (/NotAllowedError|PermissionDenied|denied/i.test(text)) return 'denied';
  if (/pending/i.test(text)) return 'busy';
  if (/NotSupported|not a function|undefined is not|unsupported/i.test(text)) return 'unsupported';
  return 'failed';
}

export function shareFailureText(failure: ShareFailure): string {
  switch (failure) {
    case 'denied':
      return 'Screen sharing was not allowed';
    case 'busy':
      return 'Screen sharing is already starting';
    case 'unsupported':
      return 'Screen sharing is not available in this version of the app';
    default:
      return 'Could not share the screen';
  }
}

export interface CanShareInput {
  /** This build can capture the screen (a build made after the screen-capture service was added). */
  supported: boolean;
  /** The call is connected and carries video: sharing replaces the camera picture, so a voice call has nothing to replace. */
  isVideo: boolean;
  connected: boolean;
  reconnecting: boolean;
}

/** Whether the "Share screen" button is offered. (Stopping is always offered while sharing.) */
export const canShareScreen = (input: CanShareInput): boolean =>
  input.supported && input.isVideo && input.connected && !input.reconnecting;

/** The line over the sharer's own picture, and over the picture the other person sees. */
export const sharingLabel = (sharing: boolean, name?: string): string =>
  sharing ? 'You are sharing your screen' : `${name?.trim() || 'The other person'} is sharing their screen`;

export const shareButtonLabel = (sharing: boolean): string => (sharing ? 'Stop sharing screen' : 'Share screen');

/** Picture size for a shared screen: scaled down so a phone can encode it, keeping the proportions. */
export const SHARE_SCALE = 0.5;
