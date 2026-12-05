// src/app/_layout.tsx
// Defines the background location task. It must be loaded in the global scope of the bundle, because Android can start
// the app only to run it (live location sharing while SYPH is closed).
import '../services/liveLocationTask';
import { Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { ShapeProvider } from '../hooks/shapeContext';
import { ThemeProvider, useTheme } from '../hooks/themeContext';
import { ActiveCallProvider } from '../components/call/ActiveCallHost';
import { ChatShortcutsBridge } from '../components/ChatShortcutsBridge';
import { StartupStack } from '../components/StartupStack';
import { ToastProvider } from '../hooks/toastNotifications';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { useSignedOutRedirect } from '../hooks/useSignedOutRedirect';
import { ConversationsProvider } from '../hooks/useConversations';
import { useCallAccessPrompt } from '../hooks/useCallAccessPrompt';
import { IncomingCallsProvider } from '../hooks/useIncomingCalls';
import { useCallScreenAnimation } from '../hooks/useMotion';
import { useSplashGate } from '../hooks/useSplashGate';
import { UserSettingsProvider } from '../hooks/useUserSettings';
import { restoreLiveShares } from '../services/liveLocationManager';
import { keepSplashVisible } from '../services/splashService';

// In global scope on purpose: the native splash stays up until the app is ready (see utils/splash.ts), and this must run
// before the first render, otherwise the splash can already be gone.
keepSplashVisible();

function RootNav() {
  const { themeColors } = useTheme();
  const { isLoading, firebaseUser } = useAuth();
  useSplashGate(!isLoading);
  useSignedOutRedirect(firebaseUser?.uid, isLoading); // logging out (or losing the account) always lands on the login page
  const callAnimation = useCallScreenAnimation(); // the call screens rise from the bottom unless another animation style was chosen

  // Ringtone access, "Display over other apps" and full-screen call alerts are asked once per phone when the app starts, not
  // on top of a call screen (a cold start from a call notification opens one).
  const pathname = usePathname();
  useCallAccessPrompt(!isLoading && !/^\/(call|group-call)\//.test(pathname));

  // A live location share that was running when SYPH closed continues, or is ended if its time ran out.
  const uid = firebaseUser?.uid;
  useEffect(() => {
    if (uid) void restoreLiveShares(uid).catch(() => {});
  }, [uid]);

  return (
    <>
      <StatusBar barStyle={themeColors.isDark ? 'light-content' : 'dark-content'} />
      <ChatShortcutsBridge />
      <StartupStack>
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="contact/[uid]" />
        <Stack.Screen name="shortcut/[action]" />
        {/* No swipe-back: it is easy to do by accident mid-call. The minimise button and the Android back button leave the
            call running (see ActiveCallHost); only hanging up ends it. */}
        <Stack.Screen name="call/[id]" options={{ gestureEnabled: false, animation: callAnimation }} />
        <Stack.Screen name="group-call/[id]" options={{ gestureEnabled: false, animation: callAnimation }} />
      </StartupStack>
    </>
  );
}

// Provider order matters: settings, conversations and incoming calls read the signed-in user; toasts read the theme and the
// outlines (Me tab > Silhouettes); the active call runs inside incoming calls (it marks the device busy) and above every screen
// (it outlives them).
export default function RootLayout() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <ShapeProvider>
          <ToastProvider>
            <UserSettingsProvider>
              <ConversationsProvider>
                <IncomingCallsProvider>
                  <ActiveCallProvider>
                    <RootNav />
                  </ActiveCallProvider>
                </IncomingCallsProvider>
              </ConversationsProvider>
            </UserSettingsProvider>
          </ToastProvider>
        </ShapeProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
