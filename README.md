<p align="center">
  <img src="docs/banner.png" alt="SYPH: real-time chat and calls for your circle" width="100%">
</p>

<p align="center">
  <a href="https://github.com/shlokey755/SYPH/actions/workflows/ci.yml"><img src="https://github.com/shlokey755/SYPH/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <img src="https://img.shields.io/badge/Expo-SDK%2057-000020?style=flat&logo=expo&logoColor=white" alt="Expo SDK 57">
  <img src="https://img.shields.io/badge/React%20Native-0.86-61DAFB?style=flat&logo=react&logoColor=black" alt="React Native 0.86">
  <img src="https://img.shields.io/badge/Firebase-Auth%20%2B%20Firestore-FFCA28?style=flat&logo=firebase&logoColor=black" alt="Firebase">
  <img src="https://img.shields.io/badge/WebRTC-calls-333333?style=flat&logo=webrtc&logoColor=white" alt="WebRTC">
  <img src="https://img.shields.io/badge/Platform-Android-3DDC84?style=flat&logo=android&logoColor=white" alt="Android">
  <img src="https://img.shields.io/badge/Web-installable%20app-5A0FC8?style=flat&logo=pwa&logoColor=white" alt="Web, installable as an app">
</p>

<p align="center">
  <b>SYPH</b> is a real-time chat app for friends, built with React Native and Firebase,<br>
  offering one-to-one and group chats, GIFs, themes, a colour wheel and changeable shapes, read receipts, tappable links, push notifications,<br>
  and voice and video calls. Android first, with a browser version beside it that installs as an app, also on an iPhone or iPad.
</p>

---

## Features

| | What you get |
|---|---|
| **Chat** | One-to-one and group chats in real time. Reply (or swipe a message to the right), forward, copy, and delete for me or for everyone. Hold a message to react with an emoji and to pin it (up to three pins per chat, shown in a strip under the header). Messages are grouped by day, with a typing indicator and in-chat search. A message of only emoji plays as an animated emoji. Long-press a chat in the list to delete it from your list; a new message brings it back. |
| **People and groups** | The Add tab finds people by the start of their username. Start a one-to-one chat, or pick two or more people (and an optional name) for a group. A group's details list its members, and anyone can leave; the creator can also rename it and add or remove people. |
| **Links** | Web links in messages are underlined and tappable. A YouTube video or Short plays in an in-app pop-up; any other link opens in the browser or the app that handles it. |
| **Link previews** | YouTube and Shorts links also get a card (thumbnail, title, channel) that plays in the same pop-up. A removed video shows "Video unavailable". Free, no key. |
| **Receipts** | A clock while sending, one tick when sent, two when delivered. Your bubble turns hollow once it is read (in a group, once everyone has seen it). Until then a group shows who has seen it as an avatar queue; tap it to see each reader and when. A text message that could not be sent stays on screen with a red alert; tap it to try again or delete it. |
| **GIFs** | Built-in Giphy picker, preloaded when a chat opens (needs a free Giphy key). |
| **Calls** | One-to-one audio and video, with an audio button that steps through Bluetooth, wired headset, speaker and earpiece. Group calls with up to 4 on video or 6 on voice. Add people to a one-to-one call and it becomes a group call. Calls keep running in the background with an End call notification and a floating bubble to get back to them. A group chat with a call in progress shows a Join bar. A voice call can be switched to video (the other person is asked first), and in a video call you can share your phone screen (Android). Notes: [`API.md`](API.md) section 6. |
| **Ringing** | The phone's own ringtone and notification sound. When SYPH is not on screen, a ringing call opens a full-screen call screen over other apps and the lock screen. At start SYPH asks once, with a short reason and a Not now button, for what that needs: ringtone access, Display over other apps and full-screen call alerts. The Me tab's Sounds & vibration card turns vibration and touch feedback on or off, tests the ringtone and notification sound, and opens the phone's sound settings. |
| **Notifications** | Push alerts while the app is closed, per-chat mute and a global switch. A one-to-one call that goes unanswered leaves a "Missed voice call" or "Missed video call" alert (not for group calls). |
| **Profiles** | Tap the name at the top of a one-to-one chat for their avatar, name, @username, the email they shared in that chat, and the call history (audio and video, how each ended, day and time). |
| **Location** | Hold the send button for a map popup: send a one-time pin, or share live location for 15 min, 1 h or 8 h, even while the app is closed. Free OpenStreetMap map. |
| **Themes** | Six themes saved to your profile, and a colour wheel in the Me tab that recolours the accent over any theme. |
| **Shapes** | Sharp squares by default. In the Me tab, Silhouettes gives avatars, bubbles, buttons, fields, cards and badges each an outline (square, circle, hexagon, pentagon or custom), and Edges & angles sets a custom shape's sides (3 to 12), corner softness and tilt, with a Back to sharp squares button. Saved to your profile. Phone only. |
| **Tabs** | Swipe left or right anywhere on Chat, Me or Add to go to the next or previous tab (no wrap-around); the tab bar still works. Phone only. |
| **Animations** | Eight animation styles in the Me tab (Standard, Fade, Slide, Slide up, Rise, Push, Zoom, Flip), or Off to remove them all, for opening chats and profiles, switching tabs, pop-ups, text boxes, new people and messages. Your phone's remove-animations setting always wins. |
| **App icon** | The launcher icon follows your theme, or your colour wheel pick (6 theme icons, and 12 colour icons for each theme). Long-press it for your three latest chats (Android). |
| **Updates** | An Update button in the Me tab: it turns active when a new update arrives, downloads it inside the app, or opens the new APK. |
| **Offline** | An offline banner, and messages you send are queued until you are back online. |
| **Sign-in** | Username or email, password reset, optional display name, and three intro slides the first time. |
| **Account** | In the Me tab: a display name, a new @username (once every 24 hours) and the sign-in email. A username-only account can add a real email, so a forgotten password can be reset; a confirmation link is sent first. |
| **Browser version** | The same accounts, chats and calls in a browser, drawn as a pirate's torn map in `*.web.tsx` files beside the phone screens (the phone code is untouched). On a window 900 points wide it becomes a desktop layout: a rail, the list of chats and the open chat. A call rings in an open tab, and the tab's title flashes. Try it with `npm run web`. Notes: [`docs/PARCHMENT.md`](docs/PARCHMENT.md). |
| **Screen sharing and control** | In a browser call (one-to-one or group), share your screen; the others can ask to control it. If you share the SYPH tab itself and say yes, they can move a pointer, click, scroll and type in it, and you can stop it at any time. Browser only; shortcuts and password fields are never reached. Notes: [`API.md`](API.md) 1.26. |
| **Install from the browser** | The browser version installs as an app: on an iPhone or iPad from Safari (Share, Add to Home Screen), on Android from the Me tab's Install SYPH button. It opens full screen from its own icon and launch screen, and keeps its own files so it opens without a connection too. On a phone it also has text boxes that do not zoom in on focus, and a message box that stays above the iOS keyboard. How: [Install the browser version as an app](#install-the-browser-version-as-an-app). |

