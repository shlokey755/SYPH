/**
 * me.tsx
 * Me Tab - Profile editor: name, username change (1x per day), sign-in email, notifications, theme, accent colour wheel, silhouettes and edges, animations.
 * The avatar is always the user's initial: there is no photo upload because the app has no file storage.
 */

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { themeList, useTheme } from '../../hooks/themeContext';
import { useToast } from '../../hooks/toastNotifications';
import { useAuth } from '../../hooks/useAuth';
import { useUserProfile } from '../../hooks/useUserProfile';
import { useUserSettings } from '../../hooks/useUserSettings';
import { AccentSection } from '../../components/profile/AccentSection';
import { EdgesSection } from '../../components/profile/EdgesSection';
import { MotionSection } from '../../components/profile/MotionSection';
import { SilhouettesSection } from '../../components/profile/SilhouettesSection';
import { Shaped, ShapedPressable } from '../../components/shapes/Shaped';
import { AccountEmailSection } from '../../components/profile/AccountEmailSection';
import { SoundsSection } from '../../components/profile/SoundsSection';
import { UpdateSection } from '../../components/profile/UpdateSection';
import { NameSection } from '../../components/profile/NameSection';
import { isPushSupported, registerForPush } from '../../services/pushService';
import { MotionInput } from '../../components/MotionInput';

/** Where the "My Profile" heading rests, measured from the top of the screen. */
const HEADING_TOP = 50;

