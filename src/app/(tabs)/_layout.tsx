// app/(tabs)/_layout.tsx
import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PushNotificationsBridge } from '../../components/PushNotificationsBridge';
import { SwipeTabs } from '../../components/SwipeTabs';
import { useTheme } from '../../hooks/themeContext';
import { useConversations } from '../../hooks/useConversations';
import { useTabMotion } from '../../hooks/useTabMotion';

/** Each tab's content is wrapped so a sideways swipe moves to the next or previous tab (the tab bar still works). */
const swipeLayout = ({
  route,
  navigation,
  children,
}: {
  route: { name: string };
  navigation: { navigate: (name: string) => void };
  children: React.ReactNode;
}) => (
  <SwipeTabs name={route.name} navigate={navigation.navigate}>
    {children}
  </SwipeTabs>
);

export default function TabsLayout() {
  const { themeColors } = useTheme();
  const { unreadTotal } = useConversations();
  const insets = useSafeAreaInsets();
  const motion = useTabMotion();

  return (
    <>
    <PushNotificationsBridge />
    <Tabs
      screenLayout={swipeLayout}
      screenOptions={{
        ...motion, // the new tab fades in over the old one with an ease, plus the chosen style's movement (a swipe and a tap alike)
        headerShown: false,
        tabBarStyle: {
          backgroundColor: themeColors.cardBackground,
          borderTopColor: themeColors.border,
          borderTopWidth: 1,
          height: 60 + insets.bottom,
          paddingBottom: insets.bottom > 0 ? insets.bottom : 8,
          paddingTop: 8,
        },
        tabBarActiveTintColor: themeColors.accent,
        tabBarInactiveTintColor: themeColors.subText,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      {/* 1. Main Chat Screen (index.tsx) */}
      <Tabs.Screen
        name="index"
        options={{
          title: 'Chat',
          tabBarBadge: unreadTotal > 0 ? (unreadTotal > 99 ? '99+' : unreadTotal) : undefined,
          tabBarBadgeStyle: { backgroundColor: themeColors.accent, color: themeColors.buttonText },
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="chatbubbles" size={size} color={color} />
          ),
        }}
      />

      {/* 2. Profile Screen (me.tsx) */}
      <Tabs.Screen
        name="me"
        options={{
          title: 'Me',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person" size={size} color={color} />
          ),
        }}
      />

      {/* 3. Add Friends & Groups Screen (add.tsx) */}
      <Tabs.Screen
        name="add"
        options={{
          title: 'Add',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="add-circle" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
    </>
  );
}