import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { OFFER_WAIT_MS, UPGRADE_TIMEOUT_MS } from '../../src/utils/videoUpgrade.ts';

// Switching to video and sharing the screen touch the rules, two services, the native module, the manifest, the hooks, the
// call screens and the host. These checks read the files so a later change that unplugs one of them (or lets the app and the
// rules disagree) is noticed. Nothing here has run on a phone.

const read = (path: string) => readFileSync(path, 'utf8');
const rules = read('firestore.rules');
const service = read('src/services/videoUpgradeService.ts');
const capture = read('src/services/screenCapture.ts');
const captureWeb = read('src/services/screenCapture.web.ts');
const hook = read('src/hooks/useCallSession.ts');
const groupHook = read('src/hooks/useGroupCallSession.ts');
const screen = read('src/app/call/[id].tsx');
const groupScreen = read('src/app/group-call/[id].tsx');
const host = read('src/components/call/ActiveCallHost.tsx');
const kotlin = read('modules/syph-call-service/android/src/main/java/expo/modules/syphcallservice/SyphCallServiceModule.kt');
const support = read('modules/syph-call-service/android/src/main/java/expo/modules/syphcallservice/ScreenCaptureSupport.kt');
const manifest = read('modules/syph-call-service/android/src/main/AndroidManifest.xml');
const app = JSON.parse(read('app.json'));

describe('security rules', () => {
  it('keep the request at one fixed place, under a call that is answered', () => {
    assert.match(rules, /match \/videoUpgrade\/\{upgradeId\}/);
    assert.match(rules, /upgradeId == 'current'/);
    assert.match(rules, /get\(\/databases\/\$\(database\)\/documents\/calls\/\$\(callId\)\)\.data\.status == 'accepted'/);
  });
  it('is the path the service writes', () => {
    assert.match(service, /doc\(db, 'calls', callId, 'videoUpgrade', 'current'\)/);
  });
  it('let the media state carry the sharing flag, only ever as true', () => {
    assert.match(rules, /hasOnly\(\['cameraOff', 'muted', 'sharing', 'expireAt'\]\)/);
    assert.match(rules, /request\.resource\.data\.sharing == true/);
  });
});

