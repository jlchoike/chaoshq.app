import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import type { InstallMode } from '../services/pwaInstall';

interface InstallAppBannerProps {
  visible: boolean;
  mode: InstallMode;
  onPressInstall: () => void;
  onDismiss: () => void;
}

/**
 * Friendly, dismissible banner that makes it effortless for parents to put
 * ChaosHQ on their phone's home screen or desktop dock.
 */
export const InstallAppBanner: React.FC<InstallAppBannerProps> = ({
  visible,
  mode,
  onPressInstall,
  onDismiss,
}) => {
  if (!visible || mode === 'installed') return null;

  return (
    <View style={styles.banner} nativeID="install-banner">
      <View style={styles.leftRow}>
        <View style={styles.iconBox}>
          <Ionicons name="phone-portrait-outline" size={16} color={COLORS.inkPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Put ChaosHQ on your home screen</Text>
          <Text style={styles.subtitle}>
            Opens full-screen, works offline in school pickup lines, and takes 5 seconds — no app store needed.
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable style={styles.installBtn} onPress={onPressInstall}>
          <Ionicons name="download-outline" size={14} color="#FFFFFF" />
          <Text style={styles.installBtnText}>
            {mode === 'native_prompt' ? 'Install App' : 'How to Install'}
          </Text>
        </Pressable>
        <Pressable style={styles.dismissBtn} onPress={onDismiss}>
          <Text style={styles.dismissText}>Not now</Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    borderRadius: 12,
    padding: 12,
  },
  leftRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 230 },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary },
  subtitle: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 1, lineHeight: 17 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  installBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.sage,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  installBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  dismissBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  dismissText: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary },
});
