import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, RADII } from '../theme';
import { BrandAccentBar, BrandLogo } from './BrandLogo';
import type { InstallMode } from '../services/pwaInstall';
import {
  getFeaturedPlaybooks,
  getMorePlaybookIdeas,
  type PlaybookId,
} from '../services/playbooks';

interface QuickStartOverlayProps {
  visible: boolean;
  asModal?: boolean;
  isSignedIn: boolean;
  installMode: InstallMode;
  onOpenPlaybooks: () => void;
  onKickstartPlaybook: (templateId: PlaybookId) => void;
  onJumpToInbox: () => void;
  onJumpToPaper: () => void;
  onJumpToSharing: () => void;
  onOpenInstall: () => void;
  onSignIn: () => void;
  onOpenDemoShare: () => void;
  onStartTour?: () => void;
  onDismiss: () => void;
}

/**
 * Playbooks & Quick Start Guidance Overlay (ChaosHQ HIG / Material 3):
 * - Surface sits on surface-container-low (#EFF4FF) with crisp 1px outline-variant
 *   (#C4C5D7) hairline border and 16px card corners.
 * - Highlights the Top 3 Playbooks upfront with Cobalt (#0037B0) primary actions
 *   and hides the remaining 5 under a collapsible "More ideas to organize around"
 *   drawer with 1-tap kickstart.
 * - Unified "Playbooks" vocabulary and optional 60s Tour launcher.
 */
