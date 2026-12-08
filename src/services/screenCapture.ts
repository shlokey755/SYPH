/**
 * screenCapture.ts
 * Captures the phone's screen for a video call (Android only; modules/syph-call-service + react-native-webrtc).
 *
 * Android needs three things before it hands over the screen: the person's OK in the system's "start recording or casting"
 * box, a foreground service of type mediaProjection already running, and (Android 14+) the manifest permission for that type.
 * react-native-webrtc has the service and runs the box; it only starts the service when `enableMediaProjectionService` is
 * set, which has to be done natively before the first capture. SYPH's own native module does that (enableScreenCapture),
 * so a build made before it was added has no such function and reports "not available" instead of failing half way.
 *
 * Sending the screen is the callers' business (hooks/useCallSession.ts, hooks/useGroupCallSession.ts): they put the track
 * on the call's video senders with replaceTrack. The browser has its own screen share (services/screenShare.web.ts), so
 * screenCapture.web.ts says "not available" and nothing here is loaded there. iOS needs a broadcast extension and is not
 * supported. Not yet verified on a device.
 */

import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { MediaStreamTrack } from 'react-native-webrtc';
import { classifyShareError, SHARE_SCALE, ShareFailure } from '../utils/phoneShare';
import { getWebRTC } from './webrtc';

interface CaptureModule {
  /** Missing in a build from before screen sharing. Turns on react-native-webrtc's media projection service. */
  enableScreenCapture?: () => boolean;
}

let cached: CaptureModule | null | undefined;

function getModule(): CaptureModule | null {
  if (cached !== undefined) return cached;
  cached = Platform.OS === 'android' ? requireOptionalNativeModule<CaptureModule>('SyphCallService') : null;
  return cached;
}

/** True when this build can share the screen. Cheap, so screens can ask on every render. */
export const isScreenCaptureAvailable = (): boolean =>
  Platform.OS === 'android' && typeof getModule()?.enableScreenCapture === 'function' && getWebRTC() !== null;

/** A running capture. */
export interface ScreenCapture {
  /** The video track to send in place of the camera. */
  track: MediaStreamTrack;
  /** Calls `listener` once if the capture ends by itself (the person pressed "Stop" on the system's sharing notification). */
  onEnded(listener: () => void): void;
  /** Ends the capture, and the system's sharing notification with it. Safe to call twice. */
  release(): void;
}

export type CaptureResult = { ok: true; capture: ScreenCapture } | { ok: false; failure: ShareFailure };

/** Asks for the screen. Shows Android's permission box; resolves with the track, or why there is none. */
export async function captureScreen(): Promise<CaptureResult> {
  const WebRTC = getWebRTC();
  const module = getModule();
  if (!WebRTC || !module?.enableScreenCapture) return { ok: false, failure: 'unsupported' };

  try {
    if (!module.enableScreenCapture()) return { ok: false, failure: 'unsupported' };
    // Half size: a whole phone screen at full resolution is more than a call's connection (or the phone's encoder) can carry.
    const stream = await WebRTC.mediaDevices.getDisplayMedia({ android: { resolutionScale: SHARE_SCALE } });
    const track = stream.getVideoTracks()[0];
    if (!track) {
      stream.release();
      return { ok: false, failure: 'failed' };
    }

    let released = false;
    const endedListeners: (() => void)[] = [];
    track.onended = () => {
      if (released) return;
      endedListeners.splice(0).forEach((listener) => listener());
    };
    return {
      ok: true,
      capture: {
        track,
        onEnded: (listener) => {
          endedListeners.push(listener);
        },
        release: () => {
          if (released) return;
          released = true;
          track.onended = null;
          try {
            track.stop();
            stream.release(); // releases the native capturer and stops the media projection service
          } catch {
            // already gone
          }
        },
      },
    };
  } catch (error) {
    console.warn('Screen capture:', error instanceof Error ? error.message : error);
    return { ok: false, failure: classifyShareError(error) };
  }
}
