/**
 * screenShareHub.ts
 * Who is sharing a screen in the call, who may control it, and what to do with each message from the other side.
 *
 * One hub lives for the whole app (services/screenShare.web.ts). Every connection in a call (one in a 1-to-1 call, one per
 * person in a group call) registers a `ShareLink`: the data channel next to it, plus the means to add or remove a screen track
 * on that connection. The hub knows nothing about the browser: the capture, the page and the links are passed in, so the rules
 * run unchanged in Node tests with fake links. The rules themselves are in utils/screenShare.ts.
 *
 * What it guarantees:
 *   - nothing is shared until the person picks a surface in the browser's own picker;
 *   - control is offered only while the shared surface is this SYPH tab, to one person at a time, only after the sharer says yes;
 *   - while someone controls, only that person's pointer messages act, rate limited, and only as move / click / scroll (no keys);
 *   - control ends when either side ends it, sharing stops, the call connection goes, or the request times out.
 */

import type { ControlState, DenyReason, PointerKind, ShareMessage } from '../utils/screenShare';

/**
 * The rules of utils/screenShare.ts, handed in by whoever creates the hub. The project's unit tests run in Node, which cannot
 * resolve an extensionless import between two project files, so a module under test only imports types from its neighbours.
 */
export type ShareRules = typeof import('../utils/screenShare');

/** The data channel and screen-track plumbing of one call connection. */
export interface ShareLink<S> {
  isOpen(): boolean;
  /** False when the message could not be sent (channel closed). */
  send(message: ShareMessage): boolean;
  /** Adds the stream's picture to this connection and returns what `removeStream` needs. */
  addStream(stream: S): unknown;
  removeStream(handle: unknown): void;
}

/** What the person picked in the browser's sharing picker. */
export interface Capture<S> {
  stream: S;
  /** True only when the picked surface is this SYPH tab, so a remote pointer lands where the viewer sees it. */
  controllable: boolean;
  /** The browser's own "Stop sharing" bar ends the capture; the hub is told here. */
  onEnded: (listener: () => void) => void;
}

/** A controller's click or scroll, as a fraction of the shared picture, for the page to act on. */
export interface PointerInput {
  k: Exclude<PointerKind, 'move'>;
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** Who is controlling, for the page to show. */
  name: string;
}

/** A key the controller pressed, for the page to type. */
export interface KeyInput {
  key: string;
  name: string;
}

export interface HubDeps<S> {
  rules: ShareRules;
  /** Whether this browser can capture a screen at all. */
  supported: () => boolean;
  /** Opens the browser's picker. Rejects when the person cancels or the browser refuses. */
  capture: () => Promise<Capture<S>>;
  /** Stops the capture. */
  release: (stream: S) => void;
  /** The page acts on a click or scroll from the controller. */
  onInput?: (input: PointerInput) => void;
  /** The page types a key from the controller. */
  onKey?: (input: KeyInput) => void;
  now?: () => number;
}

export interface RemoteShare<S> {
  /** The call connection (a person's id in the call) it comes from. */
  peer: string;
  name: string;
  stream: S;
  /** Whether they have shared their SYPH tab, so control can be asked for. */
  controllable: boolean;
}

export interface ShareState<S> {
  /** This browser can share a screen. */
  supported: boolean;
  /** Sharing can be started now: it is supported and at least one connection can carry it. */
  canShare: boolean;
  /** I am sharing. */
  sharing: boolean;
  /** What I share is this SYPH tab. */
  controllable: boolean;
  localStream: S | null;
  /** Someone else's screen, when one is being shared with me. */
  remote: RemoteShare<S> | null;
  control: ControlState;
  /** The name of the person on the other end of the current control or request. */
  controlName: string;
  /** A short message to show once (the request was declined, nobody answered, sharing was cancelled). */
  notice: { id: number; text: string } | null;
}

/** Where the controller's pointer is on my page, as a fraction of it. Kept apart from the state: it changes dozens of times a second. */
export interface RemoteCursor {
  x: number;
  y: number;
  name: string;
}

/** Streams that arrived but were never announced as a screen (the call's own camera and voice). Only the latest few are kept. */
const KEEP_UNANNOUNCED = 6;

