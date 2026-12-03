/**
 * InstallSection.tsx
 * The "Install" card in the Me tab (the browser version only: me.web.tsx is the one screen that shows it). Android, Chrome and Edge
 * hand the page an install window, which sits behind a button; an iPhone or iPad has no install button for a web page at all, so
 * it gets the steps for the Share menu. The card draws nothing once SYPH is installed, or in a browser that cannot install a page.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { installKind, installOffer, readInstallEnv } from '../../services/pwa';
import { useTheme } from '../../theme/mapTheme';
import { MapButton, Text } from '../parchment';

export function InstallSection() {
  const { themeColors } = useTheme();
  const [, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  // The browser's offer can arrive after this screen is open, and is used up by the button.
  useEffect(() => installOffer.subscribe(() => refresh((n) => n + 1)), []);

  const kind = installKind(readInstallEnv());
  if (kind === 'installed' || kind === 'none') return null;

  const install = async () => {
    setBusy(true);
    try {
      await installOffer.prompt();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section}>
      <Text kind="label" style={[styles.title, { color: themeColors.stamp }]}>Install</Text>
      <View style={[styles.card, { backgroundColor: themeColors.paper, borderColor: themeColors.trail }]}>
        {kind === 'prompt' ? (
          <>
            <Text style={[styles.hint, { color: themeColors.subText }]}>
              Put SYPH on this device, so it opens full screen from your home screen like any other app.
            </Text>
            <MapButton title="Install SYPH" onPress={install} loading={busy} />
          </>
        ) : (
          <>
            <Text style={[styles.hint, { color: themeColors.subText }]}>
              Add SYPH to your Home Screen, and it opens full screen like any other app.
            </Text>
            <View style={styles.step}>
              <Ionicons name="share-outline" size={24} color={themeColors.accent} />
              <Text style={[styles.stepText, { color: themeColors.text }]}>Tap Share, in the bar of your browser.</Text>
            </View>
            <View style={styles.step}>
              <Ionicons name="add-circle-outline" size={24} color={themeColors.accent} />
              <Text style={[styles.stepText, { color: themeColors.text }]}>Choose “Add to Home Screen”, then Add.</Text>
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 15, marginBottom: 25 },
  title: { fontSize: 17, letterSpacing: 1, marginBottom: 10 },
  card: { padding: 14, borderRadius: 4, borderWidth: 1.5, borderStyle: 'dashed', gap: 10 },
  hint: { fontSize: 15, lineHeight: 20 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepText: { flex: 1, fontSize: 16, lineHeight: 21 },
});
