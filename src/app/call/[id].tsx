/**
 * call/[id].tsx
 * The call screen (FR-06), for both directions.
 *
 *   /call/new?conversationId=…&type=audio|video&calleeId=…&calleeName=…   place a call
 *   /call/<callId>                                                       answer a call that is ringing for you
 *   /call/active                                                         show the call that is already running
 *
 * Media and signalling live in useCallSession, which runs in the app-level host (components/call/ActiveCallHost.tsx), not
 * here: this file asks for the call when it opens and then only draws the state. Going back leaves the call running (the
 * bubble and the notification bring you back); only the hang-up button, the other side, or a lost connection ends it.
 */

import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddPeopleSheet } from '../../components/call/AddPeopleSheet';
import { ControlButton } from '../../components/call/ControlButton';
import { VideoSwitchPrompt } from '../../components/call/VideoSwitchPrompt';
import { Shaped, ShapedPressable } from '../../components/shapes/Shaped';
import { useTheme } from '../../hooks/themeContext';
import { useAuth } from '../../hooks/useAuth';
import { getActiveCall, releaseCall, startCall, useActiveCall, useDirectSession, DirectSession } from '../../services/activeCallStore';
import { createGroupConversation } from '../../services/chatService';
import { getWebRTC } from '../../services/webrtc';
import { CallType } from '../../types';
import { routeIcon, routeLabel } from '../../utils/audioRoute';
import { CONTROL_GAP, CONTROL_SIDE_PADDING, callTiles, controlSize, endReasonText, formatCallClock, muteIndicator } from '../../utils/call';
import { ACTIVE_CALL_ID, CALL_ROUTE } from '../../utils/callBackground';
import { Candidate, maxAddable, upgradeGroupName } from '../../utils/callUpgrade';
import { shareButtonLabel, sharingLabel } from '../../utils/phoneShare';
import { upgradeButtonLabel } from '../../utils/videoUpgrade';
import { MAX_PARTICIPANTS } from '../../utils/groupCall';
import type { OutgoingCall } from '../../hooks/useCallSession';

/** How long the "Call ended" line stays up before the screen closes by itself. */
const CLOSE_DELAY_MS = 1800;

/** How long to wait for the new group chat to be saved before telling the person it did not work. */
const CREATE_GROUP_TIMEOUT_MS = 10_000;

/** The small picture of yourself, top right. */
const PIP_WIDTH = 108;
const PIP_RIGHT = 16;

export default function CallScreen() {
  const params = useLocalSearchParams<{
    id: string;
    conversationId?: string;
    type?: string;
    calleeId?: string;
    calleeName?: string;
  }>();
  const router = useRouter();
  const { themeColors } = useTheme();
  const active = useActiveCall();
  const session = useDirectSession();

  const isNew = params.id === 'new';
  const isAttach = params.id === ACTIVE_CALL_ID;

  const requested = useMemo<OutgoingCall | undefined>(() => {
    if (!isNew || !params.conversationId || !params.calleeId) return undefined;
    return {
      conversationId: params.conversationId,
      type: (params.type === 'video' ? 'video' : 'audio') as CallType,
      callee: { uid: params.calleeId, username: params.calleeName ?? 'Unknown' },
    };
  }, [isNew, params.conversationId, params.type, params.calleeId, params.calleeName]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router]);

  // Opening this screen asks the app-level host for the call, once. If a different call is already running, that one is
  // shown instead (one call at a time).
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const running = getActiveCall();
    if (isAttach) {
      if (!running) goBack();
      else if (running.kind !== 'direct') router.replace(CALL_ROUTE[running.kind]);
      return;
    }
    const outcome = startCall({ kind: 'direct', callId: isNew ? null : params.id, outgoing: requested });
    if (outcome === 'busy') router.replace(CALL_ROUTE[getActiveCall()?.kind ?? 'direct']);
  }, [isAttach, isNew, params.id, requested, goBack, router]);

  // "Add people" moves this call into a group call: follow it to the group call screen.
  const kind = active?.kind;
  const wasDirect = useRef(false);
  useEffect(() => {
    if (kind === 'direct') wasDirect.current = true;
    else if (kind === 'group' && wasDirect.current) {
      wasDirect.current = false;
      router.replace(CALL_ROUTE.group);
    }
  }, [kind, router]);

  // Closing after the call has ended lets go of it. (Going back mid-call does not.)
  const close = useCallback(() => {
    releaseCall();
    goBack();
  }, [goBack]);

  // Until the host has published the call (a moment after opening) there is nothing to draw.
  if (!session || active?.kind !== 'direct') {
    return <View style={[styles.container, { backgroundColor: themeColors.background }]} />;
  }
  return <DirectCallView session={session} outgoing={active.outgoing} onClose={close} onMinimize={goBack} />;
}

