/**
 * useCallSession.ts
 * Runs one 1-to-1 call: media, the WebRTC peer connection and the Firestore handshake (FR-06).
 *
 *   Caller:  getUserMedia -> offer -> create call doc (ringing) -> wait for answer -> connect
 *   Callee:  read call doc -> getUserMedia -> answer -> mark accepted -> connect
 *
 * Everything runs inside one effect so a single `disposed` flag can stop late async work, and leaving the screen
 * always hangs up. Pure rules (status moves, timeouts, wording) live in utils/call.ts.
 *
 * Two things can happen to a running call (phone only; the browser screens do not offer them):
 *   - A voice call is switched to video. Either person asks; once the other agrees both cameras are opened and the same
 *     peer connection is renegotiated (the steps are in utils/videoUpgrade.ts, the Firestore side in
 *     services/videoUpgradeService.ts). Nothing is opened before the other person agrees.
 *   - The phone's screen is sent in place of the camera picture with replaceTrack (services/screenCapture.ts), so no
 *     renegotiation is needed and the other side's picture simply changes.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { MediaStream, MediaStreamTrack } from 'react-native-webrtc';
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
import { captureScreen, isScreenCaptureAvailable, ScreenCapture } from '../services/screenCapture';
import { attachShareLink, isShareStream } from '../services/screenShare';
import {
  acceptUpgrade,
  cancelUpgrade,
  declineUpgrade,
  failUpgrade,
  requestUpgrade,
  sendUpgradeAnswer,
  sendUpgradeOffer,
  subscribeUpgrade,
} from '../services/videoUpgradeService';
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
import { canShareScreen, classifyShareError, shareFailureText } from '../utils/phoneShare';
import {
  canRequestVideo,
  FRESH_PROGRESS,
  nextUpgradeStep,
  OFFER_WAIT_MS,
  UPGRADE_TIMEOUT_MS,
  UpgradeNoticeKind,
  upgradeNotice,
  UpgradeProgress,
  UpgradeRequest,
} from '../utils/videoUpgrade';

export type CallPhase = 'preparing' | 'ringing' | 'connecting' | 'connected' | 'ended';

/**
 * Where a switch to video stands on this phone: nothing going on, I asked and wait for an answer, the other person asked and
 * the prompt is up, or both agreed and the video is being set up.
 */
export type VideoStage = 'idle' | 'asking' | 'incoming' | 'switching';

/** How long a notice ("Alex stayed on audio") stays on screen. */
const NOTICE_MS = 4_000;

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
  requestVideo: () => void;
  answerVideo: (accept: boolean) => void;
  cancelVideoRequest: () => void;
  startShare: () => void;
  stopShare: () => void;
}

