// src/app/+html.tsx
// The page around the app in a web browser (expo-router static rendering, SDK 57 form: no document context yet).
// It runs only in Node during `expo export`, never on the phone, and cannot use the DOM. The tab title, the tab icon and the
// browser's address-bar colour come from `web` in app.json. The installed-app parts (manifest, icons, the Home Screen tags an
// iPhone reads, the launch screens) come from public/ and are linked here; docs/PARCHMENT.md, "On a phone, and installed".
import { ScrollViewStyleReset } from 'expo-router/html';
import { type PropsWithChildren } from 'react';
import { type IosScreen, splashFile, splashMedia } from '../utils/iosSplash';
import iosScreens from '../utils/iosScreens.json';

// The colours here are the vintage palette (src/theme/colors.ts) written out, because this file cannot import app code that
// pulls in React Native. If a colour there changes, change it here too.
const PAGE_CSS = `
html, body { background: #14232E; color-scheme: light; }
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; overscroll-behavior: none; }
body { -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; overscroll-behavior: none; -webkit-tap-highlight-color: transparent; }
* { touch-action: manipulation; }
#root { padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
::selection { background: #8F2619; color: #F6EBC9; }
* { scrollbar-width: thin; scrollbar-color: #8A6A2C rgba(42, 25, 11, 0.18); }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: rgba(42, 25, 11, 0.18); }
::-webkit-scrollbar-thumb { background: #8A6A2C; border-radius: 6px; border: 2px solid transparent; background-clip: padding-box; }
[tabindex]:focus-visible, input:focus-visible, textarea:focus-visible, a:focus-visible {
  outline: 2px dashed #33200F; outline-offset: 3px; box-shadow: 0 0 0 5px rgba(243, 229, 189, 0.85);
}
input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus, textarea:-webkit-autofill {
  -webkit-text-fill-color: #33200F; caret-color: #33200F; -webkit-box-shadow: 0 0 0 1000px #F3E5BD inset; transition: background-color 600000s 0s;
}
noscript { display: block; padding: 48px 24px; text-align: center; color: #EBD9AE; font: 20px/1.4 Georgia, serif; }
`;

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        {/* viewport-fit=cover lets the page reach under the notch and the home bar (the app pads for them); resizes-content
            makes Chrome on Android shrink the page when the keyboard opens, as iOS cannot (services/viewportFit.ts). */}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover, interactive-widget=resizes-content"
        />
        <meta name="theme-color" content="#14232E" />
        {/* Installable: the manifest for Android, Chrome and Edge, the tags below for the Home Screen of an iPhone or iPad. */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="application-name" content="SYPH" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="SYPH" />
        {/* A black bar above the page: the page starts below it, so nothing needs to know where the notch is. */}
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />
        {/* Telephone numbers in a message stay plain text instead of turning into blue links. */}
        <meta name="format-detection" content="telephone=no" />
        {(iosScreens as IosScreen[]).map((screen) => (
          <link key={screen.name} rel="apple-touch-startup-image" href={splashFile(screen)} media={splashMedia(screen)} />
        ))}
        {/* Disables body scrolling so ScrollView and FlatList behave like they do on the phone. */}
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
      </head>
      <body>
        {children}
        <noscript>This map needs JavaScript to unroll. Switch it on and come back, matey.</noscript>
      </body>
    </html>
  );
}
