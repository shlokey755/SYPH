# The pirate's torn map (the web version)

The browser version of SYPH is drawn as a pirate's torn map: aged parchment with burnt edges and fold creases, sepia ink,
deep sea blue, brass and wax red. Chats are dispatches pinned to the map, buttons are ship's planking and wax, loading is a
turning compass, and on a desktop browser window the app is a plank rail, a list of dispatches and one wide sheet of the map.

**The phone app is not touched.** Its screens, themes and app icon are exactly as they are in `main`. The map lives in files
that only a browser loads, so the two versions share one codebase without sharing a line of screen code. How is described
under [Beside the phone app](#beside-the-phone-app).

## Beside the phone app

| | Phone (Android, iOS) | Browser |
|---|---|---|
| Screens and components | `Foo.tsx` | `Foo.web.tsx`, next to it |
| Colours | `hooks/themeContext.tsx` (the themes) | `theme/mapTheme.ts`: `useTheme()` returns the one palette; `hooks/themeContext.web.tsx` gives the same palette to the pieces the phone shares |
| Root layout | `app/_layout.tsx` | `app/_layout.web.tsx`: desktop shell, map typefaces, parchment dialogs |

- Metro picks `Foo.web.tsx` over `Foo.tsx` in a browser and never loads it on a phone. Expo Router does the same for routes
  ([platform-specific extensions](https://docs.expo.dev/router/advanced/platform-specific-modules/)), which is why every
  `.web` file needs its phone file beside it.
- Everything that is only the map is imported by `.web` files alone: `components/parchment`, `components/desktop`,
  `components/chat/ChatListView.tsx`, `theme/colors`, `theme/parchment`, `theme/fonts`, `theme/web`, `theme/mapTheme`,
  `components/call/CallPlank.tsx`, `utils/dialogQueue`, `utils/tileGrid`, `assets/parchment`, `assets/fonts`. No phone file imports
  them, so a phone bundle never contains them.
- Of the files that were already in the repo, only `app.json` changes, and only inside its `web` block.
- When a phone screen changes in a way that is not just looks, make the same change in its `.web` twin. A change to
  `_layout.tsx` (a new provider, a new screen) goes into `_layout.web.tsx` too.
- `npx tsc --noEmit` checks the phone build. `npx tsc -p tsconfig.web.json --noEmit` checks the browser build: it resolves
  `.web` files first and leaves out the phone files they replace. `tests/unit/webVariants.test.ts` fails when a `.web` file has
  no phone file, or is missing from `tsconfig.web.json`.

## The pieces

Import from one place: `import { Page, Paper, Text } from '../../components/parchment';` (the code is in
`src/components/parchment/`). Colours come from `const { themeColors } = useTheme()` of `src/theme/mapTheme.ts` (the palette is `src/theme/colors.ts`), never from
`hooks/themeContext`, which belongs to the phone. (A few pieces are shared with the phone and do call it, such as the add-people
sheet and the incoming-call box; in a browser `hooks/themeContext.web.tsx` answers with the same parchment palette, so they come
out in parchment colours, though in the system typeface.)

| Piece | What it is | Use it for |
| --- | --- | --- |
| `Page` | The map behind a screen. `variant="map"` the full chart with islands (main screens, sign-in), `"plain"` parchment with nothing drawn on it (chats, long reading), `"night"` a dark sea chart (calls, media). | The root of every screen. |
| `Paper` | A scrap of the map pinned to the page. `tone` `paper`/`alt`/`accent`/`night`, `seed` or `angle` to turn it a little, `trail` for a dashed route line inside the edge, `torn` `top`/`bottom`/`both` for ragged edges, `pin` `tack`/`nails`/`seal`, `lift` 0 to 3 for shadow, `radius`. `contentStyle` styles the paper itself (padding, row layout); `style` the outside (margin, width). | Cards, list rows, message slips, panels, sheets, inputs. |
| `Text`, `TextInput` | Replace react-native's. `kind` `body` (default), `display`, `label`, `hand`. | All text. |
| `Avatar` | A round brass medallion with the initial in blackletter, or a photo (`uri`), or an `icon`. | People and groups. |
| `MapButton` | `variant` `plank` (ship's plank, the default), `wax` (red wax, the one thing the screen is about), `danger` (dark red wax: delete, leave, hang up), `ghost` (dashed trail, no fill: the quiet second choice). `icon`, `loading`, `disabled`, `small`. | Buttons with words. |
| `RoundButton` | A brass medallion with an icon. `tone` `paper`/`wax`/`wood`/`sea`/`night`, `active` for a lit toggle. Draw the icon in `roundLook(themeColors, tone, active).ink`. | Send, call controls, close, toggles. |
| `Stamp` | A rubber stamp: small capitals in a double frame. | NEW, MUTED, PINNED. |
| `CountSeal` | A red wax seal with a number. Draws nothing for 0. | Unread counts. |
| `Tack`, `WaxSeal` | The brass tack and the blob of wax, to place yourself. | Rarely directly: `Paper pin` covers most uses. |
| `TrailLine` | A dotted trail across the page, `x` for an X at the end. | One or two dividers per screen. Not inside long lists. |
| `PageTitle` | The screen's name in blackletter, `note` in handwriting under it, `right` for a button. | Top of a main screen. |
| `HeroTitle` | A large centred title with a trail and a note. `night` for use over the night sea. | Sign-in, onboarding, call screens. |
| `Note` | A line of quill handwriting. `onPaper` for use on a Paper. | Captions, hints. |
| `Banner` | A ribbon with a word on it. `tone` `wax`/`sea`/`brass`/`paper`. | Date separators, section headings. |
| `Loading`, `Compass` | A turning compass. `Loading` has an optional `label`. | Everywhere a spinner would go. Do not use `ActivityIndicator`. |
| `Unfurl` | Rolls its content open like a scroll (`from="top"` or `"bottom"`), once, when it first shows. Does nothing under "reduce motion". | Toasts, sheets, panels that arrive on top of a screen. |
| `DesktopShell`, `DesktopEmpty`, `Focused` (in `components/desktop`) | The desktop layout: plank rail, list of chats, open page. Already used in `app/_layout.web.tsx`; `DesktopEmpty` is what the Chat tab shows beside the list. `Focused` wraps a tab's page and hides it while another tab is open: on a wide window the pages are transparent, so a hidden tab would show through the open one. | Nothing else needs them. |
| `paperShadow(color, lift)`, `POINTER`, `SHEET_FRAME`, `DIALOG_FRAME`, `useDesktopLayout`, `InShellContext`, `IS_WEB`, `isHovered`, `NATIVE_DRIVER`, `useReduceMotion` | Platform helpers, see [On the web](#on-the-web). | Anything custom that needs a shadow, a hand cursor or an Animated driver. |
| `ART` | The pictures (`wood`, `tear`, `compass`, ...). | `ART.wood` for a plank background. |

`toneLook(themeColors, tone)` gives `{ background, ink, inkSoft, stamp }` for a Paper tone: use `ink` and `inkSoft` for text on it.

### Typefaces

| `kind` | Face | For | Size to start from |
| --- | --- | --- | --- |
| `body` | Crimson Text (regular, bold, italic, bold italic) | Everything that is read, message text | 15 to 17 |
| `display` | Pirata One | Headlines, names, big numbers | 20 and up. It is narrow; it needs size. |
| `label` | IM Fell English SC | Button captions, tags, small labels. Lower case comes out as small capitals. | 12 to 17 |
| `hand` | IM Fell English Italic | Notes in the margin, times, hints | 17 to 20 |

Only `body` has bold and italic. `fontWeight: '700'` and `fontStyle: 'italic'` on a `body` Text pick the right file; on the other
kinds they are ignored. Never write `fontFamily` by hand (the one exception is `tabBarLabelStyle`, which takes `FONT.label`).

### Colours

On the page itself use `text`, `subText`, `accent`, `danger`. On a Paper use `ink`, `inkSoft`, `stamp` (wax red, for highlights
and links). On `accent` (sea blue) or red wax use `buttonText`. On the night sea use `nightInk`, `nightSoft`, `gilt` (polished
gold). Decoration: `brass`, `pins`, `wood`, `trail`, `shadow`, `burn`. All pairs that can meet are contrast-checked in
`tests/unit/colors.test.ts`; do not invent colours.

Do not hard-code colours. The only exceptions: the black and white of video overlays, and scrims, which are warm brown
`rgba(51, 38, 27, 0.55)` and never pure black.

## Behaviour

The look is also how things move and what they say.

- **Pressing sinks.** Buttons and round buttons move down a couple of points and darken when pressed; on the web they brighten
  under the mouse and show a hand cursor. List rows: `opacity` 0.85 and a 1 point shift, as in the chat list.
- **Things arrive by unrolling.** Toasts, sheets and floating panels use `Unfurl`. Screens use the stack's own animation.
- **Waiting is a compass.** `Loading` (with a handwritten label such as "Charting the course...") replaces every spinner.
- **Unread things are tacked up and sealed.** An unread dispatch gets `pin="tack"` and a `CountSeal`.
- **Reduce motion is respected**: `Unfurl` just appears, and nothing else new loops except `Loading`.

### Voice

Flavour goes in the places that are decoration anyway: the handwritten note under a title, empty states, toasts, the caption on
a button, loading labels. Meaning always stays obvious. Never rename something a person has to find.

- Keep plain: tab names (Chat, Me, Add), settings names, permission text, error reasons, anything with a number or a time.
- Add flavour: "all quiet on deck" (nothing unread), "No chats on the horizon" (empty list), "Charting the course..."
  (loading), "Message sent" becomes "Sent to the crew", "Copied" becomes "Copied to your log". One flourish per screen is
  plenty; a pun in every string is tiring.
- Accessibility labels say what the thing does in plain words, whatever it is drawn as.

## Rules

1. Every web screen is a `Page`. Rows, cards, sheets and inputs are `Paper`. All text is the parchment `Text` or `TextInput`.
2. Turn only things that are looked at: list rows, empty-state cards, avatars. Never turn a `TextInput`, a scrolling list, a
   video, a map or anything a finger drags. A message slip may lean by at most half a degree (`maxTilt={0.5}`).
3. `trail` (the dashed line inside a Paper) is for panels and inputs, not for every row of a long list.
4. A dashed border needs the same width on all four sides to draw on Android. A dotted divider is `TrailLine`, not a border.
5. Shadows that need to work on the phone and the web come from `paperShadow` or from `Paper`/the buttons. A bare `elevation`
   does nothing in a browser.
6. Icons are Ionicons. The glyph name must exist in the Ionicons set.
7. Tilt, tear and shadow are for display. Do not put a `Paper` with `angle` or `seed` around something the person types into.
8. Keep the behaviour of every screen exactly as its phone twin has it. This is a re-skin: no changes to data, navigation, permissions, text a
   test depends on, or accessibility roles.
9. An Image that fills its parent is `style={FILL_IMAGE}` (from `components/parchment`), and its tint is the `tintColor` prop. React
   Native Web gives an Image the size of its file before it reads `style`, so left/right/top/bottom alone leave a torn edge
   hundreds of points wide; and spreading `StyleSheet.absoluteFill` into a new object loses its parts on the web.
10. A navigator paints its screens with the navigation theme's background, pale grey by default. `_layout.web.tsx` makes it
    transparent on a wide window so the map the shell paints shows through; keep any new navigator under that `ThemeProvider`.

## On the web

The web build is the same screens and the same pieces. What differs, and where:

| What | Where |
| --- | --- |
| From a window 900 points wide the app is the desktop layout: an 84 point plank rail (Chats, Add, Me; it replaces the tab bar), the list of chats (360 points, 320 on a window under 1100) and the open page. The empty Chats page lies on a landscape sheet of the map (`parchment-map-wide.jpg`); an open chat, Add and Me lie on the plain one (`parchment-plain-wide.jpg`), so a form is never drawn over coastlines and trails (both pictures are web build only). Narrower, it is the phone layout filling the window. | `DesktopShell` in `components/desktop`, rules in `theme/web.ts`, used by `app/_layout.web.tsx` and `app/(tabs)/_layout.web.tsx` |
| Inside the shell a `Page` is transparent and draws no picture of its own (the shell painted one for the whole pane); a modal that needs its own picture passes `force` to `PageTexture` | `InShellContext`, `Page` |
| Lines of text never stretch across a monitor: a conversation is at most 820 points wide, Add and Me 640, sign-in 520, a toast 440 | `READING_WIDTH`, `FORM_WIDTH` in `theme/web.ts` |
| No back button in a conversation (the list is right there); choosing another chat swaps the open one instead of stacking screens | `useDesktopLayout` in `app/chat/[id].tsx`, `ChatListView` |
| The page around the app: title, colours before the app loads (no white flash), the scrollbar, text selection, the keyboard focus ring, no rubber-band scrolling | `app/+html.tsx` |
| Shadows are written as CSS `boxShadow` instead of Android's `elevation` | `paperShadow` in `components/parchment/platform.ts` |
| Hand cursor and hover brightening on buttons | `POINTER`, `isHovered` |
| A `Modal` is drawn over the whole browser window, so a sheet or panel inside one is given `SHEET_FRAME` (full width up to 560 points, centred); a full-height picker (forward, GIFs, group info) is given `DIALOG_FRAME`, a card with margins and a shadow over a dimmed window; the message menu is a torn note in the middle of the window | `SHEET_FRAME`, `DIALOG_FRAME` |
| No native animation engine in a browser, so Animated must not ask for one | `NATIVE_DRIVER` |
| `Alert.alert` does nothing in React Native Web, so `app/_layout.web.tsx` points it at `utils/dialogQueue.ts` and mounts `DialogHost`, which draws each question or notice as a torn sheet under a wax seal, with every button of the call (plank, wax for the main choice, dark wax for a warning, dashed trail for cancel). Escape and a click outside answer with "cancel" when there is one | `utils/dialogQueue.ts`, `DialogHost` |
| A text box is `Field`: a dashed, hand-drawn box around a `TextInput`, which turns brass-red while it has focus. Enter sends a message in a browser, Shift+Enter adds a line | `Field`, `components/chat/MessageInput.tsx` |
| Tab icon and name, and the colour of the browser's address bar on phones | `web` in `app.json`, `assets/images/favicon-compass.png` |

Push notifications and live location sharing are not available in a browser; their screens look the same but the features
check for the platform as before.

Calls run on the browser's own WebRTC. `services/webrtc.web.ts` hands the call code the browser's peer connection and media
devices in the shape of react-native-webrtc's (`services/webrtcBrowser.tsx`): `RTCView` becomes a `<video>`, the other person's
voice plays through a hidden `<audio>`, and `stream.toURL()` is an address that `utils/streamRegistry.ts` turns back into the
stream. A browser allows the microphone and camera only on an https:// page or on localhost; anywhere else `getWebRTC()` is null
and the chat screen says so. When `webrtc.ts` changes (the ICE server list, say), change `webrtc.web.ts` too:
`tests/unit/streamRegistry.test.ts` checks that their exports match.

The call screens have twins too (`call/[id].web.tsx`, `group-call/[id].web.tsx`, with `ControlButton.web.tsx` and
`ParticipantTile.web.tsx`): the logic is copied from the phone's, the drawing is the map. A voice call is a parchment note with
the other person's face, a video call puts their picture in a wooden frame with a nameplate, and the buttons lie on a plank
(`components/call/CallPlank.tsx`). A group call lays its frames out for the shape of the window (`utils/tileGrid.ts`). A computer
has no earpiece and one camera, so the sound-route and flip-camera buttons are not drawn.
There is no floating call bubble in a browser (`ReturnToCallBubble.web.tsx` draws nothing) and nothing about "calls over other
apps" in the Me tab: tabs and windows do that job. "Chats" on the call screen leaves the call running, and the way back is part
of the page (`components/desktop/OnCallChip.tsx`): a button in the rail on a wide window, a slim strip across the top (a link, in
the page's flow, covering nothing) on a narrow window or outside the app. The incoming-call box is the phone's, in parchment
colours. When a phone call screen changes how a call starts, runs or ends, change its twin too.

Ringing has a twin as well (`services/callAudio.web.ts`). The phone plays its own ringtone and tone; a browser has neither, and
SYPH ships no sound files, so the person being called hears a ring and the caller hears the usual "tu-tu", both drawn with the Web
Audio API (`utils/ringTones.ts` holds the notes, `services/webRinger.ts` plays them) while the tab's title flashes, so a call is
noticed from another tab. A browser plays sound only after a click or key press in the page: the first one wakes the audio for the
rest of the visit, and a ring that comes before it starts the moment it happens. A browser cannot buzz, and a closed tab cannot be
woken by a push, so a call rings only in a tab that is open. The other functions of `callAudio.ts` (routing, Bluetooth) answer
"false" there, as in Expo Go.

What you send from a browser reaches other people's phones only through the push gateway (`server/`, see its README): a browser
may not post to Expo's push service, which is how a phone wakes the other phone. `app/_layout.web.tsx` swaps the browser's `fetch`
for one that sends that single request to `EXPO_PUBLIC_PUSH_GATEWAY_URL` with the person's Firebase sign-in token
(`services/pushGateway.ts`), so `services/pushSender.ts` stays shared with the phone. Without a gateway the web version sends
no push and says so once in the console. With one, the console says once that phones are notified through it, and once for each
way the gateway refuses; the gateway's own window says why (`server/README.md`, "If phones are still not notified").

To try it: `npm run web`, or `npx expo export --platform web` and serve the `dist` folder.

### On a phone, and installed

The browser version can be added to a phone's Home Screen and opened like an app. None of it reaches the phone app: it is all
`.web` files, plain files that only they import, `app/+html.tsx` and `public/` (which the web export copies into `dist` as it is).

| What | Where |
| --- | --- |
| The manifest: name SYPH, the map's two colours, `standalone` (no browser bars), start at `/`; icons of 192 and 512 points, and a 512 one with extra margin so Android can cut it round | `public/manifest.webmanifest` |
| The compass rose in a brass ring on night blue as the app icon, and one launch screen for each iPhone and iPad screen size (22, listed in one place and chosen by a media query on the exact width, height and pixel ratio). A size that is not listed shows a plain screen while the app starts. When a new iPhone or iPad appears, add its size to the list and run the script | `public/icons`, `public/splash`, `utils/iosScreens.json`, `utils/iosSplash.ts`, `scripts/make-pwa-assets.py` (Python with Pillow) |
| What iOS reads from the page: the Home Screen icon (180 points, no transparency, or iOS fills it black), the title, "capable", the launch screens, `viewport-fit=cover`. The status bar is `black`, so the page starts below the bar, where the screens already expect it; `black-translucent` would put the app under the clock | `app/+html.tsx` |
| A service worker keeps SYPH's own files on the device so an installed copy opens at once and opens without a connection. The page that starts the app comes from the network (a new deploy arrives as soon as there is a connection) and falls back to the kept copy after 4 seconds or offline. Files whose names carry a hash are kept for good and used without asking the network; icons and the manifest are used at once and refreshed behind. It touches GET requests for this site only: Firebase, Giphy, Expo's push service and the call connection never pass through it, so no token, message or call is kept. Started in a production build only (a development server's files keep their names while they change). Change what it keeps or how, and raise `VERSION` in `sw.js`: the old copies are deleted when the new worker starts | `public/sw.js`, `services/pwa.ts` (`startPwa`, called from `app/_layout.web.tsx`) |
| Me tab, "Install": the browser's own button where the browser gives one (Android, Chrome and Edge), the Share steps in an iPhone or iPad browser (it never offers anything itself), nothing once SYPH is installed | `components/profile/InstallSection.tsx`, `installKind` in `services/pwa.ts` |
| A phone's browser zooms into any box whose text is under 16 points, so the search and GIF boxes are 16; no double-tap zoom, no rubber band, no text enlarging when the phone turns, room beside the notch when it lies on its side, and a bottom tab bar that grows with its labels (its height is a minimum, not a fixed 64: Chrome for Android showed only the top half of the labels, and large system text cut them) | `app/+html.tsx`, the boxes in `GifPicker.web.tsx`, `GroupInfoModal.web.tsx`, `chat/[id].web.tsx`, `ChatListView.tsx` |
| iOS does not shrink the page when the keyboard comes up: it slides it. So while somebody types and the visible part is 120 points or more shorter than the page, the app is sized to what can be seen and moved with it, which keeps the message box above the keyboard. Chrome on Android shrinks the page itself (`interactive-widget=resizes-content`) | `services/viewportFit.ts`, called from `app/_layout.web.tsx` |
| The host says how long to keep each kind of file: the worker, the manifest and the start page are checked every time (`no-cache`), `/_expo/static` is kept for a year (hashed names), the manifest is `application/manifest+json` | `firebase.json` |

To install from an iPhone or iPad, open the https address of the deployed site in Safari, tap Share, then "Add to Home
Screen". A phone's browser installs only a page served over https (or `localhost`), as the microphone does. To deploy: `npx
expo export --platform web`, then `firebase deploy --only hosting`.

What to expect, and what is not built:
- The installed copy on an iPhone has its own storage, apart from Safari's, so the person signs in again once after installing.
- iOS keeps the icon and launch screen it saw when the app was added. After a new icon, remove the app and add it again.
- Push to a closed installed app is not built (it needs Web Push keys on the gateway and a subscription in the page). Messages
  and calls arrive while the app is open, as in a tab; the phone app is what wakes a phone.
- The window layout is the one that was there: under 900 points it is the phone layout with the tab bar along the bottom.

Checked by `tests/unit/pwa.test.ts`, `pwaFiles.test.ts`, `serviceWorker.test.ts` (the worker run against fake caches) and
`viewportFit.test.ts`, and once in headless Chromium (Dec 2) against a copy of the site with the real `public/` folder and the real
page head: the manifest was accepted with no errors and nothing stood in the way of installing it, the worker started and kept the
app's files, the app opened with the network switched off, a new deploy came through when the network was back, and each of the 22
launch screens was chosen by exactly the screens it is meant for, as were all 45 iPhone and iPad profiles Playwright knows. Not
checked: Safari, any real iPhone or iPad (the Share steps, the launch screens, the status bar, the keyboard fit), and the app's own
screens on a phone-sized window.

## Assets

Made by `scripts/make-parchment-art.py` (Python with Pillow and numpy) into `assets/parchment/`. Re-run it after changing a
colour or a drawing; the random seed is fixed so the output only changes when the script does.

| File | |
| --- | --- |
| `parchment-map.jpg`, `parchment-plain.jpg`, `night-sea.jpg` | Page backgrounds |
| `wood.jpg` | Planks: buttons, tab bar |
| `parchment-map-wide.jpg`, `parchment-plain-wide.jpg` | The same two pages in landscape, for desktop browser windows (loaded only by the web build, `wideArt.web.ts`) |
| `tear.png`, `tear-rim.png` | The ragged edge and its pale fibres (tinted at run time) |
| `seal.png`, `seal-ring.png` | Sealing wax and the groove stamped in it (tinted at run time) |
| `compass.png` | The compass rose (tinted at run time) |
| `../images/favicon-compass.png` | Browser tab icon |

Typefaces, in `assets/fonts/` with their licences in `assets/fonts/licenses/` (all SIL Open Font License): Pirata One, Crimson
Text, IM Fell English SC, IM Fell English. They are subset to Latin, Latin Extended, punctuation, arrows and the rupee sign.

## Where things are

```
src/theme/colors.ts        the palette
src/theme/mapTheme.ts      useTheme() for the .web files: returns the one palette
src/theme/parchment.ts     fonts, tilt, shadows, colour helpers (tested)
src/theme/fonts.ts         the font files and loading them
src/theme/web.ts           how the app sits in a browser window (tested)
src/components/parchment/  the pieces above
src/components/desktop/    the rail, list and map page around the screens on a wide window
src/app/**/*.web.tsx       the browser's screens, each beside the phone's
src/app/+html.tsx          the page around the app on the web
src/services/pwa.ts        the service worker's start, the install offer, which way to install applies (tested)
src/services/viewportFit.ts  keeps the app above a phone's keyboard (tested)
src/components/profile/InstallSection.tsx  the Me tab's Install card
src/utils/iosScreens.json  the iPhone and iPad screen sizes that get a launch screen
public/                    manifest, icons, launch screens, sw.js: copied into dist as they are
scripts/make-pwa-assets.py
scripts/make-parchment-art.py
tsconfig.web.json          type-check of the browser build
tests/unit/colors.test.ts, parchment.test.ts, web.test.ts, dialogQueue.test.ts, tileGrid.test.ts, themeContext.test.ts, webVariants.test.ts, pwa.test.ts, pwaFiles.test.ts, serviceWorker.test.ts, viewportFit.test.ts
```
