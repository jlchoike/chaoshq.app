import React, { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { preparePhotoForUpload } from '../utils/imageUpload';
import type { TriageSourceType } from '../types';

interface QuickScanFabProps {
  visible: boolean;
  isDesktop: boolean;
  onQuickScanPhoto: (params: {
    imageBase64: string;
    mimeType: string;
    fileName: string;
    sourceType: TriageSourceType;
  }) => Promise<void>;
}

/**
 * Floating 1-tap camera button allowing parents to snap a school flyer,
 * monthly wall calendar, or fridge sheet straight from Today/Week/Month.
 */
export const QuickScanFab: React.FC<QuickScanFabProps> = ({
  visible,
  isDesktop,
  onQuickScanPhoto,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [scanning, setScanning] = useState(false);

  if (!visible || Platform.OS !== 'web') return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || scanning) return;
    setScanning(true);
    try {
      const prepared = await preparePhotoForUpload(file);
      await onQuickScanPhoto({
        imageBase64: prepared.base64,
        mimeType: prepared.mimeType,
        fileName: prepared.fileName,
        sourceType: 'flyer',
      });
    } finally {
      setScanning(false);
    }
  };

  return (
    <View style={[styles.wrap, !isDesktop && { bottom: 72 }]} nativeID="quick-scan-fab">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />
      <Pressable
        style={[styles.fab, scanning && { opacity: 0.75 }]}
        onPress={() => inputRef.current?.click()}
        disabled={scanning}
        accessibilityLabel="Scan a calendar or flyer photo"
      >
        <Ionicons name="camera-outline" size={18} color="#FFFFFF" />
        <Text style={styles.fabText}>{scanning ? 'Scanning...' : 'Scan Photo'}</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    right: 18,
    bottom: 24,
    zIndex: 20,
  },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.triage,
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 999,
    shadowColor: '#1C1917',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  fabText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
