# API.md - what SYPH needs from you

Everything the app depends on that lives outside the code: console steps, keys, services. Section 0 is the Phase 4 report (what happened, what is left for you). Sections 1 to 3 are the detail behind it.

## 0. Phase 4 report (Oct 24, 2026)

**Total money needed from you: 0.** Nothing here uses Firebase Storage, Blaze, hosting, TURN or an Apple developer account.

### 0.1 What happened

| Phase | What was done | PR | State |
|-------|---------------|----|-------|
| 1 | Push while the app is closed, for messages and calls. The sender's phone calls Expo's free push service, so there is no server | #3, #5 | Merged |
| 2 | Removed uploads (photo, video, document), voice notes, camera upload, Me-tab status and profile pictures. No file storage is used any more | #3 | Merged |
| 2.5 | Typing indicator ("typing...", "Bob is typing...") | #3 | Merged |
| Extra | Speaker / earpiece toggle in audio and video calls | #2 | Merged (confirmed present) |
| Extra | Camera off shows an opaque panel with the username instead of a frozen frame; muted-mic icon for the other person | #4, #5 | Merged |
| Extra | Stickers removed (old sticker messages stay readable) | #6 | **Open**, base fixed to `main` |
| 3 | Group voice and video calls: 4 people for video, 6 for voice, Join bar, ring and push | #7 | **Open**, waiting for your phone test |
| 4 | This report, `JOURNEY.md` and `MEMORY.md` updated | Phase 4 PR | Open |
| 5 | Live location sharing, shown on a free OpenStreetMap map. Works while SYPH is open on the sharer's phone (see 1.11) | Phase 5 PR | Built in PR #11 (`claude/phase-5-location`), then paused at your request. Do not merge #11 until you restart it in a later update. The old parked branch `claude/live-location` is superseded |

### 0.2 What I checked, and what I could not

