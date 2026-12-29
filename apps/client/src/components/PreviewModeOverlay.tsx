import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';

interface PreviewModeOverlayProps {
  visible: boolean;
  isDesktop: boolean;
  embedded: boolean;
  onSignIn: () => void;
  onOpenStandalone: () => void;
  onStartTour: () => void;
}

/**
 * Persistent floating overlay shown whenever the user is signed out so it is
 * unmistakable that the calendar, tasks, and inbox contain sample preview data
 * rather than saved family records.
 */
export const PreviewModeOverlay: React.FC<PreviewModeOverlayProps> = ({
  visible,
  isDesktop,
  embedded,
  onSignIn,
  onOpenStandalone,
  onStartTour,
}) => {
  if (!visible) return null;

  return (
    <View
      nativeID="preview-overlay"
      pointerEvents="box-none"
      style={[styles.anchor, isDesktop ? styles.anchorDesktop : styles.anchorMobile]}
    >
      <View style={styles.bar} accessible role="status">
        <View style={styles.leftCol}>
          <View style={styles.badge}>
            <Ionicons name="eye-outline" size={12} color="#92400E" />
            <Text style={styles.badgeText}>PREVIEW MODE · SAMPLE DATA</Text>
          </View>
          <Text style={styles.body}>
            Exploring a sample family week. Sign in with Google to start your real calendar.
          </Text>
        </View>

        <View style={styles.actions}>
          <Pressable style={styles.tourBtn} onPress={onStartTour}>
            <Ionicons name="compass-outline" size={14} color={COLORS.inkPrimary} />
            <Text style={styles.tourBtnText}>Tour</Text>
          </Pressable>
          <Pressable
            style={styles.signInBtn}
            onPress={embedded ? onOpenStandalone : onSignIn}
          >
            <Ionicons
              name={embedded ? 'open-outline' : 'log-in-outline'}
              size={14}
              color="#FFFFFF"
            />
            <Text style={styles.signInBtnText}>
              {embedded ? 'Open to Sign In' : 'Sign in with Google'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 40,
    alignItems: 'center',
  },
  anchorDesktop: {
    bottom: 18,
  },
  anchorMobile: {
    bottom: 72,
  },
  bar: {
    width: '100%',
    maxWidth: 780,
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    shadowColor: '#1C1917',
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  leftCol: {
    flex: 1,
    minWidth: 220,
    gap: 3,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#92400E',
    letterSpacing: 0.5,
  },
  body: {
    fontSize: 12.5,
    color: '#78350F',
    lineHeight: 17,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tourBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  tourBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  signInBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  signInBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
