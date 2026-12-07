/**
 * screenCapture.web.ts
 * The browser has its own screen share (services/screenShare.web.ts); the phone's capture does not exist here, so this says
 * "not available" and the share button is never offered. The types repeat the phone file's shape (a browser build resolves
 * './screenCapture' to this file, so it cannot import them from there).
 */

import type { ShareFailure } from '../utils/phoneShare';

export interface ScreenCapture {
  /** Never a real track here: nothing is captured in a browser through this file. */
  track: never;
  onEnded(listener: () => void): void;
  release(): void;
}

export type CaptureResult = { ok: true; capture: ScreenCapture } | { ok: false; failure: ShareFailure };

export const isScreenCaptureAvailable = (): boolean => false;

export const captureScreen = async (): Promise<CaptureResult> => ({ ok: false, failure: 'unsupported' });
