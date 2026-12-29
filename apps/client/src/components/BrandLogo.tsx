import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { COLORS, FONTS, RADII } from '../theme';

interface BrandLogoProps {
  /** 'lockup' shows mark + ChaosHQ wordmark; 'mark' shows only the squiggle-to-check mark; 'appIcon' shows the rounded-square app icon. */
  variant?: 'lockup' | 'mark' | 'appIcon';
  size?: 'sm' | 'md' | 'lg';
  /** When rendered on dark surfaces (#031427), wraps the dark-navy wordmark in a crisp white/95 pill per ChaosHQ Brand Identity rules. */
  onDark?: boolean;
  tagline?: string;
  suffix?: string;
  badge?: React.ReactNode;
}

const MARK_SIZES = {
  sm: { width: 42, height: 19, fontSize: 16, iconBox: 32 },
  md: { width: 52, height: 24, fontSize: 19, iconBox: 40 },
  lg: { width: 66, height: 30, fontSize: 22, iconBox: 52 },
} as const;

/**
 * Official ChaosHQ Brand Lockup & Mark:
 * - Squiggle-to-checkmark mark (/logo-mark.png) transitioning chaos (magenta/violet/cobalt)
 *   into calm order (teal checkmark).
 * - Wordmark: bold "Chaos" + regular "HQ" in deep navy (#0B1C30).
 * - Supports Dark Mode Logo Rule (onDark wraps wordmark in crisp light pill).
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'lockup',
  size = 'md',
  onDark = false,
  tagline,
  suffix,
  badge,
}) => {
  const dims = MARK_SIZES[size];

  if (variant === 'appIcon') {
    return (
      <View
        style={[
          styles.appIconFrame,
          {
            width: dims.iconBox,
            height: dims.iconBox,
            borderRadius: Math.round(dims.iconBox * 0.28),
          },
        ]}
      >
        <Image
          source={{ uri: '/logo-mark.png' }}
          style={{
            width: Math.round(dims.iconBox * 0.8),
            height: Math.round(dims.iconBox * 0.37),
          }}
          resizeMode="contain"
          accessibilityLabel="ChaosHQ"
        />
      </View>
    );
  }

  if (variant === 'mark') {
    return (
      <View style={onDark ? styles.darkPill : undefined}>
        <Image
          source={{ uri: '/logo-mark.png' }}
          style={{ width: dims.width, height: dims.height }}
          resizeMode="contain"
          accessibilityLabel="ChaosHQ"
        />
      </View>
    );
  }

  return (
    <View style={[styles.lockupRow, onDark && styles.darkPill]}>
      <Image
        source={{ uri: '/logo-mark.png' }}
        style={{ width: dims.width, height: dims.height }}
        resizeMode="contain"
        accessibilityLabel="ChaosHQ logo"
      />
      <View>
        <View style={styles.titleRow}>
          <Text style={[styles.wordmark, { fontSize: dims.fontSize }]}>
            <Text style={styles.wordmarkBold}>Chaos</Text>
            <Text style={styles.wordmarkLight}>HQ</Text>
            {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
          </Text>
          {badge}
        </View>
        {tagline ? <Text style={styles.tagline}>{tagline}</Text> : null}
      </View>
    </View>
  );
};

/**
 * Crisp 3px horizontal Chaos-to-Order brand bar (magenta -> violet -> cobalt -> teal)
 * for anchoring overlays, modals, and onboarding cards.
 */
export const BrandAccentBar: React.FC<{ height?: number }> = ({ height = 3 }) => (
  <View style={[styles.accentBar, { height }]}>
    <View style={[styles.accentStop, { backgroundColor: COLORS.brandMagenta }]} />
    <View style={[styles.accentStop, { backgroundColor: COLORS.brandViolet }]} />
    <View style={[styles.accentStop, { backgroundColor: COLORS.brandBlue }]} />
    <View style={[styles.accentStop, { backgroundColor: COLORS.brandTeal }]} />
  </View>
);

const styles = StyleSheet.create({
  lockupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  darkPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: RADII.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  wordmark: {
    fontFamily: FONTS.body,
    color: COLORS.inkPrimary,
    letterSpacing: -0.4,
  },
  wordmarkBold: {
    fontWeight: '800',
    color: COLORS.inkPrimary,
  },
  wordmarkLight: {
    fontWeight: '400',
    color: COLORS.inkPrimary,
  },
  suffix: {
    fontWeight: '600',
    color: COLORS.inkSecondary,
    fontSize: 14,
  },
  tagline: {
    fontFamily: FONTS.body,
    fontSize: 11,
    color: COLORS.inkMuted,
    marginTop: 1,
  },
  appIconFrame: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentBar: {
    width: '100%',
    flexDirection: 'row',
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  accentStop: {
    flex: 1,
  },
});
