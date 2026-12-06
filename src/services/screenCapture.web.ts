/**
 * screenCapture.web.ts
 * The browser has its own screen share (services/screenShare.web.ts); the phone's capture does not exist here.
 */

import type { ScreenCapture, CaptureResult } from './screenCapture';

export type { ScreenCapture, CaptureResult };

export const isScreenCaptureAvailable = (): boolean => false;

export const captureScreen = async (): Promise<CaptureResult> => ({ ok: false, failure: 'unsupported' });
