/**
 * ScreenShareUI.web.tsx
 * What screen sharing looks like in a browser's call screens: the button on the plank, the shared screen with its "Ask to control"
 * strip, the bar on the sharer's page (who is looking, who is controlling, stop), and the controller's pointer drawn over the sharer's
 * page. The rules are in services/screenShareHub.ts; this only draws them and passes on the viewer's pointer.
 * While controlling, the viewer's keys (typed characters, Enter, Backspace, arrows) go to the sharer's focused field; shortcuts stay with
 * the viewer's own browser.
 * The bar and dialogs carry NO_REMOTE_ATTRIBUTE so a controller can never click "Stop" away. A phone never loads this file.
 */

import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '../../theme/mapTheme';
import { containedPicture, pictureFraction } from '../../utils/screenShare';
import { NO_REMOTE_ATTRIBUTE, screenShare, useRemoteCursor, useScreenShare } from '../../services/screenShare';
import { ControlButton } from './ControlButton';

const NO_REMOTE = { [NO_REMOTE_ATTRIBUTE]: '' } as Record<string, string>;

/** Whether someone's shared screen is being shown to me (the call screen then makes room for it). */
export const useIsViewingShare = (): boolean => !!useScreenShare().remote;

/** The plank button: share my screen, or stop. Not drawn where the browser cannot share or the call cannot carry it. */
export function ShareScreenButton() {
  const share = useScreenShare();
  if (!share.canShare && !share.sharing) return null;
  return (
    <ControlButton
      icon={share.sharing ? 'stop-circle' : 'desktop'}
      label={share.sharing ? 'Stop sharing your screen' : 'Share your screen'}
      active={share.sharing}
      onPress={share.sharing ? screenShare.stop : screenShare.start}
    />
  );
}