| Checked here (on `main` + #6 + #7 merged) | Result |
|-------------------------------------------|--------|
| TypeScript (`npm run typecheck`) | Clean |
| Unit tests (`npm run test:unit`) | 138 pass |
| Relay tests (`cd server && npm test`) | 55 pass |
| Android bundle (`npx expo export --platform android`) | Builds |
| Merge of #6 and #7 onto `main` | No conflicts |

| Could not check | Why | So |
|-----------------|-----|----|
| Push actually arriving | `exp.host` is blocked from my environment | Your test, 0.3 step 8 |
| 1-to-1 and group calls, speaker routing, mute / camera-off UI | WebRTC needs phones | Your test, 0.3 step 8 |
| `firestore.rules` | The emulator cannot be downloaded here. Tests are written but have never run | Optional, 0.3 step 4 |
| Typing indicator on a device | Needs two phones | Your test |

### 0.3 What I need from you, in order

| # | Task | Where / how | Effort | Cost | Unlocks |
|---|------|-------------|--------|------|---------|
| 1 | Merge the PR for this update (Update button, location from the long-press on Send, background sharing) | GitHub. Its base is `main`: check that before merging. It also closes PR #11 | 1 min | Free | Everything below |
| 2 | Pull `main` and run `npm ci` | Command Prompt, after the merge | 3 min | Free | A clean install and EAS builds |
| 3 | Publish `firestore.rules` (changed again: location pins and `appConfig`) | Firebase Console > Firestore Database > Rules > paste > Publish (1.1) | 2 min | Free | Messages, push lookup, calls, typing, group calls. Without it, most things fail quietly |
| 4 | Run the rules tests (optional) | `cd tests/firestore-rules && npm install && npm test`. Needs Java 11+ and network for the first emulator download. Tell me any failing case | 10 min | Free | Confidence in the rules |
| 5 | Store your Firebase values in EAS, once | In Command Prompt: `copy .env .env.local`, then `eas env:push development --path .env.local`, and the same for `preview` and `production`. Do this **before** you pull the PR that stops tracking `.env`: that pull deletes your local `.env` (your `.env.local` copy stays and works for local runs). EAS skips git-ignored files, so this is how builds get the values. A build with values missing now stops at its start with a clear message instead of crashing on launch. | 5 min | Free | Builds that work |
| 6 | Upload the FCM V1 key | Firebase Console > Project settings > Service accounts > Generate new private key, then `eas credentials` > Android > Google Service Account Key for FCM V1 (1.5) | 10 min | Free | Push while the app is closed |
| 7 | Build the new Android app (new libraries, so a new APK is required) | `eas login`, then `eas build --profile preview --platform android` for an installable APK (simplest for testing), or `--profile development` for the dev client. Free plan: a monthly build limit and a queue | 15-45 min, mostly waiting | Free | Push, calls, group calls (none of them work in Expo Go), and the theme icon (#10) |
| 8 | Test on 2-3 phones | Install the APK, sign in on each, allow notifications, set battery to "Unrestricted" (Xiaomi, Oppo, Vivo, Samsung). Then the push test in 1.5, the 9-row group call checklist in 1.10 and the 8-row live location checklist in 1.11 | 30-60 min | Free | Tells me what to fix |
| 9 | Firestore TTL policies (optional) | Console > Firestore > Indexes > TTL on `expireAt` for collection groups `calls`, `candidates`, `media`, `peers`, `signals` (1.7, 1.10). Without them old call documents just stay | 5 min | Free | Tidy database |
| 10 | Giphy key (optional) | developers.giphy.com, then `EXPO_PUBLIC_GIPHY_API_KEY` in `.env` (1.2). Without it the GIF picker says "not set up". `.env` is no longer committed, but the old key is in git history: regenerate it on giphy.com if you want it private | 5 min | Free | GIFs |
| 11 | Set up the Update button | Firebase Console > Firestore Database > Data > Start collection `appConfig`, document id `latest`, fields `latestBuild` (number: the build number of the newest APK, see 1.12), `apkUrl` (string, the build's download link) and `notes` (string, optional). Repeat the edit after every new APK (1.12) | 5 min | Free | The button offering new APKs |

### 0.4 Install and build problems on `main` ("build-test", found Oct 26)

The EAS APK build kept failing. A real Android compile cannot run in the build environment (no Android SDK, and Google, Maven and Gradle hosts are blocked), so I reproduced what EAS does before the compile (clean `npm ci`, then Android prebuild) and ran `expo-doctor`. I do not have your EAS logs, so this is a diagnosis, not a confirmed cause.

| # | Problem on `main` | Why it breaks a build | Fix (PR #9) |
|---|-------------------|-----------------------|-------------|
| 1 | `npm ci` stops with ERESOLVE. `react-native-drawer-layout` needs `react-native-reanimated`, npm picks 4.7.1, which needs `react-native-worklets` 0.13.x, but `package.json` pins `^0.10.4` | EAS fails at "Install dependencies", before any compile. Your eight "fix:" commits on Oct 21-22 (worklets 0.10 to 0.13 and back) were chasing this | Pin `react-native-reanimated` to `4.5.1`, which is the version Expo SDK 57 itself lists and works with worklets 0.10.x. Worklets 0.13 was the wrong direction |
| 2 | `expo-font` is not in `package.json`. `@expo/vector-icons` and `expo-symbols` accept any version, so npm installs **58.0.9 (an SDK 58 package)** at the top level, beside the SDK 57 copy (57.0.4) inside `expo` | Gradle autolinking takes the top-level copy, so an SDK 58 native module is compiled against SDK 57. `expo-doctor` warns this causes "unexpected build errors". **The most likely reason a build fails after the install step, not proven** | Declare `expo-font` at `~57.0.4`. One copy remains |

Checked on a clean `npm ci` of the fixed branch: one `expo-font`, `expo-doctor` duplicate check passes, typecheck, unit tests, `expo prebuild` for Android, Android bundle. I also scanned the Android sources of the other native libraries (webrtc, incall-manager, async-storage, webview) for React Native classes that RN 0.86 removed, and found none.

**Not checked:** the Gradle compile, and an EAS build. If a build still fails after #9, send the log link for the failing build (expo.dev > your project > Builds > the failed one > "Run gradlew") and I will read the actual error.

Left alone on purpose, both flagged by `expo-doctor` but neither a conflict: `@react-native-async-storage/async-storage` stays at 1.24.0 (Firebase 11's Auth lists `^1.18.1` as its peer; Expo lists 2.2.0), and `react-native-worklets` stays `^0.10.4` (Expo lists 0.10.1). Also on `main`: TypeScript 6.0.3, and `@variant-systems/expo-dynamic-app-icon` (a config plugin, so it needs a native build; PR #10 makes the icon follow the theme).

`.env` is no longer committed (it is git-ignored). It holds only client-side Firebase values and the Giphy key. For local runs keep it as `.env.local`; EAS builds read the same values from EAS environment variables (`eas env:push`, see 1.2). The old values remain in git history.

**Update, Oct 27:** the APK built and installed, so the Gradle compile is fine. The next failure was a launch crash, `auth/invalid-api-key`: EAS skips git-ignored files and `.env` is git-ignored, so the build had no Firebase values. Fixed first with a `base` profile in `eas.json`, then moved to EAS environment variables so the repo holds no values.

### 0.5 Left alone on purpose

| Item | Why |
|------|-----|
| TURN server | You declined (it costs money). Some network pairs cannot connect: a 1-to-1 call ends with "failed", a group tile shows "Can't connect" |
| iOS | Dev builds and push on iPhone need the paid Apple developer account, so Android only |
| Push relay (`server/`) | Not needed: it needs an always-on host |
| Google and phone sign-in, full-history search | Section 3 |

## 1. Required now

### 1.1 Deploy the Firestore rules (do this before running the new build)

`firestore.rules` replaces the old "any signed-in user can read everything" rules.

| Step | How |
|------|-----|
| Publish | Firebase Console > Firestore Database > Rules > paste `firestore.rules` > Publish. Or `firebase deploy --only firestore:rules`. |
| Test (optional) | `cd tests/firestore-rules && npm install && npm test` - starts the local Firestore emulator (needs Java 11+ and network access for the first-run emulator download). |

**Important**
- **Sign-up and username changes need the latest rules.** They claim the name in a `usernames` registry that only the new `firestore.rules` allow. With old rules published, sign-up stops with "Could not check username availability" instead of creating a half-made account.
- Chats now use a `participantIds` field. **Conversations created by the old build do not have it and will not appear.** Recreate your test chats from the Add tab.
- The rules were written and re-reviewed by hand but **have not been executed against the emulator** (the emulator download is blocked in the build environment). Run the rules tests once; if a case fails, tell me which one.

### 1.2 Environment variables (`.env`, see `.env.example`)

| Variable | Where to find it |
|----------|------------------|
| `EXPO_PUBLIC_FIREBASE_API_KEY` | Console > Project settings > Your apps > Web app |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | same |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | same |
| `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | same |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | same |
| `EXPO_PUBLIC_GIPHY_API_KEY` (optional) | https://developers.giphy.com/ > Create an app (SDK/API). Without it the GIF picker shows a "not set up" message; everything else works. |

These ship inside the app bundle, so they are client config, not secrets. Access control is the rules files.

**Where they live now.** Local runs read `.env.local` (git-ignored). EAS skips git-ignored files, so builds read them from EAS environment variables, one set per environment (`development`, `preview`, `production`; each profile in `eas.json` names its own). Set them once from your local file:

```
copy .env .env.local
eas env:push development --path .env.local
eas env:push preview --path .env.local
eas env:push production --path .env.local
```

If you change a value, run the same commands again and answer yes to overwrite. `scripts/check-eas-env.cjs` runs at the start of every EAS build and stops it with a clear message if a Firebase value is missing.

### 1.3 Expo Go

The project is on Expo SDK 57, which matches the current Expo Go from the store. After pulling: `npm install` then `npx expo start -c --go` (the `--go` flag opens it in Expo Go).

**Startup hand-off.** The logo is removed only when nothing on screen can change afterwards: the signed-in state is known, the theme saved on the phone is read, the icon font is loaded and the first real screen (chat list, login or intro) is already open underneath, plus 0.15 s for it to be drawn (`src/utils/splash.ts`, `src/hooks/useSplashGate.ts`, `src/components/StartupStack.tsx`). Screen slide animations are off until the logo is gone, and `app.json` sets a black window background (`backgroundColor`), so no white frame can show. The 8 s limit still applies. This changes `app.json`, so it needs a new build, not a reload. **Test on the installed build, from a fully closed app, in light and dark themes:** you should see the logo, then the first screen with its icons already drawn, with no spinner, no colour change and no sliding in between. Nothing to set up and no cost.

`expo-dev-client` is installed (needed for the development build in 1.5 and 1.7). Because of it, a plain `npx expo start` now targets the development build; use `--go` whenever you want Expo Go. Expo Go cannot do closed-app push or calls.

**Splash screen.** The splash is the SYPH wordmark. `assets/images/splash-icon.png` is a white wordmark on a transparent square (the wordmark is about half the square's width, so Android 12's round splash mask never clips it). The `expo-splash-screen` entry of `app.json` shows it on black, in light and dark mode (`imageWidth` 288). It stays up until the signed-in state is known, for at least 0.7 s, and is removed after 8 s at the latest, so a stuck sign-in check cannot leave it on screen (`src/utils/splash.ts`). **Expo Go shows the app icon instead of the splash, and a development build does not reflect every splash setting, so judge it on an installed APK** (`eas build --profile preview --platform android`). To change the picture, replace `splash-icon.png` and keep the wordmark about half the square's width. Changing the splash needs a new build, not a reload. The old four-photo picture is kept, unused, as `assets/images/splash_icon_new.png`. Nothing to set up and no cost.

### 1.4 Media (removed)

SYPH no longer uploads files, so **no Firebase Storage, no bucket and no billing plan are needed**. Chats carry text and GIFs (a Giphy link, see `EXPO_PUBLIC_GIPHY_API_KEY` in 1.2). Profiles show an initial instead of a photo and have no status line.

| Left over from before | What to do |
|-----------------------|------------|
| Old photo / video / voice / document messages | They stay in the chat as a grey "Photo (no longer available)" line. Nothing to do. |
| Storage bucket or rules in the Firebase Console | Can be ignored or deleted. The app never touches them. |
| Camera and microphone permissions | Still requested, but only for audio and video calls (1.7). |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | No longer read. Delete it from `.env` / EAS secrets if you like. |

### 1.5 Push notifications while the app is closed (FR-10)

In-app toasts and unread badges work everywhere, including Expo Go. Alerts while the app is **closed** need the steps below. No server, hosting or payment is involved: when you send a message or place a call, your phone asks Expo's free push service to notify the other person's phone (default `EXPO_PUBLIC_PUSH_MODE=client`).

| Step | How | Cost |
|------|-----|------|
| Re-publish `firestore.rules` | Adds `userPush` and lets signed-in users look up one `pushTokens` entry (same as 1.1). Without it, push silently does nothing. | Free |
| Build the app (not Expo Go) | Remote push does not work in Expo Go or on simulators. `eas build --profile development --platform android` for testing, or `--profile preview` for an installable APK. iOS needs an Apple developer account. | Free (EAS free tier queues builds) |
| FCM credentials (Android) | Firebase Console > Project settings > Service accounts > Generate new private key, then `eas credentials` > Android > Google Service Account Key for FCM V1 and upload it. Guide: https://docs.expo.dev/push-notifications/fcm-credentials/ . Without this the build installs fine but no push arrives. | Free |
| Allow notifications | Both people sign in once on the new build and accept the notification permission (Android 13+ asks). The app saves the device at that point. | Free |
| Phone settings | On some phones (Xiaomi, Oppo, Vivo, Samsung power saving) set SYPH battery use to "Unrestricted" or allow auto-start, otherwise the system kills delivery when the app is closed. | Free |
| Notification icon | The small icon in the status bar and in the notification is `assets/images/notification-icon.png`, made from `favicon5.png`. Android uses only its shape (it must be white on transparent, 96x96); the status bar draws it white or grey by itself, and in the pulled-down shade it takes the `color` of the `expo-notifications` entry in `app.json` (black). Changing either needs a new APK. Without an icon Android shows the app's launcher icon instead. | Free |

**Limits of the free approach (accepted trade-offs)**
- The *sender's* phone must be online at the moment of sending. A message written offline is pushed when it finally uploads.
- Any signed-in user can read another user's device tokens (one document at a time, never a list). That is what lets a phone notify another phone without a server. A malicious signed-in user could spam someone's notifications. Fine for friends and family, not for a public app.
- On a build older than the one in 1.16.1, calls ring as a notification with the ringtone and vibration of the "Calls" channel, not as a full-screen ringing screen. Tapping it opens the chat, and the Accept / Decline screen appears if the call is still ringing (30 seconds). The newest build rings and shows the full-screen call screen even when SYPH is closed (1.16.1).
- On an older build, a caller who hangs up leaves the ring notification in the tray until it is dismissed. A second notification, "Missed voice call" or "Missed video call", follows from the caller's phone (1.7).
- Group changes (added, renamed, removed, left) do not push in this mode. New group *messages* do.
- Notification text includes the message preview. There is no hide-preview switch in this mode.
- Not yet tested on a real phone: Expo's push endpoint could not be reached from the build environment, so the first real test is yours (send a message to a second phone with the app swiped away).

**Optional relay (not needed, needs a host that stays on).** `server/` is a Node 22.9+ service that watches Firestore and pushes for everything, including group changes. Only use it if you have a free always-on host. Set `EXPO_PUBLIC_PUSH_MODE="relay"` in `.env` so the app stops sending pushes itself, otherwise every notification arrives twice. Steps and delivery rules: `server/README.md`. Needs a Firebase service-account key in `server/.env` (full database access, never commit it) and optionally `EXPO_ACCESS_TOKEN` and `PUSH_HIDE_PREVIEW=1`. Run **one** instance.

`EXPO_PUBLIC_PUSH_MODE`: `client` (default) / `relay` / `off`.

### 1.6 Offline use (NFR-07)

Nothing to set up. Firestore keeps a local cache, so chats you have already opened stay readable offline and messages you send are queued and delivered when the connection returns (they show a clock icon until then). A slim banner appears on the Chat and conversation screens while the device is offline.

### 1.7 Audio and video calls (FR-06)

1-to-1 calls (this section) and group calls (1.10). Media goes phone to phone over WebRTC; Firestore carries the handshake (`calls/{id}`). Everything else in the app works without any of this.

| Step | How |
|------|-----|
| Re-publish `firestore.rules` | It now includes `calls`, `calls/{id}/candidates` and `calls/{id}/media` (same as 1.1). Without the `media` rule, a camera turned off still looks frozen to the other person and the muted icon never appears. |
| Development build | WebRTC is a native module, so calls **do not work in Expo Go** (the call buttons explain this in a toast). `npm install`, then `eas build --profile development --platform android` or `npx expo run:android`. The camera/microphone permissions and the WebRTC config plugin are already in `app.json`. |
| Regenerate native folders | `android/` and `ios/` are git-ignored and rebuilt from `app.json` (`npx expo prebuild --clean`). EAS does this for you. |
| TURN server (optional, skipped) | Not required, and leaving it out costs nothing. Without one, calls use only the free public STUN servers: they connect on most home Wi-Fi and many mobile networks, but some pairs of networks (strict carrier, office or hotel networks) cannot reach each other and that call ends with "failed". If it ever matters, put the values in `.env`: `EXPO_PUBLIC_TURN_URLS`, `EXPO_PUBLIC_TURN_USERNAME`, `EXPO_PUBLIC_TURN_CREDENTIAL`. Optional `EXPO_PUBLIC_STUN_URLS` replaces the default Google STUN servers. |
| Ringing while the app is closed | Works through the push set-up in 1.5 (a build that has the Android "Calls" channel). |
| Optional cleanup | Calls, ICE candidates and camera-state documents carry an `expireAt` field (24 h). Firestore Console > Indexes > TTL: add a policy on `expireAt` for collection groups `calls`, `candidates` and `media` to have them deleted automatically. Without it they simply stay. |

**Behaviour**
- Ringing lasts 45 s, then the call is marked missed. A ringing call older than 75 s is ignored, so a caller whose app died never rings forever.
- A dropped connection gets 15 s to recover before the call ends.
- If you are on a call, a second caller is declined and you get a toast.
- Push notifications for calls honour the account-wide switch (Me tab > Notifications > "Mute all messages", when it is on no call alert arrives while SYPH is closed) but **not** per-chat mute.
- Leaving the call screen does not hang up any more: the call keeps running in the background (1.13). Only the hang-up button, the other person, or a lost connection ends it.

**Known limits**
- There is no native call UI (CallKit / Android ConnectionService). A call that arrives while the app is closed shows as a notification; tapping it opens the chat and, if the call is still ringing, the Accept / Decline screen appears. It will not ring like the phone app while the device is locked.
- Missed calls (1-to-1): when a ring ends unanswered (the caller hung up, or 45 s passed), the caller's phone sends a "Missed voice call" / "Missed video call" notification. It uses the messages channel (the normal message sound, not the ringtone), obeys "Mute all messages" like the ring does, and tapping it opens the chat. If SYPH is open you get a "Missed call" alert at the top of the screen instead; tapping it opens the chat. JavaScript only: no new APK. Not covered: group calls and a "missed call" line inside the chat history. If the caller's phone is offline or SYPH is closed during the ring, no notice is sent (the same trade-off as every push here).
- Muted: when the other person mutes their microphone, a small muted-microphone icon appears. In a video call it sits at the bottom-left over their video; if their camera is off, or it is a voice call, it sits on their profile circle instead. It travels in the same per-person document as the camera state (`calls/{id}/media/{uid}`), so it needs the same rules from 1.1. Your own mute is shown by the highlighted Mute button.
- Camera off: when someone turns their camera off in a video call, both screens stop showing the video. The other person sees an opaque screen with that person's username and "Camera off", and the person sees their own small preview replaced by an opaque tile with their username. The camera state travels as one tiny document per person (`calls/{id}/media/{uid}`), so it needs the rules from 1.1.
- Audio route (speaker, earpiece, earphones): voice calls start on the earpiece and video calls on the loudspeaker. The audio button on the call screen steps through what the phone can use right now: Bluetooth earphones, a wired headset, speaker, earpiece (the icon shows which). Earphones that are already connected are used automatically, and the button follows them being plugged in or paired during the call. It works the same in 1-to-1 and group calls, voice and video. It uses `react-native-incall-manager`, which is a native module, so it needs a **new development build or APK**, and it is **unverified on a device**. **Bluetooth earphones need the Android 12+ "Nearby devices" permission** (`BLUETOOTH_CONNECT`): `app.json` now declares it and the app asks once when a call starts. That permission is part of the app manifest, so it needs a new APK (the version stays 7.5.5; see 1.12 for how a new APK is offered); the button itself can go out with `eas update`, but Bluetooth stays missing on an older APK. If you tap "Not now", wired headsets, speaker and earpiece still work; allow it later in Android Settings > Apps > SYPH > Permissions > Nearby devices.
- TURN credentials in `EXPO_PUBLIC_*` ship inside the app, so anyone who unpacks it can use your TURN server. Fine for testing; for production have the relay hand out short-lived credentials instead.
- **Not verified on a device.** The signalling logic and call-state rules are unit tested (`npm run test:unit`, `cd server && npm test`), the app bundles, and the Firestore rules for calls are written but not run against the emulator. Whether audio/video actually connects on react-native-webrtc 124 with React Native 0.86 needs a real two-phone test.
- Web is not a supported target of this project (it has no `react-native-web` dependency), and calls are not available there.

**Earphone test (new build; Bluetooth earphones and, if you have them, a wired headset)**

| # | Do this | Expect |
|---|---------|--------|
| 1 | Connect Bluetooth earphones, then start a voice call | Android asks to allow "Nearby devices": Allow. Sound comes out of the earphones within a few seconds, and the audio button shows the Bluetooth icon |
| 2 | Tap the audio button | Sound moves to the speaker, then the earpiece, then back to the earphones. The icon changes each time |
| 3 | Start a video call with the earphones already connected | Sound goes to the earphones, not the loudspeaker |
| 4 | Plug in a wired headset during a call, then unplug it | Sound moves to the headset, then back to the earpiece or speaker |
| 5 | Repeat 1 and 2 in a group call | Same results |
| 6 | Tap "Not now" on the permission (clear the app's data to see it again) | The call works; Bluetooth earphones are not offered, wired ones still are |

**Missed call test (two phones, A calls B)**

| # | Do this | Expect |
|---|---------|--------|
| 1 | B closes SYPH completely. A calls B and lets it ring out (45 s) | B gets "Missed voice call" from A (after the ring notification). Tapping it opens the chat |
| 2 | Same, but A hangs up after 5 s | B gets "Missed voice call" |
| 3 | A video-calls B and hangs up | The notification says "Missed video call" |
| 4 | B has SYPH open. A calls and hangs up | The ring screen disappears and a "Missed call" alert shows at the top. Tapping it opens the chat |
| 5 | B turns on "Mute all messages", A calls and hangs up | No notification |
| 6 | B declines or answers a call | No missed-call notice |

### 1.8 Accounts: email sign-in, password reset, names (FR-01, FR-02)

There are two kinds of account, and both keep working:

| Kind | Signs in with | Password reset |
|------|---------------|----------------|
| Username-only (all accounts made before this change, and sign-ups that leave the email box empty) | Username + password (the app uses `<username>@syph.com` behind the scenes; that is not a real mailbox) | Not possible |
| Email account | The email + password | "Forgot password?" on the login screen sends a reset link |

An existing username-only account can add a real email under **Me > Account email**. Firebase mails a confirmation link to the new address and switches the sign-in email only after it is opened, so a typo cannot lock anyone out. After that the person signs in with the email.

| Step | How |
|------|-----|
| Email/Password provider | Firebase Console > Authentication > Sign-in method > Email/Password must be **enabled**. It already is if sign-in works today. |
| Re-publish `firestore.rules` | Adds the `usernames` registry and the group-activity check (same as 1.1). |
| Optional: email wording | Console > Authentication > Templates lets you edit the verification, reset and email-change messages and the sender name. Mails often land in spam until you set up a custom sender domain. |

Things to know:
- Usernames are now 3-20 letters, digits, `.` or `_`, and unique across both kinds of account. Existing usernames are not re-checked until someone changes theirs.
- A **name** (display name, up to 40 characters) can be set under Me. Contacts see it in chat lists, chat headers and user search instead of the `@username`. It is read live, so a change shows up everywhere within a few minutes. Group member lists and message senders still show usernames.
- If Firebase's "email enumeration protection" is on (the default for new projects), it refuses to switch a username-only account's hidden email when that person changes their username. The app then asks them to add a real email first. Email accounts can change their username freely.
- **Not built:** Google and phone sign-in. See section 3.

### 1.9 Typing indicator

Shows "typing…" under the name in a 1-on-1 chat and "Bob is typing…" / "3 people are typing…" in a group, while that chat is open. Nothing to set up beyond re-publishing `firestore.rules` (1.1); it works in Expo Go.

- Cost: while someone types, their phone writes one tiny document at most every 3 seconds and deletes it when they stop or send. Roughly 10 writes per typed message against Firestore's free 20,000 writes per day, so a few hundred typed messages a day is fine, thousands is not.
- It only runs while the chat is open, the app is in the foreground and the phone is online. Someone who loses signal or closes the app stops showing after about 6 seconds.
- Not shown in the chat list, and there is no switch to turn it off yet.

### 1.10 Group voice and video calls

Open a group chat: the header has a phone and a video icon. Tap one to start a call, or to join one that is already going (a "Voice / Video call in progress · 2 people in the call · Join" bar shows under the header while it runs). Members whose app is open get the full-screen Accept / Decline ring for 45 seconds; members whose app is closed get a notification (not if they muted that group, but the Join bar is still there when they open it).

| Step | How | Cost |
|------|-----|------|
| Re-publish `firestore.rules` | Adds the group call pointer on `conversations/{id}` and `conversations/{id}/groupCalls/{callId}/peers` and `/signals` (same as 1.1). Without it group calls fail with "Could not connect to the call". | Free |
| Build the app (not Expo Go) | Same as 1-to-1 calls (1.7): WebRTC is a native module. Group calls reuse the camera, microphone and audio-routing set-up, so no new permissions. | Free |
| TURN server | Skipped on purpose (hosted TURN costs money). Not needed. Without it, some people may be unable to connect to each other on certain networks: their tile shows "Can't connect" while everyone else still works. Group calls need more links than 1-to-1 (3 to 6 for 3 to 4 people), so you will notice this more. To fix it later, see the TURN row in 1.7. | Free (nothing to do) |
| Optional cleanup | Presence and handshake documents carry `expireAt` (24 h). Firestore Console > Indexes > TTL: add a policy on `expireAt` for collection groups `peers` and `signals`. Without it they stay (small). | Free |

**How it works:** every phone connects to every other phone (a "mesh"). That is why there is a limit: **4 people for video, 6 for voice**. A 5th person joining a video call is told "This call is full". Video in a group is sent smaller (480x360 at 15 fps) to keep phones cool.

**Firestore use (free daily quota is 20,000 writes and 50,000 reads):** each person writes a heartbeat every 15 seconds and about 40 handshake documents per person they connect to. A one-hour 4-person call is roughly 1,000 writes and 3,000 reads in total.

**Known limits**
- Like 1-to-1 calls, there is no native ringing screen when the app is closed: it is a notification, and tapping it opens the chat with the Join bar.
- Someone whose phone loses signal drops out of the call for the others after about 45 seconds, and can join again from the bar.
- If the last person leaves, the Join bar can linger for up to about a minute before it disappears by itself.
- Any member can end the "call in progress" marker (the rules allow any member to write it). Fine for friends, not for strangers.
- No screen sharing, no adding people mid-call from inside the call screen, and calls stay alive until everyone has left (there is no host who can end it for all).
- Leaving the group call screen leaves the call running in the background (1.13). The leave button is what ends it for you.
- **Not yet tested on real phones** (WebRTC cannot run in the build environment). The handshake logic is unit tested with fake phones, and the rules tests were written but have not been run.

**Test checklist (two to four phones, new build, same group). Please also tell me which networks each phone was on when something does not connect.**

| # | Do this | Expect |
|---|---------|--------|
| 1 | A taps the voice icon in the group | A sees "Waiting for others"; B and C get a ring (app open) or a notification (app closed) |
| 2 | B accepts, then C joins from the Join bar | Everyone hears everyone; each screen has a tile per person with names |
| 3 | A video call with 3 phones | Live video tiles; turning a camera off shows an opaque tile with that person's name; muting shows a mic-off icon on their tile |
| 4 | Speaker button, mute button | Audio switches between speaker and earpiece; others see the muted icon |
| 5 | B leaves and rejoins from the Join bar | B reconnects with A and C; no duplicate tiles |
| 6 | Fifth person tries to join a video call | "This call is full" |
| 7 | Everyone leaves | The Join bar disappears within about a minute |
| 8 | Start a call while B's app is fully closed | B gets a notification from the group; tapping it opens the chat with the Join bar |
| 9 | Put one phone on mobile data and another on Wi-Fi, then call | Shows how often STUN alone is enough. A tile saying "Can't connect" is the expected no-TURN failure, not a bug |

### 1.11 Share location (hold the send button)

**Hold the send button** in any chat (it works when the box is empty too). A "Share location" popup opens, like the one in Google Maps:

| Option | What it does |
|--------|--------------|
| Map preview | Shows where you are, so you can check before sending |
| **Send your current location** | Sends one pin. It shows on a map when tapped and never moves or ends |
| **Share live location**: 15 min, 1 hour or 8 hours | A "Live location" bubble and a "Sharing" bar appear. The people in the chat see your dot move on a map until it ends. Stop it any time from the bar or the popup |
| "Keep it going" link | Turns on sharing while SYPH is closed (below) |

The first time you hold the button a tip appears ("Hold the send button to share your location"). The old location button next to GIF is gone.

**Sharing while SYPH is in the background or closed (this update).** Android needs two things: the **"Allow all the time"** location permission and a notification that stays visible while you share ("SYPH is sharing your live location"). The first time you start a live share, SYPH explains this and, if you continue, opens the Android settings page where you pick **Allow all the time**. Come back to SYPH and sharing switches to background mode by itself. If you say no, sharing still works but pauses when SYPH is closed, and resumes when you open it again. Shares are saved on the phone, so they also continue after the app is restarted, and they end on time even if the phone was off for a while.

| Step | How | Cost |
|------|-----|------|
| Re-publish `firestore.rules` | Adds location pins and the `appConfig` document (1.1, 1.12). Without it, sending a pin or starting a share fails | Free |
| New build | Adds `expo-location` (with background and foreground-service permissions), `expo-task-manager` and `react-native-webview`: a new APK is required (`eas build --profile preview --platform android`). Not available in Expo Go | Free |
| Allow location | Each person who shares allows it once. Viewers need no permission | Free |
| Map | OpenStreetMap tiles shown with Leaflet 1.9.4 (loaded from unpkg, with an integrity check). **No API key, no billing.** The map needs internet; without it the map says so and **Open in Maps** still works | Free |
| Optional cleanup | Location documents carry `expireAt` (end of share plus 24 h). Add a TTL policy on `expireAt` for collection group `locations` (same place as 1.7) | Free |

**Firestore use (free daily quota is 20,000 writes and 50,000 reads):** the sharer's phone writes a position at most every 8 seconds, and only if it moved 10 m or after a 60-second heartbeat. A phone standing still writes about once a minute. A pin is one message write.

**Known limits**
- **Background sharing is the one part I could not test.** Android makers (Xiaomi, Oppo, Vivo, Samsung, Huawei) may still stop apps to save battery: set SYPH's battery use to "Unrestricted". If the system stops SYPH, viewers see "Last updated ... ago" after 3 minutes, and the share ends on time or when SYPH is opened again.
- Battery: a live share keeps the GPS on, so it uses noticeably more battery while it runs (up to 8 hours).
- OpenStreetMap's public tile server is meant for light use (friends and family is fine). If SYPH ever grows, change `TILE_URL` in `src/utils/mapHtml.ts`.
- One live share per chat at a time. Location messages cannot be forwarded. Everyone in the chat sees it, including everyone in a group.
- A pin shows where you were at that moment. It cannot be updated, only deleted (delete for everyone removes the position).
- Only the sharer can end a share early. Signing out stops every share.
- iOS is not set up for background sharing.

**Test checklist (two phones, new build)**

| # | Do this | Expect |
|---|---------|--------|
| 1 | A holds the send button in a chat | The "Share location" popup with a map of A's position (Android asks for permission the first time) |
| 2 | A taps "Send your current location" | A "Location" bubble appears. B taps it and sees a map with a pin |
| 3 | A holds send, picks 15 min | A "Live location" bubble and the "Sharing" bar. SYPH offers background sharing: choose Continue and pick **Allow all the time** |
| 4 | B opens the bubble | A map with A's dot and "Live · 15 min left". A notification "SYPH is sharing your live location" shows on A |
| 5 | A walks about 50 m | The dot moves on B's map within 10-20 seconds |
| 6 | A presses Home, locks the screen and walks for 4 minutes | The dot **keeps moving** on B's map (this is the background test) |
| 7 | A swipes SYPH away from recents, walks a little | Report whether it keeps updating. It depends on the phone brand |
| 8 | A taps Stop | The bubble says "Live location ended" for both and the notification disappears |
| 9 | A says no to "Allow all the time" and repeats | Sharing works only while SYPH is open, with "Last updated" on B's side while it is not |

### 1.12 Update button (Me tab)

The **App update** card sits in the Me tab, just under the sign-in email. It shows the installed version, which stays 7.5.5 for every APK: new APKs are told apart by a hidden build number instead (below). The button is grey until an update exists; then it turns active:

| Kind | When | What the button does |
|------|------|----------------------|
| **OTA update** | You changed only JavaScript, screens, text or images | "Update now": downloads in the app, then SYPH restarts. No reinstall |
| **New APK** | You added or changed a native library or permission, or want a fresh install | "Download the new version": opens the download link. The person installs it over the old app |

SYPH checks for an OTA update when the Me tab opens and when the app returns to the front (at most every 5 minutes). "Check for updates" is also under the button. In Expo Go or a development build the button says updates are off. A newer APK always wins over an OTA update.

**Publishing an OTA update (JavaScript-only changes):**
```
eas update --channel preview --message "what changed"
```
Use the channel of the build people installed (`preview` for the APK from `eas build --profile preview`). An OTA update reaches every phone whose installed app has the same `version` in `app.json` (`runtimeVersion` follows `version`), and the version never changes, so **it reaches every APK built with updates**. That is why a new APK always comes first (below): install it on every phone before you publish an update that needs its native code.

**Publishing a new APK:**

| # | Do this |
|---|---------|
| 1 | Leave `version` alone (7.5.5). Nothing to edit: `eas.json` has `autoIncrement` on the preview profile, so EAS gives every APK a higher hidden build number, and the version people see stays 7.5.5 |
| 2 | `eas build --profile preview --platform android`. When it is done, copy the download link of the APK and read its build number with `eas build:version:get --platform android --profile preview` |
| 3 | Firebase Console > Firestore Database > Data > `appConfig` > `latest`: set `latestBuild` to that build number (a number, for example `3`), `apkUrl` to the link (must start with `https://`) and optionally `notes` |
| 4 | Phones on an older build now show "Download the new version" |

**Rule of thumb:** native change (new package with native code, new permission, `app.json` plugin change) = build a new APK and set `latestBuild`. Everything else = `eas update`. Install the new APK on every phone **before** you publish an update that needs it: an update that needs new native code crashes phones still on an older APK.

**First time:** this update is itself a new APK (it adds `expo-updates`). Phones on the old APK have no Update button until they install this one, once, by hand. Android also needs a higher internal build number (`versionCode`) for every APK to install over the last one; `eas.json` sets `autoIncrement` for the preview profile, so EAS does that for you and nobody sees it. This APK's number is the one to put in `latestBuild` for it, or leave `appConfig/latest` out until a second APK exists.

**Cost and limits:** EAS Update is included in the free Expo plan and a free account cannot be charged for overage. Expo does not publish exact free limits (check expo.dev/pricing). `appConfig` is one tiny Firestore document that signed-in users read and nobody can write from the app.

**Test checklist**

| # | Do this | Expect |
|---|---------|--------|
| 1 | Open Me on the new build | "Version 7.5.5" (unchanged), grey button "Up to date" |
| 2 | Run `eas update --channel preview --message test` and reopen SYPH, then open Me | The button turns active ("Update now") |
| 3 | Tap it | Downloads, SYPH restarts, and the card shows "· update xxxxxxxx" |
| 4 | Set `latestBuild` in `appConfig/latest` to `99` (a number) with a valid https link | The button shows "Download the new version" and opens the link. Set it back to this APK's build number afterwards |

### 1.13 Calls in the background (needs a new APK)

A call now keeps going when you press Home, lock the phone, or go back to the chat. While it runs there is one ongoing notification with the name, a clock and an **End call** button; tapping it returns to the call. Works for voice, video and group calls. Nothing to set up on your side except installing a new APK.

| Step | How | Cost |
|------|-----|------|
| Build a new APK | This adds native Android code (`modules/syph-call-service`, a small foreground service) and three permissions in `app.json` (`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `WAKE_LOCK`), so an OTA update cannot deliver it. `eas build --profile preview --platform android` (the version stays 7.5.5). Until the new APK is installed, the update that carries this change still works: calls just behave as before on the old APK. | Free |
| Allow notifications | Android 13+ asks once. If it is refused the call still keeps going, but the notification and its End call button are hidden. | Free |
| Nothing else | No key, no server, no rules change. | Free |

**Behaviour**
- Going back from the call screen (Android back button or the arrow at the top left) leaves the call running. A small round bubble with the call clock floats over the other screens: tap it to return, drag it out of the way (it settles against a side edge).
- Pressing Home or locking the phone keeps the call and its audio going (the service holds the microphone and keeps the processor awake, capped at 4 hours).
- Video: Android takes the camera away from an app that is not on screen, so SYPH turns your camera off when it goes to the background (the other person sees "Camera off") and turns it back on when you return, unless you had turned it off yourself. Audio carries on.
- **End call** on the notification hangs up for you (in a group call, you leave and the others carry on). The notification disappears when the call ends for any reason.
- One call at a time, as before. Starting a second call, or opening another call's screen, shows the one that is running.
- Signing out ends the call.

**Known limits**
- **Compile-checked, not run.** The service (`CallForegroundService.kt`, `CallServiceEvents.kt`) was compiled with kotlinc 2.1.0 against the Android 34 API and has no errors; the Expo wrapper `SyphCallServiceModule.kt` could not be checked, and none of it has run on a phone. Your EAS build is the real build. If it fails, copy me the Gradle error; the module is isolated in `modules/syph-call-service/` and can be removed on its own. Everything else (screens, rules for which call is shown, camera rule, notification text) is unit tested (`tests/unit/callBackground.test.ts`) and type-checks.
- Android only. iPhones would need background modes and a paid Apple developer account (not planned).
- A call cannot be started while SYPH is in the background (Android forbids starting the microphone service from there). Accepting from the notification opens SYPH first, so that works.
- Some phones (Xiaomi, Oppo, Vivo, Samsung with aggressive battery saving) stop apps anyway. If a call drops a minute after pressing Home, set SYPH's battery use to "Unrestricted" in Android settings.
- Swiping SYPH away from the recent-apps list during a call may end it or may not, depending on the phone.
- The bubble sits under pop-ups such as the GIF picker, and hides itself on the call screens.

**Test checklist (two phones, new APK on both)**

| # | Do this | Expect |
|---|---------|--------|
| 1 | Voice call, then press Home on one phone | You keep talking both ways. A notification "Voice call in progress · Tap to return" shows with a running clock and an End call button |
| 2 | Lock the screen for two minutes | Still talking, no stutter |
| 3 | Tap the notification | Back on the call screen with the clock still running |
| 4 | Press the back button on the call screen | The chat opens, the call continues, the bubble shows the clock. Tap the bubble: back on the call. Drag it: it moves and settles at an edge |
| 5 | Press Home, then End call in the notification | The call ends on both phones and the notification goes away |
| 6 | Hang up from the call screen | The notification goes away |
| 7 | Video call, press Home | The other phone shows "Camera off", the sound continues. Come back: your video returns |
| 8 | Video call, turn the camera off yourself, press Home, come back | The camera stays off |
| 9 | Group call with three phones, one presses Home for a minute | The others still hear that person; End call makes them leave only |
| 10 | During a call, open a chat and tap its call button | The running call is shown, no second call starts |
| 11 | Refuse the notification permission (Android 13+), then call and press Home | The call keeps going; no notification |
| 12 | On an Android 14 or 15 phone, start any call | No crash. If the app closes the moment a call starts, tell me the phone model and Android version |

### 1.14 Add people to a 1-to-1 call (rules change, JavaScript only)

On a connected 1-to-1 call, an **Add people** button appears under the name. Tap it, search by username, pick one or more people and tap **Start group call**. SYPH makes a small group chat with everyone (named after the usernames), ends the 1-to-1 call, and both of you move into a group call in that chat. The people you added get the normal group-call ring and push. Both people on the call can do this.

| Step | How | Cost |
|------|-----|------|
| Publish the new rules | Firebase Console > Firestore Database > Rules > paste `firestore.rules` > Publish. One clause was added: ending an answered call may carry `movedTo` (the group chat), and only a member of that chat can write it. | Free |
| Ship the app change | JavaScript only: `eas update --channel preview`. No new APK. | Free |

**Without the new rules** the feature still works, but the other person is not moved over by themselves: their 1-to-1 call ends and the group call rings them instead (accept to join).

**Behaviour**
- Limits are the group-call limits: 4 people for video, 6 for voice, so a video call can add 2 people and a voice call 4. The sheet says how many more can be added.
- There is a short gap in sound (about a second or two) while each phone opens the group call; nothing is recorded or lost.
- If the group chat cannot be saved (offline, 10 seconds), the sheet shows an error and the 1-to-1 call carries on untouched.
- If both people press Add at the same moment, the first one saved wins and both land in its group. The other group chat stays as an empty chat you can delete.
- The ongoing call notification stays up through the move, so Android does not mute the microphone for a phone in the background.
- The new group chat is a normal group: the person who pressed Add is its creator, so only they can add or remove members later.

**Test checklist (three phones, A and B on a call, C added; rules published)**

| # | Do this | Expect |
|---|---------|--------|
| 1 | A and B on a voice call. A taps Add people, searches C's username | C is listed, A and B are not |
| 2 | Pick C, tap Start group call | A and B both land on the group call screen with the call clock going; C's phone rings |
| 3 | C accepts | All three hear each other. A group chat named "a, b, c" exists on all three |
| 4 | Repeat on a video call, add two people | The limit line says 2 more, and a third pick is refused |
| 5 | Press Home on B just before A taps Start | B is still moved into the group call and keeps its notification |
| 6 | Turn mobile data off on A, then Start group call | An error shows after about 10 seconds, the 1-to-1 call is still going |
| 7 | B presses Add people too, at the same time as A | Both end up in one group call, not two |
| 8 | Do step 2 with the old rules still published | The call still becomes a group call, but B is rung instead of moved |

### 1.15 Sounds and vibration (the phone's own sounds; needs a new APK)

SYPH has **no ringtone or message tone of its own** any more. The SYPH, Pop and Drop tones and the `.wav` files behind them are gone (`assets/sounds/`, `scripts/generate-sounds.py`, the `sounds` entry in `app.json`, and the unused `expo-audio` dependency). Everything uses what you chose in the phone's own settings, so changing a sound is done in Android, not in SYPH.

| What | Sound |
|---|---|
| An incoming call (SYPH open, in the background or closed) | The phone's **ringtone**, repeating on the ring volume (silent mode just buzzes) |
| A new message (SYPH open, in the background or closed) | The phone's **notification sound**. With SYPH open it is quieter and only ticks for the chat you are reading |
| The caller hears the usual "tu-tu" while the other phone rings | Unchanged |
| Vibration | Me tab > **Sounds & vibration** > Vibration (calls and messages). Touch feedback (a tick on send, a pulse when a call connects or ends) is a separate switch |

The Me tab card now has: Vibration, Touch feedback, a **Test** button for the call ringtone, a **Test** button for the message sound, and **Open phone sound settings** (Android's Sound settings).

**Set SYPH's sound settings (Dec 4, JavaScript only, no new APK).** Under *Call ringtone* and under *Message sound* the old grey line ("Your phone's own ringtone", "Your phone's own notification sound") is now an underlined link, **Set SYPH's sound settings**. It opens the phone's Settings app, where one of the sounds already installed on the phone is picked (SYPH has no sounds of its own):

| Link under | Opens | If the phone has no such page |
|------------|-------|-------------------------------|
| Call ringtone | The phone's **Sound settings** (ringtone list). SYPH rings calls with that ringtone, open or closed | SYPH's app settings page |
| Message sound | SYPH's own **Messages** notification page (Android 8+), where its sound is chosen | SYPH's notification settings, then the phone's Sound settings, then SYPH's app settings page |

The pages tried in order are in `utils/soundSettings.ts`; the link and fallbacks are in `components/profile/SoundsSection.tsx`. The call ringtone cannot be set per app: SYPH rings with the phone's ringtone, so that link opens the phone's list, not a SYPH-only page. The bottom button still opens the phone's Sound settings. **Checked:** 7 unit tests for the page lists and the wording, both type-checks. **Not run on a phone** (the pages are standard Android settings, but makers' versions of Android differ; a missing page falls back as above).

**Permissions:** none for the sounds. Android lets every app play the default ringtone and notification sound. What does need you is the full-screen call screen (see 1.16.1): SYPH asks for that once, after you sign in.

**An old build that receives this update** keeps working: it rings with the phone's ringtone as before. Builds before this one had per-tone message channels (`messages_pop_buzz` and so on); the new build deletes them so the phone's list of SYPH sounds does not keep showing them.

**Needs from you:** build a new APK (`eas build --profile preview --platform android`). No key, no rules change.

**Test checklist (two phones, new APK on both)**

| # | Do this | Expect |
|---|---------|--------|
| 0 | Me tab > Sounds & vibration > tap **Set SYPH's sound settings** under Call ringtone, then under Message sound | The first opens the phone's Sound settings, the second SYPH's Messages notification page; picking a sound there and coming back, Test plays it |
| 1 | Me tab > Sounds & vibration > Test (ringtone) | Your phone's ringtone plays for about 3 seconds |
| 2 | Test (message sound) | Your phone's notification sound plays once |
| 3 | Change the phone's default ringtone, press Test again | The new ringtone plays |
| 4 | B calls A while A has SYPH open | A rings and buzzes until answered; B hears the "tu-tu" |
| 5 | A switches Vibration off, B calls again | A rings, no buzz |
| 6 | B messages A while A is on the chat list | Phone's notification sound, double buzz, the usual pop-up |
| 7 | B messages A while A is in that chat | A softer sound and a tick, no pop-up |
| 8 | A puts the phone on silent, B calls | No sound, the buzz still happens |

### 1.15.1 The ring while SYPH is open: Android's own ringtone player (needs a new APK)

**What was wrong.** With SYPH open, an incoming call rang through `react-native-incall-manager`, which opens the phone's ringtone with a plain Android `MediaPlayer`. A plain `MediaPlayer` can open the ringtone only when the app may read it, and a ringtone that is a file on the phone's shared storage needs the audio-files permission (`READ_MEDIA_AUDIO`, or `READ_EXTERNAL_STORAGE` before Android 13). When it cannot, the library catches the error, writes it to the log and carries on: the call **buzzes but makes no sound, and nothing tells the app**. Answering **Not now** to the ringtone question at startup (see 1.16.1) was enough to cause it. The library also rings only if it is granted audio focus, so a refused focus request meant a silent ring too. The Test button used the same path.

**What changed.** The ring now goes through Android's `Ringtone` player (`RingtonePlayer.kt`, reached as `startRingtone` / `stopRingtone` on the native call helper). When the app cannot open the ringtone file, `Ringtone` plays it through the system's own ringtone player, which can (it is how the phone's own Settings plays one), and the ring does not wait for audio focus: other audio is asked to pause, and the ring goes ahead whatever the answer. It rings the way the library did:

| Phone is on | Ringtone | Buzz (when Vibration is on in the Me tab) |
|---|---|---|
| Sound, ring volume up | Yes, looping | Yes |
| Sound, ring volume at 0 | No | Yes |
| Vibrate | No | Yes |
| Mute (Android's "do not buzz either") | No | No |

The ring ends when the call is answered, declined or cancelled, after 3 seconds for the Test button, or after 60 seconds if nothing stops it (a call is given up after 45). If the ringtone cannot play for any reason the buzz still happens. The ring is played and buzzed as a ringtone, so Android's own Do Not Disturb and "vibrate for calls" rules should apply to it as to any ringing phone (not tried).

**An old build that receives this update** keeps working as before: the app tries the native player first, then the library's, then buzzing alone, so only a new APK gets the fix.

**What is not changed.** In the background, closed or locked, the call rings from its notification (1.16.1), as before. A web page calling a phone that has SYPH closed still needs the push gateway (see `server/`), since nothing else wakes that phone.

**Checked, and not.** `nativeBuzzPattern` (the buzz as the native side takes it) is unit tested, the type-check is clean, and `RingtonePlayer.kt` and its two new module functions compile against Android's API stubs and Expo's function signatures. **Never run on a phone.** Whether `Ringtone` really plays a ringtone from shared storage without the permission is how Android's source reads, not something tried here, so the first row of this checklist is the one that matters.

**Needs from you:** build a new APK (`eas build --profile preview --platform android`). No key, no rules change.

**Test checklist (two phones, new APK on A)**

| # | Do this | Expect |
|---|---------|--------|
| 1 | On A, with a ringtone you added yourself (a file on the phone, not a stock one), turn off SYPH's audio-files permission (Android Settings > Apps > SYPH > Permissions) or answer Not now at startup. Me tab > Sounds & vibration > Test (ringtone) | The phone's ringtone plays for about 3 seconds |
| 2 | B calls A while A has SYPH open, phone on Sound | A rings and buzzes until answered, declined or 45 s; B hears the "tu-tu" |
| 3 | A switches Vibration off, B calls again | A rings, no buzz |
| 4 | A on Vibrate, B calls | The buzz only |
| 5 | A on Mute, B calls | Nothing: no sound, no buzz (SYPH still shows the call) |
| 6 | A is playing music, B calls | The music pauses while A rings |
| 7 | B hangs up while A is ringing | The ring and the buzz stop at once |
| 8 | B calls, A answers | The ring stops, the call connects, sound is normal (earpiece or speaker as before) |
| 9 | B calls, A presses Home while it rings | The ring carries on from the notification, once (not twice) |

### 1.16 Calls over other apps (needs a new APK)

Two things, both while SYPH is **in the background but still running** (Home pressed, another app open, or the phone locked):

| What | How it looks |
|---|---|
| A ringing call opens a **full-screen call screen** over the other app or the lock screen: name, Decline and Accept. The ringtone keeps playing | A notification with Accept and Decline is posted too. With SYPH open nothing changes: the usual ring screen inside the app is used |
| A live call shows a small **floating bubble** over whatever app you are using: a squared-off pill with the phone glyph and the running clock side by side, centred on one line (it was a square with the glyph above the clock, which looked off-centre). The glyph and clock are white on a dark theme colour and near-black on a light one. Drag it, tap it to return to the call | Needs "Display over other apps". Inside SYPH the in-app bubble from 1.13 does this job and looks the same |

**Needs from you**

| Step | How | Cost |
|------|-----|------|
| Build a new APK | `eas build --profile preview --platform android`. The native module gained an activity and permissions (`USE_FULL_SCREEN_INTENT`, `SYSTEM_ALERT_WINDOW`, and for the ringtone `READ_MEDIA_AUDIO` / `READ_EXTERNAL_STORAGE`), so this cannot ship as an update | Free tier |
| Allow "Display over other apps" | SYPH asks once when the app starts (see 1.16.1) and opens the Android page. Later: Android Settings > Apps > SYPH > Display over other apps. Android never lets an app switch this on by itself | Free |
| Android 14 and newer: allow full-screen call alerts | Asked right after, the same way. Later: Android Settings > Apps > SYPH > Full-screen notifications (the name varies by phone). Android turns this off for apps it does not count as calling apps, so check it | Free |
| Some phones (Xiaomi, Oppo, Vivo, Huawei) | Also switch on "Display pop-up windows while running in the background" in the phone's permission page for SYPH. SYPH cannot open that page for you | Free |

**What it cannot do (on purpose or by Android's rules)**
- SYPH keeps nothing running while it is idle (that needs a permanent notification and costs battery). If Android has already closed SYPH, the call is rung by a small native push handler instead: see 1.16.1 (needs the newest APK; older ones get the ordinary push notification).
- Without "Display over other apps": a locked phone still gets the full-screen screen (if the full-screen switch allows it), a phone in use gets a banner with Accept and Decline instead, and there is no bubble.
- Accepting from the lock screen: Android asks to unlock before showing the call.
- An older APK that receives this update behaves as before, and does not ask for the two settings (the prompt only appears in a build that has the native call helper).
- The Kotlin compiles (checked against Android 34 stubs and a stand-in for the Expo module API) but has never run on a device.

**Test checklist (two phones, new APK on both)**

| # | Do this | Expect |
|---|---------|--------|
| 1 | B: open the new build for the first time, allow all three questions (1.16.1) | Android Settings > Apps > SYPH shows Display over other apps and Full-screen notifications as allowed |
| 2 | B presses Home. A calls B | A call screen with B's caller name opens over the home screen, ringtone plays |
| 3 | B taps Accept | SYPH opens on the call screen and the call connects |
| 4 | Repeat 2, B taps Decline | The screen goes away, A sees the call declined |
| 5 | B locks the phone. A calls B | The screen lights up over the lock screen. Accept asks to unlock, then the call connects |
| 6 | Repeat 2 while A cancels before B answers | The screen and notification disappear by themselves |
| 7 | Switch "Display over other apps" off, repeat 2 | A banner with Accept and Decline, no full-screen screen, no bubble later |
| 8 | On a live call, B opens another app | A pill with the phone glyph and a running clock side by side, both centred, appears; drag it, then tap it: back in the call |
| 9 | End the call from either side | The bubble disappears |
| 10 | Force-stop SYPH on B (Android Settings > Apps > SYPH > Force stop), A calls | Only the usual push notification (the known limit above) |

### 1.16.1 Calls and messages when SYPH is closed or in the background (needs a new APK)

Goal: a call rings with the phone's ringtone and opens a full-screen call screen, and a message plays the phone's notification sound, whether SYPH is open, in the background, or closed.

| What | How it works |
|---|---|
| Who rings | A small native push handler (`SyphMessagingService` in `modules/syph-call-service`) sees every call push first. If SYPH is **on the screen** it does nothing and the app rings its own Accept / Decline screen. In **every other case** (closed, in the background with its JavaScript still alive, phone locked) the handler rings. It asks Android whether SYPH is on the screen (`AppVisibility.kt`), not whether the JavaScript is running: a background JavaScript can be frozen or offline, which was why a call could arrive as a quiet notification. |
| Once only | When SYPH's JavaScript is alive in the background and sees the call in the database too, it asks the same native code to ring. The call rings once, whichever comes first, and the in-app ring stays silent while SYPH is in the background. |
| What rings | A call notification (Android's call style on 12 and newer, with Answer and Decline) on the ringing channel, with the phone's ringtone repeating until answered, declined, ended or 45 seconds |
| Full-screen call screen | The notification carries a full-screen intent: a locked or sleeping phone opens the call screen over the lock screen. A phone in use shows a banner with Answer and Decline unless "Display over other apps" is on: then SYPH opens the call screen at once over whatever app is open. On Android 15 an app may only start a screen from the background while it has a window showing over other apps, so SYPH puts up an invisible 1-pixel window for two seconds while it starts the screen. |
| Messages | The `messages` channel's sound is the phone's notification sound, so Android plays it with SYPH open or not. Nothing is saved on the account and the sender does not choose anything. |
| Caller gives up | The caller's phone sends a silent "call ended" push; the closed phone stops ringing and closes the call screen. |
| Accept from a closed app | Accept starts SYPH and the call connects once the app is up. |

**The permission questions (at startup, not in the Me tab).** When the app starts (about a second and a half after it is ready, whether or not you are signed in) SYPH asks for three things, one after the other, each with a short explanation and **Not now**:

| # | Permission | What happens on **Allow** |
|---|---|---|
| 1 | **Ringtone**: read audio files (`READ_MEDIA_AUDIO` on Android 13+, `READ_EXTERNAL_STORAGE` before). The ringtone or notification sound you chose can be a file on the phone, and Android needs this to play it | Android's own permission dialog |
| 2 | **Display over other apps** | Opens Android's page for SYPH; the next question comes when you are back |
| 3 | **Full-screen call alerts** (Android 14+; earlier versions always have it) | Opens Android's page for SYPH |

Each is asked **once per phone** and skipped when it is already on. A permission added in a later version is asked once on its own. Nothing is shown in the Me tab any more: the "Calls over other apps" card is gone. After the first start, change any of them in Android Settings > Apps > SYPH > Permissions (ringtone: Music and audio / Files and media; the other two under Special app access or the same page). If you press **Not now** SYPH does not ask again. Not asked while you are on a call screen, and not on iOS or web. The two settings pages are only asked for in a build that has the native call helper. Notifications keep their own question after sign-in, unchanged.

**Needs from you**

| # | Step | How | Cost |
|---|------|-----|------|
| 1 | Build a new APK | `eas build --profile preview --platform android`. Native module changes (including the new audio permissions in its manifest), a removed dependency (`expo-audio`) and removed sound files: this cannot ship as an update | Free tier |
| 2 | Re-publish `firestore.rules` if you have not since the closed-app-alerts change | It must allow `alertTokens` on `userPush` (already in the file). Nothing new in this change | Free |
| 3 | Install on both phones, open SYPH once, say yes to the three questions | The phone registers as able to ring while closed, and the switches are turned on | Free |
| 4 | Some phones (Xiaomi, Oppo, Vivo, Huawei) | Also set SYPH to "Unrestricted" battery use, allow auto-start, and switch on "Display pop-up windows while running in the background" in the phone's permission page | Free |

No new key, no billing, no server. `server/` (the optional relay) was not changed.

**Limits**
- A phone you force-stopped (Android Settings > Apps > SYPH > Force stop) receives nothing until SYPH is opened again. That is Android's rule for every app.
- Declining from the call screen while SYPH is closed only dismisses it on that phone; the caller keeps ringing until the 30 second timeout. Group calls ring for 45 seconds and then stop by themselves.
- A phone in Do Not Disturb or on silent follows its own rules, as for any app.
- An old APK keeps the ordinary call notification; a phone gets the new behaviour only on the new build.
- The Kotlin compiles against Android stubs and a stand-in for the Expo classes, but has **never run on a device**. The parts most likely to need a fix after a first real test: whether Android lets the handler's service win over expo-notifications' own (manifest priority), the 1-pixel window trick on Android 15, and the notification's full-screen intent on a phone that is in use.

**Test checklist (two phones, new APK on both)**

| # | Do this | Expect |
|---|---------|--------|
| 1 | A: open the new build for the first time (also try with a signed-out app) | Three questions in turn: ringtone (Android dialog after Allow), Display over other apps (opens the Android page; come back and the next question follows), full-screen call alerts. Me tab has no permissions card |
| 1b | A: close and reopen SYPH | No questions again. Turn one off in Android Settings > Apps > SYPH and reopen: still not asked |
| 2 | A: swipe SYPH away (closed). B calls A | The phone's ringtone repeats and the full-screen call screen opens |
| 3 | A: press Home with SYPH still in recent apps. B calls A | The same: ringtone and full-screen call screen, rung once (not twice) |
| 4 | A: lock the phone, SYPH closed. B calls A | Screen lights up over the lock screen. Accept asks to unlock, then the call connects |
| 5 | A is in another app (browser). B calls A | Call screen opens over the browser |
| 6 | Repeat 2, A taps Decline | The screen goes away; B keeps ringing until it times out |
| 7 | Repeat 2, B hangs up first | The ring stops and the screen closes by itself within a few seconds |
| 8 | A switches "Display over other apps" off, repeat 5 | A banner with Answer and Decline, no full-screen screen |
| 9 | Group call to A (SYPH closed) | Same, ends by itself after about 45 seconds if nobody joins |
| 10 | Repeat 2 with SYPH open on screen | Only the in-app ring: no second ringtone, no notification |
| 11 | B messages A (SYPH closed) | The phone's notification sound |
| 12 | Old APK on A, B calls | The ordinary push notification, as before |

### 1.17 Animated emoji (JavaScript only, nothing to set up)

An emoji-only message plays Google's animated Noto emoji, as Google Messages does. Free, no key, nothing to install. It needs the phone to be online the first time each emoji is shown (after that it is cached).

| Where it comes from | Detail |
|---------------------|--------|
| Animation files | `https://fonts.gstatic.com/s/e/notoemoji/latest/<code points>/512.webp` (GIF as the fallback), Google's font CDN |
| Which emoji have one | `https://googlefonts.github.io/noto-emoji-animation/data/api.json`, fetched once and kept for a week |
| Licence | CC BY 4.0, credited at the bottom of the Me tab. Keep that line |

**Not verified from the build environment** (it cannot reach either address), so the layout above comes from Google's published documentation and scripts. If an emoji does not animate, the app shows it big and still, so nothing breaks. To check one by hand, open this in a phone browser: `https://fonts.gstatic.com/s/e/notoemoji/latest/1f98d/512.webp` (the gorilla). It should move. If it shows an error, the address has changed and `NOTO_ANIMATION_BASE` in `src/utils/animatedEmoji.ts` is the one line to fix.

| Test | Expect |
|------|--------|
| Send only 🦍 | A big gorilla that stands up and beats its chest, looping |
| Send 😀 or ❤️ or 🔥 | The animated version of each |
| Send 😀🎉🔥 | Three smaller animated emoji in one bubble |
| Send 😀😀😀😀 (four) | Big still emoji with one bounce, no animation |
| Send 👍🏽 (skin tone) | Big still emoji with one bounce |
| Send "hi 😀" | Normal small text, no animation |
| Send 🦍 in airplane mode the first time | Big still gorilla with one bounce, then animates once back online |
| Turn on the phone's "remove animations" setting, send 🦍 | Still, no animation |
| Long-press an animated emoji | The usual message menu opens |

### 1.17.1 Long-press menu on the SYPH icon: your three recent chats (needs a new APK)

Long-pressing the SYPH icon on the Android home screen or app drawer shows your **three most recent chats** (the other person's name for a 1-on-1 chat, the group's name for a group; an icon with their initial on your theme colour). Tap one to open that chat. It follows the signed-in account: it changes as chats get new messages, and it is emptied at sign-out, so the next person on the phone never sees your chats. With no chats it shows nothing. Holding an entry and dragging it out puts it on the home screen as its own icon (Android does this for every app).

This replaces the first version of the menu (fixed entries New chat / Chats / Me), whose taps did nothing on a phone. Most likely cause: Android opens a fixed ("static") shortcut with intent flags that include "clear the app's task", which restarts SYPH's screen and loses the link, and a fixed shortcut cannot change those flags. The new entries are built from code, with their own flags, so a running SYPH just receives the link and a closed one starts with it. Not confirmed on a phone: if a tap still does nothing, tell me whether SYPH opens at all and on which screen.

**Second fix: the menu showed the right chats, but a tap opened nothing.** Most likely cause (found by reading the code; not seen on a phone, there is no device here): each entry named SYPH's main screen (`MainActivity`) directly. Changing the theme or colour switches the app icon (1.21), and Android's way of doing that turns the main screen's component **off** and an alias of it on. Android cannot open an entry that names a component that is off, and an entry published before the switch keeps naming it, so the tap goes nowhere. Now every entry opens a small never-drawn hand-off screen (`ChatShortcutActivity`), which is never switched. At the tap it looks up whichever entry point is enabled and gives it the chat's link, the same way a link from outside the app is given, so a running SYPH receives it and a closed one starts with it. A new APK is needed (native code).

| Checked here | Result |
|--------------|--------|
| The JavaScript side on the real expo-router, headless: SYPH closed, on the chat list, inside another chat, on the Me tab, the same chat twice | Opens the tapped chat every time, with the chat list underneath (Back returns to it). So the fault was not in `shortcut/[action].tsx` |
| `ChatShortcutActivity.kt` and `ChatShortcuts.kt` compile against Android 34 stubs | Yes |
| `tests/unit/shortcuts.test.ts`: entries never name `MainActivity`, the hand-off screen is declared and exported, it looks up the enabled entry point, no "clear task" flag | Pass |
| On a phone | **Not run.** If a tap still does nothing after this, send me `adb logcat -s SyphChatShortcuts` (or tell me what you see: nothing, SYPH opens on the wrong screen, or it opens and the chat does not) |

**Needs from you:** build a new APK (`eas build --profile preview --platform android`). Native code, so an `eas update` cannot add it. No key, no Firestore rules, no billing, no new package. Open SYPH once after installing; the menu fills as soon as your chats have loaded.

**How it works (for whoever changes it):** `components/ChatShortcutsBridge.tsx` (mounted in the root layout) takes the newest three conversations of the signed-in user from `useConversations`, builds the entries with `utils/shortcuts.ts` and hands them, as JSON, to `services/chatShortcuts.ts`, which calls the native module `modules/syph-call-service` (`ChatShortcuts.kt`: Android `ShortcutManager.setDynamicShortcuts`; it is in that module only because it is SYPH's one native module). Entries open `ChatShortcutActivity` (declared in the module's `AndroidManifest.xml`) with the link `syph://shortcut/chat?id=<conversation id>`; it passes the link to the enabled entry point of SYPH (`getLaunchIntentForPackage`) and closes; `src/app/shortcut/[action].tsx` waits for sign-in, then shows the chat list with the chat on top. It updates 0.6 s after a change, again each time SYPH comes to the front (Android can drop entries when the app icon is switched, and refuses updates made while SYPH is in the background), and is cleared when the signed-in user becomes none. The old fixed-menu plugin (`plugins/withAppShortcuts.js`, `assets/shortcuts`) was removed; the route still understands its `new-chat` / `chats` / `me` links, in case an older build is still installed.

**Limits**
- Android 7.1 and newer only. Older phones just show no menu. iOS is not built (needs a paid Apple developer account).
- Chat names show in the menu on the home screen. The chats are the same list as the Chats tab: chats you deleted are not in it, muted chats are.
- The launcher draws the menu: its icon shape follows the phone's launcher, and a few makers' launchers show fewer entries.
- It updates while SYPH is running. A chat that gets a message while SYPH is fully closed moves up the next time SYPH opens.
- Checked: unit tests for the ordering, names, labels, links and sign-out clearing; the Kotlin compiles against Android 34 stubs and a stand-in for the Expo classes. **Not run on a phone.**

**Test checklist (new APK, signed in, at least 3 chats)**

| # | Do this | Expect |
|---|---------|--------|
| 1 | Open SYPH, wait a few seconds, press Home, long-press the icon | Your 3 newest chats, newest first, each with an initial |
| 2 | Tap one with SYPH closed (swipe it away first) | SYPH starts and opens that chat; Back goes to the chat list |
| 3 | Open a different chat, press Home, long-press the icon, tap another chat | That chat opens (not the old one); Back goes to the chat list |
| 4 | Have someone message your 4th chat, then reopen SYPH and long-press the icon | That chat is now in the menu |
| 5 | On a live call, press Home, long-press the icon, tap a chat | The chat opens; the call bubble and call keep running |
| 6 | Me tab > pick another theme or colour (the app icon changes), press Home, long-press the new icon | Same menu |
| 6b | Right after row 6, tap a chat, both with SYPH open in the background and after swiping it away. This is the case that was broken | That chat opens; Back goes to the chat list |
| 7 | Sign out, press Home, long-press the icon | No chat entries |
| 8 | Sign in as someone else | Only their chats |

### 1.18 Read receipts: hollow bubble, avatar queue, "Read by" (JavaScript only, nothing to set up)

Implements the design in `DOC-20261107-WA0000`. No new rules to publish: the existing rule already lets a member change their own `readState` entry, and the read log lives inside it. No new package, so `eas update --channel preview` is enough.

| State of a message you sent | Bubble | Shown with it |
|-----------------------------|--------|---------------|
| Sending (offline or not yet confirmed) | Filled | Clock |
| Sent | Filled | One tick |
| Delivered (every member's phone has it) | Filled | Two faint ticks |
| Some of a group have seen it | Filled | Avatar queue only (up to 3, then "+N"), no ticks. Shown **only under the newest message you sent**; when you send another, it fades off the older one |
| 1-to-1: read. Group: everyone has seen it | **Hollow** (2 px accent outline, same readable text, no dashes) | Nothing |
| Server refused it (text messages) | Filled | Red alert beside it; tap for Try again or Delete |

Notes:
- The avatar queue is only on your newest sent message (one still sending, one that failed and one deleted for everyone do not count). Older messages that only some have seen show no queue, so their "Read by" list is not reachable.
- The hollow bubble keeps the theme's text colour so it reads on the chat background; the fill fades out over 0.25 s when the last person sees it.
- "Read by" lists only people who have seen it, newest first, each with their username (and display name under it when set) and the time they read it. Today shows the time; earlier days add the day.
- Read times come from each person's last 20 reads (`conversations/{id}.readState.<uid>.log`: `{ at, upTo }` in milliseconds). A message older than that log, or read before this update, shows that person's latest read time instead.
- A member who joined after a message was sent counts as not having seen it until they open the chat.
- There is no setting to turn read receipts off for a person, so nobody is left out of the list.

| Test (needs a group of at least three, and a second phone for each) | Expect |
|------|--------|
| Send in a 1-to-1 chat with the other phone off | Clock, then one tick when it reaches the server |
| Other phone comes online (app open, chat closed) | Two faint ticks |
| Other person opens the chat | The bubble fades to hollow, ticks gone |
| Send in a group; phone A opens the chat | Ticks replaced by A's avatar under the bubble |
| Phone B opens the chat | A and B overlap; tap them: "Read by" lists both with times, newest first |
| Phone C opens the chat (last one) | Avatars shrink away and the bubble goes hollow |
| In "Read by": tap X, tap outside, drag down | Each closes it |
| Add a fourth reader, then a fifth | Three avatars and then "+1", "+2" |
| Have another phone remove you from a group while this phone still has the chat open, then send a text | Red alert beside the bubble (the server refuses non-members); tap it for Try again / Delete |
| Light theme (Monochrome), dark theme (Cyber) | Outline and text readable on the background in both |

### 1.19 Faster GIF picker (JavaScript only, nothing to set up)

The picker used to ask Giphy for trending only after you opened it, then download 30 full-size GIFs at once. Now:

| What | How it helps |
|------|--------------|
| Trending is loaded when a chat opens, and the first 8 pictures are downloaded to the phone | The picker opens with GIFs already on screen. Done at most once every 10 minutes, however many chats you open |
| Searches are remembered for 10 minutes (last 30 searches) | A search you did before shows instantly; an older one shows at once and refreshes quietly |
| Smaller files: the 200 px wide WebP from Giphy (GIF only when Giphy has no WebP) | Smaller than the GIF (Giphy lists the size of each file), and still animated on both phones |
| A tiny still of the first frame shows while the animation downloads | The grid fills in at once instead of showing blank boxes |
| The GIF you send is the same file the picker showed | It is already on the phone, so your bubble appears without waiting |
| Lighter grid (renders a few rows at a time) and one request when the same search is asked twice | Smoother scrolling, fewer Giphy calls |

Notes:
- No new package and no rules change: `eas update --channel preview` is enough. `expo-image` was already in the app.
- A Giphy beta key allows **100 requests an hour**. The remembered results keep normal use far under that. If Giphy ever answers "busy" the picker says so and works again a few minutes later.
- Costs a little mobile data when a chat opens (about 8 small GIFs, once every 10 minutes at most). To change it, edit `PRELOAD_COUNT` or `GIF_CACHE_TTL_MS` in `src/utils/gifs.ts`.
- New GIF messages are stored as WebP links (`mimeType` `image/webp`). Old GIF messages, and phones that have not updated yet, show them fine.
- Without a Giphy key nothing changes: the picker still says "GIF search is not set up", and no requests are made.

| Test | Expect |
|------|--------|
| Open a chat, wait 2 seconds, tap GIF | The grid is already full and animating |
| Close the picker, open it again | Same GIFs at once, no spinner |
| Search "cat", clear it, search "cat" again | The second time is instant |
| Open the picker with mobile data off, then turn it on, close and reopen the picker | The picker shows an error first, then GIFs once online |
| Pick a GIF | The bubble appears already animating |
| Another phone on the old build receives it | The GIF shows and animates |

### 1.20 Contact profile screen: tap their name in a chat (publish the rules; no new APK)

In a 1-on-1 chat, tap the name at the top. A profile screen opens:

| Part | What it shows |
|------|---------------|
| Avatar, name, @username | Theirs, from the public profile |
| Email | The email they have shared in this chat (below) |
| Call history (scrolls) | Every audio and video call between the two of you, newest first: Outgoing / Incoming, audio / video, how it ended (Answered with how long, Missed, No answer, Declined, Cancelled) and the day and time, for example "Today, 9:41 AM" or "Saturday, 31 Oct, 9:41 AM". A call you did not get to answer is drawn in the warning colour |

Group chats are unchanged: tapping the group name still opens the group info. The browser version has its own screens and does not link here.

**Where the email comes from.** Nobody's email is in the public profile (`users/{uid}`, which every signed-in account can read), and Firebase does not let one account read another's sign-in email. So each phone writes its owner's email into the chats they share, at `conversations/{id}/contacts/{uid}`. Only the two people in that chat can read it, and each can write only their own (`firestore.rules`). It is written when the chat is opened, once per chat, and again only if the email changes. What you may see under Email:

| Shows | Meaning |
|-------|---------|
| The email | They have opened this chat on a build with this feature |
| Not shared yet | They have not opened this chat on the new build yet. It fills in the first time they do |
| No email added | Their account is username-only (no real email). They can add one in the Me tab |
| Could not load | The rules are not published yet (below), or no connection |

**Call history.** Read from the `calls` documents between the two of you, live, with no new index. A call the optional TTL policy has deleted (1.7 and item 9 of the setup list, 24 hours) is gone from the log, so **leave the TTL policy on `calls` off if you want the history to last**. A call still marked "ringing" after 2 minutes (a phone that died mid-call never wrote the end) is shown as missed.

| # | What you need to do | How | Cost |
|---|---------------------|-----|------|
| 1 | Publish the new rules | `npx firebase-tools deploy --only firestore:rules --project syph-3c8be`, or paste `firestore.rules` into Console > Firestore > Rules > Publish. Without it the email shows "Could not load" and nothing else breaks | Free |
| 2 | Ship the app | JavaScript only: `eas update --channel preview` reaches phones that already have a recent build. A build older than the Nov 15 one needs the new APK anyway | Free |

| Test | Expect |
|------|--------|
| A opens the chat with B, taps B's name at the top | Profile opens with B's avatar, name and @username. Email says "Not shared yet" |
| B opens the chat with A once, then A reopens B's profile | B's email appears (or "No email added" for a username-only account) |
| A calls B (audio) and B answers, talk 20 seconds, hang up | A row "Outgoing audio call, Answered, 20 sec" with today's day and time appears at the top without leaving the screen |
| B video-calls A and A declines, then B calls again and A lets it ring out | "Incoming video call, Declined" then "Incoming audio/video call, Missed" in the warning colour |
| Scroll the call history with many calls | Only the list scrolls; avatar, name and email stay in place |
| Tap the name in a group chat | The group info opens, as before |
| Back button on the profile | Returns to the chat |

### 1.21 Colour wheel and icon hue (Me tab; the wheel is JavaScript, the icons need a new APK)

Me tab > **Accent colour**: a ring of hues. Drag around it, or tap it; lifting the finger applies the colour.

| Part | What it does |
|------|--------------|
| The wheel | Hue 0 at the top, growing clockwise. A square marker and the swatch in the middle follow your finger. Touching the middle does nothing |
| What takes the colour | The accent: buttons, your message bubbles, the active tab, links, switches, the chat shortcuts' icon colour and the call bubble. The text on top of it turns black or white, whichever reads better. Backgrounds and normal text stay the theme's own |
| Dark and light themes | The same hue is made brighter on a dark theme and deeper on a light one, so it stays readable. The ring shows the colours you will really get. Tests check every hue: at least 5:1 contrast on black and 7:1 on white (`utils/accentColor.ts`) |
| Going back | **Use the theme's own colour** under the wheel, or tap any theme above it (a theme means that theme as designed, so it drops the hue) |
| The launcher icon | **12 icons for each of the 6 themes** (72), one every 30 degrees (`assets/images/hue-icons/`: `hue000.png` to `hue330.png` for Cyber, `monochromehue000.png`, `candyhue000.png`, `oceanhue000.png`... for the others), the SYPH logo painted with the same accent as the app *on that theme* (a hue is brighter on a dark theme and deeper on a light one, so Monochrome and Candy get their own reds, greens and blues) and on that theme's own icon background. The wheel's hue picks the closest one of the theme that is on. Android swaps the icon **when you leave the app**, the same way the six theme icons already change. With no hue, the theme's own icon is used as before |
| Saved | On the phone (`syph.accentHue`) and on your profile (`users/{uid}.accentHue`, `null` for none), so a new phone or a reinstall gets it back. Applied once at sign-in, like the theme. The phone's copy of the profile is now updated with every theme or colour change, so the next start does not put the previous choice back |
| Where | Phone only. The browser keeps its parchment colours and has no wheel |

| # | What you need to do | How | Cost |
|---|---------------------|-----|------|
| 1 | Build a new APK | `eas build --profile preview --platform android`. The icons are new Android launcher aliases, so an `eas update` cannot add them (the 60 icons for Monochrome, Candy, Ocean, Forest and Sunset are new since the first 12 of Cyber). The version stays 7.5.5 | Free tier |
| 2 | Nothing else | No key, no rules change (you may already write your own profile), no billing | Free |

Install the APK on a phone **before** sending it the update. If an update with the wheel reaches a phone that still has the older APK, the wheel recolours the app but the icon stays the default one (Android has no icon of that name). The phone asks Android which icon is really set each time SYPH starts, so it fixes itself after the new APK is installed.

**To change the colours or the logo:** edit `accentForHue` in `src/utils/accentColor.ts` or replace `assets/images/Cyber.png`, or a theme's own icon (`assets/images/Ocean.png`...), then run `python3 scripts/make-hue-icons.py` (needs Python with Pillow and numpy, and Node 22.18 or newer) and commit the new pictures. A new theme needs its icon, a line in `THEME_IS_DARK` (`utils/appIcon.ts`) and its 12 entries in `app.json`; the tests say which is missing.

**Dec 5, wheel icons for every theme:** before, the 12 wheel icons were Cyber's (bright accents on black) whatever theme was on, so on Monochrome the app turned a deep red while the icon turned bright red on black. Now Monochrome, Candy, Ocean, Forest and Sunset each have their own 12. Cyber's 12 are unchanged. Checked: the generator rerun leaves Cyber's pictures pixel for pixel the same; the new ones were looked at as a sheet; the tests check names, `app.json`, the colours and that `THEME_IS_DARK` matches each theme's own `isDark`. **Needs a new APK, not run on a phone.** The Android prebuild was not run (no packages in this session).

**Checked:** type-check, 621 unit tests (hue to colour for all 360 hues, contrast, hue to icon, wheel geometry, profile copy, `app.json` and the icon list agree), the Android bundle, and the Android prebuild, which writes all 18 icon aliases and 12 new icon pictures. The wheel was drawn and driven with a mouse in a browser (turning, dragging, tapping the middle). **Not run on a phone.**

| Test (new APK) | Expect |
|----------------|--------|
| Me tab, scroll to Accent colour | A ring of colours, a swatch saying "Theme" in the middle, no reset button |
| Touch the ring at the right (3 o'clock) | The marker jumps there and the swatch shows 90 and a green; on release the buttons, your bubbles and the active tab turn that green |
| Drag slowly around the ring | The marker and swatch follow. The rest of the app changes only when you let go. The Me tab does not scroll while your finger is on the ring |
| Touch the middle swatch | Nothing happens |
| Press Home, look at the launcher | After a moment the icon is the colour closest to your pick |
| Pick red, then blue | The icon follows each time you leave the app |
| Choose Candy or Monochrome (light themes), then pick yellow | The accent is a deep olive, not a pale yellow, and the button text is white and readable |
| Tap **Use the theme's own colour** | Back to the theme's accent, the swatch says "Theme", the icon goes back to the theme's |
| Pick a hue, tap a theme above | The hue is dropped and the theme's own colours return |
| Pick a hue, close SYPH completely and reopen it | The colour is still there with no flash of the old one |
| Sign in on a second phone with the same account | It starts with the same colour, and its icon follows once it has been opened and left |
| Chat list shortcuts (long-press the icon) | Their icon colour follows the accent |

### 1.22 Android adaptive icon: the four people (needs a new APK)

The default Android icon (the adaptive icon: a foreground and a background picture, `app.json` > `android.adaptiveIcon`) is now the picture of the four people that used to be the splash image (`assets/images/splash_icon_new.png`). Before, the foreground, the background and the monochrome file were one and the same SYPH logo, so the launcher showed a single logo cut off by its mask.

| Layer | What it is now |
|-------|----------------|
| Foreground (`android-icon-foreground.png`) | The picture, 700 of the 1024 pixels, centred on a transparent canvas. It fills the visible circle or rounded square, and all four faces lie well inside it. Only the outer corners of the picture are cut by a round mask |
| Background (`android-icon-background.png`) | The same picture, blurred and darkened. It shows only at the edges while the launcher moves or zooms the icon |
| Fallback colour | Black (it was pale blue) |
| Monochrome (Android 13 themed icons) | **Not changed.** It is still the old logo file, an opaque square, so a phone with themed icons turned on shows a plain block for SYPH. Say if you want a proper one |

**Where you will see it, and where you will not.** This is the app's own icon: Settings > Apps > SYPH, the install and uninstall screens, and the home screen until the first colour or theme icon is applied. The theme icons (six) and the colour wheel's icons (12, 1.21) are separate launcher entries that take the home screen over once you have signed in and left the app, and they still show the SYPH logo. So on the home screen you will usually keep seeing the logo. If you want the four people there too, the theme and wheel icons would have to use the picture as well, which ends colour-matched icons: tell me and I will do that.

| # | What you need to do | How | Cost |
|---|---------------------|-----|------|
| 1 | Build a new APK | `eas build --profile preview --platform android`. The icon is part of the app, so an update cannot change it. The version stays 7.5.5 | Free tier |

To change the picture, replace `assets/images/splash_icon_new.png` and run `python3 scripts/make-adaptive-icon.py` (needs Python with Pillow).

**Checked:** four unit tests (both layers exist, they are different files, both square and the same size, the foreground has transparency), the Android prebuild (writes the adaptive icon with all layers), and a mock-up of the icon under a circle and a rounded-square mask at the size Android uses (all four faces visible). **Not run on a phone.**

| Test (new APK) | Expect |
|----------------|--------|
| Install it on a phone that never had SYPH and look at the launcher before signing in | The four-people icon, all four faces visible, in your launcher's shape |
| Settings > Apps > SYPH | The same icon |
| Sign in, press Home, wait a moment | The home screen icon turns into the theme's logo icon (or the colour wheel's): expected, see above |
| A launcher with round icons and one with rounded squares | All four faces visible in both |

### 1.23 Tappable links in messages (JavaScript only, nothing to set up)

Web links in a text message are now underlined and can be tapped. Messages sent before this update become tappable too: nothing is stored, the links are found when the message is drawn.

| You tap | What happens |
|---------|--------------|
| A YouTube video or Short link | The in-app pop-up player from section 4 (close with X, a tap outside or Back; "Open in YouTube" is in it) |
| Any other link | Opens outside SYPH: in the phone's browser, or in the app that handles that address (Maps, Instagram, ...) |
| A link the phone cannot open | A toast: "Could not open the link", with the address |
| A link and hold | The normal message menu (reply, delete), the same as holding the rest of the bubble |

A message with a YouTube link keeps its card under the text (section 4); tapping the link always opens the pop-up, while the card opens it only when it has a preview (otherwise it opens YouTube).

**What counts as a link.** It is strict on purpose, because a wrong guess turns ordinary words into links.

| Written | Link? |
|---------|-------|
| `https://example.com/a?b=c#d`, `http://localhost:3000/x` | Yes |
| `www.example.com` | Yes, opened over `https://` |
| `youtube.com/watch?v=...`, `bit.ly/3x`, `google.co.in/search?q=a` | Yes: an address without `http` or `www` needs a common ending in lower case (`com org net edu gov io co in app dev ai xyz info biz tv gg ly me us uk ca au de fr jp link site online store tech page cloud blog news live chat`). Others, such as `.pk`, need `http://` or `www.` in front |
| `see https://a.com/x.` / `(https://a.com/x)` | Yes, without the full stop or the bracket that belong to the sentence. A bracket the link opened itself stays (`.../Foo_(bar)`) |
| `https://a.com,https://b.org` | Two links |
| `e.g.`, `file.txt`, `7.5.5`, `3.14`, `Done.In`, `hello.World`, `me@example.com` | No |
| `javascript:`, `ftp://`, `tel:`, `file:`, `intent:`, `mailto:` | No. Only `http` and `https` are ever made tappable |

SYPH does not check where a link leads (that needs a paid scanning service); the browser opens it as written, so it is the same as any link someone sends you. Phone numbers and email addresses are not made tappable. The pirate-map web version is unchanged (its messages are still plain text).

| # | What you need to do | How | Cost |
|---|---------------------|-----|------|
| 1 | Send the update | `eas update --channel preview --message "Tappable links"`. No new APK, no rules change, version stays 7.5.5. The YouTube pop-up needs the web view that is already in the APK from section 4 | Free tier |

Code: `utils/linkify.ts` (finds the links, no imports), `components/chat/LinkedText.tsx` (underline, tap, long-press, pop-up or browser), one line changed in `components/chat/MessageContent.tsx`.

**Checked:** 18 unit tests for the link finder (every row above, trailing punctuation, brackets, two links in one message, upper-case schemes, and that the pieces always add up to the original text), both type checks, and the whole unit suite (672 tests). **Not run on a phone.**

| Test (after the update) | Expect |
|-------------------------|--------|
| Send `https://example.com` | Underlined; tapping opens the browser on it |
| Send `see www.wikipedia.org, thanks` | Only `www.wikipedia.org` is underlined; the comma and "thanks" are not |
| Send `bit.ly/abc and example.com/page` | Both underlined, both open |
| Send `watch https://youtu.be/dQw4w9WgXcQ` | The link is underlined; tapping it opens the pop-up player, and the card below does the same |
| Send `e.g. file.txt, v7.5.5 and me@example.com` | Nothing underlined |
| Hold a link | The message menu appears (it does not open the link) |
| Tap a link in a message you received, and in one from before the update | Both work |
| Turn on airplane mode, tap a plain link | The browser opens its own offline page, or a toast says the link could not be opened |

### 1.24 Silhouettes, and Edges & angles (Me tab; JavaScript, but a new APK is needed for the drawing package)

Two new sections in the Me tab, below **Accent colour**. They let each person choose how the parts of the app are shaped on their own phone. The default is what the app always looked like: sharp squares.

**Silhouettes** gives six groups of parts one outline each (Square, Circle, Hexagon, Pentagon or Custom):

| Group | What it covers |
|-------|----------------|
| Profile avatars | The initial avatars in the chat list, chats, contacts, call screens and the Me tab |
| Message bubbles | Sent and received bubbles (text, reply quote, GIF, location) |
| Buttons | Every button and icon button |
| Text fields | Sign-in, search, message box and every other input |
| Cards and pop-ups | Sheets, pop-ups, link cards, toasts |
| Badges and chips | Day chips, unread counts, small labels |

**Edges & angles** is shared by all groups:

| Setting | Range | What it does |
|---------|-------|--------------|
| Sides | 3 to 12 | How many sides a part set to **Custom** has. Hexagon and Pentagon keep 6 and 5 |
| Corner softness | 0 to 100, steps of 5 | 0 is razor sharp. On a square it rounds the corners (100 on an avatar is a circle); on a polygon it curves every corner |
| Tilt | 0 to 355 degrees, steps of 5 | Turns polygons clockwise. A pentagon points up, a hexagon has pointed left and right ends |
| Back to sharp squares | button | Resets every group, sides, softness and tilt |

How a part is drawn: a **square** or a **circle** is an ordinary rectangle with a corner radius (cheap, nothing new). A **polygon** is drawn as a picture (an SVG outline) behind the part's own content. On a square part (an avatar) it is one whole polygon. On a wide part (a bubble, a button, a field) the two ends are joined, so a hexagon becomes a long hexagon with pointed ends. On a big part (a card) it is a rectangle with cut corners. The part keeps its size, padding and border, so nothing moves; text parts get a few points of extra side padding so text clears the cut corners. Images and other full-bleed content are not clipped to the polygon.

| Where | Detail |
|-------|--------|
| Saved | On the phone (`syph.shapes`) and on your profile (`users/{uid}.shapes`, `null` for the plain look), applied once at sign-in like the theme, so a new phone starts with the same look. The phone's copy of the profile is patched on every change. No rules change (you may already write your own profile) |
| Web | Phone only. The browser keeps its parchment look |
| Code | `utils/shapeSettings.ts` (settings, ranges, what a group resolves to, corner radius, padding), `utils/shapeGeometry.ts` (the polygon maths and SVG path), `hooks/shapeContext.tsx` (state, storage, profile), `components/shapes/Shaped.tsx` (`Shaped` and `ShapedPressable`, drop-in `View` and `Pressable`) |
| New code rule | Write a new part as `<Shaped group="...">` or `<ShapedPressable group="...">`, never with a fixed `borderRadius` (section 5) |

| # | What you need to do | How | Cost |
|---|---------------------|-----|------|
| 1 | Build a new APK | `eas build --profile preview --platform android`. The outlines use `react-native-svg` (the version bundled with Expo SDK 57, 15.15.4), which is native code, so an `eas update` alone cannot add it. Version stays 7.5.5 | Free tier |
| 2 | Install it on every phone, then send the update | `eas update --channel preview`. Install the APK first: an update that uses the drawing package on an old APK would fail to load | Free tier |
| 3 | Nothing else | No key, no rules change, no billing | Free |

**What follows the choice, and what does not.** Every avatar, bubble, button, text field, card and badge drawn by the phone app takes its group's outline, in every screen: sign-in and register, onboarding, chat list, Add tab, Me tab (including Name, Account email, App update, Sounds and Accent colour), chat (bubbles, input, link cards, location bubble and sheets, message menu, day chips, GIF and forward pickers), contact profile, group info, add-people, the three call screens (1-to-1, group and the in-app incoming call), call buttons, tiles and the return bubble, and toasts. These stay as they are, on purpose:

| Part | Why |
|------|-----|
| The tab bar | Drawn by expo-router, not a part SYPH can outline |
| Bottom sheets and pop-ups that touch the screen edge (Read by, message menu, location sheet, video pop-up frame) | A cut corner would leave a gap against the edge. Everything inside them (buttons, fields, avatars, rows) does follow |
| Video and map areas, the colour wheel | They are pictures, not outlined parts. A polygon is drawn behind a part and does not clip its children |
| The reply quote inside a bubble | It is a strip with a coloured left bar, which only works as a rectangle |
| The Silhouettes and Edges & angles sections themselves (their cards, tiles, sliders) | They stay rectangular so the settings are always easy to read and reach, whatever outline is chosen |
| Status dots, switches, spinners, dividers | Not parts of those six groups |
| The browser version (`*.web.tsx`, `CallPlank`, `DesktopShell`) | Has no theme or outline features at all. Its Me page has no Accent colour, Silhouettes or Edges & angles; `hooks/shapeContext.web.tsx` and `components/shapes/Shaped.web.tsx` make every shared part (sheets, viewers, the incoming-call box) a plain square `View` / `Pressable`, with no provider, no storage, no sync and no SVG, the same way `themeContext.web.tsx` pins the parchment. The choices saved on the profile are left for the phone |
| The full-screen incoming-call screen and floating bubble over other apps (native Kotlin) | Native code; they stay square |

A bubble that is a polygon changes its fill at once when it turns hollow (read) instead of fading, and a polygon part does not show a pressed fill (only the opacity change). Both are because the polygon is drawn as one picture behind the part.

**Checked:** both type-checks, the whole unit suite (737 tests, all pass; 64 of them are for this feature: 17 settings, 22 geometry, 9 style resolution, 9 slider, 7 for the browser stand-ins), the Android bundle (`react-native-svg` bundles) and the browser export (the pages for the browser contain no outline sections; the phone's Me screen is listed in the router's file table, as every phone screen is, but the browser renders `me.web.tsx` instead). A review of the pull request that first carried this work found two test files that failed (the slider tests were written for a different test runner, and the profile cache tests did not know the new `shapes` field); both are fixed. **Nothing here has run on a phone**, and the layout of polygons around real text has only been checked by the geometry tests, not by eye on a device.

| Test (new APK, sign-in not needed for the first rows) | Expect |
|------------------------------------------------------|--------|
| Me tab, scroll below Accent colour | Two sections, **Silhouettes** and **Edges & angles**. All six groups say Square and the app looks as before |
| Silhouettes: set Profile avatars to Hexagon | The sample becomes a hexagon with pointed left and right ends. The chat list, chat and Me tab avatars follow at once. Pentagon points up |
| Set Message bubbles to Hexagon | Both bubbles become long hexagons. Text is not touched by the corners. A read message in a 1-to-1 chat goes hollow (outline only) |
| Set Message bubbles to Circle | Bubbles become pills. Long messages stay readable |
| Edges & angles: set a group to Custom, drag Sides from 3 to 12 | That group's outline gains a side with each step. Hexagon and Pentagon do not change |
| Drag Corner softness to 100 | Squares round off (an avatar becomes a circle); polygons get curved corners. The rest of the app changes when you lift your finger |
| Drag Tilt | Polygons turn. Squares and circles stay upright |
| Tap the minus and plus buttons next to a slider | One step each; the Me tab does not scroll while a finger is on a slider |
| Set Text fields to Hexagon, open Name and Account email | Those fields are hexagons too, and still type normally |
| Set Buttons to Circle, open a call | The call buttons and the incoming-call Accept and Decline are round |
| Tap **Back to sharp squares** | Everything is a sharp square again; the button disappears |
| Close SYPH completely and reopen it | The choice is still there, with no flash of the plain look |
| Sign in on a second phone with the same account | It starts with the same outlines |
| Use the browser version | Unchanged parchment look: the Me page has no Accent colour, Silhouettes or Edges & angles, and every sheet and button is a sharp square whatever the phone has chosen |

### 1.25 Swipe to switch tabs (phone only; JavaScript only, no new APK, nothing to set up)

Swipe sideways anywhere on Chat, Me or Add to move to the next or previous tab. The tab bar buttons work exactly as before. It ships with `eas update` (no new package, no new permission, no Firebase change).

| Gesture | Result |
|---------|--------|
| Swipe left | Goes to the next tab (Chat, then Me, then Add) |
| Swipe right | Goes back to the previous tab |
| Swipe right on Chat, or left on Add | Nothing (no wrap-around) |
| A short, quick flick (about 28 px at speed) | Switches, like a long drag (56 px) |
| A short, slow drag, a mostly up or down drag, a diagonal drag | Nothing; the page scrolls as before |
| Tap, long-press (message menu, send button) | Unchanged |
| Switching with the keyboard open | The keyboard closes, then the tab changes |

**The switch fades (Dec 3).** The new tab fades in over the old one in 280 ms, easing in and out (slow start, quicker middle, soft landing), instead of jumping. A tap on the tab bar fades the same way, so the two never feel different. It is not a page that follows your finger: the fade starts when you let go. With the phone's "remove animations" setting on, tabs switch instantly. JavaScript only, so it ships with the same `eas update`. A swipe that starts on a button or a list row cancels that touch and switches tab, so it never also presses the button.

| Fade detail | Value |
|-------------|-------|
| Length and easing | 280 ms, `Easing.inOut(Easing.ease)` (`TAB_FADE_MS` in `utils/tabFade.ts`) |
| Look | A cross-fade that never lets the background flash: the new tab rises quickly on top while the old one holds its opacity longer, so together they always cover at least 93% (a plain cross-fade leaves a quarter showing through in the middle) |
| Thread | The navigator's own animation, on the phone's native animation thread, so a busy screen does not make it stutter |
| First visit to a tab | The tab is built the first time it is opened (lazy), so that one fade can be a little less smooth on a slow phone. Later switches are smooth |
| To change it | `TAB_FADE_MS` for the length, the curve in `tabFadeOpacity` (`utils/tabFade.ts`), the easing in `hooks/useTabMotion.ts`. To slide, rise, zoom or flip instead, pick a style in Me > Animations (1.26) |

| Where | Detail |
|-------|--------|
| The colour wheel and the sliders in the Me tab | They keep their own drags and refuse to give a touch up, so dragging them sideways never changes tab |
| Text boxes | Selecting text by dragging is unchanged |
| Swipe-to-reply on a message (inside a chat, not a tab screen) | Unchanged; the chat is not one of the three tabs |
| The browser version | Not included (it has its own layout and no swipe) |

How it works: React Native's own `PanResponder` (`hooks/useTabSwipe.ts`), set on every tab screen by the tab navigator's `screenLayout` (`components/SwipeTabs.tsx`, `app/(tabs)/_layout.tsx`). The rules and numbers are in `utils/tabSwipe.ts` (`TAB_SWIPE_START` 16, `TAB_SWIPE_DOMINANCE` 2, `TAB_SWIPE_TRIGGER` 56, `TAB_SWIPE_FLICK_DISTANCE` 28, `TAB_SWIPE_FLICK_SPEED` 0.5). It is claimed ahead of the part under the finger, like swipe-to-reply. `PanResponder` counts distance from the moment it takes a gesture, so the few pixels moved before that are added back and the numbers mean how far the finger really moved.

**Checked:** both type-checks, the whole unit suite (11 new tests for the rules), the Android bundle, and a browser test of the gesture with the real component (15 checks: swipes both ways, ends do nothing, short or slow or vertical or diagonal drags do nothing, taps still press, a swipe starting on a button switches without pressing it, the real colour wheel keeps its drag, a quick short flick switches). **Nothing here has run on a phone.** The browser test uses React Native Web's version of the touch system, so scrolling lists on a real phone (the chat list) is the part to check by hand.

**Checked for the fade:** both type-checks, 12 new unit tests (`tests/unit/tabFade.test.ts`: the curve, that nothing shows through while the tabs swap, the options are wired into the layout and the browser layout is untouched), and the real expo-router tab navigator run headless with the fade options, sampled every 35 ms: Chat to Me, Me back to Chat and Chat to Add (skipping Me) all gave the same eased curve (new tab 0, 0.09, 0.29, 0.52, 0.75, 0.90, 0.97, 1.00 and the old one the mirror image, done by 280 ms). That run had the animation driven from JavaScript (jest cannot run the native thread); on a phone the same animation runs natively. **Not run on a phone**, so how smooth it feels on a real screen is yours to judge.

| Test (phone, after `eas update`) | Expect |
|----------------------------------|--------|
| On Chat, swipe left | Me opens. Swipe left again: Add opens |
| On Add, swipe left | Nothing happens |
| Swipe right from Add, then from Me | Back to Me, then Chat. On Chat, swipe right does nothing |
| Scroll the chat list up and down | It scrolls; the tab does not change, even if your finger drifts a little sideways |
| Start a swipe on a chat row | Tab changes and the chat does not open |
| Me tab: drag the colour wheel, and any slider, sideways | They move; the tab stays |
| Me tab: swipe on empty space or on a section card | Tab changes |
| Open the keyboard (Add tab search), then swipe | The keyboard closes and the tab changes |
| Tap the tab bar buttons | Switch, with the same fade |
| Swipe left on Chat, watch the screen | Chat fades out as Me fades in, over about a quarter of a second, with no dark flash in between |
| Swipe back right, then jump Chat to Add with the tab bar | Same fade each time |
| Switch tabs in quick succession | Each fade follows the last without freezing or a stuck half-faded screen |
| Turn on the phone's "remove animations", then swipe | Tabs switch instantly |
| Use the browser version | No swipe, no fade; unchanged |

### 1.26 Animation styles, v4.0 (Me tab > Animations; phone only; JavaScript only, no new APK, nothing to set up)

A new **Animations** card in the Me tab (below Edges & angles) picks how SYPH moves. Nine styles, one pick for the whole app, and **Off** removes every animation. It ships with `eas update --message "v4.0 animations"`: no new package, no new permission, no Firebase change. The app version shown in the Me tab stays 7.5.5; "v4.0" labels this update (PR, docs, update message).

| Style | Screens (a chat, a profile) | Tabs (swipe or tab bar) | Pop-ups and sheets | Things appearing | Tapped text box | Pressed button |
|-------|------------------------------|--------------------------|--------------------|------------------|-----------------|----------------|
| **Standard** (default) | The phone's usual push, as before v4.0 | The 280 ms ease fade of 1.25 | Each keeps its own (fade or slide), as before | Rises 14 pt while fading in | Grows 1% | Shrinks 3% |
| Fade | Cross-fade | Fade | Fade | Fades in | Lights up with a quick fade | No shrink |
| Slide | Slides in from the right | Fade plus a sideways slide (64 pt) | Slide | Slides in from the right | Grows 1.5% | Shrinks 3% |
| Slide up | Slides up from the bottom | Fade plus a rise (48 pt) | Slide | Slides up (36 pt) | Grows 1.5% | Shrinks 3% |
| Rise | Fades in while rising | Fade plus a small rise and shrink | Slide | Rises while fading in | Grows 1.5% | Shrinks 3% |
| Push | A short slide with a fade | Fade plus a short slide (28 pt) | Slide | A short slide (18 pt) | Grows 1.5% | Shrinks 3% |
| Zoom | Fade (Android has no native zoom for a whole screen) | Fade plus a zoom (92%) | Fade | Grows in from 88% | Grows 3% | Shrinks 6% |
| Flip | Flips over | Fade plus a turn (55 degrees) | Fade | Turns in (70 degrees) | Grows 1.5% | Shrinks 4% |
| **Off** | None | Instant | None | Just there | Nothing | Nothing |

| Where it is wired | Detail |
|-------------------|--------|
| Opening a chat, opening a profile, and every other screen | The root stack (`components/StartupStack.tsx`). Still no animation until the splash screen is gone, so startup does not twitch |
| The call screens | Rise from the bottom as before in Standard; follow the style otherwise |
| Switching tabs | `hooks/useTabMotion.ts` (the 1.25 fade plus the style's own movement) |
| All 12 pop-ups and sheets (dialogs, message menu, video, forward, group info, share location, GIFs, location viewer, read by, add people, incoming call, group name) | `useModalAnimation(original)` in `hooks/useMotion.ts`. Android's pop-up only knows none, fade and slide, so the other styles use the nearest one |
| Clicking a text box (the keyboard opening) | The box around it grows or lights up while it has the keyboard: the message box, the searches (Add, chat, GIFs, add people), name, email and username boxes, login, register, group name (`components/MotionInput.tsx`, `focus` prop of `Shaped`) |
| Adding new users | The search results on the Add tab come in one after another (the first 8 staggered 45 ms apart, the rest together). Each result plays once per search |
| Opening a profile | The avatar and name, the email and each call of the history move in |
| Chat | Only a message that arrives while the chat is open moves in; the messages it opens with and older ones loaded by scrolling are never animated |
| Buttons | Every `ShapedPressable` gets a little smaller while pressed (`components/shapes/Shaped.tsx`) |

| Rule | Detail |
|------|--------|
| The phone's "remove animations" setting | Always wins: while it is on, the style plays as Off whatever was picked, and the Animations card says so |
| Where it is kept | On this phone only (`syph.motion`, `services/motionStore.ts`); not on the profile, because how things move belongs to the phone in the hand. A new phone starts on Standard |
| The browser version | Not included, like the shapes: `hooks/useMotion.web.ts` is Off, so everything there moves as it always did |
| Preview | The card has a Replay button, a sample row that plays the style, a text box and a button to try it |
| To change a style | The mapping tables are all in `utils/motionSettings.ts`; each style's label is in `MOTION_STYLE_INFO` |

**Checked:** both type-checks, the whole unit suite (877 tests, 49 of them new: the styles and what each does for each kind of movement, that every pop-up and text box is wired, the browser untouched), and the real expo-router tab navigator plus the real `Entrance` and `MotionInput` run headless (32 checks: every style ends shown and in place, mid-switch Slide moves sideways, Zoom resizes, Flip turns, Standard and Fade only fade, Off switches at once, a list staggers, an item plays once, a tapped box grows and settles). That run had the animations driven from JavaScript (jest cannot run the native thread); on a phone they run natively. **Not run on a phone**, so how each style feels is yours to judge.

| Test (phone, after `eas update`) | Expect |
|----------------------------------|--------|
| Me > Animations, pick Slide | The sample row slides in, and the card shows Slide selected |
| Open a chat from the Chat tab, then go back | The chat slides in from the right, and back again |
| Open a contact's profile | The screen opens in the chosen style; the avatar, email and call rows move in one after another |
| Add tab: search a name | The results come in one after another |
| Tap the message box, a search box, the name box | The box grows a little (or lights up in Fade) while the keyboard is open, and settles when it closes |
| Open the message menu, the GIF picker, the forward list | They open in the chosen style (slide or fade) |
| Send yourself a message while the chat is open | Only the new message moves in; the old ones stay still |
| Switch tabs | The 1.25 fade plus the style's movement |
| Pick Off | Nothing moves anywhere: screens, tabs, pop-ups, lists and buttons are instant |
| Turn on the phone's "remove animations" | Nothing moves, and the card says the phone's setting is on |
| Standard | Looks like before v4.0 (a screen push, the 280 ms tab fade, pop-ups as they were) |
| Browser version | Unchanged, no Animations card |

### 1.27 Screen sharing and "take control" (web only; JavaScript, nothing to set up)

In a browser call (1-to-1 or group) there is a **Share your screen** button on the plank. The other people see the screen in place of the call picture. They can **Ask to control** (pointer, clicks, scrolling and typing); the sharer sees "X wants to control your SYPH screen" with Allow / Deny, and "Stop control" at any time.

| Part | Where |
|------|-------|
| Message format, limits, picture geometry, control states | `src/utils/screenShare.ts` (28 tests) |
| Who is sharing and who controls whom, no browser needed | `src/services/screenShareHub.ts` (30 tests) |
| The browser end: a data channel beside the call and renegotiation to add or remove the screen | `src/services/rtcShareLink.ts` |
| The picker, acting on the page, the hooks | `src/services/screenShare.web.ts` (the phone's `screenShare.ts` does nothing) |
| Drawing: button, shared screen, sharer's bar, controller's pointer | `src/components/call/ScreenShareUI.web.tsx`, mounted by the web call screens and `_layout.web.tsx` |

How it works: each call connection gets a negotiated data channel (id 1). Offers and answers for adding a screen travel over it (Firestore and its rules are untouched), and control messages travel over it too. One person controls at a time; a request not answered in 30 s is dropped.

**Is the other side able to show it? (Dec 7)** A negotiated channel reports itself open as soon as the connection is up, even when the other person's page has none of this code (an older build, or a copy kept by the installed app's cache). So the Share button used to appear, the picker opened, and nothing reached the other person. Now each side says `hi` when the channel opens (repeated for 30 s in case the first is lost) and the button waits until the other side has said it. When a screen is showing on the other side it answers `seen`; if that does not come within 10 s the sharer gets a notice ("X has not received your screen. Ask them to reload SYPH..."). Also: the sharer sees a small live preview of what they share; the viewer sees "Waiting for X's picture..." (or "Click to show the screen" if the browser held back the video); a viewer who cannot control is told why (a window or the whole screen was shared, not the SYPH tab); and a refused or failed picker names the reason. If sharing seems to do nothing, **reload SYPH on both sides** (the installed app keeps old files until it is reloaded).

**What control is, and is not.** It acts inside the sharer's SYPH tab only: the controller's pointer is drawn there and their clicks and scrolling are carried out on the page. It is offered only when the sharer picked *this tab* in the browser's picker (Chrome and Edge can tell; elsewhere the screen is view-only). The controller can click a field on the shared page and type in it (characters, Enter, Backspace, Delete, arrows, Home, End, Tab; Enter or Space presses a focused button). Shortcuts (Ctrl, Alt, Meta) are never sent, password fields are never typed into, and the sharer's bar cannot be reached remotely. A web page cannot control other windows or apps.

**Checked:** 67 new unit tests; both call hooks' existing tests; and a real two-peer run in Chromium on the compiled share modules (channel opens, screen frames arrive, request/allow/click/scroll/release, both people sharing, stop clears). **Not yet run:** the React screens in a browser, a real picker, a group call with three people.

### 1.28 Pinned messages and reactions (phone only; JavaScript only, no new APK; publish `firestore.rules`)

Two additions to the chat, both from holding a message. They ship with `eas update`; the only thing to do is **publish `firestore.rules`** (Firebase Console → Firestore → Rules). Until you do, pinning and reacting end in a "permission denied" toast and nothing else changes.

**Pinning (up to 3 per chat, shared by everyone in it)**

| What | How it works |
|------|--------------|
| Pin | Hold a message, tap **Pin**. Text (links included), GIFs and locations can be pinned. Old photos, voice notes, videos, documents and stickers cannot (their file is gone), and neither can a message deleted for everyone |
| The limit | Three. A fourth shows "You can pin up to 3 messages. Unpin one first." The rules refuse a list of more than three too, so two people pinning at the same moment can never leave four |
| Who | Anyone in the chat can pin or unpin, and everyone sees the same pins, oldest pin first |
| The strip | A bar under the header: a pin icon, "Pinned message" (or "Pinned message 2 of 3"), and the message in one line (a link shows a link icon, a GIF or location its name). Tap it to jump to that message and move on to the next pin. With several pins, the arrow opens all of them, each with its own jump and a cross to unpin; with one, the cross is on the strip |
| In the chat | A small pin mark sits beside the time on a pinned bubble. Hold it and the menu says **Unpin** |
| Far back | A pinned message further back than what is loaded is read on its own (one listener per pin, so three at most), and jumping to it loads older messages a page at a time (up to 12 pages) until it is there. The list scroll also retries once when the row has not been drawn yet, which makes reply quotes jump further too |
| Deleting | Deleting a pinned message for everyone removes the pin in the same write. Deleting it only for yourself hides it from your strip and leaves it pinned for the others |

**Reactions**

| What | How it works |
|------|--------------|
| The panel | Hold a message: a row of six emoji (👍 ❤️ 😂 😮 😢 🙏) appears above the menu, with a **+** that opens 38 in all. Tap one and the menu closes |
| One per person | Your reaction is highlighted in the panel. Pick a different one to change it; pick the same one again to remove it |
| Under the bubble | One chip per emoji with a count when more than one person used it, most used first (ties in panel order). Your own chip is outlined in the accent. Tap a chip to react the same, or to take yours back. Hold a chip to see who reacted. A deleted message shows none |
| Offline | Not awaited, like a message: the write is queued and goes when the phone is back online |

**Data and rules** (all in `firestore.rules`, with cases added to `tests/firestore-rules/test.js`, which has not been run: it needs the emulator)

| Where | Field | Rule |
|-------|-------|------|
| `conversations/{id}` | `pinned[]` | A list of message ids, at most 3. Any member may change it. The rest of the update rule is unchanged. `pinned[]`: up to 3 pinned message ids, oldest first, any member may change it (1.28) |
| `conversations/{id}/messages/{id}` | `reactions{uid: emoji}` | A member may change only their own key: a string of 1 to 16 characters, or remove it (`deleteField`). The same write may touch nothing else, and nobody can touch another person's entry. `reactions{uid: emoji}`: one emoji per member, each member writes only their own key (1.28) |

The rules cannot look inside a list, so they do not check that a pinned id is a real message. The app only ever pins ids of messages it shows, and the strip skips an id that is not found.

**Animations (v4.0).** The reaction panel lives inside the hold menu and the strip is plain views, so neither adds a pop-up: the menu keeps its single `useModalAnimation('fade')`, and the Me tab's animation style (or the phone's remove-animations setting) applies to it as before.

**What to try on a phone** (never run on a device)

| Do | Expect |
|----|--------|
| Hold a text message | A row of six emoji above the menu, and Pin in the menu |
| Tap 👍 | The menu closes and a 👍 chip sits under the bubble, on both phones |
| Hold the same message, tap 👍 | The chip goes; tap ❤️ instead and the chip changes |
| Both phones react with 👍 | The chip shows 2; holding it lists who |
| Hold a message, tap **+** | Thirty-eight emoji in a grid; tapping one reacts |
| Pin a message | The strip appears under the header on both phones; the bubble has a pin mark |
| Pin two more, then try a fourth | The fourth is refused with the toast |
| Tap the strip | The chat scrolls to the pinned message and the strip moves to the next pin |
| Tap the arrow, then a row | The list closes and the chat scrolls to that message |
| Unpin from the cross, or from the hold menu | The pin disappears on both phones |
| Delete a pinned message for everyone | It leaves the strip |
| Pin a message from a long time ago | It shows in the strip; tapping it loads back to it |
| Turn on airplane mode, react, turn it off | The reaction appears for the other person when you are back online |
| Use the browser version | No panel, no pins, no chips (it ignores them); everything else unchanged |

**Checked:** both type-checks, the whole unit suite, the Android bundle, and the real hold menu, bubble and strip rendered headless (12 checks: the panel, the highlight, the full list, Pin and Unpin, the chips and their counts, holding a chip, the pin mark, cycling through the strip, the open list, unpinning, keeping inside the list as pins go). **Not run on a phone**, and the rules cases were not run (no emulator).

Files: rules in `utils/pins.ts` (22 tests) and `utils/reactions.ts` (18 tests); wiring checks in `tests/unit/pinsReactionsWiring.test.ts`; writes in `services/chatService.ts` (`setReaction`, `pinMessage`, `unpinMessage`, `deleteMessageForEveryone`); `hooks/usePinnedMessages.ts`; UI `components/chat/PinnedBar.tsx`, `ReactionPanel.tsx`, `MessageActionSheet.tsx`, `MessageBubble.tsx`; screen `app/chat/[id].tsx`.

## 2. Data model (Firestore)

| Path | Purpose |
|------|---------|
| `users/{uid}` | Public profile: `username`, `usernameLowercase`, `displayName` (optional), `theme`, `accentHue` (the colour wheel's hue 0 to 359, `null` for none, 1.21), `shapes` (the Silhouettes and Edges & angles choices, `null` for the plain look, 1.24). Old `profileImageUrl` / `status` fields may still exist on accounts and are ignored |
| `users/{uid}/private/settings` | Owner-only: `mutedChats[]`, `notificationsEnabled`, `expoPushTokens[]` |
| `conversations/{id}` | `participantIds[]`, `isGroup`, `groupName`, `createdBy`, last-message summary, `groupActivity` (latest rename / removal / leave, read by the push relay), `hiddenBy[]`, `readState{uid:{deliveredAt,readAt,log[{at,upTo}]}}`, `unread{uid:n}` |
| `usernames/{lowercase name}` | Claim registry: `uid`, `createdAt`. One document per name, create-once, so two accounts cannot take the same name. Readable one at a time, never listed |
| `appConfig/latest` | Newest APK for the Update button: `latestBuild` (number), `apkUrl` (https), `notes`. Signed-in users read it, nobody writes it from the app; you edit it in the Console (1.12) |
| `pushTokens/{token}` | Which account is signed in on a device (`uid`, `platform`, `updatedAt`). A sender checks it before using a token; readable one at a time, never listed |
| `userPush/{uid}` | Copy of the push-relevant settings: `tokens[]` (newest 5), `notificationsEnabled`, `mutedChats[]`. Written only by the owner, readable one at a time by signed-in users so a sender's phone can notify them |
| `calls/{id}` | One call: `callerId`, `calleeId`, `participantIds`, `type` (audio/video), `status` (ringing, accepted, declined, cancelled, missed, ended), `offer`, `answer`, `createdAt`, `expireAt`, and `movedTo` (the group chat, when people were added and the call carried on there, 1.14) |
| `calls/{id}/media/{uid}` | That person's own media state: `cameraOff` and `muted` (booleans), `sharing` (only ever `true`, written only while the phone shares its screen, section 6), `expireAt`. Members read, each writes only their own |
| `calls/{id}/videoUpgrade/current` | The request to switch a running voice call to video (section 6): `from` (who asked), `status` (`requested`, `accepted`, `offered`, `answered`, `declined`, `cancelled`, `failed`), `offer`, `answer`, `createdAt`, `expireAt`. Members read; each status move is made by the person whose turn it is, and only while the call is `accepted` |
| `calls/{id}/candidates/{id}` | ICE candidates trickled by either side (`from`, `candidate`, `sdpMid`, `sdpMLineIndex`) |
| `conversations/{id}/messages/{id}` | `type` (`text`, `gif` or `location`; a location is a live share or a one-time pin, `location: { expiresAt: 0, pin: true, lat, lng }`; the rules refuse anything else, and old photo, voice and sticker messages stay readable), `text`, `media` (GIF link only), `location` (`{ expiresAt }`, live location only), `senderId`, `replyTo`, `forwarded`, `deletedFor[]`, `deletedForEveryone`, `createdAt` |
| `conversations/{id}.activeCall` | Groups only: the "call in progress" pointer (`id`, `type`, `startedBy`, `startedByName`, `startedAt`, `beat`). Set when a call starts, refreshed by someone in the call, removed when the last person leaves |
| `conversations/{id}/groupCalls/{callId}/peers/{uid}` | Who is in the call: `sid` (this join), `username`, `joinedAt`, `lastSeen` (heartbeat), `cameraOff`, `muted`, `expireAt`. Members read, each writes only their own |
| `conversations/{id}/groupCalls/{callId}/signals/{id}` | Handshake between two members: `kind` (offer / answer / candidate), `from`, `fromSid`, `to`, `toSid`, `sdp` or `candidate`, `createdAt`, `expireAt`. Only the addressee reads it |
| `conversations/{id}/contacts/{uid}` | `email` (the email that member shows to the others in this chat, `''` for a username-only account) and `updatedAt`. Members read, each writes only their own (1.20) |
| `conversations/{id}/typing/{uid}` | "I am typing" marker: `typing: true`, `at` (server time). Members read, each writes only their own, deleted when they stop |
| `conversations/{id}/locations/{messageId}` | One live location share, named after its message: `senderId`, `lat`, `lng`, `accuracy`, `active`, `updatedAt`, `expiresAt` (epoch ms), `expireAt` (for a TTL policy). Members read; only the sharer writes, and afterwards only the position and `active` can change |


1-on-1 chats use the id `<uidA>_<uidB>` (sorted), so two people can never end up with two chats.

## 3. Still outstanding

| Feature | What it needs |
|---------|---------------|
| Google sign-in (FR-01) | OAuth client IDs (Firebase Console > Authentication > Sign-in method > Google, plus Web/Android/iOS client IDs from Google Cloud), the SHA-1/SHA-256 fingerprints of your build keys, and a development build. Not built yet. |
| Phone sign-in (FR-01) | Firebase's JS SDK cannot do phone sign-in cleanly in React Native (it needs reCAPTCHA or the native Firebase SDK), and SMS may need a paid plan. Decide whether it is required before anyone builds it. Not built. |
| Live location on iOS in the background | Needs a paid Apple developer account and a separate iOS build. Android is built |
| Search across full chat history (FR-11) | In-chat search covers the messages loaded on screen. Firestore has no full-text search; searching all history needs an external service (Algolia, Typesense, Meilisearch) and a small indexing function. |

## 4. Link previews: YouTube and Shorts

**Needs from you: nothing.** No key, no billing, no Firestore rules change.

A text message with a YouTube or Shorts link gets a card under the text: thumbnail, title, channel. Tapping a card with a preview **plays the video in an in-app pop-up**, so nobody leaves SYPH. The link stays in the message text. Only the first YouTube link in a message gets a card.

| Item | Detail |
|------|--------|
| Source | YouTube's free oEmbed endpoint, called from the phone while the card is on screen. Nothing is stored in Firestore or on disk; answers are remembered in memory until the app closes. |
| Links read | `youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/`, plus `m.youtube.com`, `/embed/` and `/live/` |
| 200 | Card with thumbnail, title, channel (badge says YouTube or Short) |
| 404 / 400 | Muted "Video unavailable" card, not tappable |
| 401 / 403 | "YouTube video: no preview, tap to open" (the video exists but cannot be previewed) |
| Offline, timeout, 5xx, 429 | "Couldn't load preview, tap to open". Never shown as "unavailable": a network problem says nothing about the video. |
| Re-check | A good answer is trusted for 6 h, "unavailable" for 1 h, an error for 30 s. A video deleted later turns into the unavailable card the next time its message is shown after that. |
| Playing | The pop-up uses YouTube's own embedded player inside a web view (free, no key). Close it with X, a tap outside, or Back (the sound stops). "Open in YouTube" is always in it. A card with no preview (401 / 403, offline) still opens YouTube itself. |
| Player limits | Some owners switch embedding off. YouTube also refuses embeds that do not identify the app (error 153), so the player page is loaded with `https://com.syph.chat` as its origin; this is **unverified on a phone**. When a video cannot play, the pop-up says why and offers "Open in YouTube". No fullscreen button (it cannot work inside a pop-up): the pop-up fills the screen width instead. |
| Privacy | The phone contacts YouTube only for messages that contain a YouTube link, the same as opening the link would. |
| Shipping | JavaScript only: no new APK and no build number to set. It needs the web view that PR #16 adds (`react-native-webview`, already in the new APK), so after #16 is merged and that APK is installed: `eas update --channel preview --message "YouTube link previews"` |

Phone test (about 3 minutes):

| # | Do | Expect |
|---|----|--------|
| 1 | Send yourself `https://youtu.be/dQw4w9WgXcQ` | Card appears under the text within a few seconds |
| 2 | Send a Shorts link (`youtube.com/shorts/...`) | Card with a "Short" badge |
| 3 | Send "watch this https://youtu.be/dQw4w9WgXcQ lol" | Text stays, card below |
| 4 | Tap the card | YouTube opens on that video |
| 5 | Long-press the card | The normal message menu (reply, delete) |
| 6 | Send `https://youtu.be/aaaaaaaaaaa` (no such video) | "Video unavailable", not tappable |
| 7 | Airplane mode, then send a new YouTube link | "Couldn't load preview, tap to open". Turn airplane mode off, wait 30 s, reopen the chat: the card loads |
| 8 | Delete a message with a card for everyone | The card goes with it |
| 9 | Tap a card that shows a preview | A pop-up opens and the video plays, with sound, inside SYPH |
| 10 | Close it with X, a tap outside, or Back | The pop-up closes and the sound stops |
| 11 | Tap "Open in YouTube" in the pop-up | YouTube opens on that video |
| 12 | Play a Short | A tall (9:16) pop-up |
| 13 | Play a video whose owner turned embedding off (many music videos) | The pop-up says the owner does not allow it, with "Open in YouTube". If it says "YouTube would not start the player here" for a normal video, tell me: that is the referrer problem |

Not built: in-app reels (SYPH has no reels feature), Instagram and other site previews (other sites need a server to read their pages; Instagram was parked), a card for every link in a message.

## 5. Corners and outlines: sharp by default, the person's choice (Nov 8, changed Nov 30)

**Default look (Nov 8):** every rounded shape in the app is a sharp square. Avatars, message bubbles, text fields, every button, chips, badges, cards, pop-ups, toasts, dots and GIF corners.

**Changed Nov 30 (owner's instruction):** corner shape is now a **user choice** (section 1.24), so the old rule "no `borderRadius` anywhere" is lifted. Outlines come from the person's settings, not from a fixed style. The default is still sharp squares, so nothing looks different until someone changes it.

| Part | How it reaches phones |
|------|-----------------------|
| All app screens (JavaScript) | `eas update --channel preview` (after the APK in 1.24) |
| The full-screen incoming call over other apps, and the floating "return to call" bubble (native Kotlin in `modules/syph-call-service`) | Square only after a **new APK** (`eas build --profile preview --platform android`). They are native and do not follow the Silhouettes settings |

Not drawn by SYPH, so Android decides the shape: the system notification, the permission pop-ups, the on/off switches, the keyboard. The blue position dot on the location map comes from the map library and stays round.

**Rule for new screens:** draw a part that has a background or border with `Shaped` / `ShapedPressable` (`components/shapes/Shaped.tsx`) and give it its `group`. Do not hard-code a `borderRadius` on avatars, bubbles, buttons, fields, cards or badges, or the person's choice will not apply to it. Round things that are not those parts (the colour wheel's marker, a progress ring, a map dot) may keep their own radius.

| Test | Expect |
|------|--------|
| Chat list, chat, Me tab, Add tab | Square avatars, square fields and buttons everywhere |
| Send a message and receive one | Both bubbles are plain rectangles, no tail corner |
| Open the GIF picker, a link preview, the action sheet, the Read by sheet | Square corners, nothing clipped or cut |
| Call screens | Square buttons and avatar |
| New APK: ring a phone with SYPH closed | Square buttons and avatar on the incoming call screen; the bubble over other apps is square |

## 6. Switching a voice call to video, and sharing the phone's screen (Dec 6, 2026)

**Needs from you: publish `firestore.rules` (two small additions) and build a new APK (a new permission and a new native function). No keys, no server, no other setting.** Without the rules the switch is refused and says "Could not switch to video"; without the new APK there is no Share screen button (an older APK carries on exactly as before).

**What a person sees**

| Where | What |
|-------|------|
| Voice call, connected | A camera button, **Switch to video**. Pressing it asks the other person; "Asking Alex to switch to video…" with Cancel shows. Nothing is opened yet |
| The other phone | A card: "Alex wants to switch to video", **Not now** / **Switch to video** ("Your camera turns on if you agree") |
| After "Switch to video" | Both cameras open, the call becomes a video call on both phones, the sound moves to the speaker (unless earphones are in use), and the usual camera, flip and (new) share buttons appear |
| After "Not now", no answer in 30 s, or a refused camera | Back on the voice call with one line: "Alex stayed on audio", "Alex did not answer the video request" or "Allow the camera to switch to video" |
| Video call, 1-to-1 or group, connected | A phone-screen button, **Share screen**. Android shows its own "start recording or casting" box; after OK the others see your screen in place of your camera. Your own small picture says "You are sharing your screen". Pressing the button again, or "Stop" on Android's sharing notification, puts the camera back |
| The other person's view | In a 1-to-1 call the shared screen is shown whole (not cropped) with "Alex is sharing their screen". In a group call it appears in that person's tile |

**How the switch works (1-to-1 only).** The two phones first agree in one small document, `calls/{id}/videoUpgrade/current` (`from`, `status`, `offer`, `answer`, `createdAt`, `expireAt`), and only then negotiate, on the call's existing connection:

| Step | Who | Status |
|------|-----|--------|
| Ask | either person | `requested` (created with a fixed id, so two people asking at the same moment cannot both win: the second is refused and is shown the first one's request instead) |
| Agree (their camera opens first) / refuse / give up | other person / other person / asker | `accepted` / `declined` / `cancelled` |
| Open my camera, send the offer | asker | `offered` |
| Answer with my camera | other person | `answered` (both are now sending video) |
| Anything broke | either | `failed`: both go back to a voice call, an unanswered offer is taken back (rollback) and the camera is dropped again |

A finished attempt that gave no video (`declined`, `cancelled`, `failed`) can be replaced by a new request from either person. The asker waits 30 s in all; after agreeing, a phone waits 15 s for the offer. The status moves are written once, in `allowedUpgradeStatuses()` (`src/utils/videoUpgrade.ts`), and in `validUpgradeMove()` in `firestore.rules`; a unit test reads the rules text and checks the two agree move for move. The rule also needs the call itself to be `accepted`.

**How sharing works.** `getDisplayMedia` (react-native-webrtc) captures the screen and `RTCRtpSender.replaceTrack` puts it on the camera's sender, so there is **no renegotiation** and the other person's picture simply changes (the browser version shows it too). Because `replaceTrack` reports a failure by doing nothing, the app checks that the sender really took the track and lets the capture go if not. Sharing is announced in the person's media state as `sharing: true`, written only while sharing: the other side then does not show a sharing phone as "camera off" (a sharer's camera may well be off) and shows the screen uncropped.

**Android details.** Android hands over the screen only to an app that already runs a foreground service of type `mediaProjection`. react-native-webrtc ships that service and declares it in its manifest, but starts it only when its option `enableMediaProjectionService` is on, which has to be set natively. SYPH's native module sets it by name (`ScreenCaptureSupport.kt`, exposed as `enableScreenCapture()`), so no Gradle dependency between the two modules is needed; if the library cannot be reached the button is simply not offered. `android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION` (Android 14+) is added in `app.json` and in the module's manifest. A release build that minifies code (R8) could rename the library's field and make this lookup fail, in which case the button would be missing; SYPH's builds do not minify today.

| Part | Where |
|------|-------|
| Steps, status moves, timeouts, wording (25 tests, including the rules-text check) | `src/utils/videoUpgrade.ts` |
| Share rules: when the button shows, error wording | `src/utils/phoneShare.ts` (12 tests) |
| Firestore calls for the request document | `src/services/videoUpgradeService.ts` |
| Capturing the screen (phone), and its "not available" browser stand-in | `src/services/screenCapture.ts`, `screenCapture.web.ts` |
| The call hooks | `src/hooks/useCallSession.ts`, `useGroupCallSession.ts` |
| The prompt card | `src/components/call/VideoSwitchPrompt.tsx` |
| Buttons, notices, views | `src/app/call/[id].tsx`, `src/app/group-call/[id].tsx`, `src/components/call/ActiveCallHost.tsx` (a switched call counts as video, so the camera follows the app and a group it moves into is video) |
| Native | `modules/syph-call-service/.../ScreenCaptureSupport.kt`, `SyphCallServiceModule.kt`, the module's `AndroidManifest.xml`, `app.json` |
| Rules | `calls/{id}/videoUpgrade/{id}` and `sharing` on `calls/{id}/media/{uid}` in `firestore.rules`; cases in `tests/firestore-rules/test.js` |

**Not included.** Switching a *group* call to video (it starts as voice or video and stays so); sharing on iOS (it needs a broadcast extension and a paid Apple developer account); sound from the shared screen; switching or sharing in the browser version (a browser asked to switch answers "Not now" for you, and its screen share is the separate one in 1.27). A phone sharing to a browser works, because the screen is just the video.

**Checked:** both type-checks (phone, browser); the full unit suite (64 new tests: 25 for the switch, 12 for sharing, 27 wiring checks; one of the 25 reads the rules text); an Android bundle export; and a headless run of the real `useCallSession` hook, twice at once (caller and callee) against an in-memory Firestore that applies the same status table and fake WebRTC connections: ask, agree, both cameras, answer, speaker, view redraw; refusal; refused camera; cancel; 30 s timeout; two people asking at once; a refused offer being taken back; and sharing (screen on the sender, camera back, Android ending the share, refusal, a connection that will not take the track, hanging up while sharing). **Not run:** `tests/firestore-rules/test.js` (it needs the Firebase emulator, which cannot run here: the new cases are written but have never been executed), anything on a real phone, real cameras and renegotiation, Android's capture box and foreground service, the Android 14 permission.

| Test (new APK, rules published, two phones on a call) | Expect |
|------|--------|
| Voice call; one phone presses Switch to video | The other sees the card; no camera light on either phone yet |
| Press Not now | "stayed on audio" on the first phone; both still hear each other |
| Ask again, press Switch to video | Both cameras open; both see each other; sound on the speaker |
| Ask, wait 30 s | "did not answer the video request"; prompt gone on the other phone |
| Deny the camera permission when switching | "Allow the camera to switch to video" |
| Both press Switch to video at once | One sees the card, the other waits; no error |
| In the video call press Share screen, allow | The other phone shows your screen whole; your small picture says you are sharing |
| Leave SYPH for another app while sharing | The other still sees your screen; Android's sharing notification is up |
| Press Stop on that notification | Your camera is back in the call |
| Share, then hang up | Android's sharing notification goes away |
| Group video call (3 people), one shares | The two others see that screen in the sharer's tile |
