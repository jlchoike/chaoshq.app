import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../theme';
import type { HouseholdEvent, LogisticsChip } from '../types';
import {
  formatShortWeekday,
  formatTime12h,
  getEventOwnerPillStatus,
  getParticipantBadge,
} from '../utils/schedule';

interface QuickAssignSheetProps {
  event: HouseholdEvent | null;
  allEvents: HouseholdEvent[];
  currentUserName: string;
  onClose: () => void;
  onClaimEvent: (event: HouseholdEvent) => Promise<void>;
  onReleaseEvent: (event: HouseholdEvent) => Promise<void>;
  onToggleChip: (event: HouseholdEvent, chipId: string) => Promise<void>;
  onSplitInOut: (event: HouseholdEvent) => Promise<void>;
  onShareRideLink: (event: HouseholdEvent) => Promise<void>;
  onOpenFullEdit?: (event: HouseholdEvent) => void;
}

/**
 * One-Thumb Quick Assign Bottom Sheet (SPEC-002 / OneThumbWeekMobile.html).
 * Deterministic zero-AI actions:
 * - Primary 1-tap button: "I've got it" (amber -> teal)
 * - Secondary actions: "Split In / Out", "Share Ride Link", and "Swap / Need Help"
 */
export const QuickAssignSheet: React.FC<QuickAssignSheetProps> = ({
  event,
  allEvents,
  currentUserName,
  onClose,
  onClaimEvent,
  onReleaseEvent,
  onToggleChip,
  onSplitInOut,
  onShareRideLink,
  onOpenFullEdit,
}) => {
  const [splitExpanded, setSplitExpanded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSplitExpanded(false);
    setBusy(false);
  }, [event?.id]);

  if (!event) return null;

  const status = getEventOwnerPillStatus(event, allEvents);
  const participant = getParticipantBadge(event);
  const { weekday } = formatShortWeekday(event.date);
  const timeLabel = formatTime12h(event.startTime);

  const eyebrowText =
    status.kind === 'conflict'
      ? `CONFLICT · ${weekday.toUpperCase()} ${timeLabel}`
      : status.kind === 'needs_ride'
      ? `NEEDS RIDE · ${weekday.toUpperCase()} ${timeLabel}`
      : `COVERED BY ${status.label.toUpperCase()} · ${weekday.toUpperCase()} ${timeLabel}`;

  const eyebrowColor =
    status.kind === 'conflict'
      ? COLORS.error
      : status.kind === 'needs_ride'
      ? COLORS.amber
      : COLORS.sage;

  const rideChips = event.logisticsChips.filter(
    (c) => c.type === 'driver' || c.type === 'pickup' || c.type === 'carpool'
  );
  const displayChips: LogisticsChip[] =
    rideChips.length > 0 ? rideChips : event.logisticsChips;

  const handlePrimaryClaim = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onClaimEvent(event);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSwapNeedHelp = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onReleaseEvent(event);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSplitToggle = async () => {
    if (!splitExpanded && rideChips.length < 2 && !event.sharedToken) {
      setBusy(true);
      try {
        await onSplitInOut(event);
      } finally {
        setBusy(false);
      }
    }
    setSplitExpanded((v) => !v);
  };

  const handleShare = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onShareRideLink(event);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={Boolean(event)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.eyebrow, { color: eyebrowColor }]}>
                {eyebrowText}
              </Text>
              <Text style={styles.title} numberOfLines={2}>
                {event.title}
                {event.participants && event.participants.length > 0
                  ? ` (${participant.name})`
                  : ''}
              </Text>
            </View>
            <Pressable
              style={styles.closeBtn}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close quick assign"
            >
              <Ionicons name="close" size={22} color={COLORS.inkPrimary} />
            </Pressable>
          </View>

          {/* Primary 1-Tap Claim Button */}
          <Pressable
            style={[styles.primaryClaimBtn, busy && { opacity: 0.65 }]}
            onPress={handlePrimaryClaim}
            disabled={busy}
            accessibilityRole="button"
          >
            <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />
            <Text style={styles.primaryClaimText}>
              {status.kind === 'claimed'
                ? `Keep (${currentUserName ? currentUserName.split(' ')[0] : "I've got it"})`
                : "I've got it"}
            </Text>
          </Pressable>

          {/* Secondary One-Thumb Actions */}
          <View style={styles.secondaryGrid}>
            <Pressable
              style={[styles.secondaryBtn, splitExpanded && styles.secondaryBtnActive]}
              onPress={handleSplitToggle}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryBtnText}>Split In / Out</Text>
            </Pressable>
            <Pressable
              style={styles.secondaryBtn}
              onPress={handleShare}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryBtnText}>Share Ride Link</Text>
            </Pressable>
          </View>

          {status.kind === 'claimed' && (
            <Pressable
              style={styles.swapBtn}
              onPress={handleSwapNeedHelp}
              disabled={busy}
              accessibilityRole="button"
            >
              <Ionicons name="swap-horizontal" size={16} color={COLORS.amberInk} />
              <Text style={styles.swapBtnText}>Swap / Need Help</Text>
            </Pressable>
          )}

          {splitExpanded && (
            <View style={styles.splitPanel}>
              <Text style={styles.splitHeading}>DROP-OFF &amp; PICKUP LEGS</Text>
              {displayChips.length === 0 ? (
                <Text style={styles.splitEmpty}>
                  Tap Split In / Out to create Drop-off and Pickup slots.
                </Text>
              ) : (
                displayChips.map((chip) => (
                  <Pressable
                    key={chip.id}
                    style={[
                      styles.splitRow,
                      chip.claimed ? styles.splitRowClaimed : styles.splitRowOpen,
                    ]}
                    onPress={() => void onToggleChip(event, chip.id)}
                    accessibilityRole="button"
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.splitRowLabel}>{chip.label}</Text>
                      <Text style={styles.splitRowSub}>
                        {chip.claimed
                          ? `Covered by ${chip.assignee || 'You'}`
                          : 'Needs driver · Tap to claim'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.splitBadge,
                        chip.claimed ? styles.splitBadgeClaimed : styles.splitBadgeOpen,
                      ]}
                    >
                      <Text
                        style={[
                          styles.splitBadgeText,
                          chip.claimed
                            ? { color: COLORS.onSageContainer }
                            : { color: COLORS.amberInk },
                        ]}
                      >
                        {chip.claimed ? chip.assignee || 'Claimed' : '? Ride'}
                      </Text>
                    </View>
                  </Pressable>
                ))
              )}
            </View>
          )}

          {onOpenFullEdit && !event.sharedToken && (
            <Pressable
              style={styles.editLinkBtn}
              onPress={() => {
                onClose();
                onOpenFullEdit(event);
              }}
              accessibilityRole="button"
            >
              <Text style={styles.editLinkText}>Edit event details</Text>
            </Pressable>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 28, 48, 0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: COLORS.surface,
    borderTopWidth: 2,
    borderTopColor: COLORS.borderSubtle,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  eyebrow: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceLow,
  },
  primaryClaimBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: COLORS.sage,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryClaimText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryBtnActive: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surfaceLow,
  },
  secondaryBtnText: {
    color: COLORS.inkPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  swapBtn: {
    width: '100%',
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  swapBtnText: {
    color: COLORS.amberInk,
    fontSize: 14,
    fontWeight: '700',
  },
  splitPanel: {
    backgroundColor: COLORS.canvas,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: 12,
    gap: 8,
  },
  splitHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkMuted,
    letterSpacing: 0.5,
  },
  splitEmpty: {
    fontSize: 13,
    color: COLORS.inkSecondary,
  },
  splitRow: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
  },
  splitRowOpen: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.amberBorder,
  },
  splitRowClaimed: {
    backgroundColor: COLORS.sageBg,
    borderColor: COLORS.sageBorder,
  },
  splitRowLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  splitRowSub: {
    fontSize: 12,
    color: COLORS.inkSecondary,
  },
  splitBadge: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitBadgeOpen: {
    backgroundColor: COLORS.amberBg,
  },
  splitBadgeClaimed: {
    backgroundColor: COLORS.sageContainer,
  },
  splitBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  editLinkBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
});