const DENIED_TEXT: Record<DenyReason, (name: string) => string> = {
  declined: (name) => `${name} said no to controlling their screen`,
  busy: (name) => `${name} is already handling another request`,
  unavailable: (name) => `${name} is not sharing something that can be controlled`,
};

/** How often `hi` is repeated, and how many times, while the other side has not been heard from. */
const HI_EVERY_MS = 1000;
const HI_TRIES = 30;
/** How long a sharer waits to hear that the screen is showing on the other side. */
const SEEN_TIMEOUT_MS = 10000;

export function createShareHub<S extends { id: string }>(deps: HubDeps<S>) {
  const {
    ASK_TIMEOUT_MS,
    MAX_CLICKS_PER_SECOND,
    MAX_KEYS_PER_SECOND,
    MAX_POINTER_PER_SECOND,
    NO_CONTROL,
    controlPeer,
    isSendableKey,
    createRateLimiter,
    mayPoint,
    onAnswer,
    onAsk,
    onEnd,
  } = deps.rules;
  const now = deps.now ?? Date.now;

  interface Entry {
    name: string;
    link: ShareLink<S>;
    /** What `removeStream` needs for my screen on this connection, or null when it is not on it. */
    sent: unknown;
    /** The other side has said that it has this feature too (see the `hi` message). */
    ready: boolean;
    /** The other side has said that my screen is showing there. */
    seen: boolean;
    hiTimer: ReturnType<typeof setTimeout> | null;
    seenTimer: ReturnType<typeof setTimeout> | null;
  }
  const entries = new Map<string, Entry>();
  /** Stream id -> who announced it as their screen, before or after the stream itself arrives. */
  const announced = new Map<string, { peer: string; controllable: boolean }>();
  const arrived = new Map<string, { peer: string; stream: S }>();

  let local: { stream: S; controllable: boolean } | null = null;
  let starting = false;
  let noticeCounter = 0;
  let askTimer: ReturnType<typeof setTimeout> | null = null;
  const allowPointer = createRateLimiter(MAX_POINTER_PER_SECOND, now);
  const allowClick = createRateLimiter(MAX_CLICKS_PER_SECOND, now);
  const allowKey = createRateLimiter(MAX_KEYS_PER_SECOND, now);

  let state: ShareState<S> = {
    supported: false,
    canShare: false,
    sharing: false,
    controllable: false,
    localStream: null,
    remote: null,
    control: NO_CONTROL,
    controlName: '',
    notice: null,
  };
  let cursor: RemoteCursor | null = null;
  const listeners = new Set<() => void>();
  const cursorListeners = new Set<() => void>();

  /** A connection that can carry a screen: the channel is open and the other side has said that it understands it. */
  const isReady = (e: Entry) => e.ready && e.link.isOpen();
  const anyOpen = () => [...entries.values()].some(isReady);

  const set = (patch: Partial<ShareState<S>>) => {
    // Support is asked again each time: this file is loaded in Node during the static export, where there is no browser to ask.
    const supported = deps.supported();
    state = { ...state, ...patch, supported, canShare: supported && anyOpen() };
    listeners.forEach((listener) => listener());
  };

  const setCursor = (next: RemoteCursor | null) => {
    cursor = next;
    cursorListeners.forEach((listener) => listener());
  };

  const tell = (text: string) => {
    noticeCounter += 1;
    set({ notice: { id: noticeCounter, text } });
  };

  const nameOf = (peer: string) => entries.get(peer)?.name ?? 'Someone';

  const clearAskTimer = () => {
    if (askTimer) clearTimeout(askTimer);
    askTimer = null;
  };

  /** Moves control to a new state and drops what belonged to the old one. */
  const setControl = (control: ControlState) => {
    clearAskTimer();
    if (control.kind === 'none' || control.kind === 'asking' || control.kind === 'incoming') setCursor(null);
    set({ control, controlName: control.kind === 'none' ? '' : nameOf(control.peer) });
  };

  const sendTo = (peer: string, message: ShareMessage) => entries.get(peer)?.link.send(message) ?? false;

  /** A request that nobody answered in time is dropped on both sides. */
  const startAskTimer = () => {
    clearAskTimer();
    askTimer = setTimeout(() => {
      askTimer = null;
      const control = state.control;
      if (control.kind === 'asking') {
        sendTo(control.peer, { t: 'end' });
        tell(`${nameOf(control.peer)} did not answer`);
        setControl(NO_CONTROL);
      } else if (control.kind === 'incoming') {
        // Not a "no": the viewer's own wait runs out at about the same moment and says that nobody answered.
        sendTo(control.peer, { t: 'end' });
        setControl(NO_CONTROL);
      }
    }, ASK_TIMEOUT_MS);
  };

  const showRemote = (peer: string, stream: S, controllable: boolean) => {
    set({ remote: { peer, name: nameOf(peer), stream, controllable } });
    sendTo(peer, { t: 'seen', id: stream.id });
  };

  const dropRemoteFrom = (peer: string) => {
    for (const [id, who] of announced) if (who.peer === peer) announced.delete(id);
    for (const [id, who] of arrived) if (who.peer === peer) arrived.delete(id);
    if (state.remote?.peer === peer) set({ remote: null });
    if (controlPeer(state.control) === peer && (state.control.kind === 'asking' || state.control.kind === 'controlling')) {
      setControl(NO_CONTROL);
    }
  };

  const attach = (peer: string) => {
    const entry = entries.get(peer);
    if (!entry || !local || entry.sent !== null || !isReady(entry)) return;
    // The announcement goes first: the track arrives after the negotiation that follows it, never before.
    entry.link.send({ t: 'share', on: true, id: local.stream.id, controllable: local.controllable });
    entry.sent = entry.link.addStream(local.stream);
    // The other side confirms when the picture is showing. If it never does, the sharer is told, not left guessing.
    entry.seen = false;
    if (entry.seenTimer) clearTimeout(entry.seenTimer);
    entry.seenTimer = setTimeout(() => {
      entry.seenTimer = null;
      if (entry.sent !== null && !entry.seen) {
        tell(`${entry.name} has not received your screen. Ask them to reload SYPH (an older version may be open), then share again.`);
      }
    }, SEEN_TIMEOUT_MS);
    (entry.seenTimer as { unref?: () => void }).unref?.();
  };

  const detach = (peer: string) => {
    const entry = entries.get(peer);
    if (!entry || !local || entry.sent === null) return;
    entry.link.send({ t: 'share', on: false, id: local.stream.id });
    entry.link.removeStream(entry.sent);
    entry.sent = null;
    entry.seen = false;
    if (entry.seenTimer) clearTimeout(entry.seenTimer);
    entry.seenTimer = null;
  };

  // ---------- links ----------

  const addLink = (peer: string, name: string, link: ShareLink<S>) => {
    entries.set(peer, { name, link, sent: null, ready: false, seen: false, hiTimer: null, seenTimer: null });
    set({});
  };

  /** Says hello until the other side has been heard from (a message sent before their end of the channel exists is lost). */
  const sayHi = (peer: string, tries = 0) => {
    const entry = entries.get(peer);
    if (!entry || entry.ready || !entry.link.isOpen()) return;
    entry.link.send({ t: 'hi' });
    if (tries >= HI_TRIES) return;
    entry.hiTimer = setTimeout(() => {
      entry.hiTimer = null;
      sayHi(peer, tries + 1);
    }, HI_EVERY_MS);
    (entry.hiTimer as { unref?: () => void }).unref?.();
  };

  /** The other side is heard from: it has the feature. Any message from it proves that, not only `hi`. */
  const markReady = (peer: string, reply: boolean) => {
    const entry = entries.get(peer);
    if (!entry || entry.ready) return;
    entry.ready = true;
    if (entry.hiTimer) clearTimeout(entry.hiTimer);
    entry.hiTimer = null;
    if (reply) entry.link.send({ t: 'hi' }); // they may not have heard ours yet
    attach(peer);
    set({});
  };

  const linkOpened = (peer: string) => {
    sayHi(peer);
    set({});
  };

  /** With `link`, only that connection's own entry is removed: a reconnect may already have put a new one in its place. */
  const removeLink = (peer: string, link?: ShareLink<S>) => {
    const entry = entries.get(peer);
    if (!entry || (link && entry.link !== link)) return;
    // Control with a person who is gone is over; there is nobody to tell.
    const wasWith = controlPeer(state.control) === peer;
    dropRemoteFrom(peer);
    if (wasWith) setControl(NO_CONTROL);
    if (entry.hiTimer) clearTimeout(entry.hiTimer);
    if (entry.seenTimer) clearTimeout(entry.seenTimer);
    entries.delete(peer);
    set({});
    // Nobody left to share with: stop, so the browser's "sharing" bar does not outlive the call.
    if (local && entries.size === 0) stopSharing();
  };

  // ---------- the other side's messages ----------

  const handleMessage = (peer: string, message: ShareMessage) => {
    if (!entries.has(peer)) return;
    markReady(peer, message.t === 'hi');
    switch (message.t) {
      case 'hi':
        return;
      case 'seen': {
        const entry = entries.get(peer);
        if (entry && local && message.id === local.stream.id) {
          entry.seen = true;
          if (entry.seenTimer) clearTimeout(entry.seenTimer);
          entry.seenTimer = null;
        }
        return;
      }
      case 'share': {
        if (message.on) {
          announced.set(message.id, { peer, controllable: message.controllable });
          const got = arrived.get(message.id);
          if (got && got.peer === peer) {
            arrived.delete(message.id);
            showRemote(peer, got.stream, message.controllable);
          }
        } else {
          const who = announced.get(message.id);
          if (who && who.peer !== peer) return; // only the person who announced a share can end it
          announced.delete(message.id);
          arrived.delete(message.id);
          if (state.remote && state.remote.peer === peer && state.remote.stream.id === message.id) dropRemoteFrom(peer);
        }
        return;
      }
      case 'ask': {
        const verdict = onAsk(state.control, peer, { sharing: !!local, controllable: !!local?.controllable });
        if ('deny' in verdict) {
          sendTo(peer, { t: 'deny', why: verdict.deny });
          return;
        }
        set({ control: verdict.state, controlName: nameOf(peer) });
        startAskTimer();
        return;
      }
      case 'allow':
      case 'deny': {
        const allowed = message.t === 'allow';
        const next = onAnswer(state.control, peer, allowed);
        if (next === state.control) return;
        setControl(next);
        if (!allowed) tell(DENIED_TEXT[message.t === 'deny' ? message.why : 'declined'](nameOf(peer)));
        return;
      }
      case 'end': {
        const waiting = state.control.kind === 'asking' && state.control.peer === peer;
        const next = onEnd(state.control, peer);
        if (next === state.control) return;
        setControl(next);
        if (waiting) tell(`${nameOf(peer)} did not answer`);
        return;
      }
      case 'ptr': {
        if (!mayPoint(state.control, peer)) return;
        if (message.k === 'move') {
          if (!allowPointer()) return;
        } else if (message.k === 'click') {
          if (!allowClick()) return;
        } else if (!allowPointer()) {
          return;
        }
        setCursor({ x: message.x, y: message.y, name: nameOf(peer) });
        if (message.k !== 'move') {
          deps.onInput?.({ k: message.k, x: message.x, y: message.y, dx: message.dx, dy: message.dy, name: nameOf(peer) });
        }
        return;
      }
      case 'key': {
        if (!mayPoint(state.control, peer) || !allowKey()) return;
        deps.onKey?.({ key: message.key, name: nameOf(peer) });
        return;
      }
      case 'sdp':
        return; // the link deals with negotiation itself; one that reaches here is ignored
    }
  };

  /** A stream arrived on a connection. It is a screen only if that person announced it. */
  const remoteStream = (peer: string, stream: S) => {
    const who = announced.get(stream.id);
    if (who && who.peer === peer) {
      showRemote(peer, stream, who.controllable);
      return;
    }
    arrived.set(stream.id, { peer, stream });
    while (arrived.size > KEEP_UNANNOUNCED) arrived.delete(arrived.keys().next().value as string);
  };

  const isShareStream = (id: string) => announced.has(id);

  // ---------- my screen ----------

  function stopSharing() {
    const mine = local;
    if (!mine) return;
    for (const peer of entries.keys()) detach(peer);
    const control = state.control;
    if (control.kind === 'controlled') sendTo(control.peer, { t: 'end' });
    else if (control.kind === 'incoming') sendTo(control.peer, { t: 'deny', why: 'unavailable' });
    local = null;
    deps.release(mine.stream);
    if (control.kind === 'controlled' || control.kind === 'incoming') setControl(NO_CONTROL);
    set({ sharing: false, controllable: false, localStream: null });
  }

  const startSharing = async (): Promise<void> => {
    if (local || starting || !state.supported || !anyOpen()) return;
    starting = true;
    try {
      const picked = await deps.capture();
      // The call may have ended while the picker was open.
      if (entries.size === 0 || local) {
        deps.release(picked.stream);
        return;
      }
      local = { stream: picked.stream, controllable: picked.controllable };
      picked.onEnded(() => {
        if (local?.stream === picked.stream) stopSharing();
      });
      set({ sharing: true, controllable: picked.controllable, localStream: picked.stream });
      for (const peer of entries.keys()) attach(peer);
    } catch (error) {
      // Said by name, since a cancelled picker and a blocked one are different things to fix.
      const why = (error as { name?: string } | null)?.name;
      tell(why === 'NotAllowedError' ? 'Screen sharing was cancelled, or this browser or page is not allowed to share' : `Screen sharing did not start${why ? ` (${why})` : ''}`);
    } finally {
      starting = false;
    }
  };

  // ---------- control, from either side ----------

  const askControl = () => {
    const remote = state.remote;
    if (!remote || !remote.controllable || state.control.kind !== 'none') return;
    // Recorded before the request goes out: an answer can come back before this function returns.
    set({ control: { kind: 'asking', peer: remote.peer }, controlName: remote.name });
    startAskTimer();
    if (!sendTo(remote.peer, { t: 'ask' })) setControl(NO_CONTROL);
  };

  /** The sharer's answer to a request. */
  const answerControl = (allow: boolean) => {
    const control = state.control;
    if (control.kind !== 'incoming') return;
    if (!allow) {
      sendTo(control.peer, { t: 'deny', why: 'declined' });
      setControl(NO_CONTROL);
      return;
    }
    if (!local?.controllable) {
      sendTo(control.peer, { t: 'deny', why: 'unavailable' });
      setControl(NO_CONTROL);
      return;
    }
    setControl({ kind: 'controlled', peer: control.peer });
    if (!sendTo(control.peer, { t: 'allow' })) setControl(NO_CONTROL);
  };

  /** Ends control, or withdraws a request, from either side. */
  const endControl = () => {
    const control = state.control;
    if (control.kind === 'none') return;
    if (control.kind === 'incoming') {
      answerControl(false);
      return;
    }
    sendTo(control.peer, { t: 'end' });
    setControl(NO_CONTROL);
  };

  /** The controller's pointer, as a fraction of the shared picture. */
  const sendPointer = (k: PointerKind, x: number, y: number, dx = 0, dy = 0) => {
    const control = state.control;
    if (control.kind !== 'controlling') return;
    if (k === 'click' ? !allowClick() : !allowPointer()) return;
    sendTo(control.peer, { t: 'ptr', k, x, y, dx, dy });
  };

  /** A key from the controller (one character or a named key; see rules.isSendableKey). */
  const sendKey = (key: string) => {
    const control = state.control;
    if (control.kind !== 'controlling' || !isSendableKey(key) || !allowKey()) return;
    sendTo(control.peer, { t: 'key', key });
  };

  const dismissNotice = (id: number) => {
    if (state.notice?.id === id) set({ notice: null });
  };

  return {
    getState: (): ShareState<S> => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getCursor: (): RemoteCursor | null => cursor,
    subscribeCursor: (listener: () => void) => {
      cursorListeners.add(listener);
      return () => {
        cursorListeners.delete(listener);
      };
    },
    addLink,
    linkOpened,
    removeLink,
    handleMessage,
    remoteStream,
    isShareStream,
    startSharing,
    stopSharing,
    askControl,
    answerControl,
    endControl,
    sendPointer,
    sendKey,
    dismissNotice,
  };
}

export type ShareHub<S extends { id: string }> = ReturnType<typeof createShareHub<S>>;
