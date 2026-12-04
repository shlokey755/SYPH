/**
 * screenShare.web.ts
 * Screen sharing and "take control" in a browser: the one hub for the app (rules in services/screenShareHub.ts), joined to the
 * browser's screen picker and to the page it may act on, plus the hooks the call screens use. A phone loads services/screenShare.ts
 * instead, which does nothing.
 *
 * What control can do here, and cannot: while the sharer has said yes, the controller's pointer is drawn on the sharer's SYPH page
 * and their clicks and scrolling are carried out on it, as if the sharer had made them. It is offered only when the sharer picked
 * this very tab in the browser's picker (the browser's capture-handle check says so), because only then does the picture the
 * controller points at match the page being acted on. A web page cannot move the mouse or press keys in other windows or apps,
 * and this sends no keystrokes at all.
 */

import { useSyncExternalStore } from 'react';
import * as rules from '../utils/screenShare';
import { createRtcShareLink } from './rtcShareLink';
import { type Capture, type PointerInput, type ShareState, createShareHub } from './screenShareHub';

export interface ShareLinkOptions {
  /** This connection's id in the call (a person's id; any fixed word in a 1-to-1 call). */
  peer: string;
  /** What to call the person at the other end. */
  name: string;
  /** Exactly one side of a connection is polite; see services/rtcShareLink.ts. */
  polite: boolean;
}

/** The parts of the sharing API that browsers differ on or that TypeScript's own types do not list yet. */
interface DisplayMediaDevices {
  getDisplayMedia?: (constraints: Record<string, unknown>) => Promise<MediaStream>;
  setCaptureHandleConfig?: (config: { handle?: string; exposeOrigin?: boolean; permittedOrigins?: string[] }) => void;
}

interface CapturableTrack extends MediaStreamTrack {
  getCaptureHandle?: () => { handle?: string } | null;
}

const devices = (): DisplayMediaDevices | null =>
  typeof navigator !== 'undefined' && navigator.mediaDevices ? (navigator.mediaDevices as unknown as DisplayMediaDevices) : null;

const supported = (): boolean => typeof devices()?.getDisplayMedia === 'function';