export const QuickStartOverlay: React.FC<QuickStartOverlayProps> = ({
  visible,
  asModal = false,
  isSignedIn,
  installMode,
  onOpenPlaybooks,
  onKickstartPlaybook,
  onJumpToInbox,
  onJumpToPaper,
  onJumpToSharing,
  onOpenInstall,
  onSignIn,
  onOpenDemoShare,
  onStartTour,
  onDismiss,
}) => {
  const [showMoreIdeas, setShowMoreIdeas] = useState(false);

  const featuredPlaybooks = useMemo(() => getFeaturedPlaybooks(), []);
  const morePlaybookIdeas = useMemo(() => getMorePlaybookIdeas(), []);

  if (!visible) return null;

  const concepts: {
    id: string;
    icon: keyof typeof Ionicons.glyphMap;
    accent: string;
    bg: string;
    title: string;
    detail: string;
    cta: string;
    onPress: () => void;
  }[] = [
    {
      id: 'photo-scan',
      icon: 'camera-outline',
      accent: COLORS.primary,
      bg: COLORS.surfaceLow,
      title: isSignedIn ? 'Scan a Calendar or Flyer' : 'Review Sample Inbox',
      detail: isSignedIn
        ? 'Snap a wall calendar or school flyer — every date lands in your Inbox to approve in 1 tap.'
        : 'See how coach texts, flyers, and calendar photos wait for your yes/no before updating your schedule.',
      cta: isSignedIn ? 'Scan Flyer' : 'Open Inbox',
      onPress: onJumpToInbox,
    },
    {
      id: 'fridge-sheet',
      icon: 'print-outline',
      accent: COLORS.triage,
      bg: COLORS.triageBg,
      title: 'Bridge Paper & Fridge',
      detail: 'Print a weekly Fridge Sheet, or snap your wall calendar, school schedule, or lunch order into Inbox.',
      cta: 'Open Paper & Fridge',
      onPress: onJumpToPaper,
    },
    isSignedIn
      ? {
          id: 'sharing-alerts',
          icon: 'notifications-outline',
          accent: COLORS.sage,
          bg: COLORS.sageBg,
          title: 'Share Magic Links & Alerts',
          detail: 'Send zero-login caregiver links, enable Web Push alerts, or promote a carpool Co-Organizer.',
          cta: 'Manage Sharing',
          onPress: onJumpToSharing,
        }
      : {
          id: 'demo-share',
          icon: 'link-outline',
          accent: COLORS.sage,
          bg: COLORS.sageBg,
          title: 'Preview a Shared Carpool Link',
          detail: 'See what a neighbor, coach, or babysitter gets — switch between Carpool, Sports, and Sitter views with zero login.',
          cta: 'Preview Shared Link',
          onPress: onOpenDemoShare,
        },
  ];

  if (isSignedIn && installMode !== 'installed') {
    concepts.push({
      id: 'install',
      icon: 'phone-portrait-outline',
      accent: COLORS.primary,
      bg: COLORS.surfaceLow,
      title: 'Add to Your Home Screen',
      detail: 'Opens full-screen, works offline in school pickup lines, and unlocks instant phone alerts.',
      cta: 'Install App',
      onPress: onOpenInstall,
    });
  } else if (!isSignedIn) {
    concepts.push({
      id: 'signin',
      icon: 'log-in-outline',
      accent: COLORS.primary,
      bg: COLORS.surfaceLow,
      title: 'Start Your Real Family Hub',
      detail: 'Sign in with Google to clear sample data and sync your own Playbooks, Calendar, and alerts.',
      cta: 'Sign in with Google',
      onPress: onSignIn,
    });
  }

  const content = (
    <View
      style={[styles.card, asModal && styles.modalCard]}
      nativeID={asModal ? 'quick-start-modal' : 'quick-start-overlay'}
      accessible={asModal}
      aria-modal={asModal || undefined}
      role={asModal ? 'dialog' : undefined}
    >
      <BrandAccentBar height={3} />
      <View style={styles.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 210 }}>
          <BrandLogo variant="appIcon" size="sm" />
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>
              {isSignedIn
                ? 'How do you want to start your week?'
                : 'Quick Start · Playbooks & Superpowers'}
            </Text>
            <Text style={styles.subtitle}>
              {isSignedIn
                ? 'Pick a top Playbook below to build your week, or jump into Paper & Inbox.'
                : 'Preview a top Playbook, explore Paper & Fridge, or try a zero-login Shared Link.'}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {onStartTour && (
            <Pressable style={styles.tourPillBtn} onPress={onStartTour}>
              <Ionicons name="compass-outline" size={13} color={COLORS.primary} />
              <Text style={styles.tourPillText}>60s Tour</Text>
            </Pressable>
          )}
          <Pressable
            style={asModal ? styles.dismissIconBtn : styles.dismissBtn}
            onPress={onDismiss}
            accessibilityLabel={asModal ? 'Close Quick Start guide' : 'Hide Quick Start guide'}
          >
            {asModal ? (
              <Ionicons name="close" size={16} color={COLORS.inkSecondary} />
            ) : (
              <Text style={styles.dismissText}>Hide</Text>
            )}
          </Pressable>
        </View>
      </View>

      {/* Section 1: Top 3 Featured Playbooks + Hidden More Ideas */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="sparkles-outline" size={14} color={COLORS.primary} />
            <Text style={styles.sectionTitle}>TOP 3 PLAYBOOKS</Text>
          </View>
          <Pressable onPress={onOpenPlaybooks} style={styles.browseAllBtn}>
            <Text style={styles.browseAllText}>All Playbooks →</Text>
          </Pressable>
        </View>

        <View style={styles.playbookGrid}>
          {featuredPlaybooks.map((tpl) => (
            <Pressable
              key={tpl.id}
              style={styles.playbookCard}
              onPress={() => onKickstartPlaybook(tpl.id)}
            >
              <View style={styles.playbookCardTop}>
                <View style={styles.playbookIcon}>
                  <Ionicons
                    name={tpl.icon as keyof typeof Ionicons.glyphMap}
                    size={16}
                    color={COLORS.primary}
                  />
                </View>
                {tpl.badge ? (
                  <View style={styles.badgePill}>
                    <Text style={styles.badgePillText}>{tpl.badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.playbookName}>{tpl.name}</Text>
              <Text style={styles.playbookOutcome}>{tpl.outcome}</Text>
              <View style={styles.playbookFooter}>
                <Text style={styles.setupTime}>{tpl.setupTime}</Text>
                <View style={styles.kickstartRow}>
                  <Text style={styles.kickstartText}>Start Playbook</Text>
                  <Ionicons name="arrow-forward" size={12} color={COLORS.primary} />
                </View>
              </View>
            </Pressable>
          ))}
        </View>

        {/* Collapsible More Ideas Drawer */}
        <Pressable
          style={styles.ideasToggle}
          onPress={() => setShowMoreIdeas((cur) => !cur)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showMoreIdeas }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Ionicons name="bulb-outline" size={14} color={COLORS.triage} />
              <Text style={styles.ideasToggleTitle}>
                More ideas to organize around ({morePlaybookIdeas.length})
              </Text>
            </View>
            {!showMoreIdeas && (
              <Text style={styles.ideasPreview} numberOfLines={1}>
                {morePlaybookIdeas.map((t) => t.name).join(' · ')}
              </Text>
            )}
          </View>
          <View style={styles.ideasChevronPill}>
            <Text style={styles.ideasChevronText}>
              {showMoreIdeas ? 'Hide ideas' : 'Show ideas'}
            </Text>
            <Ionicons
              name={showMoreIdeas ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={COLORS.primary}
            />
          </View>
        </Pressable>

        {showMoreIdeas && (
          <View style={styles.ideasChipsWrap}>
            {morePlaybookIdeas.map((tpl) => (
              <Pressable
                key={tpl.id}
                style={styles.ideaChip}
                onPress={() => onKickstartPlaybook(tpl.id)}
              >
                <Ionicons
                  name={tpl.icon as keyof typeof Ionicons.glyphMap}
                  size={14}
                  color={COLORS.inkPrimary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.ideaChipName}>{tpl.name}</Text>
                  <Text style={styles.ideaChipDesc} numberOfLines={1}>
                    {tpl.outcome}
                  </Text>
                </View>
                <View style={styles.ideaChipAction}>
                  <Text style={styles.ideaChipActionText}>Start</Text>
                  <Ionicons name="arrow-forward" size={11} color={COLORS.primary} />
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* Section 2: Other Quick-Start Concepts */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="flash-outline" size={14} color={COLORS.sage} />
            <Text style={[styles.sectionTitle, { color: COLORS.sage }]}>
              MORE WAYS TO GET ORGANIZED FAST
            </Text>
          </View>
        </View>

        <View style={styles.grid}>
          {concepts.map((tile) => (
            <Pressable key={tile.id} style={styles.tile} onPress={tile.onPress}>
              <View style={styles.tileTopRow}>
                <View style={[styles.tileIcon, { backgroundColor: tile.bg }]}>
                  <Ionicons name={tile.icon} size={16} color={tile.accent} />
                </View>
                <Text style={styles.tileTitle}>{tile.title}</Text>
              </View>
              <Text style={styles.tileDetail}>{tile.detail}</Text>
              <View style={styles.tileFooter}>
                <Text style={[styles.tileCta, { color: tile.accent }]}>{tile.cta}</Text>
                <Ionicons name="arrow-forward" size={13} color={tile.accent} />
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );

  if (asModal) {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={onDismiss}>
        <View style={styles.modalBackdrop}>
          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalScrollContent}
          >
            {content}
          </ScrollView>
        </View>
      </Modal>
    );
  }

  return content;
};

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,28,48,0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 28,
  },
  modalScroll: {
    width: '100%',
    maxWidth: 760,
    maxHeight: '86%',
  },
  modalScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.card,
    padding: 16,
    gap: 16,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    shadowColor: '#0B1C30',
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  kicker: {
    fontFamily: FONTS.display,
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    letterSpacing: -0.2,
    lineHeight: 24,
  },
  subtitle: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.inkSecondary,
    marginTop: 2,
    lineHeight: 18,
  },
  tourPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 32,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
    borderRadius: RADII.full,
  },
  tourPillText: {
    fontFamily: FONTS.body,
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  dismissBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    height: 32,
    paddingHorizontal: 11,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissIconBtn: {
    width: 32,
    height: 32,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkSecondary,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    letterSpacing: 0.5,
  },
  browseAllBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  browseAllText: {
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  playbookGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  playbookCard: {
    flexGrow: 1,
    flexBasis: 205,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.card,
    padding: 14,
    gap: 6,
  },
  playbookCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 2,
  },
  playbookIcon: {
    width: 32,
    height: 32,
    borderRadius: RADII.control,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePill: {
    backgroundColor: COLORS.triageBg,
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgePillText: {
    fontFamily: FONTS.body,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.triage,
  },
  playbookName: {
    fontFamily: FONTS.body,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  playbookOutcome: {
    fontFamily: FONTS.body,
    fontSize: 12.5,
    color: COLORS.inkSecondary,
    lineHeight: 17,
    flex: 1,
  },
  playbookFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  setupTime: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkMuted,
  },
  kickstartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  kickstartText: {
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  ideasToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  ideasToggleTitle: {
    fontFamily: FONTS.body,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  ideasPreview: {
    fontFamily: FONTS.body,
    fontSize: 12,
    color: COLORS.inkSecondary,
  },
  ideasChevronPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  ideasChevronText: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  ideasChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ideaChip: {
    flexGrow: 1,
    flexBasis: 220,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.control,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  ideaChipName: {
    fontFamily: FONTS.body,
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  ideaChipDesc: {
    fontFamily: FONTS.body,
    fontSize: 11.5,
    color: COLORS.inkSecondary,
  },
  ideaChipAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  ideaChipActionText: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 240,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.card,
    padding: 12,
    gap: 6,
  },
  tileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tileIcon: {
    width: 30,
    height: 30,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  tileDetail: {
    fontFamily: FONTS.body,
    fontSize: 12,
    color: COLORS.inkSecondary,
    lineHeight: 17,
    flex: 1,
  },
  tileFooter: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  tileCta: { fontFamily: FONTS.body, fontSize: 12, fontWeight: '700' },
});
