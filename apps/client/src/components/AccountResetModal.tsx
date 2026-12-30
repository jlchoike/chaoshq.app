import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import type { PurgeScope } from '../services/accountReset';

interface AccountResetModalProps {
  visible: boolean;
  initialScope: PurgeScope;
  busy: boolean;
  eventsCount: number;
  triageCount: number;
  tasksCount: number;
  workspaceAuthorized: boolean;
  onCancel: () => void;
  onPurgeCalendars: (reimportAfter: boolean) => Promise<void>;
  onPurgeAccount: () => Promise<void>;
}

export const AccountResetModal: React.FC<AccountResetModalProps> = ({
  visible,
  initialScope,
  busy,
  eventsCount,
  triageCount,
  tasksCount,
  workspaceAuthorized,
  onCancel,
  onPurgeCalendars,
  onPurgeAccount,
}) => {
  const [scope, setScope] = useState<PurgeScope>(initialScope);

  useEffect(() => {
    if (visible) {
      setScope(initialScope);
    }
  }, [visible, initialScope]);

  const calendarTotal = eventsCount + triageCount;
  const accountTotal = eventsCount + triageCount + tasksCount;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.iconCircle}>
              <Ionicons
                name={scope === 'calendars' ? 'refresh-outline' : 'trash-outline'}
                size={18}
                color={COLORS.error}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {scope === 'calendars' ? 'Purge Calendars to Reimport' : 'Blow Away Account Data'}
              </Text>
              <Text style={styles.subtitle}>
                Clean slate with one-tap Undo if you change your mind.
              </Text>
            </View>
            <Pressable
              onPress={onCancel}
              disabled={busy}
              style={styles.closeBtn}
              accessibilityLabel="Close reset modal"
            >
              <Ionicons name="close" size={18} color={COLORS.inkSecondary} />
            </Pressable>
          </View>

          <View style={styles.modeSwitch} accessibilityRole="tablist">
            <Pressable
              style={[styles.modeTab, scope === 'calendars' && styles.modeTabActive]}
              onPress={() => setScope('calendars')}
              disabled={busy}
            >
              <Ionicons
                name="calendar-clear-outline"
                size={14}
                color={scope === 'calendars' ? COLORS.primary : COLORS.inkSecondary}
              />
              <Text style={[styles.modeTabText, scope === 'calendars' && styles.modeTabTextActive]}>
                Purge Calendars
              </Text>
            </Pressable>
            <Pressable
              style={[styles.modeTab, scope === 'account' && styles.modeTabActiveDanger]}
              onPress={() => setScope('account')}
              disabled={busy}
            >
              <Ionicons
                name="nuclear-outline"
                size={14}
                color={scope === 'account' ? COLORS.error : COLORS.inkSecondary}
              />
              <Text
                style={[
                  styles.modeTabText,
                  scope === 'account' && { color: COLORS.error, fontWeight: '700' },
                ]}
              >
                All Account Data
              </Text>
            </Pressable>
          </View>

          <View style={styles.summaryBox}>
            <Text style={styles.summaryHeading}>What gets cleared</Text>
            <View style={styles.countGrid}>
              <View style={styles.countChip}>
                <Text style={styles.countNum}>{eventsCount}</Text>
                <Text style={styles.countLabel}>Calendar plans</Text>
              </View>
              <View style={styles.countChip}>
                <Text style={styles.countNum}>{triageCount}</Text>
                <Text style={styles.countLabel}>Inbox history</Text>
              </View>
              {scope === 'account' && (
                <>
                  <View style={styles.countChip}>
                    <Text style={styles.countNum}>{tasksCount}</Text>
                    <Text style={styles.countLabel}>Reminders</Text>
                  </View>
                  <View style={styles.countChip}>
                    <Ionicons name="options-outline" size={14} color={COLORS.inkPrimary} />
                    <Text style={styles.countLabel}>Heads-Up prefs</Text>
                  </View>
                </>
              )}
            </View>
            <Text style={styles.summaryDetail}>
              {scope === 'calendars'
                ? 'Clearing both your calendar plans and Inbox history ensures Google Calendar, photo, and text reimports bring everything back cleanly without skipping items. Reminders and shared groups from other families stay untouched.'
                : 'Resets your calendar plans, Inbox history, Don’t Forget reminders, and Heads-Up settings back to a clean slate. Your Google sign-in and other families’ shared groups stay untouched.'}
            </Text>
          </View>

          <View style={styles.undoNotice}>
            <Ionicons name="arrow-undo-outline" size={15} color={COLORS.sage} />
            <Text style={styles.undoNoticeText}>
              Undo stays available right after — even if you switch tabs or reload the page.
            </Text>
          </View>

          {scope === 'calendars' ? (
            <View style={styles.actionStack}>
              <Pressable
                style={[styles.primaryActionBtn, busy && styles.disabledBtn]}
                onPress={() => void onPurgeCalendars(true)}
                disabled={busy}
              >
                <Ionicons name="sync-outline" size={15} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>
                  {busy
                    ? 'Purging...'
                    : workspaceAuthorized
                    ? 'Purge & Reimport Google Calendar'
                    : 'Purge & Connect Google Calendar'}
                </Text>
              </Pressable>
              <View style={styles.secondaryRow}>
                <Pressable
                  style={[styles.cancelBtn, { flex: 1 }]}
                  onPress={onCancel}
                  disabled={busy}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.dangerOutlineBtn,
                    { flex: 1.3 },
                    (busy || calendarTotal === 0) && styles.disabledBtn,
                  ]}
                  onPress={() => void onPurgeCalendars(false)}
                  disabled={busy || calendarTotal === 0}
                >
                  <Ionicons name="trash-outline" size={14} color={COLORS.error} />
                  <Text style={styles.dangerOutlineText}>
                    {calendarTotal === 0 ? 'Already Empty' : 'Purge Only'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.secondaryRow}>
              <Pressable style={[styles.cancelBtn, { flex: 1 }]} onPress={onCancel} disabled={busy}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.dangerBtn, { flex: 1.6 }, busy && styles.disabledBtn]}
                onPress={() => void onPurgeAccount()}
                disabled={busy}
              >
                <Ionicons name="trash-outline" size={15} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>
                  {busy
                    ? 'Clearing account...'
                    : accountTotal === 0
                    ? 'Reset Heads-Up Settings'
                    : 'Blow Away Account Data'}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 28, 48, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 20,
    gap: 14,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.errorBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.canvas,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  subtitle: {
    fontSize: 12.5,
    color: COLORS.inkSecondary,
    marginTop: 2,
  },
  modeSwitch: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.surfaceLow,
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 9,
  },
  modeTabActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  modeTabActiveDanger: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.errorBg,
  },
  modeTabText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  modeTabTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  summaryBox: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 12,
    padding: 13,
    gap: 10,
  },
  summaryHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  countGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  countChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  countNum: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.inkPrimary,
  },
  countLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  summaryDetail: {
    fontSize: 12.5,
    color: COLORS.inkSecondary,
    lineHeight: 18,
  },
  undoNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  undoNoticeText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.onSageContainer,
    lineHeight: 17,
  },
  actionStack: {
    gap: 8,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.error,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  dangerOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.error,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  dangerOutlineText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.error,
  },
  primaryActionText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cancelBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.inkPrimary,
  },
  disabledBtn: {
    opacity: 0.55,
  },
});
