/**
 * call.ts
 * Pure call rules shared by the call screen, the incoming-call overlay and the tests.
 * No React, no Firebase: keep it dependency-free so it can be unit tested with plain Node.
 * The status moves here must match the `calls` rules in firestore.rules.
 */

import type { CallStatus, CallType } from '../types';

/** How long the caller waits for an answer before marking the call missed. */
export const RING_TIMEOUT_MS = 45_000;

/**
 * A call still marked "ringing" after this long is treated as abandoned (the caller's app died or went offline)
 * and is not shown to the callee. Longer than RING_TIMEOUT_MS to tolerate small clock differences.
 */
export const STALE_RING_MS = 75_000;

/** After the connection drops, wait this long for it to come back before ending the call. */
export const RECONNECT_GRACE_MS = 15_000;

export type CallRole = 'caller' | 'callee';

const TERMINAL: readonly CallStatus[] = ['declined', 'cancelled', 'missed', 'ended'];

export const isTerminalStatus = (status: CallStatus): boolean => TERMINAL.includes(status);

/**
 * True when a call that was ringing for me ended without me answering or declining it: the caller gave up first
 * ("cancelled") or the ring ran out ("missed"). Unknown (null) is not reported: a call that is simply too old or whose
 * status could not be read must not produce a false alert.
 */
export const isUnansweredEnd = (status: CallStatus | null | undefined): boolean => status === 'missed' || status === 'cancelled';

/** Statuses `role` may move the call to from `current`. Mirrors validCallMove() in firestore.rules. */
export function allowedNextStatuses(role: CallRole, current: CallStatus): CallStatus[] {
  if (current === 'ringing') {
    return role === 'callee' ? ['accepted', 'declined'] : ['cancelled', 'missed'];
  }
  if (current === 'accepted') return ['ended'];
  return [];
}

export const canTransition = (role: CallRole, from: CallStatus, to: CallStatus): boolean =>
  allowedNextStatuses(role, from).includes(to);

/** True while an unanswered call is recent enough to ring. */
export function isRingingFresh(createdAtMs: number, nowMs: number): boolean {
  if (!createdAtMs) return true; // server timestamp not resolved yet: it is brand new
  return nowMs - createdAtMs <= STALE_RING_MS;
}

/** Why a call ended, as the person sees it. */
export type CallEndReason =
  | 'ended'
  | 'declined'
  | 'cancelled'
  | 'missed'
  | 'failed'
  | 'unsupported'
  | 'permission'
  | 'busy'
  | 'moved';

/** Short line for the call screen once it is over. `outgoing` = you placed the call. */
export function endReasonText(reason: CallEndReason, outgoing: boolean): string {
  switch (reason) {
    case 'declined':
      return outgoing ? 'Call declined' : 'You declined the call';
    case 'cancelled':
      return outgoing ? 'Call cancelled' : 'Missed call';
    case 'missed':
      return outgoing ? 'No answer' : 'Missed call';
    case 'failed':
      return 'Connection lost';
    case 'unsupported':
      return 'Calls need an installed build of SYPH';
    case 'permission':
      return 'Camera or microphone access was denied';
    case 'busy':
      return 'Already on another call';
    case 'moved':
      return 'Moving to a group call…';
    default:
      return 'Call ended';
  }
}

/** Maps the status a call finished with to the reason shown to this user. */
export function endReasonFromStatus(status: CallStatus): CallEndReason {
  switch (status) {
    case 'declined':
      return 'declined';
    case 'cancelled':
      return 'cancelled';
    case 'missed':
      return 'missed';
    default:
      return 'ended';
  }
}

/** 0 -> "00:00", 75 -> "01:15", 3725 -> "1:02:05". */
export function formatCallClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Where call audio starts. A video call is held at arm's length, so it starts on the loudspeaker; a voice call is held
 * to the ear, so it starts on the earpiece. The person can switch either way during the call.
 */
export const defaultSpeakerOn = (type: CallType): boolean => type === 'video';

/** One person's own media state, shared through calls/{id}/media/{uid}. A missing document means both are false. */
export interface MediaState {
  cameraOff: boolean;
  muted: boolean;
  /** The phone is sharing its screen as its video (so a "camera off" next to it is not meant as an empty picture). */
  sharing?: boolean;
}

export const DEFAULT_MEDIA_STATE: MediaState = { cameraOff: false, muted: false };

/**
 * Where the "muted" microphone icon goes for the other person. Over the corner of their video when it is showing,
 * otherwise on their profile panel (their camera is off, or it is a voice call). Nothing when they are not muted
 * or the call is over.
 */
export function muteIndicator(input: { remoteMuted: boolean; ended: boolean; remoteTile: CallTiles['remote'] }): 'corner' | 'panel' | 'none' {
  if (!input.remoteMuted || input.ended) return 'none';
  return input.remoteTile === 'video' ? 'corner' : 'panel';
}

/** What each video tile on the call screen shows. */
export interface CallTiles {
  /** The other person: their live video, or an opaque panel with their username (never a frozen frame). */
  remote: 'video' | 'panel';
  /** Your own preview: live video, an opaque panel with your username when your camera is off, or nothing. */
  local: 'video' | 'panel' | 'none';
}

/**
 * A camera that is switched off stops sending frames, so the last frame would stay on screen (it looks frozen).
 * The person turning it off says so (calls/{id}/media/{uid}), and both sides then replace the video with a panel.
 * Voice calls have no video, so they never show the preview.
 */
export function callTiles(input: {
  isVideo: boolean;
  ended: boolean;
  hasLocalStream: boolean;
  cameraOff: boolean;
  hasRemoteVideo: boolean;
  remoteCameraOff: boolean;
}): CallTiles {
  const remote = input.isVideo && !input.ended && input.hasRemoteVideo && !input.remoteCameraOff ? 'video' : 'panel';
  let local: CallTiles['local'] = 'none';
  if (input.isVideo && !input.ended && input.hasLocalStream) local = input.cameraOff ? 'panel' : 'video';
  return { remote, local };
}

/** A call button's size, its smallest size (Android's smallest touch target), and the spacing of the button row. */
export const CONTROL_SIZE = 56;
export const CONTROL_MIN_SIZE = 48;
export const CONTROL_GAP = 8;
export const CONTROL_SIDE_PADDING = 16;

/** How big each call button is so that `count` of them fit on one line of a screen `width` points wide. */
export function controlSize(width: number, count: number): number {
  const room = width - CONTROL_SIDE_PADDING * 2 - CONTROL_GAP * (count - 1);
  return Math.max(CONTROL_MIN_SIZE, Math.min(CONTROL_SIZE, Math.floor(room / count)));
}