/** Someone else's screen, scaled to fit, and the way to ask to control it. */
export function RemoteScreen({ style }: { style?: object }) {
  const { themeColors: c } = useTheme();
  const share = useScreenShare();
  const remote = share.remote;
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0, vw: 0, vh: 0 });
  // Whether a picture is on the screen yet, and whether the browser refused to start it without a click.
  const [showing, setShowing] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const controlling = share.control.kind === 'controlling';

  // Typing goes to the shared page as soon as control is given, without another click.
  useEffect(() => {
    if (controlling) box.current?.focus();
  }, [controlling]);

  useEffect(() => {
    const element = video.current;
    setShowing(false);
    setBlocked(false);
    if (!element) return;
    element.srcObject = remote?.stream ?? null;
    const update = () => setShowing(element.videoWidth > 0);
    element.addEventListener('playing', update);
    element.addEventListener('loadeddata', update);
    element.addEventListener('resize', update);
    void element.play().catch(() => setBlocked(true));
    update();
    return () => {
      element.removeEventListener('playing', update);
      element.removeEventListener('loadeddata', update);
      element.removeEventListener('resize', update);
    };
  }, [remote?.stream]);

  // The size of the box and of the picture, for turning a position in the box into a position in the picture.
  useEffect(() => {
    const measure = () => {
      const rect = box.current?.getBoundingClientRect();
      setSize({ w: rect?.width ?? 0, h: rect?.height ?? 0, vw: video.current?.videoWidth ?? 0, vh: video.current?.videoHeight ?? 0 });
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' && box.current ? new ResizeObserver(measure) : null;
    if (observer && box.current) observer.observe(box.current);
    const element = video.current;
    element?.addEventListener('loadedmetadata', measure);
    element?.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      element?.removeEventListener('loadedmetadata', measure);
      element?.removeEventListener('resize', measure);
    };
  }, [remote?.stream]);

  const toFraction = (event: { clientX: number; clientY: number }) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return null;
    const picture = containedPicture(size.w, size.h, size.vw, size.vh);
    return pictureFraction(picture, event.clientX - rect.left, event.clientY - rect.top);
  };

  // Scrolling must be able to cancel the page's own scroll, which React's wheel handler (passive) cannot.
  const wheelHandler = useRef<(event: WheelEvent) => void>(() => {});
  wheelHandler.current = (event) => {
    if (!controlling) return;
    event.preventDefault();
    const at = toFraction(event);
    if (at) screenShare.sendPointer('wheel', at.x, at.y, event.deltaX, event.deltaY);
  };
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const listener = (event: WheelEvent) => wheelHandler.current(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, [remote?.stream]);

  if (!remote) return null;

  const strip = (label: string, action: (() => void) | null, text: string) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', background: c.wood, color: c.gilt, fontSize: 15 }}>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      {action ? (
        <button
          type="button"
          onClick={action}
          style={{ cursor: 'pointer', padding: '5px 12px', borderRadius: 4, border: `1px solid ${c.brass}`, background: c.paper, color: c.ink, fontSize: 14 }}
        >
          {text}
        </button>
      ) : (
        <span style={{ fontSize: 14, opacity: 0.85 }}>{text}</span>
      )}
    </div>
  );

  let bar: React.ReactNode;
  if (share.control.kind === 'controlling') bar = strip(`You are controlling ${remote.name}'s screen. Click a field, then type.`, screenShare.endControl, 'Release control');
  else if (share.control.kind === 'asking') bar = strip(`${remote.name}'s screen`, null, 'Waiting for them to allow…');
  else if (remote.controllable) bar = strip(`${remote.name}'s screen`, screenShare.askControl, 'Ask to control');
  else bar = strip(`${remote.name}'s screen`, null, `View only: control works when ${remote.name} shares the SYPH tab itself, not a window or the whole screen`);

  return (
    <View style={[{ flex: 1, alignSelf: 'stretch', minHeight: 0 }, style]}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, border: `4px solid ${c.wood}`, background: '#000' }}>
        {bar}
        <div
          ref={box}
          tabIndex={controlling ? 0 : -1}
          style={{ position: 'relative', flex: 1, minHeight: 0, cursor: controlling ? 'crosshair' : 'default', touchAction: 'none', userSelect: 'none', outline: 'none' }}
          onKeyDown={(event) => {
            if (!controlling || event.ctrlKey || event.metaKey || event.altKey) return; // browser shortcuts stay here
            if (event.nativeEvent.isComposing) return;
            event.preventDefault();
            screenShare.sendKey(event.key);
          }}
          onPointerMove={(event) => {
            if (!controlling) return;
            const at = toFraction(event);
            if (at) screenShare.sendPointer('move', at.x, at.y);
          }}
          onClick={(event) => {
            if (!controlling) return;
            box.current?.focus(); // so typing now goes to the shared page
            const at = toFraction(event);
            if (at) screenShare.sendPointer('click', at.x, at.y);
          }}
        >
          <video
            ref={video}
            autoPlay
            playsInline
            muted
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }}
          />
          {showing ? null : (
            <div
              onClick={() => void video.current?.play().then(() => setBlocked(false)).catch(() => {})}
              style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: c.gilt, fontSize: 18, textAlign: 'center', padding: 16, cursor: blocked ? 'pointer' : 'default' }}
            >
              {blocked ? 'Click to show the screen' : `Waiting for ${remote.name}'s picture…`}
            </div>
          )}
        </div>
      </div>
    </View>
  );
}

const button = (c: { brass: string; paper: string; ink: string }, strong = false) => ({
  cursor: 'pointer',
  padding: '6px 14px',
  borderRadius: 4,
  border: `1px solid ${c.brass}`,
  background: strong ? c.brass : c.paper,
  color: c.ink,
  fontSize: 14,
});

/** A small live picture of what I am sharing, so I can see that it is going out. */
function SharePreview({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.srcObject = stream;
    void element.play().catch(() => {});
    return () => {
      element.srcObject = null;
    };
  }, [stream]);
  return <video ref={video} autoPlay muted playsInline style={{ width: 96, height: 54, objectFit: 'contain', background: '#000', borderRadius: 3, flex: 'none' }} />;
}

