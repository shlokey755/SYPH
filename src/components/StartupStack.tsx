/**
 * StartupStack.tsx
 * The app's root stack. Screen animations are off until the native splash is gone: the hand-off from the entry route
 * to the first real screen happens under the splash, and a slide or fade still running when the splash goes would be
 * the twitch this is here to prevent. After that the transitions are back: the animation style chosen in the Me tab (Standard
 * is the phone's usual push; see utils/motionSettings.ts) for every screen that does not say otherwise, which includes opening a
 * chat and opening a person's profile. With the phone's "remove animations" setting on, screens simply appear.
 */

import { Stack } from 'expo-router';
import React from 'react';
import { useTheme } from '../hooks/themeContext';
import { useScreenAnimation } from '../hooks/useMotion';
import { useSplashHidden } from '../hooks/useSplashGate';

export function StartupStack({ children }: { children: React.ReactNode }) {
  const { themeColors } = useTheme();
  const splashHidden = useSplashHidden();
  const screenAnimation = useScreenAnimation();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: splashHidden ? screenAnimation : 'none',
        contentStyle: { backgroundColor: themeColors.background },
      }}
    >
      {children}
    </Stack>
  );
}