/** The sender type, as react-native-webrtc hands it out (its typings do not export a name for it). */
type Sender = {
  track: MediaStreamTrack | null;
  replaceTrack(track: MediaStreamTrack | null): Promise<void>;
};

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
  /** True once a voice call has been switched to video. */
  const [upgraded, setUpgraded] = useState(false);
  const [videoStage, setVideoStage] = useState<VideoStage>('idle');
  /** A short line about a switch or a share that did not (or did) happen; clears itself. */
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  /** Changes when a stream gains a video track, so the call screen redraws and re-attaches its video views. */
  const [mediaKey, setMediaKey] = useState(0);
  const [sharing, setSharing] = useState(false);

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
    let otherName = ''; // for the wording of notices

    // Switching to video: what this phone is in the middle of (see utils/videoUpgrade.ts for the steps).
    let upgradeBusy = false; // a switch is being asked, answered or negotiated
    let iAsked = false; // ... and I am the one who asked
    let latestUpgrade: UpgradeRequest | null = null;
    let progress: UpgradeProgress = { ...FRESH_PROGRESS };
    let upgradeTimer: ReturnType<typeof setTimeout> | null = null; // the person who asked stops waiting
    let offerTimer: ReturnType<typeof setTimeout> | null = null; // the person who agreed stops waiting for the offer
    let pendingCamera: MediaStreamTrack | null = null; // a camera opened for the switch that is not yet part of the call
    let videoSender: Sender | null = null; // the sender added for the switch, so a failed one can be taken out again
    let isVideoNow = false;

    // Sharing the screen.
    let capture: ScreenCapture | null = null;
    let shareSender: Sender | null = null;
    let shareBusy = false;
    let sharingNow = false;
    let noticeCounter = 0;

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
      if (upgradeTimer) clearTimeout(upgradeTimer);
      if (offerTimer) clearTimeout(offerTimer);
      ringTimer = null;
      reconnectTimer = null;
      upgradeTimer = null;
      offerTimer = null;
    };

    const releaseMedia = () => {
      stopRouteUpdates?.();
      stopRouteUpdates = null;
      if (audioRouted) {
        audioRouted = false;
        stopCallAudio();
      }
      stream?.getTracks().forEach((t) => t.stop());
      pendingCamera?.stop();
      pendingCamera = null;
      capture?.release();
      capture = null;
      shareSender = null;
      videoSender = null;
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
      setSharing(false);
      setVideoStage('idle');
      setEndReason(reason);
      setMovedTo(movedToConversation);
      setPhase('ended');
    };

    /** Tells the other person whether my camera is off (they show a panel, not a frozen frame) and whether I am muted. */
    const shareMediaState = () => {
      if (activeCallId) {
        publishMediaState(activeCallId, self.uid, { cameraOff: cameraIsOff, muted: micMuted, sharing: sharingNow }).catch(
          warn('share media state')
        );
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
        if (remote && !isShareStream(remote.id)) {
          setRemoteStream(remote);
          setMediaKey((k) => k + 1); // a video track arriving on the stream already shown (after a switch to video)
        }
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
      otherName = next.callerId === self.uid ? next.calleeName : next.callerName;
      if (next.type === 'video') isVideoNow = true;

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
        unsubs.push(
          subscribeUpgrade(next.id, (request) => onUpgradeChanged(next.id, request), (error) => warn('video switch listener')(error))
        );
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

    // ---------- switching to video ----------

    const showNotice = (kind: UpgradeNoticeKind) => {
      if (!finished && !disposed) setNotice({ id: ++noticeCounter, text: upgradeNotice(kind, otherName) });
    };
    const showText = (text: string) => {
      if (!finished && !disposed) setNotice({ id: ++noticeCounter, text });
    };

    /** Forgets the switch in progress, and any camera that was opened for it and never became part of the call. */
    const resetUpgrade = () => {
      if (upgradeTimer) clearTimeout(upgradeTimer);
      if (offerTimer) clearTimeout(offerTimer);
      upgradeTimer = null;
      offerTimer = null;
      pendingCamera?.stop();
      pendingCamera = null;
      upgradeBusy = false;
      iAsked = false;
      progress = { ...FRESH_PROGRESS };
      setVideoStage('idle');
    };

    /** Puts a half-negotiated switch right again: takes back my unanswered offer and takes the new camera out of the call. */
    const undoVideo = async () => {
      if (!pc || isVideoNow) return;
      const sender = videoSender;
      videoSender = null;
      if (pc.signalingState !== 'stable') {
        try {
          await pc.setLocalDescription(new WebRTC.RTCSessionDescription({ type: 'rollback', sdp: '' } as never));
        } catch (error) {
          warn('take back the video offer')(error);
        }
      }
      try {
        if (sender) pc.removeTrack(sender as never);
      } catch (error) {
        warn('remove the video sender')(error);
      }
      const camera = stream?.getVideoTracks()[0];
      if (camera && stream) {
        camera.stop();
        stream.removeTrack(camera);
      }
    };

    /**
     * Ends a switch that did not happen. `write` says what to tell the other phone (nothing when it already knows, because it
     * is the one that ended it), `kind` what to tell the person (nothing for an end they chose themselves).
     */
    const abandonSwitch = async (kind: UpgradeNoticeKind | null, write: 'fail' | 'cancel' | null) => {
      const id = activeCallId;
      if (id && write === 'fail') failUpgrade(id).catch(warn('fail the video switch'));
      if (id && write === 'cancel') cancelUpgrade(id).catch(warn('cancel the video switch'));
      resetUpgrade();
      await undoVideo();
      if (kind) showNotice(kind);
    };

    /** Opens the camera for a switch. Null when it cannot be opened (permission refused, camera busy, call over). */
    const openCameraTrack = async (): Promise<MediaStreamTrack | null> => {
      try {
        const cam = await WebRTC.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } },
        });
        const track = cam.getVideoTracks()[0] ?? null;
        if (!track || disposed || finished) {
          cam.getTracks().forEach((t) => t.stop());
          return null;
        }
        return track;
      } catch (error) {
        warn('open the camera for video')(error);
        return null;
      }
    };

    /** Both phones have set up the video: the call is a video call from here on. */
    const switched = () => {
      resetUpgrade();
      videoSender = null;
      isVideoNow = true;
      cameraIsOff = false;
      setCameraOff(false);
      setUpgraded(true);
      setMediaKey((k) => k + 1);
      // Now there is a picture to look at, so the sound moves to the speaker (unless earphones are in use).
      if (routes.selected === 'earpiece' && chooseCallRoute('speaker')) {
        routes = { ...routes, selected: 'speaker' };
        setAudioRoute('speaker');
      }
      shareMediaState();
      showNotice('switched');
    };

    /** The person who asked: the other agreed, so open my camera and send the offer. */
    const sendVideoOffer = async (id: string) => {
      progress.offerSent = true;
      setVideoStage('switching');
      const camera = await openCameraTrack();
      if (finished || disposed || !upgradeBusy) {
        camera?.stop();
        return;
      }
      if (!camera) {
        await abandonSwitch('camera-denied', 'fail');
        return;
      }
      try {
        stream!.addTrack(camera);
        videoSender = pc!.addTrack(camera, stream!) as unknown as Sender;
        const offer = await pc!.createOffer();
        await pc!.setLocalDescription(offer);
        if (disposed || finished) return;
        await sendUpgradeOffer(id, { type: 'offer', sdp: offer.sdp });
      } catch (error) {
        warn('send the video offer')(error);
        await abandonSwitch('failed', 'fail');
      }
    };

    /** The person who agreed: the offer has come, so answer it with my camera. */
    const answerVideoOffer = async (id: string, sdp: string) => {
      progress.handledOffer = true;
      if (offerTimer) clearTimeout(offerTimer);
      offerTimer = null;
      const camera = pendingCamera;
      if (!camera) {
        await abandonSwitch('failed', 'fail');
        return;
      }
      try {
        await pc!.setRemoteDescription(new WebRTC.RTCSessionDescription({ type: 'offer', sdp }));
        stream!.addTrack(camera);
        videoSender = pc!.addTrack(camera, stream!) as unknown as Sender;
        pendingCamera = null;
        const answer = await pc!.createAnswer();
        await pc!.setLocalDescription(answer);
        if (disposed || finished) return;
        await sendUpgradeAnswer(id, { type: 'answer', sdp: answer.sdp });
        switched();
      } catch (error) {
        warn('answer the video offer')(error);
        await abandonSwitch('failed', 'fail');
      }
    };

    /** The person who asked: the answer has come. */
    const applyVideoAnswer = async (sdp: string) => {
      progress.handledAnswer = true;
      if (upgradeTimer) clearTimeout(upgradeTimer);
      upgradeTimer = null;
      try {
        await pc!.setRemoteDescription(new WebRTC.RTCSessionDescription({ type: 'answer', sdp }));
        if (disposed || finished) return;
        switched();
      } catch (error) {
        warn('apply the video answer')(error);
        await abandonSwitch('failed', 'fail');
      }
    };

    /** The other person asked and I said yes: open my camera first, so that "yes" always has video behind it. */
    const agreeToSwitch = async (id: string) => {
      progress.accepted = true;
      setVideoStage('switching');
      const camera = await openCameraTrack();
      if (finished || disposed || !upgradeBusy) {
        camera?.stop();
        return;
      }
      if (!camera) {
        declineUpgrade(id).catch(warn('decline the video switch'));
        resetUpgrade();
        showNotice('camera-denied');
        return;
      }
      pendingCamera = camera;
      try {
        await acceptUpgrade(id);
      } catch (error) {
        warn('agree to the video switch')(error);
        await abandonSwitch('failed', null);
        return;
      }
      // If the offer never comes (the other phone lost its connection), stop waiting.
      offerTimer = setTimeout(() => {
        if (!progress.handledOffer) void abandonSwitch('failed', 'fail');
      }, OFFER_WAIT_MS);
    };

    /** Called with the request document, now and on every change. */
    const onUpgradeChanged = (id: string, request: UpgradeRequest | null) => {
      if (finished || disposed) return;
      latestUpgrade = request;
      const step = nextUpgradeStep(request, self.uid, progress, Date.now());
      switch (step.kind) {
        case 'ask':
          progress.seen = true;
          // A browser has no prompt, and a video call has nothing to switch: answer "not now" so the other person is not left waiting.
          if (Platform.OS === 'web' || isVideoNow || upgradeBusy) {
            declineUpgrade(id).catch(warn('decline the video switch'));
            return;
          }
          upgradeBusy = true;
          iAsked = false;
          setVideoStage('incoming');
          return;
        case 'send-offer':
          void sendVideoOffer(id);
          return;
        case 'answer-offer':
          void answerVideoOffer(id, step.sdp);
          return;
        case 'apply-answer':
          void applyVideoAnswer(step.sdp);
          return;
        case 'ended': {
          const mine = iAsked;
          const kind: UpgradeNoticeKind | null =
            step.outcome === 'declined' ? (mine ? 'declined' : null) : step.outcome === 'cancelled' ? (mine ? null : 'cancelled') : 'failed';
          void abandonSwitch(kind, null);
          return;
        }
        default:
          return;
      }
    };

    // ---------- sharing the screen ----------

    const stopSharing = async () => {
      const current = capture;
      if (!current) return;
      capture = null;
      const sender = shareSender;
      shareSender = null;
      const camera = stream?.getVideoTracks()[0];
      if (sender && camera) {
        try {
          await sender.replaceTrack(camera); // the camera picture goes back out
        } catch (error) {
          warn('restore the camera')(error);
        }
      }
      current.release();
      sharingNow = false;
      setSharing(false);
      shareMediaState();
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
      requestVideo: async () => {
        const id = activeCallId;
        if (finished || !pc || !id || lastStatus !== 'accepted' || upgradeBusy || isVideoNow) return;
        upgradeBusy = true;
        iAsked = true;
        progress = { ...FRESH_PROGRESS, seen: true };
        setVideoStage('asking');
        upgradeTimer = setTimeout(() => {
          if (upgradeBusy && iAsked) void abandonSwitch('timeout', 'cancel');
        }, UPGRADE_TIMEOUT_MS);
        try {
          await requestUpgrade(id, self.uid);
        } catch (error) {
          warn('ask for video')(error);
          if (!(upgradeBusy && iAsked)) return;
          resetUpgrade();
          // Refused because the other person asked at the same moment: show their request instead of an error.
          if (latestUpgrade && latestUpgrade.status === 'requested' && latestUpgrade.from !== self.uid) onUpgradeChanged(id, latestUpgrade);
          else showNotice('failed');
        }
      },
      answerVideo: (accept: boolean) => {
        const id = activeCallId;
        if (finished || !id || !upgradeBusy || iAsked || !progress.seen || progress.accepted) return;
        if (accept) {
          void agreeToSwitch(id);
        } else {
          declineUpgrade(id).catch(warn('decline the video switch'));
          resetUpgrade();
        }
      },
      cancelVideoRequest: () => {
        if (!upgradeBusy || !iAsked || progress.offerSent) return;
        void abandonSwitch(null, 'cancel');
      },
      startShare: async () => {
        if (finished || !pc || capture || shareBusy || !isVideoNow) return;
        const camera = stream?.getVideoTracks()[0];
        const sender = camera ? ((pc.getSenders() as unknown as Sender[]).find((s) => s.track?.id === camera.id) ?? null) : null;
        if (!sender) {
          showText(shareFailureText('failed'));
          return;
        }
        shareBusy = true;
        const result = await captureScreen();
        shareBusy = false;
        if (!result.ok) {
          showText(shareFailureText(result.failure));
          return;
        }
        if (disposed || finished) {
          result.capture.release();
          return;
        }
        try {
          await sender.replaceTrack(result.capture.track);
        } catch (error) {
          warn('send the screen')(error);
        }
        // replaceTrack reports a failure by leaving the old track in place instead of throwing, so look.
        if (sender.track !== result.capture.track || finished || disposed) {
          result.capture.release();
          showText(shareFailureText(classifyShareError(null)));
          return;
        }
        capture = result.capture;
        shareSender = sender;
        sharingNow = true;
        setSharing(true);
        shareMediaState();
        // The person pressed "Stop" on Android's sharing notification: put the camera back.
        result.capture.onEnded(() => void stopSharing());
      },
      stopShare: () => void stopSharing(),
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
  const requestVideo = useCallback(() => controlsRef.current?.requestVideo(), []);
  const answerVideo = useCallback((accept: boolean) => controlsRef.current?.answerVideo(accept), []);
  const cancelVideoRequest = useCallback(() => controlsRef.current?.cancelVideoRequest(), []);
  const startShare = useCallback(() => controlsRef.current?.startShare(), []);
  const stopShare = useCallback(() => controlsRef.current?.stopShare(), []);

  // A notice clears itself.
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice((current) => (current?.id === notice.id ? null : current)), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // The call's type as it is now: what it started as, or video once it has been switched.
  const isVideo = upgraded || (outgoing?.type ?? call?.type) === 'video';
  const connected = phase === 'connected';
  // The browser screens have no button or prompt for these, so they are never offered there.
  const canSwitchToVideo =
    Platform.OS !== 'web' &&
    canRequestVideo({ supported: getWebRTC() !== null, connected, reconnecting, isVideo, busy: videoStage !== 'idle' });
  const canShare = canShareScreen({ supported: isScreenCaptureAvailable(), isVideo, connected, reconnecting });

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
    // A phone sharing its screen is not "camera off", even if its own camera happens to be.
    remoteCameraOff: remoteMedia.cameraOff && !remoteMedia.sharing,
    remoteMuted: remoteMedia.muted,
    remoteSharing: remoteMedia.sharing === true,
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
    isVideo,
    videoStage,
    canSwitchToVideo,
    requestVideo,
    answerVideo,
    cancelVideoRequest,
    sharing,
    canShare,
    startShare,
    stopShare,
    notice: notice?.text ?? null,
    mediaKey,
  };
}
