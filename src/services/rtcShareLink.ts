/**
 * rtcShareLink.ts
 * The browser end of one call connection's share link: a data channel beside the call's own media, and the renegotiation that
 * lets a screen picture be added to a connection that is already running. Browser only (it is imported by
 * services/screenShare.web.ts and nothing else); a phone never loads it.
 *
 * The call hooks negotiate a connection once, through Firestore, before it connects. Adding a screen later needs a second
 * round, and Firestore has no place for it, so it travels over the data channel instead: "perfect negotiation", where both
 * sides may offer and, if both do at once, one (the polite side) steps back. The channel is negotiated by id on both ends, so
 * it needs no extra signalling and is part of the first offer. A phone that does not create it simply never opens it, and
 * sharing is then not offered on that connection.
 */

import { type ShareMessage, encodeShareMessage, parseShareMessage } from '../utils/screenShare';
import type { ShareLink } from './screenShareHub';

/** Agreed by both ends in code; must not change without changing both. */
const CHANNEL_ID = 1;
const CHANNEL_LABEL = 'syph-share';

export interface RtcShareLinkOptions {
  /** On a clash of offers, the polite side drops its own and answers the other's. Exactly one side of a pair must be polite. */
  polite: boolean;
  onMessage: (message: ShareMessage) => void;
  onOpen: () => void;
  onClose: () => void;
  onStream: (stream: MediaStream) => void;
}

export function createRtcShareLink(pc: RTCPeerConnection, options: RtcShareLinkOptions): ShareLink<MediaStream> & { close: () => void } {
  const channel = pc.createDataChannel(CHANNEL_LABEL, { negotiated: true, id: CHANNEL_ID, ordered: true });
  let makingOffer = false;
  let closed = false;

  const send = (message: ShareMessage): boolean => {
    if (closed || channel.readyState !== 'open') return false;
    try {
      channel.send(encodeShareMessage(message));
      return true;
    } catch {
      return false;
    }
  };

  const sendDescription = () => {
    const description = pc.localDescription;
    if (!description || (description.type !== 'offer' && description.type !== 'answer')) return;
    send({ t: 'sdp', d: { type: description.type, sdp: description.sdp } });
  };

  // A change to the connection (a screen added or taken away) once the channel is open. Before that, the call hooks are
  // still doing the first negotiation themselves, and this must stay out of it.
  const onNegotiationNeeded = async () => {
    if (closed || channel.readyState !== 'open') return;
    try {
      makingOffer = true;
      await pc.setLocalDescription();
      sendDescription();
    } catch (error) {
      console.warn('Screen share: could not offer:', error instanceof Error ? error.message : error);
    } finally {
      makingOffer = false;
    }
  };

  const receiveDescription = async (description: { type: 'offer' | 'answer'; sdp: string }) => {
    const clash = description.type === 'offer' && (makingOffer || pc.signalingState !== 'stable');
    if (clash && !options.polite) return; // the other side is the polite one and will take ours
    try {
      await pc.setRemoteDescription(description); // on a clash this rolls back our own offer first
      if (description.type === 'offer') {
        await pc.setLocalDescription();
        sendDescription();
      }
    } catch (error) {
      console.warn('Screen share: could not apply description:', error instanceof Error ? error.message : error);
    }
  };

  const onChannelMessage = (event: MessageEvent) => {
    const message = parseShareMessage(event.data);
    if (!message) return;
    if (message.t === 'sdp') void receiveDescription(message.d);
    else options.onMessage(message);
  };

  const onTrack = (event: RTCTrackEvent) => {
    const stream = event.streams[0];
    if (stream && event.track.kind === 'video') options.onStream(stream);
  };

  const onOpen = () => options.onOpen();
  const onClose = () => {
    if (!closed) options.onClose();
  };

  pc.addEventListener('negotiationneeded', onNegotiationNeeded);
  pc.addEventListener('track', onTrack);
  channel.addEventListener('message', onChannelMessage);
  channel.addEventListener('open', onOpen);
  channel.addEventListener('close', onClose);
  if (channel.readyState === 'open') queueMicrotask(onOpen);

  return {
    isOpen: () => !closed && channel.readyState === 'open',
    send,
    addStream: (stream) => {
      const track = stream.getVideoTracks()[0];
      return track ? pc.addTrack(track, stream) : null;
    },
    removeStream: (handle) => {
      if (closed || !handle) return;
      try {
        pc.removeTrack(handle as RTCRtpSender);
      } catch {
        // the connection is already closed
      }
    },
    close: () => {
      if (closed) return;
      closed = true;
      pc.removeEventListener('negotiationneeded', onNegotiationNeeded);
      pc.removeEventListener('track', onTrack);
      channel.removeEventListener('message', onChannelMessage);
      channel.removeEventListener('open', onOpen);
      channel.removeEventListener('close', onClose);
      try {
        channel.close();
      } catch {
        // already closed
      }
    },
  };
}