The colour wheel, shapes, swiping between tabs, contact profile, tappable links and launcher icons are phone-only: the browser version does not have them yet. Live location and push alerts while the app is closed are not available in a browser.

### Themes

<p align="center">
  <img src="docs/themes.png" alt="Cyber, Monochrome, Candy, Ocean, Forest and Sunset themes" width="100%">
</p>

## Screenshots

<table align="center">
  <tr>
    <td align="center"><img src="docs/screenshots/onboarding.jpeg" width="200" alt="Onboarding"><br><sub>Onboarding</sub></td>
    <td align="center"><img src="docs/screenshots/chat-list.jpeg" width="200" alt="Chat list"><br><sub>Chat list</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/themes.jpeg" width="200" alt="Themes"><br><sub>Themes</sub></td>
    <td align="center"><img src="docs/screenshots/chat.jpeg" width="200" alt="Conversation"><br><sub>Conversation</sub></td>
  </tr>
</table>

## Quick start

Run the everyday features (chat, GIFs, themes, search, typing, links) in Expo Go:

```bash
git clone https://github.com/shlokey755/SYPH.git
cd SYPH
npm ci
cp .env.example .env.local      # Windows Command Prompt: copy .env.example .env.local
# fill in your Firebase web values in .env.local
npx expo start -c --go
```

You need a Firebase project with **Authentication** (email/password) and **Firestore**, and the rules from [`firestore.rules`](firestore.rules) published. Step by step: [`API.md`](API.md).

> Calls, group calls, push while closed, the launcher icons and the full-screen call screen need a real Android build, not Expo Go.

The browser version runs with `npm run web`, or `npx expo export --platform web` and serve the `dist` folder (`firebase.json` is set up for Firebase Hosting).

### Install the browser version as an app

Deploy it (`npx expo export --platform web`, then `firebase deploy --only hosting`) and open the https address on the phone; a browser installs only a page served over https. No app store and no Apple developer account. The export copies `public/` (manifest, icons, launch screens, service worker) into `dist`.

| Device | How |
|---|---|
| iPhone, iPad | Safari, Share, **Add to Home Screen** |
| Android | Chrome or Edge, Me tab, **Install SYPH** |