export default function MeTab() {
  const insets = useSafeAreaInsets();
  const { currentUser, logout, refreshCurrentUser } = useAuth();
  const { profile, canChangeUsername, timeUntilCanChange, updateUsername, patchProfile } =
    useUserProfile(currentUser?.uid);

  const { selectedTheme, themeColors, setTheme } = useTheme();
  const router = useRouter();

  const toast = useToast();
  const { settings, setNotifications } = useUserSettings();

  const [newUsername, setNewUsername] = useState('');
  const [isChangingUsername, setIsChangingUsername] = useState(false);

  const handleToggleNotifications = async (enabled: boolean) => {
    try {
      await setNotifications(enabled);
      // Turning alerts on is the moment to ask for the system permission and explain if it is blocked.
      if (enabled && currentUser && isPushSupported()) {
        const result = await registerForPush(currentUser.uid, settings.expoPushTokens);
        if (result.status === 'denied') {
          toast.info('Notifications are blocked', 'Allow notifications for SYPH in your phone settings.');
        }
      }
    } catch (e) {
      toast.error('Could not update notifications', e instanceof Error ? e.message : undefined);
    }
  };

  const handleChangeUsername = async () => {
    if (!newUsername.trim()) {
      Alert.alert('Error', 'Please enter a new username');
      return;
    }

    if (!canChangeUsername) {
      Alert.alert('Try Again Tomorrow', `You can change your username in ${timeUntilCanChange}`);
      return;
    }

    setIsChangingUsername(true);
    const result = await updateUsername(newUsername.trim());

    if (result.success) {
      Alert.alert('Success', 'Username updated!');
      void refreshCurrentUser(); // so messages and calls from now on use the new name
      setNewUsername('');
    } else {
      Alert.alert('Error', result.error || 'Failed to update username');
    }

    setIsChangingUsername(false);
  };

  const handleLogout = async () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          try {
            await logout();
            // Pointing to the root group-level route or login entry layout 
            // preventing the unmatched route fallback warning.
            router.replace('/(auth)/login');
          } catch (error: any) {
            Alert.alert('Logout Error', error.message || 'Failed to log out.');
          }
        },
      },
    ]);
  };

  if (!profile) {
    return (
      <View style={[styles.container, { backgroundColor: themeColors.background, justifyContent: 'center' }]}>
        <ActivityIndicator size="large" color={themeColors.accent} />
      </View>
    );
  }

  // The status bar's strip stays outside the scroll view, so scrolled text cannot run under the clock.
  return (
    <View style={[styles.container, { backgroundColor: themeColors.background, paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={{ paddingTop: Math.max(0, HEADING_TOP - insets.top) }}>
        <View style={[styles.header, { borderBottomColor: themeColors.border }]}>
          <Text style={[styles.headerTitle, { color: themeColors.text }]}>My Profile</Text>
        </View>

        {/* Avatar: initial only (no photos, the app has no file storage) */}
        <View style={[styles.section, styles.photoSection]}>
          <Shaped group="avatars" style={[styles.photo, styles.photoPlaceholder, { backgroundColor: themeColors.accent }]}>
            <Text style={[styles.photoInitial, { color: themeColors.buttonText }]}>
              {(profile?.username?.[0] ?? '?').toUpperCase()}
            </Text>
          </Shaped>
        </View>

        {/* Name Section (optional display name, FR-02) */}
        <NameSection
          uid={currentUser!.uid}
          username={profile.username}
          savedName={profile.displayName ?? ''}
          onSaved={(name) => {
            patchProfile({ displayName: name });
            void refreshCurrentUser();
          }}
        />

        {/* Username Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: themeColors.subText }]}>Username</Text>
          <Shaped group="fields" style={[styles.usernameDisplay, { backgroundColor: themeColors.cardBackground, borderColor: themeColors.border }]}>
            <Text style={[styles.currentUsername, { color: themeColors.accent }]}>
              @{profile?.username || 'User'}
            </Text>
          </Shaped>

          <Shaped group="fields" focus style={[styles.input, { backgroundColor: themeColors.inputBg, borderColor: themeColors.border }]}>
            <MotionInput
              style={[styles.inputText, { color: themeColors.text }]}
              placeholder="New username"
              placeholderTextColor={themeColors.subText}
              value={newUsername}
              onChangeText={setNewUsername}
              autoCapitalize="none"
              editable={!isChangingUsername}
            />
          </Shaped>

          {!canChangeUsername && (
            <Shaped group="cards" style={styles.warningBox}>
              <Ionicons name="alert-circle" size={16} color="#FFC107" />
              <View style={styles.warningContent}>
                <Text style={styles.warningTitle}>Try Again Tomorrow</Text>
                <Text style={styles.warningText}>{timeUntilCanChange}</Text>
              </View>
            </Shaped>
          )}

          <ShapedPressable
            group="buttons"
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: themeColors.accent },
              { opacity: pressed ? 0.6 : 1 },
              (!canChangeUsername || isChangingUsername) && { opacity: 0.6 },
            ]}
            onPress={handleChangeUsername}
            disabled={!canChangeUsername || isChangingUsername}
          >
            <Text style={[styles.buttonText, { color: themeColors.buttonText }]}>
              {isChangingUsername ? 'Updating...' : 'Change Username (1x per day)'}
            </Text>
          </ShapedPressable>
        </View>

        {/* Sign-in email (FR-01) */}
        <AccountEmailSection />

        {/* App update: active only when a new update arrives */}
        <UpdateSection />

        {/* Notifications Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: themeColors.subText }]}>Notifications</Text>
          <Shaped group="cards" style={[styles.switchRow, { backgroundColor: themeColors.cardBackground, borderColor: themeColors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchLabel, { color: themeColors.text }]}>Mute all messages</Text>
              <Text style={{ color: themeColors.subText, fontSize: 12 }}>
                Silences message alerts, and call alerts while SYPH is closed. To mute one chat, use the bell in its header.
              </Text>
              {!isPushSupported() && (
                <Text style={{ color: themeColors.subText, fontSize: 12, marginTop: 4 }}>
                  Alerts while the app is closed need an installed build; in Expo Go you get in-app alerts only.
                </Text>
              )}
            </View>
            {/* The stored setting is "notifications enabled", so the switch shows the opposite: on means muted. */}
            <Switch
              value={!settings.notificationsEnabled}
              onValueChange={(muted) => handleToggleNotifications(!muted)}
              trackColor={{ true: themeColors.accent, false: themeColors.border }}
            />
          </Shaped>
        </View>

        {/* Ringtone, message tone and vibration */}
        <SoundsSection />

        {/* Theme Options Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: themeColors.subText }]}>Theme</Text>
          <View style={styles.themeContainer}>
            {themeList.map((item) => {
              const isSelected = selectedTheme === item.id;
              return (
                <ShapedPressable
                  key={item.id}
                  group="cards"
                  style={[
                    styles.themeOption,
                    { backgroundColor: themeColors.cardBackground, borderColor: themeColors.border },
                    isSelected && { borderColor: themeColors.accent, borderWidth: 2 },
                  ]}
                  onPress={() => setTheme(item.id)}
                >
                  <View style={styles.themePreview}>
                    <View style={[styles.colorBadge, { backgroundColor: item.colors.background, borderWidth: 1, borderColor: item.colors.border }]} />
                    <View style={[styles.colorBadge, { backgroundColor: item.colors.accent }]} />
                  </View>
                  <Text style={[styles.themeLabel, { color: themeColors.subText }, isSelected && { color: themeColors.text, fontWeight: '600' }]}>
                    {item.label}
                  </Text>
                  {isSelected && (
                    <Ionicons name="checkmark-circle" size={18} color={themeColors.accent} style={styles.checkIcon} />
                  )}
                </ShapedPressable>
              );
            })}
          </View>
        </View>

        {/* Colour wheel: one hue over the theme, and the launcher icon to match */}
        <AccentSection />

        {/* Silhouettes and Edges & angles: the outline of avatars, bubbles, buttons, fields, cards and badges */}
        <SilhouettesSection />
        <EdgesSection />

        {/* Animations (v4.0): how SYPH moves, or Off to remove every animation */}
        <MotionSection />

        {/* Logout Section */}
        <View style={styles.section}>
          <ShapedPressable
            group="buttons"
            style={({ pressed }) => [
              styles.logoutButton,
              { backgroundColor: themeColors.cardBackground, borderColor: themeColors.danger, opacity: pressed ? 0.6 : 1 },
            ]}
            onPress={handleLogout}
          >
            <Ionicons name="log-out" size={20} color={themeColors.danger} />
            <Text style={[styles.logoutText, { color: themeColors.danger }]}>Logout</Text>
          </ShapedPressable>
        </View>

        {/* Credit required by the licence of the animated emoji (CC BY 4.0) */}
        <Text style={[styles.credit, { color: themeColors.subText }]}>
          Animated emoji: Noto Emoji Animation by Google, licensed CC BY 4.0
        </Text>

        <View style={styles.spacer} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 15,
    paddingBottom: 15,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  section: {
    paddingHorizontal: 15,
    marginBottom: 25,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 12,
    textTransform: 'uppercase',
  },
  usernameDisplay: {
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
  },
  currentUsername: {
    fontSize: 18,
    fontWeight: '600',
  },
  input: {
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
  },
  inputText: {
    fontSize: 16,
    padding: 0,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2A2A1A',
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#FFC107',
  },
  warningContent: {
    marginLeft: 12,
    flex: 1,
  },
  warningTitle: {
    color: '#FFC107',
    fontWeight: '600',
    fontSize: 14,
  },
  warningText: {
    color: '#aaa',
    fontSize: 12,
    marginTop: 4,
  },
  button: {
    padding: 15,
    alignItems: 'center',
  },
  buttonText: {
    fontWeight: '600',
    fontSize: 14,
  },
  themeContainer: {
    gap: 10,
  },
  themeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
  },
  themePreview: {
    flexDirection: 'row',
    marginRight: 12,
  },
  colorBadge: {
    width: 16,
    height: 16,
    borderWidth: 1,
    borderColor: '#777',
    marginRight: -4,
  },
  themeLabel: {
    fontSize: 15,
    flex: 1,
  },
  checkIcon: {
    marginLeft: 'auto',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderWidth: 1,
  },
  credit: {
    fontSize: 11,
    textAlign: 'center',
    paddingHorizontal: 15,
    marginTop: -10,
  },
  logoutText: {
    fontWeight: '600',
    fontSize: 16,
    marginLeft: 12,
  },
  photoSection: {
    alignItems: 'center',
    marginTop: 20,
  },
  photo: {
    width: 96,
    height: 96,
  },
  photoPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoInitial: {
    fontSize: 38,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
  },
  switchLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  spacer: {
    height: 30,
  },
});