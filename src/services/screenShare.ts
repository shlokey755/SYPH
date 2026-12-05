/**
 * screenShare.ts
 * Screen sharing is a web feature: this is what a phone gets, which does nothing. The call hooks run on phones and in browsers
 * and call these two functions unconditionally; services/screenShare.web.ts holds the real ones. The functions here are the
 * whole of what a phone ever does about screen sharing, so a phone's calls are exactly as they were.
 */

import type { ShareState } from './screenShareHub';

export interface ShareLinkOptions {
  /** This connection's id in the call (a person's id; any fixed word in a 1-to-1 call). */
  peer: string;
  /** What to call the person at the other end. */
  name: string;
  /** Exactly one side of a connection is polite; see services/rtcShareLink.ts. */
  polite: boolean;
}

/** Starts the share link on a call connection and returns the function that ends it. Nothing on a phone. */
export function attachShareLink(_connection: object, _options: ShareLinkOptions): () => void {
  return () => {};
}

/** Whether a stream that arrived on a call connection is someone's shared screen and not the call's own camera. Never on a phone. */
export function isShareStream(_id: string): boolean {
  return false;
}

// The rest is what the web call screens read. They are browser-only files, but the project's type-check reads them against this
// file, so it has the same names; none of it is ever used on a phone.

export type ScreenShareState = ShareState<MediaStream>;

const IDLE: ScreenShareState = {
  supported: false,
  canShare: false,
  sharing: false,
  controllable: false,
  localStream: null,
  remote: null,
  control: { kind: 'none' },
  controlName: '',
  notice: null,
};

export const NO_REMOTE_ATTRIBUTE = 'data-syph-noremote';

const nothing = () => {};

export const screenShare = {
  start: nothing,
  stop: nothing,
  askControl: nothing,
  answerControl: (_allow: boolean) => {},
  endControl: nothing,
  sendPointer: (_kind: 'move' | 'click' | 'wheel', _x: number, _y: number, _dx?: number, _dy?: number) => {},
  sendKey: (_key: string) => {},
  dismissNotice: (_id: number) => {},
};

export const useScreenShare = (): ScreenShareState => IDLE;

export const useRemoteCursor = (): { x: number; y: number; name: string } | null => null;
