/**
 * useCallSession.ts
 * Runs one 1-to-1 call: media, the WebRTC peer connection and the Firestore handshake (FR-06).
 *
 *   Caller:  getUserMedia -> offer -> create call doc (ringing) -> wait for answer -> connect
 *   Callee:  read call doc -> getUserMedia -> answer -> mark accepted -> connect
 *
 * Everything runs inside one effect so a single `disposed` flag can stop late async work, and leaving the screen
 * always hangs up. Pure rules (status moves, timeouts, wording) live in utils/call.ts.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MediaStream } from 'react-native-webrtc';
import {
  acceptCall,
  addCandidate,
  cancelCall,
  CallParty,
  createCall,
  declineCall,
  endCall,
  markCallMissed,
  moveCallToGroup,
  publishMediaState,
  subscribeCall,
  subscribeMediaState,
  subscribeRemoteCandidates,
} from '../services/callService';
import {
  chooseCallRoute,
  ensureBluetoothAccess,
  onAudioRouteChange,
  startCallAudio,
  stopCallAudio,
} from '../services/callAudio';
import { notifyCall, notifyMissedCall } from '../services/pushSender';
import { attachShareLink, isShareStream } from '../services/screenShare';
import { getIceServers, getWebRTC, PeerEvents } from '../services/webrtc';
import { Call, CallCandidate, CallStatus, CallType } from '../types';
import { AudioRoute, nextRoute, RouteState } from '../utils/audioRoute';
import {
  CallEndReason,
  DEFAULT_MEDIA_STATE,
  defaultSpeakerOn,
  endReasonFromStatus,
  isTerminalStatus,
  MediaState,
  RECONNECT_GRACE_MS,
  RING_TIMEOUT_MS,
} from '../utils/call';
import { movedConversationId } from '../utils/callUpgrade';

export type CallPhase = 'preparing' | 'ringing' | 'connecting' | 'connected' | 'ended';

export interface OutgoingCall {
  conversationId: string;
  type: CallType;
  callee: CallParty;
}

interface Params {
  /** Id of an existing call to answer, or null when placing a new one. */
  callId: string | null;
  /** Required when `callId` is null. */
  outgoing?: OutgoingCall;
  me: CallParty | null;
}

/** How long to wait for the server to accept a new call before giving up (offline, bad network). */
const START_TIMEOUT_MS = 12_000;

interface Controls {
  hangUp: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
  switchCamera: () => void;
  toggleSpeaker: () => void;
  moveToGroup: (conversationId: string) => Promise<void>;
}

const warn = (what: string) => (error: unknown) =>
  console.warn(`Call: ${what}:`, error instanceof Error ? error.message : error);

