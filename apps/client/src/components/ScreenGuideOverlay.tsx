import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, RADII } from '../theme';
import { getScreenMicroHint } from '../services/guideEngine';
import type { NavTab } from '../types';

interface ScreenGuideOverlayProps {
  tab: NavTab;
  isSignedIn: boolean;
  visible: boolean;
  onDismiss: () => void;
}

/**
 * Slim 1-line contextual micro-hint bar tailored to each tab and mode.
 * Keeps Today's schedule immediately above the fold and can auto-dismiss
 * as soon as the user completes their first interaction on that tab.
 */
export const ScreenGuideOverlay: React.FC<ScreenGuideOverlayProps> = ({
  tab,
  isSignedIn,
  visible,
  onDismiss,
}) => {
  if (!visible) return null;
  const hint = getScreenMicroHint(tab, isSignedIn ? 'signed_in' : 'preview');

  return (
    <View style={styles.bar} nativeID="screen-guide-overlay">
      <View style={styles.iconWrap}>
        <Ionicons
          name={hint.icon as keyof typeof Ionicons.glyphMap}
          size={14}
          color={COLORS.primary}
        />
      </View>
      <Text style={styles.text}>{hint.text}</Text>
      <Pressable
        style={styles.dismissBtn}
        onPress={onDismiss}
        accessibilityLabel="Dismiss tip"
      >
        <Ionicons name="close" size={14} color={COLORS.inkMuted} />
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.control,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  iconWrap: {
    width: 22,
    height: 22,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 12.5,
    color: COLORS.inkSecondary,
    lineHeight: 17,
  },
  dismissBtn: {
    padding: 3,
    borderRadius: RADII.full,
  },
});