const randomHandle = (): string => `syph-${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;

/** Opens the browser's picker. Anything it refuses or the person cancels rejects. */
async function capture(): Promise<Capture<MediaStream>> {
  const media = devices();
  if (!media?.getDisplayMedia) throw new Error('unsupported');

  // This page marks itself so that, if it is what the person picks, the track can say so (Chrome and Edge; elsewhere the
  // tab cannot be told from another one, so control is not offered).
  const handle = randomHandle();
  try {
    media.setCaptureHandleConfig?.({ handle, exposeOrigin: false, permittedOrigins: [window.location.origin] });
  } catch {
    // not supported here
  }

  const stream = await media.getDisplayMedia({
    video: { frameRate: { ideal: 15, max: 30 } },
    audio: false,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    systemAudio: 'exclude',
  });
  const track = stream.getVideoTracks()[0] as CapturableTrack | undefined;
  if (!track) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('no picture');
  }
  track.contentHint = 'detail'; // text stays sharp, motion may stutter

  let controllable = false;
  try {
    const surface = (track.getSettings() as { displaySurface?: string }).displaySurface;
    controllable = surface === 'browser' && track.getCaptureHandle?.()?.handle === handle;
  } catch {
    controllable = false;
  }

  return {
    stream,
    controllable,
    onEnded: (listener) => track.addEventListener('ended', listener, { once: true }),
  };
}

function release(stream: MediaStream): void {
  stream.getTracks().forEach((t) => t.stop());
  try {
    devices()?.setCaptureHandleConfig?.({});
  } catch {
    // not supported here
  }
}

// ---------- acting on the page ----------

/** Anything inside an element with this attribute cannot be clicked by a controller (the bar that ends control, for one). */
export const NO_REMOTE_ATTRIBUTE = 'data-syph-noremote';

const isScrollable = (element: Element): boolean => {
  const style = window.getComputedStyle(element);
  const scrolls = (value: string) => value === 'auto' || value === 'scroll' || value === 'overlay';
  return (
    (scrolls(style.overflowY) && element.scrollHeight > element.clientHeight) ||
    (scrolls(style.overflowX) && element.scrollWidth > element.clientWidth)
  );
};

function scrollAt(from: Element, dx: number, dy: number): void {
  let node: Element | null = from;
  while (node && node !== document.documentElement) {
    if (isScrollable(node)) {
      node.scrollBy({ left: dx, top: dy });
      return;
    }
    node = node.parentElement;
  }
  window.scrollBy({ left: dx, top: dy });
}

/** The press and release a mouse makes, in the order it makes them, so buttons built on either click or press events react. */
function clickAt(element: Element, x: number, y: number): void {
  const common = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, pointerType: 'mouse', isPrimary: true };
  element.dispatchEvent(new PointerEvent('pointerdown', { ...common, buttons: 1 }));
  element.dispatchEvent(new MouseEvent('mousedown', { ...common, buttons: 1 }));
  if (element instanceof HTMLElement && element.closest('input, textarea, select, [contenteditable="true"]')) {
    (element.closest('input, textarea, select, [contenteditable="true"]') as HTMLElement).focus();
  }
  element.dispatchEvent(new PointerEvent('pointerup', { ...common, buttons: 0 }));
  element.dispatchEvent(new MouseEvent('mouseup', { ...common, buttons: 0 }));
  element.dispatchEvent(new MouseEvent('click', { ...common, buttons: 0 }));
}

/** A controller's click or scroll, carried out on this page. */
function applyRemoteInput(input: PointerInput): void {
  if (typeof document === 'undefined') return;
  const point = rules.windowPoint({ x: input.x, y: input.y }, window.innerWidth, window.innerHeight);
  const element = document.elementFromPoint(point.x, point.y);
  if (!element || element.closest(`[${NO_REMOTE_ATTRIBUTE}]`)) return;
  if (input.k === 'wheel') scrollAt(element, input.dx, input.dy);
  else clickAt(element, point.x, point.y);
}

// ---------- the hub ----------

const hub = createShareHub<MediaStream>({ rules, supported, capture, release, onInput: applyRemoteInput });

/**
 * Joins a call connection to the hub and returns the function that leaves. Called by the call hooks for every connection they
 * make. On a clash of offers the polite side steps back, and exactly one side of each pair must be polite.
 */
export function attachShareLink(connection: object, options: ShareLinkOptions): () => void {
  const link = createRtcShareLink(connection as RTCPeerConnection, {
    polite: options.polite,
    onMessage: (message) => hub.handleMessage(options.peer, message),
    onOpen: () => hub.linkOpened(options.peer),
    onClose: () => hub.removeLink(options.peer, link),
    onStream: (stream) => hub.remoteStream(options.peer, stream),
  });
  hub.addLink(options.peer, options.name, link);
  return () => {
    hub.removeLink(options.peer, link);
    link.close();
  };
}

export const isShareStream = (id: string): boolean => hub.isShareStream(id);

export type ScreenShareState = ShareState<MediaStream>;

/** What the call screens do. */
export const screenShare = {
  start: () => void hub.startSharing(),
  stop: hub.stopSharing,
  askControl: hub.askControl,
  answerControl: hub.answerControl,
  endControl: hub.endControl,
  sendPointer: hub.sendPointer,
  dismissNotice: hub.dismissNotice,
};

const SERVER_STATE: ScreenShareState = hub.getState();

/** The sharing state, for a component. Changes when someone starts or stops sharing, or control changes hands. */
export function useScreenShare(): ScreenShareState {
  return useSyncExternalStore(hub.subscribe, hub.getState, () => SERVER_STATE);
}

/** Where the controller's pointer is on this page, or null. Apart from the state: it changes many times a second. */
export function useRemoteCursor() {
  return useSyncExternalStore(hub.subscribeCursor, hub.getCursor, () => null);
}
