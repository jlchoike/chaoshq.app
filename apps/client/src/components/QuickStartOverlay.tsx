import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import type { InstallMode } from '../services/pwaInstall';

interface QuickStartOverlayProps {
  visible: boolean;
  isSignedIn: boolean;
  installMode: InstallMode;
  onOpenPlaybooks: () => void;
  onJumpToInbox: () => void;
  onJumpToSharing: () => void;
  onOpenInstall: () => void;
  onSignIn: () => void;
  onOpenDemoShare: () => void;
  onDismiss: () => void;
}

/**
 * Mode-aware Quick Start onboarding card:
 * - Preview Mode: uses the sample week & /share/demo to walk new visitors through ChaosHQ
 * - Signed-In Mode: 1-tap shortcuts to launch real Playbooks, scan photos, and configure alerts
 */
export const QuickStartOverlay: React.FC<QuickStartOverlayProps> = ({
  visible,
  isSignedIn,
  installMode,
  onOpenPlaybooks,
  onJumpToInbox,
  onJumpToSharing,
  onOpenInstall,
  onSignIn,
  onOpenDemoShare,
  onDismiss,
}) => {
  if (!visible) return null;

  const tiles: {
    id: string;
    icon: keyof typeof Ionicons.glyphMap;
    accent: string;
    bg: string;
    title: string;
    detail: string;
    cta: string;
    onPress: () => void;
  }[] = isSignedIn
    ? [
        {
          id: 'playbook',
          icon: 'sparkles-outline',
          accent: COLORS.triage,
          bg: COLORS.triageBg,
          title: 'Start a Carpool or Playbook',
          detail: 'Auto-build runs, AM/PM riders & Who’s On It? spots — and invite neighbors by Email or SMS in 30 seconds.',
          cta: 'Open Playbooks',
          onPress: onOpenPlaybooks,
        },
        {
          id: 'photo',
          icon: 'camera-outline',
          accent: COLORS.slate,
          bg: COLORS.slateBg,
          title: 'Scan a Whole Month from a Photo',
          detail: 'Snap a wall calendar or school flyer — every date lands in Inbox to approve in 1 tap.',
          cta: 'Open Photo Scan',
          onPress: onJumpToInbox,
        },
        {
          id: 'share',
          icon: 'notifications-outline',
          accent: COLORS.sage,
          bg: COLORS.sageBg,
          title: 'Push Alerts, Magic Links & Co-Organizers',
          detail: 'Turn on live Web Push alerts, manage Email/SMS channels, or promote a carpool Co-Organizer.',
          cta: 'Open Heads-Up',
          onPress: onJumpToSharing,
        },
      ]
    : [
        {
          id: 'demo-share',
          icon: 'link-outline',
          accent: COLORS.sage,
          bg: COLORS.sageBg,
          title: 'Try a Sample Magic Link',
          detail: 'See what a neighbor or grandparent sees — claim a sample carpool run or toggle riders with zero login.',
          cta: 'Open /share/demo',
          onPress: onOpenDemoShare,
        },
        {
          id: 'sample-inbox',
          icon: 'mail-unread-outline',
          accent: COLORS.slate,
          bg: COLORS.slateBg,
          title: 'Walk Through Sample Inbox',
          detail: 'See how coach texts, flyers, and calendar photos wait for your yes/no before changing your calendar.',
          cta: 'View Sample Inbox',
          onPress: onJumpToInbox,
        },
        {
          id: 'signin',
          icon: 'log-in-outline',
          accent: COLORS.triage,
          bg: COLORS.triageBg,
          title: 'Start Your Real Family Calendar',
          detail: 'Sign in with Google to clear sample data and launch your own Playbooks, Google Calendar sync, and alerts.',
          cta: 'Sign in with Google',
          onPress: onSignIn,
        },
      ];

  if (isSignedIn && installMode !== 'installed') {
    tiles.push({
      id: 'install',
      icon: 'phone-portrait-outline',
      accent: COLORS.amber,
      bg: COLORS.amberBg,
      title: 'Put ChaosHQ on Your Home Screen',
      detail: 'Opens full-screen, works offline in school pickup lines, and unlocks phone alerts.',
      cta: 'Install App',
      onPress: onOpenInstall,
    });
  }

  return (
    <View style={styles.card} nativeID="quick-start-overlay">
      <View style={styles.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
          <View style={styles.kickerIcon}>
            <Ionicons name="rocket-outline" size={15} color={COLORS.triage} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>
              {isSignedIn
                ? 'Quick Start · Set up your family hub in 60 seconds'
                : 'Interactive Preview · Walk through ChaosHQ with sample data'}
            </Text>
            <Text style={styles.subtitle}>
              {isSignedIn
                ? 'Pick one shortcut below — you’ll see how fast ChaosHQ tames a busy family week.'
                : 'Explore the sample week below, try a Magic Link, or sign in with Google to start your real calendar.'}
            </Text>
          </View>
        </View>
        <Pressable style={styles.dismissBtn} onPress={onDismiss}>
          <Text style={styles.dismissText}>Hide</Text>
        </Pressable>
      </View>

      <View style={styles.grid}>
        {tiles.map((tile) => (
          <Pressable key={tile.id} style={styles.tile} onPress={tile.onPress}>
            <View style={[styles.tileIcon, { backgroundColor: tile.bg }]}>
              <Ionicons name={tile.icon} size={17} color={tile.accent} />
            </View>
            <Text style={styles.tileTitle}>{tile.title}</Text>
            <Text style={styles.tileDetail}>{tile.detail}</Text>
            <View style={styles.tileFooter}>
              <Text style={[styles.tileCta, { color: tile.accent }]}>{tile.cta}</Text>
              <Ionicons name="arrow-forward" size={13} color={tile.accent} />
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.triageBg,
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    borderRadius: 16,
    padding: 15,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  kickerIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: { fontSize: 14, fontWeight: '700', color: COLORS.inkPrimary },
  subtitle: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 1 },
  dismissBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  dismissText: { fontSize: 12, fontWeight: '700', color: COLORS.triage },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    flexGrow: 1,
    flexBasis: 210,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  tileIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: { fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary },
  tileDetail: { fontSize: 12, color: COLORS.inkSecondary, lineHeight: 17, flex: 1 },
  tileFooter: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  tileCta: { fontSize: 12, fontWeight: '700' },
});
