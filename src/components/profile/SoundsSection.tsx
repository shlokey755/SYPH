/**
 * SoundsSection.tsx
 * "Sounds & vibration" in the Me tab: vibration on or off, touch feedback on or off, and the phone's own call ringtone and
 * notification sound with a button to hear each.
 *
 * SYPH has no sounds of its own. Calls ring with the ringtone chosen in the phone's settings, and new messages use the phone's
 * notification sound, the same whether SYPH is open or closed. Under each sound a "Set SYPH's sound settings" link opens the
 * phone's Settings app on the right page (utils/soundSettings.ts), where one of the sounds already installed on the phone is
 * picked; the button at the bottom opens the phone's Sound settings. The two switches live on this phone
 * (services/alertPrefsStore.ts) and apply while SYPH is open; while it is closed Android decides the buzz from the notification
 * settings for SYPH.
 */

import React, { useEffect } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import * as Application from 'expo-application';
import { useTheme } from '../../hooks/themeContext';
import { buzz } from '../../services/alertSounds';
import { setAlertPrefs, useAlertPrefs } from '../../services/alertPrefsStore';
import { getActiveCall } from '../../services/activeCallStore';
import { startRinging, stopRinging } from '../../services/callAudio';
import { playPhoneMessageSound } from '../../services/callOverlay';
import { MESSAGE_BUZZ_PATTERN, ringPlan, TOUCH_TICK_MS } from '../../utils/alertPrefs';
import { MESSAGES_CHANNEL_ID } from '../../utils/push';
import { SoundTarget, soundSettingsAttempts } from '../../utils/soundSettings';
import { Shaped, ShapedPressable } from '../shapes/Shaped';

/** How long the ringtone test plays. */
const PREVIEW_SECONDS = 3;

/** SYPH's Android package, for when the phone does not say (it always does in an installed build). */
const FALLBACK_PACKAGE = 'com.syph.chat';

/**
 * Opens the phone's Settings app where this sound is chosen (the ringtone: Sound settings; the message sound: SYPH's Messages
 * notification page). Tries the next page when the phone has no such page, and the app's own settings page as a last resort.
 */
async function openSoundSettings(target: SoundTarget) {
  if (Platform.OS !== 'android') return void Linking.openSettings();
  const attempts = soundSettingsAttempts(target, Application.applicationId ?? FALLBACK_PACKAGE, MESSAGES_CHANNEL_ID);
  for (const attempt of attempts) {
    try {
      await Linking.sendIntent(attempt.action, attempt.extras);
      return;
    } catch {
      // This phone has no such page: try the next one.
    }
  }
  void Linking.openSettings();
}

export function SoundsSection() {
  const { themeColors } = useTheme();
  const prefs = useAlertPrefs();

  // Leaving the screen silences a test that is still playing.
  useEffect(() => () => void stopRinging(), []);

  const testRingtone = () => {
    if (getActiveCall()) return; // never ring into a call
    stopRinging();
    startRinging(ringPlan({ ...prefs, vibrate: false }).pattern, PREVIEW_SECONDS);
  };

  const row = [styles.row, { borderColor: themeColors.border }];
  const testButton = (label: string, onPress: () => void) => (
    <ShapedPressable
      group="buttons"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.button, { borderColor: themeColors.accent }]}
    >
      <Text style={[styles.buttonText, { color: themeColors.accent }]}>Test</Text>
    </ShapedPressable>
  );

  // The link under a sound: opens the phone's Settings app on the page where that sound is chosen.
  const settingsLink = (target: SoundTarget, label: string) => (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => void openSoundSettings(target)}
      hitSlop={8}
      style={styles.link}
    >
      <Text style={[styles.hint, styles.linkText, { color: themeColors.accent }]}>Set SYPH's sound settings</Text>
    </Pressable>
  );

  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: themeColors.subText }]}>Sounds & vibration</Text>
      <Shaped group="cards" style={[styles.card, { backgroundColor: themeColors.cardBackground, borderColor: themeColors.border }]}>
        <View style={row}>
          <View style={styles.grow}>
            <Text style={[styles.label, { color: themeColors.text }]}>Vibration</Text>
            <Text style={[styles.hint, { color: themeColors.subText }]}>Buzz for ringing calls and new messages</Text>
          </View>
          <Switch
            value={prefs.vibrate}
            onValueChange={(vibrate) => {
              setAlertPrefs({ vibrate });
              if (vibrate) buzz([...MESSAGE_BUZZ_PATTERN]);
            }}
            trackColor={{ true: themeColors.accent, false: themeColors.border }}
          />
        </View>

        <View style={row}>
          <View style={styles.grow}>
            <Text style={[styles.label, { color: themeColors.text }]}>Touch feedback</Text>
            <Text style={[styles.hint, { color: themeColors.subText }]}>
              A tick when you send a message, and a pulse when a call connects or ends
            </Text>
          </View>
          <Switch
            value={prefs.touchFeedback}
            onValueChange={(touchFeedback) => {
              setAlertPrefs({ touchFeedback });
              if (touchFeedback) buzz(TOUCH_TICK_MS);
            }}
            trackColor={{ true: themeColors.accent, false: themeColors.border }}
          />
        </View>

        <View style={row}>
          <View style={styles.grow}>
            <Text style={[styles.label, { color: themeColors.text }]}>Call ringtone</Text>
            {settingsLink('ringtone', "Set SYPH's call ringtone in the phone's settings")}
          </View>
          {testButton('Test the call ringtone', testRingtone)}
        </View>

        <View style={row}>
          <View style={styles.grow}>
            <Text style={[styles.label, { color: themeColors.text }]}>Message sound</Text>
            {settingsLink('messages', "Set SYPH's message sound in the phone's settings")}
          </View>
          {testButton('Test the message sound', () => void playPhoneMessageSound(1))}
        </View>

        <View style={styles.note}>
          <Text style={[styles.hint, { color: themeColors.subText }]}>
            SYPH has no sounds of its own. Tap "Set SYPH's sound settings" under a sound to open your phone's Settings app and pick
            one of the sounds already installed on the phone, for SYPH open or closed. The silent and vibrate modes of the phone are
            respected.
          </Text>
          <ShapedPressable
            group="buttons"
            accessibilityRole="button"
            accessibilityLabel="Open the phone's sound settings"
            onPress={() => void openSoundSettings('ringtone')}
            style={[styles.button, styles.settingsButton, { borderColor: themeColors.accent }]}
          >
            <Text style={[styles.buttonText, { color: themeColors.accent }]}>Open phone sound settings</Text>
          </ShapedPressable>
        </View>
      </Shaped>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 15, marginBottom: 25 },
  title: { fontSize: 12, fontWeight: '600', marginBottom: 12, textTransform: 'uppercase' },
  card: { borderWidth: 1, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  grow: { flex: 1 },
  label: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 12 },
  link: { alignSelf: 'flex-start' },
  linkText: { textDecorationLine: 'underline', fontWeight: '600' },
  button: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  buttonText: { fontSize: 13, fontWeight: '600' },
  note: { padding: 14, gap: 10 },
  settingsButton: { alignSelf: 'flex-start' },
});
