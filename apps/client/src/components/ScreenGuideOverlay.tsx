import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { getScreenGuide } from '../services/guideEngine';
import type { NavTab } from '../types';

interface ScreenGuideOverlayProps {
  tab: NavTab;
  isSignedIn: boolean;
  visible: boolean;
  onDismiss: () => void;
}

/**
 * Dismissible per-screen contextual coach-mark card tailored to whether the
 * user is walking through sample data in Preview Mode or managing their real
 * signed-in household schedule.
 */
export const ScreenGuideOverlay: React.FC<ScreenGuideOverlayProps> = ({
  tab,
  isSignedIn,
  visible,
  onDismiss,
}) => {
  if (!visible) return null;
  const guide = getScreenGuide(tab, isSignedIn ? 'signed_in' : 'preview');
  if (!guide) return null;

  return (
    <View style={styles.card} nativeID="screen-guide-overlay">
      <View style={styles.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
          <View style={styles.badge}>
            <Ionicons name="compass-outline" size={14} color={COLORS.slate} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{guide.title}</Text>
            <Text style={styles.summary}>{guide.summary}</Text>
          </View>
        </View>
        <Pressable style={styles.dismissBtn} onPress={onDismiss}>
          <Text style={styles.dismissText}>Got it</Text>
        </Pressable>
      </View>

      <View style={styles.tipsGrid}>
        {guide.interactions.map((tip) => (
          <View key={tip.label} style={styles.tipItem}>
            <View style={styles.tipIcon}>
              <Ionicons
                name={tip.icon as keyof typeof Ionicons.glyphMap}
                size={15}
                color={COLORS.inkPrimary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.tipLabel}>{tip.label}</Text>
              <Text style={styles.tipDetail}>{tip.detail}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.slateBg,
    borderWidth: 1,
    borderColor: COLORS.slateBorder,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.slateBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 14, fontWeight: '700', color: COLORS.inkPrimary },
  summary: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 1 },
  dismissBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.slateBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  dismissText: { fontSize: 12, fontWeight: '700', color: COLORS.slate },
  tipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tipItem: {
    flexGrow: 1,
    flexBasis: 220,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderRadius: 10,
    padding: 10,
  },
  tipIcon: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipLabel: { fontSize: 12, fontWeight: '700', color: COLORS.inkPrimary },
  tipDetail: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 2, lineHeight: 17 },
});
