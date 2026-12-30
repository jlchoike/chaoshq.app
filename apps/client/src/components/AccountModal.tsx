import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { User } from 'firebase/auth';
import { COLORS } from '../theme';
import {
  formatPurgeSummary,
  type PurgeScope,
  type PurgeUndoSnapshot,
} from '../services/accountReset';

interface AccountModalProps {
  visible: boolean;
  user: User | null;
  ownedEventsCount: number;
  triageCount: number;
  tasksCount: number;
  contactsCount: number;
  workspaceAuthorized: boolean;
  workspaceBusy: boolean;
  purgeBusy: boolean;
  lastPurgeUndo: PurgeUndoSnapshot | null;
  onClose: () => void;
  onSignOut: () => Promise<void>;
  onAuthorizeWorkspace: () => Promise<void>;
  onPullGoogleCalendar: () => Promise<void>;
  onOpenResetModal: (scope: PurgeScope) => void;
  onUndoLastPurge: () => Promise<boolean>;
  onDismissPurgeUndo: () => void;
  onOpenHeadsUp: () => void;
  onOpenContacts: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  visible,
  user,
  ownedEventsCount,
  triageCount,
  tasksCount,
  contactsCount,
  workspaceAuthorized,
  workspaceBusy,
  purgeBusy,
  lastPurgeUndo,
  onClose,
  onSignOut,
  onAuthorizeWorkspace,
  onPullGoogleCalendar,
  onOpenResetModal,
  onUndoLastPurge,
  onDismissPurgeUndo,
  onOpenHeadsUp,
  onOpenContacts,
}) => {
  if (!user) return null;

  const displayName = user.displayName?.trim() || 'ChaosHQ Account';
  const email = user.email?.trim() || '';
  const initial = (displayName[0] || email[0] || 'C').toUpperCase();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>
                {displayName}
              </Text>
              {email ? (
                <Text style={styles.email} numberOfLines={1}>
                  {email}
                </Text>
              ) : null}
            </View>
            <Pressable
              style={styles.closeBtn}
              onPress={onClose}
              accessibilityLabel="Close account menu"
            >
              <Ionicons name="close" size={18} color={COLORS.inkSecondary} />
            </Pressable>
          </View>

          <ScrollView style={styles.scrollBody} contentContainerStyle={styles.bodyContent}>
            {/* Connected Google Calendar & Tasks */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="calendar-outline" size={16} color={COLORS.primary} />
                  <Text style={styles.sectionTitle}>Google Calendar &amp; Tasks</Text>
                </View>
                <View
                  style={[
                    styles.statusPill,
                    workspaceAuthorized ? styles.statusConnected : styles.statusIdle,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      workspaceAuthorized && { color: COLORS.sage },
                    ]}
                  >
                    {workspaceAuthorized ? 'Connected' : 'Not connected'}
                  </Text>
                </View>
              </View>
              <Text style={styles.sectionDesc}>
                {workspaceAuthorized
                  ? 'Pull upcoming events into your Inbox or push family plans back to Google Calendar.'
                  : 'Connect your Google account to sync events and tasks with ChaosHQ.'}
              </Text>
              <View style={styles.rowBtns}>
                {workspaceAuthorized ? (
                  <Pressable
                    style={[styles.primaryBtn, workspaceBusy && styles.disabledBtn]}
                    onPress={() => {
                      onClose();
                      void onPullGoogleCalendar();
                    }}
                    disabled={workspaceBusy}
                  >
                    <Ionicons name="sync-outline" size={14} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>
                      {workspaceBusy ? 'Syncing...' : 'Sync Calendar Now'}
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    style={[styles.primaryBtn, workspaceBusy && styles.disabledBtn]}
                    onPress={() => void onAuthorizeWorkspace()}
                    disabled={workspaceBusy}
                  >
                    <Ionicons name="link-outline" size={14} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>
                      {workspaceBusy ? 'Connecting...' : 'Connect Google Calendar'}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>

            {/* Account Data & Reset */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="layers-outline" size={16} color={COLORS.inkPrimary} />
                  <Text style={styles.sectionTitle}>Account Data &amp; Reset</Text>
                </View>
              </View>
              <View style={styles.countRow}>
                <View style={styles.countChip}>
                  <Text style={styles.countNum}>{ownedEventsCount}</Text>
                  <Text style={styles.countLabel}>Plans</Text>
                </View>
                <View style={styles.countChip}>
                  <Text style={styles.countNum}>{triageCount}</Text>
                  <Text style={styles.countLabel}>Inbox</Text>
                </View>
                <View style={styles.countChip}>
                  <Text style={styles.countNum}>{tasksCount}</Text>
                  <Text style={styles.countLabel}>Reminders</Text>
                </View>
                <View style={styles.countChip}>
                  <Text style={styles.countNum}>{contactsCount}</Text>
                  <Text style={styles.countLabel}>Contacts</Text>
                </View>
              </View>

              <Pressable
                style={styles.outlineActionBtn}
                onPress={() => {
                  onClose();
                  onOpenContacts();
                }}
              >
                <Ionicons name="people-outline" size={15} color={COLORS.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.actionBtnTitle, { color: COLORS.inkPrimary }]}>
                    Manage Household Contacts
                  </Text>
                  <Text style={styles.actionBtnSub}>
                    Save family, sitters, coaches &amp; carpool parents for 1-tap plan assignment
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={15} color={COLORS.inkMuted} />
              </Pressable>

              {lastPurgeUndo && (
                <View style={styles.undoBox}>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text style={styles.undoTitle}>Undo available</Text>
                    <Text style={styles.undoDesc}>
                      Last cleared {formatPurgeSummary(lastPurgeUndo.counts, lastPurgeUndo.scope)}.
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <Pressable
                      style={[styles.restoreBtn, purgeBusy && styles.disabledBtn]}
                      onPress={() => {
                        void onUndoLastPurge();
                      }}
                      disabled={purgeBusy}
                    >
                      <Ionicons name="arrow-undo-outline" size={14} color="#FFFFFF" />
                      <Text style={styles.primaryBtnText}>
                        {purgeBusy ? 'Restoring...' : 'Undo'}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.miniBtn} onPress={onDismissPurgeUndo}>
                      <Text style={styles.miniBtnText}>Dismiss</Text>
                    </Pressable>
                  </View>
                </View>
              )}

              <View style={styles.resetActions}>
                <Pressable
                  style={[styles.outlineActionBtn, purgeBusy && styles.disabledBtn]}
                  onPress={() => {
                    onClose();
                    onOpenResetModal('calendars');
                  }}
                  disabled={purgeBusy}
                >
                  <Ionicons name="calendar-clear-outline" size={15} color={COLORS.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.actionBtnTitle, { color: COLORS.primary }]}>
                      Purge Calendars to Reimport
                    </Text>
                    <Text style={styles.actionBtnSub}>
                      Clears plans &amp; Inbox history for a fresh import (Undo included)
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={COLORS.inkMuted} />
                </Pressable>

                <Pressable
                  style={[styles.dangerActionBtn, purgeBusy && styles.disabledBtn]}
                  onPress={() => {
                    onClose();
                    onOpenResetModal('account');
                  }}
                  disabled={purgeBusy}
                >
                  <Ionicons name="trash-outline" size={15} color={COLORS.error} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.actionBtnTitle, { color: COLORS.error }]}>
                      Blow Away Account Data
                    </Text>
                    <Text style={styles.actionBtnSub}>
                      Clears plans, reminders, Inbox &amp; Heads-Up settings (Undo included)
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={COLORS.error} />
                </Pressable>
              </View>
            </View>

            {/* Quick Navigation & Sign Out */}
            <View style={styles.footerRow}>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => {
                  onClose();
                  onOpenHeadsUp();
                }}
              >
                <Ionicons name="notifications-outline" size={14} color={COLORS.inkPrimary} />
                <Text style={styles.secondaryBtnText}>Heads-Up &amp; Sharing</Text>
              </Pressable>

              <Pressable
                style={styles.signOutBtn}
                onPress={() => {
                  onClose();
                  void onSignOut();
                }}
              >
                <Ionicons name="log-out-outline" size={15} color={COLORS.inkPrimary} />
                <Text style={styles.secondaryBtnText}>Sign out</Text>
              </Pressable>
            </View>
          </ScrollView>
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
    maxHeight: '90%',
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 18,
    gap: 14,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  email: {
    fontSize: 12.5,
    color: COLORS.inkSecondary,
    marginTop: 1,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.canvas,
  },
  scrollBody: {
    flexGrow: 0,
  },
  bodyContent: {
    gap: 12,
  },
  section: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 14,
    padding: 13,
    gap: 9,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  sectionDesc: {
    fontSize: 12.5,
    color: COLORS.inkSecondary,
    lineHeight: 18,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusConnected: {
    backgroundColor: COLORS.sageBg,
    borderColor: COLORS.sageBorder,
  },
  statusIdle: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.borderSubtle,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkSecondary,
  },
  rowBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  countRow: {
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
  undoBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    borderRadius: 11,
    padding: 10,
  },
  undoTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.onSageContainer,
  },
  undoDesc: {
    fontSize: 11.5,
    color: COLORS.onSageContainer,
    marginTop: 1,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.sage,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  miniBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  miniBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  resetActions: {
    gap: 8,
  },
  outlineActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dangerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: COLORS.errorBg,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  actionBtnTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  actionBtnSub: {
    fontSize: 11.5,
    color: COLORS.inkSecondary,
    marginTop: 1,
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 2,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.inkPrimary,
  },
  disabledBtn: {
    opacity: 0.55,
  },
});