export function useCallSession({ callId, outgoing, me }: Params) {
  const [phase, setPhase] = useState<CallPhase>('preparing');
  const [endReason, setEndReason] = useState<CallEndReason | null>(null);
  /** The group chat this call carried on in, when it ended because people were added. */
  const [movedTo, setMovedTo] = useState<string | null>(null);
  const [call, setCall] = useState<Call | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [remoteMedia, setRemoteMedia] = useState<MediaState>(DEFAULT_MEDIA_STATE);
  const [frontCamera, setFrontCamera] = useState(true);
  const [audioRoute, setAudioRoute] = useState<AudioRoute>('earpiece');
  const [reconnecting, setReconnecting] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const controlsRef = useRef<Controls | null>(null);
  const isCaller = !callId;

  const myUid = me?.uid;
  const myName = me?.username;
  const outgoingKey = outgoing
    ? `${outgoing.conversationId}|${outgoing.type}|${outgoing.callee.uid}|${outgoing.callee.username}`
    : '';

  useEffect(() => {
    if (!myUid || !myName) return;
    const self: CallParty = { uid: myUid, username: myName };

    let disposed = false;
    let finished = false;
    let activeCallId: string | null = callId;
    let ringedPlan: OutgoingCall | null = null; // set once the callee's phone has been rung; a missed-call notice follows only then
    let lastStatus: CallStatus | null = null;
    let remoteDescriptionSet = false;
    let answeringStarted = false;
    let connectedOnce = false;
    let routes: RouteState = { available: [], selected: null }; // where audio can come out, as the phone reported it
    let stopRouteUpdates: (() => void) | null = null;
    let audioRouted = false; // true once this call has taken over audio routing, so it is handed back afterwards
    let cameraIsOff = false; // mirror the camera / mute state for code that runs outside React
    let micMuted = false;
    let mediaWatched = false; // the other person's media-state listener is attached

    let pc: InstanceType<NonNullable<ReturnType<typeof getWebRTC>>['RTCPeerConnection']> | null = null;
    let stream: MediaStream | null = null;
    let detachShare: (() => void) | null = null; // web only: the screen-share link on this connection

    const unsubs: (() => void)[] = [];
    let ringTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const pendingLocal: CallCandidate[] = []; // found before the call id is known
    const pendingRemote: CallCandidate[] = []; // received before the remote description is set

    const clearTimers = () => {
      if (ringTimer) clearTimeout(ringTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ringTimer = null;
      reconnectTimer = null;
    };

    const releaseMedia = () => {
      stopRouteUpdates?.();
      stopRouteUpdates = null;
      if (audioRouted) {
        audioRouted = false;
        stopCallAudio();
      }
      stream?.getTracks().forEach((t) => t.stop());
      detachShare?.();
      detachShare = null;
      try {
        pc?.close();
      } catch {
        // already closed
      }
      pc = null;
      stream = null;
    };

    /** Stops the call on this device and shows why. The remote side is told separately. */
    const finish = (reason: CallEndReason, movedToConversation: string | null = null) => {
      if (finished) return;
      finished = true;
      clearTimers();
      releaseMedia();
      setLocalStream(null);
      setRemoteStream(null);
      setReconnecting(false);
      setEndReason(reason);
      setMovedTo(movedToConversation);
      setPhase('ended');
    };

    /** Tells the other person whether my camera is off (they show a panel, not a frozen frame) and whether I am muted. */
    const shareMediaState = () => {
      if (activeCallId) {
        publishMediaState(activeCallId, self.uid, { cameraOff: cameraIsOff, muted: micMuted }).catch(warn('share media state'));
      }
    };

    /** The callee's phone was rung and the ring ended unanswered: tell them it was missed (best effort, once). */
    const tellCalleeMissed = () => {
      const plan = ringedPlan;
      const id = activeCallId;
      if (!plan || !id) return;
      ringedPlan = null;
      void notifyMissedCall({
        callId: id,
        conversationId: plan.conversationId,
        callerName: self.username,
        type: plan.type,
        calleeUid: plan.callee.uid,
      });
    };

    /** Writes the right "I am leaving" status for wherever the call currently is. */
    const tellRemoteIAmLeaving = () => {
      const id = activeCallId;
      if (!id || !lastStatus) return;
      if (lastStatus === 'ringing') {
        (isCaller ? cancelCall(id) : declineCall(id)).catch(warn('leave while ringing'));
        if (isCaller) tellCalleeMissed(); // hung up before they answered
      } else if (lastStatus === 'accepted') {
        endCall(id, self.uid).catch(warn('end call'));
      }
      lastStatus = isCaller && lastStatus === 'ringing' ? 'cancelled' : lastStatus === 'ringing' ? 'declined' : 'ended';
    };

    const WebRTC = getWebRTC();
    if (!WebRTC) {
      finish('unsupported');
      return;
    }

    // ---------- peer connection ----------

    const sendCandidate = (candidate: CallCandidate) => {
      if (!activeCallId) {
        pendingLocal.push(candidate);
        return;
      }
      addCandidate(activeCallId, self.uid, candidate).catch(warn('send candidate'));
    };

    const receiveCandidate = (candidate: CallCandidate) => {
      if (!pc || !remoteDescriptionSet) {
        pendingRemote.push(candidate);
        return;
      }
      pc.addIceCandidate(new WebRTC.RTCIceCandidate(candidate)).catch(warn('add candidate'));
    };

    const flushRemoteCandidates = () => {
      while (pendingRemote.length > 0) receiveCandidate(pendingRemote.shift()!);
    };

    const onLinkState = (state: 'connected' | 'disconnected' | 'failed') => {
      if (finished) return;
      if (state === 'connected') {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = null;
        setReconnecting(false);
        connectedOnce = true;
        setPhase('connected');
      } else if (state === 'disconnected') {
        setReconnecting(true);
        if (!reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            tellRemoteIAmLeaving();
            finish('failed');
          }, RECONNECT_GRACE_MS);
        }
      } else {
        tellRemoteIAmLeaving();
        finish('failed');
      }
    };

    /** Returns false when media could not be opened (the call has already been ended in that case). */
    const openMediaAndPeer = async (type: CallType, otherName: string): Promise<boolean> => {
      try {
        const media = await WebRTC.mediaDevices.getUserMedia({
          audio: true,
          video:
            type === 'video'
              ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } }
              : false,
        });
        if (disposed) {
          media.getTracks().forEach((t) => t.stop());
          return false;
        }
        stream = media;
      } catch (error) {
        warn('getUserMedia')(error);
        finish('permission');
        return false;
      }

      setLocalStream(stream);

      // Voice calls start on the earpiece and video calls on the speaker (see defaultSpeakerOn); the audio library's
      // "auto" mode does the same, and also follows a headset being plugged in.
      setAudioRoute(defaultSpeakerOn(type) ? 'speaker' : 'earpiece');
      // Android 12+ hides Bluetooth earphones from an app that has not been allowed to use them, so ask first.
      await ensureBluetoothAccess();
      if (disposed) return false;
      stopRouteUpdates = onAudioRouteChange((state) => {
        routes = state;
        if (state.selected) setAudioRoute(state.selected);
      });
      audioRouted = startCallAudio(type);

      const peer = new WebRTC.RTCPeerConnection({ iceServers: getIceServers() });
      pc = peer;
      stream.getTracks().forEach((track) => peer.addTrack(track, stream!));
      // Web only (a phone gets a function that does nothing): a data channel for screen sharing, made before the offer so that
      // it is part of it. The callee is the polite side if both offer at once.
      detachShare = attachShareLink(peer, { peer: 'peer', name: otherName, polite: !isCaller });

      const events = peer as unknown as PeerEvents;
      events.addEventListener('icecandidate', (event) => {
        const c = event.candidate;
        if (!c) return;
        sendCandidate({ candidate: c.candidate, sdpMid: c.sdpMid ?? null, sdpMLineIndex: c.sdpMLineIndex ?? null });
      });
      events.addEventListener('track', (event) => {
        const remote = event.streams[0];
        // A shared screen arrives as a stream of its own and must not replace the other person's camera.
        if (remote && !isShareStream(remote.id)) setRemoteStream(remote);
      });
      // Both events are wired because platforms differ in which one they reliably emit.
      events.addEventListener('connectionstatechange', () => {
        const s = peer.connectionState;
        if (s === 'connected' || s === 'disconnected' || s === 'failed') onLinkState(s);
      });
      events.addEventListener('iceconnectionstatechange', () => {
        const s = peer.iceConnectionState;
        if (s === 'connected' || s === 'completed') onLinkState('connected');
        else if (s === 'disconnected') onLinkState('disconnected');
        else if (s === 'failed') onLinkState('failed');
      });
      return true;
    };

    // ---------- reacting to the call document ----------

    const startAnswering = async (incoming: Call) => {
      if (!incoming.offer) {
        finish('failed');
        return;
      }
      setPhase('preparing');
      if (!(await openMediaAndPeer(incoming.type, incoming.callerName))) {
        // Tell the caller to stop ringing. When the screen was left instead, the cleanup has already declined.
        if (!disposed) declineCall(incoming.id).catch(warn('decline after media failure'));
        return;
      }
      try {
        await pc!.setRemoteDescription(new WebRTC.RTCSessionDescription(incoming.offer));
        remoteDescriptionSet = true;
        flushRemoteCandidates();
        const answer = await pc!.createAnswer();
        await pc!.setLocalDescription(answer);
        if (disposed) return;
        await acceptCall(incoming.id, { type: 'answer', sdp: answer.sdp });
        if (!finished) setPhase('connecting');
      } catch (error) {
        // Usually the caller hung up while we were setting up, so the move to "accepted" was refused.
        warn('answer')(error);
        finish(lastStatus && isTerminalStatus(lastStatus) ? endReasonFromStatus(lastStatus) : 'cancelled');
      }
    };

    const onCallChanged = (next: Call | null) => {
      if (finished || disposed) return;
      if (!next) {
        finish('failed');
        return;
      }
      setCall(next);
      lastStatus = next.status;

      if (isTerminalStatus(next.status)) {
        // Ended because people were added: carry on in the group chat instead of closing.
        const moved = movedConversationId(next);
        finish(moved ? 'moved' : endReasonFromStatus(next.status), moved);
        return;
      }

      // First time the call is known: follow the other person's camera and microphone, and say so if mine was
      // already off or muted.
      if (!mediaWatched) {
        mediaWatched = true;
        const otherUid = next.callerId === self.uid ? next.calleeId : next.callerId;
        unsubs.push(subscribeMediaState(next.id, otherUid, setRemoteMedia));
        if (cameraIsOff || micMuted) shareMediaState();
      }

      if (isCaller) {
        if (next.status === 'accepted' && next.answer && !remoteDescriptionSet && pc) {
          setPhase('connecting');
          if (ringTimer) clearTimeout(ringTimer);
          ringTimer = null;
          pc.setRemoteDescription(new WebRTC.RTCSessionDescription(next.answer))
            .then(() => {
              remoteDescriptionSet = true;
              flushRemoteCandidates();
            })
            .catch((error) => {
              warn('apply answer')(error);
              tellRemoteIAmLeaving();
              finish('failed');
            });
        }
      } else if (next.status === 'ringing' && !answeringStarted) {
        answeringStarted = true;
        void startAnswering(next);
      }
    };

    const watchCall = (id: string) => {
      unsubs.push(subscribeCall(id, onCallChanged, (error) => {
        warn('call listener')(error);
        finish('failed');
      }));
      unsubs.push(subscribeRemoteCandidates(id, self.uid, receiveCandidate));
    };

    // ---------- starting ----------

    const startOutgoing = async (plan: OutgoingCall) => {
      if (!(await openMediaAndPeer(plan.type, plan.callee.username))) return;
      try {
        const offer = await pc!.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: plan.type === 'video',
        });
        await pc!.setLocalDescription(offer);
        if (disposed || finished) return; // hung up before the call was even placed

        const { id, committed } = createCall({
          conversationId: plan.conversationId,
          caller: self,
          callee: plan.callee,
          type: plan.type,
          offer: { type: 'offer', sdp: offer.sdp },
        });
        activeCallId = id;
        lastStatus = 'ringing';

        await Promise.race([
          committed,
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), START_TIMEOUT_MS)),
        ]);
        // Hung up while the call was being placed: the hang-up path has already queued the cancel.
        if (disposed || finished) return;

        // The call is on the server, so ring the callee's phone in case their app is closed (best effort).
        void notifyCall({
          callId: id,
          conversationId: plan.conversationId,
          callerName: self.username,
          type: plan.type,
          calleeUid: plan.callee.uid,
        });
        ringedPlan = plan;

        while (pendingLocal.length > 0) sendCandidate(pendingLocal.shift()!);
        setPhase('ringing');
        watchCall(id);
        ringTimer = setTimeout(() => {
          if (lastStatus !== 'ringing') return;
          markCallMissed(id).catch(warn('mark missed'));
          tellCalleeMissed();
          lastStatus = 'missed';
          finish('missed');
        }, RING_TIMEOUT_MS);
      } catch (error) {
        warn('start call')(error);
        if (activeCallId && !finished) cancelCall(activeCallId).catch(() => {});
        finish('failed');
      }
    };

    // ---------- controls ----------

    controlsRef.current = {
      hangUp: () => {
        if (finished) return;
        const asCaller = isCaller;
        const wasRinging = lastStatus === 'ringing';
        tellRemoteIAmLeaving();
        finish(wasRinging ? (asCaller ? 'cancelled' : 'declined') : 'ended');
      },
      toggleMute: () => {
        const tracks = stream?.getAudioTracks() ?? [];
        const nextMuted = tracks.some((t) => t.enabled);
        tracks.forEach((t) => (t.enabled = !nextMuted));
        micMuted = nextMuted;
        setMuted(nextMuted);
        shareMediaState();
      },
      toggleCamera: () => {
        const tracks = stream?.getVideoTracks() ?? [];
        if (tracks.length === 0) return; // voice call
        const nextOff = tracks.some((t) => t.enabled);
        tracks.forEach((t) => (t.enabled = !nextOff));
        cameraIsOff = nextOff;
        setCameraOff(nextOff);
        shareMediaState();
      },
      // Steps through the routes the phone can use: earphones (Bluetooth or wired), speaker, earpiece.
      toggleSpeaker: () => {
        const next = nextRoute(routes);
        // Nothing else to switch to, or no audio module: keep showing what is really happening.
        if (!next || !chooseCallRoute(next)) return;
        routes = { ...routes, selected: next };
        setAudioRoute(next);
      },
      // "Add people": the group chat is ready, so end this call and tell the other person where it carries on. If the
      // other person did the same at the same moment, theirs wins. Without the new rules the plain hang-up is written
      // instead, and the other person is rung into the group call rather than moved there.
      moveToGroup: async (conversationId: string) => {
        if (finished) return;
        const id = activeCallId;
        let target = conversationId;
        if (id && lastStatus === 'accepted') {
          try {
            target = await moveCallToGroup(id, self.uid, conversationId);
          } catch (error) {
            warn('move to group')(error);
            endCall(id, self.uid).catch(warn('end call'));
          }
        }
        if (finished) return;
        lastStatus = 'ended';
        finish('moved', target);
      },
      switchCamera: () => {
        const track = stream?.getVideoTracks()[0];
        if (!track) return;
        track._switchCamera();
        setFrontCamera((front) => !front);
      },
    };

    // ---------- go ----------

    if (callId) {
      watchCall(callId); // answering: the first snapshot kicks off startAnswering
    } else if (outgoing) {
      void startOutgoing(outgoing);
    } else {
      finish('failed');
    }

    return () => {
      disposed = true;
      controlsRef.current = null;
      if (!finished && (connectedOnce || lastStatus === 'ringing' || lastStatus === 'accepted')) {
        tellRemoteIAmLeaving(); // leaving the screen hangs up
      }
      unsubs.forEach((unsub) => unsub());
      clearTimers();
      releaseMedia();
    };
    // outgoingKey stands in for the `outgoing` object so a re-render with equal values does not restart the call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId, outgoingKey, myUid, myName]);

  // Call timer: counts while connected.
  useEffect(() => {
    if (phase !== 'connected') return;
    const startedAt = Date.now();
    setSeconds(0);
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const hangUp = useCallback(() => controlsRef.current?.hangUp(), []);
  const toggleMute = useCallback(() => controlsRef.current?.toggleMute(), []);
  const toggleCamera = useCallback(() => controlsRef.current?.toggleCamera(), []);
  const switchCamera = useCallback(() => controlsRef.current?.switchCamera(), []);
  const toggleSpeaker = useCallback(() => controlsRef.current?.toggleSpeaker(), []);
  const moveToGroup = useCallback(
    (conversationId: string) => controlsRef.current?.moveToGroup(conversationId) ?? Promise.resolve(),
    []
  );

  return {
    phase,
    endReason,
    movedTo,
    call,
    isCaller,
    localStream,
    remoteStream,
    muted,
    cameraOff,
    remoteCameraOff: remoteMedia.cameraOff,
    remoteMuted: remoteMedia.muted,
    frontCamera,
    audioRoute,
    reconnecting,
    seconds,
    hangUp,
    toggleMute,
    toggleCamera,
    switchCamera,
    toggleSpeaker,
    moveToGroup,
  };
}