function DirectCallView({
  session,
  outgoing,
  onClose,
  onMinimize,
}: {
  session: DirectSession;
  outgoing: OutgoingCall | undefined;
  onClose: () => void;
  onMinimize: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { themeColors } = useTheme();
  const { currentUser } = useAuth();
  const { phase, call } = session;
  const [adding, setAdding] = useState(false);
  const { width } = useWindowDimensions();

  useKeepAwake();

  useEffect(() => {
    if (phase !== 'ended') return;
    const timer = setTimeout(onClose, CLOSE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [phase, onClose]);

  // The session knows the call's type as it is now: a voice call that was switched to video counts as video from then on.
  const isVideo = session.isVideo;
  const type: CallType = isVideo ? 'video' : 'audio';
  const otherName = outgoing
    ? outgoing.callee.username
    : call
      ? call.callerId === currentUser?.uid
        ? call.calleeName
        : call.callerName
      : '';

  // "Add people": make a group chat with everyone, then move the call into it (both phones follow).
  const otherUid = outgoing
    ? outgoing.callee.uid
    : call
      ? call.callerId === currentUser?.uid
        ? call.calleeId
        : call.callerId
      : '';
  const canAdd = phase === 'connected' && !session.reconnecting && !!currentUser && !!otherUid;
  const addLimit = maxAddable(MAX_PARTICIPANTS[type]);
  const { moveToGroup } = session;
  const addPeople = useCallback(
    async (people: Candidate[]) => {
      if (!currentUser) throw new Error('not signed in');
      const me = { uid: currentUser.uid, username: currentUser.username };
      const other = { uid: otherUid, username: otherName };
      const name = upgradeGroupName([me.username, other.username, ...people.map((p) => p.username)]);
      const created = createGroupConversation(me, [other, ...people], name);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const conversationId = await Promise.race([
        created,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), CREATE_GROUP_TIMEOUT_MS);
        }),
      ]).finally(() => timer && clearTimeout(timer));
      await moveToGroup(conversationId);
    },
    [currentUser, otherUid, otherName, moveToGroup]
  );

  let status: string;
  if (phase === 'ended') status = endReasonText(session.endReason ?? 'ended', session.isCaller);
  else if (session.reconnecting) status = 'Reconnecting…';
  else if (phase === 'connected') status = formatCallClock(session.seconds);
  else if (phase === 'ringing') status = 'Ringing…';
  else if (phase === 'connecting') status = 'Connecting…';
  else status = session.isCaller ? 'Calling…' : 'Answering…';

  const RTCView = getWebRTC()?.RTCView;
  const ended = phase === 'ended';
  // A camera that is switched off must not leave its last frame on screen: show an opaque panel with the name instead.
  const tiles = callTiles({
    isVideo,
    ended,
    hasLocalStream: !!session.localStream,
    cameraOff: session.cameraOff,
    hasRemoteVideo: !!session.remoteStream && session.remoteStream.getVideoTracks().length > 0,
    remoteCameraOff: session.remoteCameraOff,
  });
  const remoteHasVideo = tiles.remote === 'video';
  const remoteCameraOff = isVideo && !ended && session.remoteCameraOff;
  // Muted icon: over the corner of their video when it is showing, otherwise on their profile panel.
  const mute = muteIndicator({ remoteMuted: session.remoteMuted, ended, remoteTile: tiles.remote });
  // While they share their screen the header has one more line, so it stays between the back arrow and my own picture.
  const besideTile = session.remoteSharing && !ended;
  const canRequestVideo = !isVideo && (session.canSwitchToVideo || session.videoStage === 'asking');
  const canToggleShare = isVideo && (session.canShare || session.sharing);
  // Mute, sound and hang up are always there; a video call adds the two camera buttons.
  const buttonSize = controlSize(width, 3 + (isVideo ? 2 : 0) + (canRequestVideo ? 1 : 0) + (canToggleShare ? 1 : 0));

  return (
    <View style={[styles.container, { backgroundColor: themeColors.background }]}>
      {RTCView && remoteHasVideo && !ended && (
        <RTCView
          key={`remote-${session.mediaKey}`}
          streamURL={session.remoteStream!.toURL()}
          style={StyleSheet.absoluteFill}
          // A shared screen is shown whole (cropping it would cut off the edges); a camera fills the screen.
          objectFit={session.remoteSharing ? 'contain' : 'cover'}
          zOrder={0}
        />
      )}

      {!ended && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Minimise call"
          onPress={onMinimize}
          hitSlop={8}
          style={[styles.minimize, { top: insets.top + 8 }]}
        >
          <Ionicons name="chevron-down" size={30} color={remoteHasVideo ? '#FFFFFF' : themeColors.text} />
        </Pressable>
      )}

      <View style={[styles.top, { paddingTop: insets.top + 32 }, besideTile && styles.topBesideTile]}>
        {!(remoteHasVideo && !ended) && (
          <View style={styles.avatarWrap}>
            <Shaped group="avatars" style={[styles.avatar, { backgroundColor: themeColors.cardBackground, borderColor: themeColors.accent }]}>
              <Text style={[styles.initial, { color: themeColors.accent }]}>
                {(otherName || '?').charAt(0).toUpperCase()}
              </Text>
            </Shaped>
            {mute === 'panel' && (
              <Shaped
                group="badges"
                style={[styles.avatarBadge, { backgroundColor: themeColors.cardBackground, borderColor: themeColors.border }]}
                accessibilityLabel={`${otherName} is muted`}
              >
                <Ionicons name="mic-off" size={18} color={themeColors.text} />
              </Shaped>
            )}
          </View>
        )}
        <Text
          style={[styles.name, { color: themeColors.text }, remoteHasVideo && !ended && styles.overVideo, besideTile && styles.nameBesideTile]}
          numberOfLines={1}
        >
          {otherName}
        </Text>
        <Text
          style={[styles.status, { color: themeColors.subText }, remoteHasVideo && !ended && styles.overVideo]}
          accessibilityLiveRegion="polite"
        >
          {status}
        </Text>
        {session.notice && (
          <Text
            style={[styles.notice, { color: remoteHasVideo && !ended ? '#FFFFFF' : themeColors.text }]}
            accessibilityLiveRegion="polite"
          >
            {session.notice}
          </Text>
        )}
        {session.videoStage === 'asking' && (
          <View style={styles.cameraOffRow}>
            <Text style={[styles.cameraOffText, { color: remoteHasVideo ? '#FFFFFF' : themeColors.subText }]}>
              Asking {otherName} to switch to video…
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={session.cancelVideoRequest} hitSlop={10}>
              <Text style={[styles.cancelText, { color: themeColors.accent }]}>Cancel</Text>
            </Pressable>
          </View>
        )}
        {session.videoStage === 'switching' && (
          <Text style={[styles.cameraOffText, { color: remoteHasVideo ? '#FFFFFF' : themeColors.subText }]}>Switching to video…</Text>
        )}
        {session.remoteSharing && !ended && (
          <Text style={[styles.sharingText, { color: remoteHasVideo ? '#FFFFFF' : themeColors.accent }]}>
            {sharingLabel(false, otherName)}
          </Text>
        )}
        {remoteCameraOff && (
          <View style={styles.cameraOffRow}>
            <Ionicons name="videocam-off" size={16} color={themeColors.subText} />
            <Text style={[styles.cameraOffText, { color: themeColors.subText }]}>Camera off</Text>
          </View>
        )}
        {canAdd && (
          <ShapedPressable
            group="buttons"
            accessibilityRole="button"
            accessibilityLabel="Add people to this call"
            onPress={() => setAdding(true)}
            style={[
              styles.addPill,
              { borderColor: remoteHasVideo ? '#FFFFFF' : themeColors.border, backgroundColor: remoteHasVideo ? 'rgba(0,0,0,0.35)' : themeColors.cardBackground },
            ]}
          >
            <Ionicons name="person-add" size={16} color={remoteHasVideo ? '#FFFFFF' : themeColors.text} />
            <Text style={[styles.addText, { color: remoteHasVideo ? '#FFFFFF' : themeColors.text }]}>Add people</Text>
          </ShapedPressable>
        )}
      </View>

      <AddPeopleSheet
        visible={adding && canAdd}
        onClose={() => setAdding(false)}
        limit={addLimit}
        excludeUids={[otherUid]}
        onConfirm={addPeople}
      />

      {RTCView && tiles.local === 'video' && !session.sharing && (
        <View style={[styles.pip, { top: insets.top + 16, borderColor: themeColors.border }]}>
          <RTCView
            key={`local-${session.mediaKey}`}
            streamURL={session.localStream!.toURL()}
            style={StyleSheet.absoluteFill}
            objectFit="cover"
            mirror={session.frontCamera}
            zOrder={1}
          />
        </View>
      )}

      {/* Own camera off: an opaque tile with my username instead of a frozen frame or an empty gap. */}
      {tiles.local === 'panel' && (
        <Shaped
          group="cards"
          style={[
            styles.pip,
            styles.pipOff,
            { top: insets.top + 16, borderColor: themeColors.border, backgroundColor: themeColors.cardBackground },
          ]}
          accessibilityLabel="Your camera is off"
        >
          <Ionicons name="videocam-off" size={22} color={themeColors.subText} />
          <Text style={[styles.pipName, { color: themeColors.text }]} numberOfLines={2}>
            {currentUser?.username ?? ''}
          </Text>
        </Shaped>
      )}

      {/* Sharing the screen: the small picture says so instead of showing the camera, which is not what the other person sees. */}
      {session.sharing && !ended && (
        <Shaped
          group="cards"
          style={[
            styles.pip,
            styles.pipOff,
            { top: insets.top + 16, borderColor: themeColors.accent, backgroundColor: themeColors.cardBackground },
          ]}
          accessibilityLabel={sharingLabel(true)}
        >
          <Ionicons name="phone-portrait-outline" size={22} color={themeColors.accent} />
          <Text style={[styles.pipName, { color: themeColors.text }]} numberOfLines={3}>
            {sharingLabel(true)}
          </Text>
        </Shaped>
      )}

      {session.videoStage === 'incoming' && !ended && (
        <VideoSwitchPrompt name={otherName} colors={themeColors} bottom={insets.bottom + 112} onAnswer={session.answerVideo} />
      )}

      {mute === 'corner' && (
        <Shaped
          group="badges"
          style={[styles.cornerBadge, { bottom: insets.bottom + 112 }]}
          accessibilityLabel={`${otherName} is muted`}
        >
          <Ionicons name="mic-off" size={18} color="#FFFFFF" />
        </Shaped>
      )}

      <View style={[styles.controls, { paddingBottom: insets.bottom + 28 }]}>
        {ended ? (
          <ShapedPressable
            group="buttons"
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={onClose}
            style={[styles.pill, { backgroundColor: themeColors.accent }]}
          >
            <Text style={[styles.pillText, { color: themeColors.buttonText }]}>Close</Text>
          </ShapedPressable>
        ) : (
          <>
            <ControlButton
              size={buttonSize}
              icon={session.muted ? 'mic-off' : 'mic'}
              label={session.muted ? 'Unmute' : 'Mute'}
              active={session.muted}
              onPress={session.toggleMute}
            />
            <ControlButton
              size={buttonSize}
              icon={routeIcon(session.audioRoute)}
              label={`Sound: ${routeLabel(session.audioRoute)}. Tap to switch`}
              active={session.audioRoute !== 'earpiece'}
              onPress={session.toggleSpeaker}
            />
            {isVideo && (
              <>
                <ControlButton
                  size={buttonSize}
                  icon={session.cameraOff ? 'videocam-off' : 'videocam'}
                  label={session.cameraOff ? 'Turn camera on' : 'Turn camera off'}
                  active={session.cameraOff}
                  onPress={session.toggleCamera}
                />
                <ControlButton size={buttonSize} icon="camera-reverse" label="Switch camera" onPress={session.switchCamera} />
              </>
            )}
            {/* A voice call can become a video call: ask, and the other person decides. */}
            {canRequestVideo && (
              <ControlButton
                size={buttonSize}
                icon="videocam"
                label={upgradeButtonLabel(session.videoStage === 'asking')}
                active={session.videoStage === 'asking'}
                onPress={session.videoStage === 'asking' ? session.cancelVideoRequest : session.requestVideo}
              />
            )}
            {/* Sharing the phone's screen replaces the camera picture until stopped. */}
            {canToggleShare && (
              <ControlButton
                size={buttonSize}
                icon="phone-portrait-outline"
                label={shareButtonLabel(session.sharing)}
                active={session.sharing}
                onPress={session.sharing ? session.stopShare : session.startShare}
              />
            )}
            <ShapedPressable
              group="buttons"
              accessibilityRole="button"
              accessibilityLabel="Hang up"
              onPress={session.hangUp}
              style={[styles.round, { width: buttonSize, height: buttonSize, backgroundColor: themeColors.danger }]}
            >
              <Ionicons name="call" size={26} color="#FFFFFF" style={styles.hangUpIcon} />
            </ShapedPressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  minimize: { position: 'absolute', left: 8, width: 48, height: 48, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  top: { alignItems: 'center', gap: 10, paddingHorizontal: 24 },
  topBesideTile: { paddingLeft: 56, paddingRight: PIP_RIGHT + PIP_WIDTH + 8 },
  nameBesideTile: { maxWidth: '100%' },
  avatarWrap: { marginBottom: 8 },
  avatar: {
    width: 112,
    height: 112,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Small muted-microphone badge on the lower edge of the profile picture.
  avatarBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 34,
    height: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Over live video the badge needs its own dark backing to stay readable on bright frames.
  cornerBadge: {
    position: 'absolute',
    left: 16,
    width: 34,
    height: 34,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontSize: 46, fontWeight: '600' },
  name: { fontSize: 26, fontWeight: '600', maxWidth: 300 },
  status: { fontSize: 16 },
  // Text drawn on top of the remote video needs a shadow to stay readable on bright frames.
  overVideo: { color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 6 },
  pip: {
    position: 'absolute',
    right: PIP_RIGHT,
    width: PIP_WIDTH,
    height: 152,
    borderWidth: 1,
    overflow: 'hidden',
  },
  controls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    flexWrap: 'wrap', // very narrow screens wrap onto a second row instead of clipping
    alignItems: 'center',
    justifyContent: 'center',
    gap: CONTROL_GAP,
    paddingHorizontal: CONTROL_SIDE_PADDING,
  },
  // Up to six buttons share one line from 360dp up: they shrink from 56 towards 48 when they have to (utils/call.ts).
  round: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  // The phone glyph points up-right; turned over it reads as "hang up".
  hangUpIcon: { transform: [{ rotate: '135deg' }] },
  pill: { paddingHorizontal: 36, paddingVertical: 14 },
  pillText: { fontSize: 16, fontWeight: '600' },
  addPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 16,
    marginTop: 8,
    borderWidth: 1,
  },
  addText: { fontSize: 14, fontWeight: '600' },
  cameraOffRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  cameraOffText: { fontSize: 14 },
  cancelText: { fontSize: 14, fontWeight: '700' },
  notice: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  sharingText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  pipOff: { alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 8 },
  pipName: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