/** The bar on the sharer's page: that they are sharing, a request to control, and who is controlling. Also short notices. */
export function ShareBanner() {
  const { themeColors: c } = useTheme();
  const share = useScreenShare();

  // A notice shows for a few seconds and goes.
  const noticeId = share.notice?.id;
  useEffect(() => {
    if (noticeId === undefined) return;
    const timer = setTimeout(() => screenShare.dismissNotice(noticeId), 5000);
    return () => clearTimeout(timer);
  }, [noticeId]);

  const rows: React.ReactNode[] = [];
  const row = (key: string, children: React.ReactNode) => (
    <div
      key={key}
      role={key === 'ask' ? 'alertdialog' : 'status'}
      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 6, background: c.wood, color: c.gilt, border: `1px solid ${c.brass}`, boxShadow: '0 2px 8px rgba(0,0,0,0.35)', fontSize: 15 }}
    >
      {children}
    </div>
  );

  if (share.control.kind === 'incoming') {
    rows.push(
      row(
        'ask',
        <>
          <span>{share.controlName} wants to control your SYPH screen (pointer and typing)</span>
          <button type="button" style={button(c, true)} onClick={() => screenShare.answerControl(true)}>Allow</button>
          <button type="button" style={button(c)} onClick={() => screenShare.answerControl(false)}>Deny</button>
        </>
      )
    );
  } else if (share.control.kind === 'controlled') {
    rows.push(
      row(
        'controlled',
        <>
          <span>{share.controlName} is controlling your screen and can type</span>
          <button type="button" style={button(c, true)} onClick={screenShare.endControl}>Stop control</button>
        </>
      )
    );
  }
  if (share.sharing) {
    rows.push(
      row(
        'sharing',
        <>
          {share.localStream ? <SharePreview stream={share.localStream} /> : null}
          <span>{share.controllable ? 'You are sharing this tab' : 'You are sharing your screen (view only)'}</span>
          <button type="button" style={button(c)} onClick={screenShare.stop}>Stop sharing</button>
        </>
      )
    );
  }
  if (share.notice) {
    const id = share.notice.id;
    rows.push(
      row(
        'notice',
        <>
          <span>{share.notice.text}</span>
          <button type="button" style={button(c)} onClick={() => screenShare.dismissNotice(id)}>OK</button>
        </>
      )
    );
  }
  if (rows.length === 0) return null;
  return (
    <div
      {...NO_REMOTE}
      style={{ position: 'fixed', top: 10, left: 0, right: 0, zIndex: 100000, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, pointerEvents: 'none' }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, pointerEvents: 'auto', maxWidth: 'calc(100% - 24px)' }}>{rows}</div>
    </div>
  );
}

/** The controller's pointer, drawn on the page they are controlling. Mounted once, at the root. */
export function RemoteCursorOverlay() {
  const cursor = useRemoteCursor();
  const share = useScreenShare();
  if (!cursor || share.control.kind !== 'controlled') return null;
  return (
    <div
      {...NO_REMOTE}
      style={{ position: 'fixed', left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%`, zIndex: 99999, pointerEvents: 'none', transition: 'left 40ms linear, top 40ms linear' }}
    >
      <svg width="22" height="22" viewBox="0 0 22 22" style={{ display: 'block', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.5))' }}>
        <path d="M2 2 L2 17 L6.5 13 L9.5 20 L12 19 L9 12 L15 12 Z" fill="#e8b923" stroke="#222" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
      <span style={{ marginLeft: 14, padding: '1px 6px', borderRadius: 3, background: '#222', color: '#e8b923', fontSize: 12, whiteSpace: 'nowrap' }}>{cursor.name}</span>
    </div>
  );
}
