/**
 * screenShare.web.ts
 * Screen sharing and "take control" in a browser: the one hub for the app (rules in services/screenShareHub.ts), joined to the
 * browser's screen picker and to the page it may act on, plus the hooks the call screens use. A phone loads services/screenShare.ts
 * instead, which does nothing.
 *
 * What control can do here, and cannot: while the sharer has said yes, the controller's pointer is drawn on the sharer's SYPH page
 * and their clicks and scrolling are carried out on it, as if the sharer had made them. It is offered only when the sharer picked
 * this very tab in the browser's picker (the browser's capture-handle check says so), because only then does the picture the
 * controller points at match the page being acted on. Typing goes into whatever field is focused on that page (the controller can
 * click a field to focus it); shortcuts (Ctrl, Alt, Meta) are never sent, and password fields are never typed into. A web page cannot
 * move the mouse or press keys in other windows or apps.
 */

import { useSyncExternalStore } from 'react';
import * as rules from '../utils/screenShare';
import { createRtcShareLink } from './rtcShareLink';
import { type Capture, type KeyInput, type PointerInput, type ShareState, createShareHub } from './screenShareHub';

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

  // Control is offered only when the picked surface is this very tab. The browser fills the handle in a moment after the picture
  // starts, so it is asked again for a short while before giving up (a window or the whole screen never has this page's handle).
  const isThisTab = (): boolean => {
    try {
      return track.getCaptureHandle?.()?.handle === handle;
    } catch {
      return false;
    }
  };
  let controllable = false;
  try {
    const surface = (track.getSettings() as { displaySurface?: string }).displaySurface;
    if (surface === 'browser' && typeof track.getCaptureHandle === 'function') {
      for (let attempt = 0; attempt < 8 && !controllable; attempt += 1) {
        controllable = isThisTab();
        if (!controllable) await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }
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

// ---------- typing ----------

const FIELD = 'input, textarea';
const TEXT_INPUT_TYPES = ['text', 'search', 'email', 'url', 'tel', 'number', ''];

/** A text field that takes typing. Password fields are left alone: nothing a controller sends may land in one. */
const typable = (element: Element | null): element is HTMLInputElement | HTMLTextAreaElement =>
  !!element &&
  element.matches(FIELD) &&
  !(element as HTMLInputElement).readOnly &&
  !(element as HTMLInputElement).disabled &&
  (element instanceof HTMLTextAreaElement || TEXT_INPUT_TYPES.includes((element as HTMLInputElement).type));

/** Sets a field's text the way typing does, so React (which watches the browser's own setter) sees the change. */
function setFieldText(field: HTMLInputElement | HTMLTextAreaElement, text: string, caret: number): void {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, text);
  try {
    field.setSelectionRange(caret, caret);
  } catch {
    // a field type that has no caret (number)
  }
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

function editField(field: HTMLInputElement | HTMLTextAreaElement, key: string): void {
  const text = field.value;
  let start = field.selectionStart ?? text.length;
  let end = field.selectionEnd ?? start;
  const caret = (position: number) => {
    try {
      field.setSelectionRange(position, position);
    } catch {
      // no caret in this field type
    }
  };
  if (key === 'Backspace') {
    if (start === end && start > 0) start -= 1;
    if (start !== end) setFieldText(field, text.slice(0, start) + text.slice(end), start);
  } else if (key === 'Delete') {
    if (start === end && end < text.length) end += 1;
    if (start !== end) setFieldText(field, text.slice(0, start) + text.slice(end), start);
  } else if (key === 'ArrowLeft') caret(start === end ? Math.max(0, start - 1) : start);
  else if (key === 'ArrowRight') caret(start === end ? Math.min(text.length, end + 1) : end);
  else if (key === 'Home' || key === 'ArrowUp') caret(0);
  else if (key === 'End' || key === 'ArrowDown') caret(text.length);
  else if (key === 'Enter') {
    if (field instanceof HTMLTextAreaElement) setFieldText(field, text.slice(0, start) + '\n' + text.slice(end), start + 1);
  } else if ([...key].length === 1) {
    setFieldText(field, text.slice(0, start) + key + text.slice(end), start + key.length);
  }
}

/** Moves focus to the next (or previous) thing a person could tab to. */
function moveFocus(from: Element | null): void {
  const all = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')).filter(
    (element) => element.tabIndex >= 0 && !(element as HTMLInputElement).disabled && !element.closest(`[${NO_REMOTE_ATTRIBUTE}]`)
  );
  if (all.length === 0) return;
  const at = from ? all.indexOf(from as HTMLElement) : -1;
  all[(at + 1) % all.length].focus();
}

/** A controller's key, typed on this page: the page sees it first (shortcuts and handlers), then it does what the key does. */
export function applyRemoteKey(input: KeyInput): void {
  if (typeof document === 'undefined') return;
  const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
  // A password field takes nothing, not even key events, and the share bar is out of reach.
  if (target.closest(`[${NO_REMOTE_ATTRIBUTE}]`)) return;
  if (target instanceof HTMLInputElement && target.type === 'password') return;

  const init = { key: input.key, bubbles: true, cancelable: true, composed: true, view: window };
  const notPrevented = target.dispatchEvent(new KeyboardEvent('keydown', init));
  if (notPrevented) {
    if (typable(target)) {
      if (input.key === 'Tab') moveFocus(target);
      else editField(target, input.key);
    } else if (input.key === 'Tab') moveFocus(target);
    else if ((input.key === 'Enter' || input.key === ' ') && target.matches('button, [role="button"], a[href]')) (target as HTMLElement).click();
    else if (target instanceof HTMLElement && target.isContentEditable && [...input.key].length === 1) {
      document.execCommand('insertText', false, input.key);
    }
  }
  target.dispatchEvent(new KeyboardEvent('keyup', init));
}

// ---------- the hub ----------

const hub = createShareHub<MediaStream>({ rules, supported, capture, release, onInput: applyRemoteInput, onKey: applyRemoteKey });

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
  sendKey: hub.sendKey,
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