- **What you get:** its own icon, a launch screen for each iPhone and iPad size, no browser bars, and an app that opens without a connection (chats still need one to update).
- **Sign in again once.** An installed iPhone copy has its own storage, apart from Safari's.
- **Updates:** `firebase.json` has the host check the start page, the service worker and the manifest every time, so a new deploy reaches an installed copy as soon as it is online.
- **Not built:** push to a closed installed copy. Messages and calls arrive while it is open, as in a tab.

Steps, limits and what was checked: [`docs/PARCHMENT.md`](docs/PARCHMENT.md), "On a phone, and installed".

## Build the APK

Builds run on [EAS](https://expo.dev/eas) (free tier). EAS skips git-ignored files, so your Firebase values live in EAS environment variables rather than in the repo.

| # | Step | Command |
|---|---|---|
| 1 | Install the CLI and log in | `npm i -g eas-cli` then `eas login` |
| 2 | Store your values in EAS, once per environment | `eas env:push preview --path .env.local` |
| 3 | Publish `firestore.rules` | Firebase Console → Firestore → Rules |
| 4 | Upload the FCM V1 key (for push) | `eas credentials` → Android → Google Service Account |
| 5 | Build | `eas build --profile preview --platform android` |
| 6 | Later, ship JavaScript-only changes without a new APK | `eas update --channel preview --message "what changed"` |

A native change (a new package with native code, a permission, an icon, an `app.json` plugin) needs a new APK first; install it on every phone before publishing an update that depends on it. The version people see stays 7.5.5 for every APK. A build with missing Firebase values stops at its start with a clear message, instead of crashing on launch. Details and gotchas: [`API.md`](API.md).

## How it works

```mermaid
flowchart LR
    A[" SYPH app<br/>Expo + React Native"] -->|"sign-in, chats,<br/>call signalling"| F[(" Firebase<br/>Auth + Firestore")]
    F -.->|"real-time updates"| B[" Friend's phone"]
    A -->|"push request"| E["Expo push service"] --> G["FCM"] --> B
    A <-->|"audio / video<br/>(WebRTC, direct)"| B
```

- **Real time:** messages, read receipts and typing state are Firestore documents with live listeners.
- **Security:** access is membership-based and enforced by [`firestore.rules`](firestore.rules), not by hiding client config.
- **Calls:** WebRTC between phones. Firestore carries the signalling, and free STUN finds the route. Group calls are a mesh. A small Kotlin module (`modules/syph-call-service`) keeps a call alive in the background and shows the full-screen call screen.
- **Push:** the sender's phone asks Expo's free push service to notify the recipient, so no server is needed. An optional relay lives in [`server/`](server). A browser cannot make that request (Expo's push service refuses browsers), so the web version posts to the small push gateway in the same folder instead.
- **Links:** found when a message is drawn, so nothing extra is stored and older messages work too.
- **Phone and browser:** one codebase. A phone screen is `Foo.tsx`; the browser's is `Foo.web.tsx` beside it, so neither version changes the other.
- **Installed browser version:** a small hand-written service worker ([`public/sw.js`](public/sw.js), started by `src/services/pwa.ts` in a production build only) keeps the app's own files on the device, so an installed copy opens at once and without a connection. It touches only GET requests for the site itself: Firebase, Giphy, Expo's push service and calls never pass through it, so no token or message is kept. On iOS, `src/services/viewportFit.ts` keeps the message box above the keyboard.
- **Shapes:** nearly every avatar, bubble, button, field, card and badge of the phone app is drawn through `Shaped` (`src/components/shapes`), which reads the choices saved from the Me tab; the browser uses plain stand-ins (`Shaped.web.tsx`). A new phone screen uses `Shaped`, not a fixed `borderRadius`.
- **No file storage:** chats carry text and GIF links only, so there is no Firebase Storage and no billing plan.

### Tech stack

| Layer | Choice |
|---|---|
| App | Expo SDK 57, React Native 0.86, React 19.2, expo-router, TypeScript |
| Browser | react-native-web, the same codebase with `.web.tsx` files; installable as an app (web manifest, a small service worker, Firebase Hosting) |
| Backend | Firebase Auth and Firestore (JS SDK 11) |
| Calls | react-native-webrtc 124, free STUN |
| Native | One Kotlin module: background call service, call screen, ringtone, icon menu |
| Push | expo-notifications with FCM V1 |
| GIFs | Giphy |
| Maps | Leaflet on OpenStreetMap, in a web view, no key |
| Shapes | react-native-svg draws the polygon outlines behind avatars, bubbles and buttons (phone only) |
| Builds | EAS Build and EAS Update |
| CI | GitHub Actions: typecheck, unit tests, Android bundle, relay tests |

## Checks

```bash
npm run typecheck                        # TypeScript
npx tsc --noEmit -p tsconfig.web.json    # TypeScript for the browser files
npm run test:unit                        # unit tests
cd server && npm test                    # push relay tests
```

CI runs the typecheck, the unit tests and the relay tests, plus an Android bundle, on every pull request.

<details>
<summary><b>Project structure</b></summary>

```text
src/
  app/          screens and routes (expo-router): auth, onboarding, tabs, chat, call, group-call, contact, shortcut
  components/   chat, call, profile and shape UI (desktop and parchment: browser only)
  hooks/        state: auth, themes, shapes, conversations, messages, calls, typing
  services/     Firebase, WebRTC and push code, and the browser's install and keyboard-fit code
  theme/        the browser's palette and fonts
  utils/        pure logic with unit tests
  *.web.tsx     the browser version of a screen, beside its phone file
modules/        syph-call-service: native Kotlin (call service, call screen, icon menu)
assets/         images, the 12 colour launcher icons, browser art and fonts
public/         browser only: manifest, icons, iPhone launch screens, service worker
tests/          unit tests and Firestore rules tests
server/         optional push relay, and the push gateway for the browser (Node)
scripts/        build helpers (EAS environment check, icon, art and launch-screen makers)
docs/           banner, screenshots and PARCHMENT.md (the browser version)
firestore.rules security rules
firebase.json   Firebase Hosting for the browser version (cache rules for the installed app)
eas.json        build profiles
```

</details>

## Roadmap

| Status | Item |
|---|---|
| Done | Chat, groups, receipts (hollow bubble, avatar queue), GIFs, themes and colour wheel, push, typing, calls and group calls, launcher icons, splash |
| Done | Share location (hold send): one-time pin and live sharing, also in the background |
| Done | Calls in the background and a full-screen call screen, add people to a call, contact profile with call history, tappable links, swipe to reply, animated emoji |
| Done | Silhouettes, and Edges & angles: reshape avatars, bubbles, buttons, fields, cards and badges (phone only) |
| Done | Browser version (pirate map) with chats, calls and a push gateway |
| Done | Browser version installable as an app (Add to Home Screen on iPhone and iPad, an Install button on Android), opens offline, phone-sized fixes (no zoom on focus, keyboard fit, a tab bar that grows with its labels) |
| Planned | Bring the phone's newer extras (profile, colour wheel, tappable links, shapes) to the browser version |
| Not built | Google and phone sign-in, search across full message history, push to a closed installed browser copy |

## Known limits

- **No TURN server** (it costs money), so a few network pairs cannot connect a call, mostly mobile data on both sides.
- **Group calls are a mesh:** up to 4 people on video and 6 on voice. A group call cannot be switched from voice to video, and iPhones cannot share their screen.
- **Push is sent from the sender's phone**, which must be online at that moment. From the browser it needs the push gateway running ([`server/README.md`](server/README.md)).
- **Android first.** iOS builds and push need a paid Apple developer account. An iPhone can still use the browser version from its Home Screen, but a closed installed copy gets no push.
- **The browser version trails the phone:** no colour wheel, shapes, tab swiping, contact profile, tappable links or launcher icons yet, and no live location or push alerts while closed. A call rings only in a tab that is open.
- **Live location in the background** uses the GPS and a visible notification, so it uses more battery. Some phone brands may still stop it unless SYPH's battery use is set to Unrestricted.
- **Links open as written.** SYPH does not scan where a link leads.
- **Phone testing is still catching up.** The newest Android-only work (launcher icons, the full-screen call screen, background calls, the colour wheel, shapes, swiping between tabs) is covered by unit tests and bundle checks; what has run on a real phone is tracked in [`MEMORY.md`](MEMORY.md). The installable browser version is checked the same way: by unit tests and in headless Chromium, not yet on a real iPhone, iPad or Android phone.

## More docs

| File | What is inside |
|---|---|
| [`API.md`](API.md) | Setup and everything the owner must provide: keys, rules, builds, and a test table per feature |
| [`MEMORY.md`](MEMORY.md) | Current state of the project and what is verified |
| [`JOURNEY.md`](JOURNEY.md) | How the project got here, and the problems solved on the way |
| [`docs/PARCHMENT.md`](docs/PARCHMENT.md) | The browser version: the pirate-map look, how it sits beside the phone app, installing it on a phone, the push gateway |
| [`server/README.md`](server/README.md) | The optional push relay and the browser push gateway |

---

<p align="center">
  Made by <a href="https://github.com/shlokey755">shlokey755</a> using AI.
</p>