describe('the service', () => {
  it('claims the request with a create, so two people asking at once cannot both win', () => {
    assert.match(service, /export async function requestUpgrade[\s\S]*?setDoc\(upgradeRef\(callId\), \{ from: uid, status: 'requested'/);
  });
  it('carries the offer and the answer in the step that sends them', () => {
    assert.match(service, /sendUpgradeOffer[\s\S]*?\{ status: 'offered', offer \}/);
    assert.match(service, /sendUpgradeAnswer[\s\S]*?\{ status: 'answered', answer \}/);
  });
  it('writes the sharing flag only while sharing, so older rules keep working for everything else', () => {
    assert.match(read('src/services/callService.ts'), /\.\.\.\(state\.sharing \? \{ sharing: true \} : \{\}\)/);
  });
});

describe('the call hook', () => {
  it('follows the request document and lets the pure steps decide', () => {
    assert.match(hook, /subscribeUpgrade\(next\.id, \(request\) => onUpgradeChanged\(next\.id, request\)/);
    assert.match(hook, /nextUpgradeStep\(request, self\.uid, progress, Date\.now\(\)\)/);
  });
  it('opens no camera before the other person has agreed', () => {
    // The asker opens its camera only in the "send the offer" step, which follows the other person's "accepted".
    const asking = hook.slice(hook.indexOf('requestVideo: async'), hook.indexOf('answerVideo:'));
    assert.doesNotMatch(asking, /openCameraTrack|getUserMedia/);
    assert.match(hook, /case 'send-offer':\s*void sendVideoOffer/);
  });
  it('stops waiting after the same times the util names', () => {
    assert.match(hook, /UPGRADE_TIMEOUT_MS/);
    assert.match(hook, /OFFER_WAIT_MS/);
    assert.ok(OFFER_WAIT_MS > 0 && UPGRADE_TIMEOUT_MS > OFFER_WAIT_MS);
  });
  it('takes back a half-negotiated switch instead of leaving the call stuck', () => {
    assert.match(hook, /type: 'rollback'/);
    assert.match(hook, /const abandonSwitch = async/);
  });
  it('answers "not now" for a browser, which has no prompt', () => {
    assert.match(hook, /Platform\.OS === 'web' \|\| isVideoNow \|\| upgradeBusy/);
  });
  it('puts the screen on the video sender with replaceTrack, and checks that it took', () => {
    assert.match(hook, /sender\.replaceTrack\(result\.capture\.track\)/);
    assert.match(hook, /sender\.track !== result\.capture\.track/);
  });
  it('puts the camera back when the share ends, however it ends', () => {
    assert.match(hook, /result\.capture\.onEnded\(\(\) => void stopSharing\(\)\)/);
    assert.match(hook, /sender\.replaceTrack\(camera\)/);
    assert.match(hook, /capture\?\.release\(\)/);
  });
  it('does not call a shared screen "camera off"', () => {
    assert.match(hook, /remoteCameraOff: remoteMedia\.cameraOff && !remoteMedia\.sharing/);
    assert.match(hook, /sharing: sharingNow/);
  });
  it('redraws the video views when a stream gains its video track', () => {
    assert.match(hook, /setMediaKey\(\(k\) => k \+ 1\)/);
  });
});

describe('the group call hook', () => {
  it('sends the screen to every connection, and to anyone who joins while it is on', () => {
    assert.match(groupHook, /connections\.add\(pc\)/);
    assert.match(groupHook, /capture && track\.kind === 'video' \? capture\.track : track/);
    assert.match(groupHook, /replaceTrack\(track\)/);
  });
  it('shares only in a video call', () => {
    assert.match(groupHook, /wantedType !== 'video'/);
  });
});

describe('the call screens', () => {
  it('offer the switch on a voice call and the share on a video call', () => {
    assert.match(screen, /!isVideo && \(session\.canSwitchToVideo \|\| session\.videoStage === 'asking'\)/);
    assert.match(screen, /isVideo && \(session\.canShare \|\| session\.sharing\)/);
    assert.match(groupScreen, /isVideo && \(session\.canShare \|\| session\.sharing\)/);
  });
  it('ask the person before anything is opened, and re-attach the video views after the switch', () => {
    assert.match(screen, /<VideoSwitchPrompt/);
    assert.match(screen, /key=\{`remote-\$\{session\.mediaKey\}`\}/);
    assert.match(screen, /key=\{`local-\$\{session\.mediaKey\}`\}/);
  });
  it('show a shared screen whole, and say so over the small picture', () => {
    assert.match(screen, /objectFit=\{session\.remoteSharing \? 'contain' : 'cover'\}/);
    assert.match(screen, /sharingLabel\(true\)/);
  });
  it('take the call type from the session, so a switched call counts as video', () => {
    assert.match(screen, /const isVideo = session\.isVideo/);
    assert.match(host, /session\.isVideo \? 'video'/);
  });
});

describe('Android', () => {
  it('turns on the library\'s media projection service from the native module, by name', () => {
    assert.match(kotlin, /Function\("enableScreenCapture"\)/);
    assert.match(support, /com\.oney\.WebRTCModule\.WebRTCModuleOptions/);
    assert.match(support, /enableMediaProjectionService/);
  });
  it('declares the foreground service permission for it, in the app and in the module', () => {
    assert.ok(app.expo.android.permissions.includes('android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION'));
    assert.match(manifest, /android\.permission\.FOREGROUND_SERVICE_MEDIA_PROJECTION/);
  });
  it('calls a build without the native function "not available"', () => {
    assert.match(capture, /typeof getModule\(\)\?\.enableScreenCapture === 'function'/);
    assert.match(capture, /failure: 'unsupported'/);
  });
});

describe('the browser version', () => {
  it('has a stand-in that says "not available", and none of the new screens or prompts', () => {
    assert.match(captureWeb, /isScreenCaptureAvailable = \(\): boolean => false/);
    for (const file of ['src/app/call/[id].web.tsx', 'src/app/group-call/[id].web.tsx']) {
      assert.doesNotMatch(read(file), /VideoSwitchPrompt|canSwitchToVideo|startShare|videoUpgrade/, file);
    }
  });
  it('leaves the phone capture file out of the browser type-check, as every file with a .web twin is', () => {
    assert.match(read('tsconfig.web.json'), /"src\/services\/screenCapture\.ts"/);
  });
  it('leaves the phone\'s browser-style screen share link as it was', () => {
    assert.match(read('src/services/screenShare.ts'), /isShareStream/);
    assert.match(hook, /attachShareLink\(peer/);
  });
});
