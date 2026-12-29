import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';

/**
 * Displays a calm status banner whenever the device drops offline (e.g., in a
 * school pickup line or basement gym) to reassure parents that edits are saved
 * locally and will sync automatically.
 */
export const OfflineBanner: React.FC = () => {
  const [offline, setOffline] = useState<boolean>(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
    return navigator.onLine === false;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleOnline = () => setOffline(false);
    const handleOffline = () => setOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <View style={styles.banner} nativeID="offline-banner" role="status">
      <Ionicons name="cloud-offline-outline" size={16} color="#92400E" />
      <Text style={styles.text}>
        <Text style={{ fontWeight: '700' }}>You're offline</Text> — you can still view plans and check off helpers; changes will sync automatically when signal returns.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  text: { flex: 1, fontSize: 12, color: '#92400E', lineHeight: 17 },
});
