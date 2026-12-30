import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { User } from 'firebase/auth';
import { COLORS } from '../theme';
import type { HouseholdEvent, NavTab, ReminderPreferences, TriageDiff } from '../types';
import { formatDateISO, formatTime12h, isWithinQuietHours } from '../utils/schedule';
import type { InstallMode } from '../services/pwaInstall';
import {
  formatPurgeSummary,
  type PurgeScope,
  type PurgeUndoSnapshot,
} from '../services/accountReset';
import { FamilySharingPanel } from '../components/FamilySharingPanel';
import { DateTimeInput } from '../components/DateTimeInput';

interface RemindersScreenProps {
  prefs: ReminderPreferences;
  events: HouseholdEvent[];
  ownedEventsCount: number;
  tasksCount: number;
  triageDiffs: TriageDiff[];
  user: User | null;
  installMode: InstallMode;
  lastPurgeUndo: PurgeUndoSnapshot | null;
  purgeBusy: boolean;
  onOpenInstallGuide: () => void;
  onOpenResetModal: (scope: PurgeScope) => void;
  onUndoLastPurge: () => Promise<boolean>;
  onDismissPurgeUndo: () => void;
  onToast: (msg: string) => void;
  onSavePrefs: (updated: Omit<ReminderPreferences, 'id' | 'ownerId' | 'updatedAt'>) => Promise<void>;
  onDeepLink: (mode: NavTab, dateISO: string) => void;
}

const BASE_TIMEZONES = ['America/Detroit', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'];

function getDetectedTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Detroit';
  } catch {
    return 'America/Detroit';
  }
}

export const RemindersScreen: React.FC<RemindersScreenProps> = ({
  prefs,
  events,
  ownedEventsCount,
  tasksCount,
  triageDiffs,
  user,
  installMode,
  lastPurgeUndo,
  purgeBusy,
  onOpenInstallGuide,
  onOpenResetModal,
  onUndoLastPurge,
  onDismissPurgeUndo,
  onToast,
  onSavePrefs,
  onDeepLink,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const detectedTz = useMemo(() => getDetectedTimezone(), []);
  const timezoneOptions = useMemo(
    () => (BASE_TIMEZONES.includes(detectedTz) ? BASE_TIMEZONES : [detectedTz, ...BASE_TIMEZONES]),
    [detectedTz]
  );

  const [sectionTab, setSectionTab] = useState<'alerts' | 'sharing'>('alerts');
  const [timezone, setTimezone] = useState(prefs.timezone || detectedTz);
  const [quietStart, setQuietStart] = useState(prefs.quietStart);
  const [quietEnd, setQuietEnd] = useState(prefs.quietEnd);
  const [morningDigestTime, setMorningDigestTime] = useState(prefs.morningDigestTime);
  const [leadMinutes, setLeadMinutes] = useState(String(prefs.leadMinutes));
  const [logisticsNudges, setLogisticsNudges] = useState(prefs.logisticsNudges);
  const [triageSummaryEnabled, setTriageSummaryEnabled] = useState(prefs.triageSummaryEnabled);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTimezone(prefs.timezone || detectedTz);
    setQuietStart(prefs.quietStart);
    setQuietEnd(prefs.quietEnd);
    setMorningDigestTime(prefs.morningDigestTime);
    setLeadMinutes(String(prefs.leadMinutes));
    setLogisticsNudges(prefs.logisticsNudges);
    setTriageSummaryEnabled(prefs.triageSummaryEnabled);
  }, [prefs, detectedTz]);

  const nowHHMM = useMemo(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }, []);

  const quietActive = isWithinQuietHours(nowHHMM, quietStart, quietEnd);

  const pendingNudges = useMemo(() => {
    const today = formatDateISO(new Date());
    const nudges: { id: string; title: string; detail: string; kind: string; targetMode: NavTab; targetDate: string }[] = [];
    const pendingCount = triageDiffs.filter((d) => d.status === 'pending').length;

    if (triageSummaryEnabled && pendingCount > 0) {
      nudges.push({
        id: 'nudge-triage',
        title: `${pendingCount} ${pendingCount === 1 ? 'update' : 'updates'} waiting in your Inbox`,
        detail: `Bundled for ${formatTime12h(morningDigestTime)} summary · Tap to review`,
        kind: 'Inbox',
        targetMode: 'triage',
        targetDate: today,
      });
    }

    if (logisticsNudges) {
      for (const ev of events.filter((e) => e.date >= today)) {
        const unclaimed = ev.logisticsChips.filter((c) => !c.claimed);
        if (unclaimed.length > 0) {
          nudges.push({
            id: `nudge-chip-${ev.id}`,
            title: `${ev.title} still needs a helper`,
            detail: `${unclaimed.map((c) => `${c.type}: ${c.label}`).join(', ')} · Tap to open ${ev.date}`,
            kind: "Who's On It",
            targetMode: 'day',
            targetDate: ev.date,
          });
        }
      }
    }
    return nudges;
  }, [events, triageDiffs, leadMinutes, logisticsNudges, triageSummaryEnabled, morningDigestTime]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSavePrefs({
        timezone,
        quietStart,
        quietEnd,
        morningDigestTime,
        leadMinutes: Math.max(5, Math.min(240, Number(leadMinutes) || 30)),
        logisticsNudges,
        triageSummaryEnabled,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={styles.pageTitle}>Heads-Up</Text>
          <Text style={styles.pageSubtitle}>
            Manage alert timing, Do Not Disturb, family sharing, and Magic Links.
          </Text>
        </View>
        <View style={[styles.quietBadge, quietActive && styles.quietBadgeActive]}>
          <Ionicons name="moon-outline" size={14} color={quietActive ? COLORS.slate : COLORS.sage} />
          <Text style={[styles.quietBadgeText, quietActive && { color: COLORS.slate }]}>
            {quietActive ? 'Do Not Disturb is on' : `Quiet ${formatTime12h(quietStart)}–${formatTime12h(quietEnd)}`}
          </Text>
        </View>
      </View>

      <View style={styles.subTabBar} accessibilityRole="tablist">
        <Pressable
          style={[styles.subTabBtn, sectionTab === 'alerts' && styles.subTabBtnActive]}
          onPress={() => setSectionTab('alerts')}
          accessibilityRole="tab"
          accessibilityState={{ selected: sectionTab === 'alerts' }}
        >
          <Ionicons
            name="notifications-outline"
            size={15}
            color={sectionTab === 'alerts' ? COLORS.primary : COLORS.inkSecondary}
          />
          <Text style={[styles.subTabText, sectionTab === 'alerts' && styles.subTabTextActive]}>
            Alerts &amp; Timing ({pendingNudges.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.subTabBtn, sectionTab === 'sharing' && styles.subTabBtnActive]}
          onPress={() => setSectionTab('sharing')}
          accessibilityRole="tab"
          accessibilityState={{ selected: sectionTab === 'sharing' }}
        >
          <Ionicons
            name="people-outline"
            size={15}
            color={sectionTab === 'sharing' ? COLORS.primary : COLORS.inkSecondary}
          />
          <Text style={[styles.subTabText, sectionTab === 'sharing' && styles.subTabTextActive]}>
            Family &amp; Sharing
          </Text>
        </Pressable>
      </View>

      {sectionTab === 'alerts' ? (
        <View style={[styles.layout, isWide && styles.layoutWide]}>
          <View style={[styles.card, isWide && { flex: 1 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
              <Ionicons name="notifications-outline" size={17} color={COLORS.inkPrimary} />
              <Text style={styles.cardTitle}>Coming Up ({pendingNudges.length})</Text>
            </View>

            {pendingNudges.length === 0 ? (
              <View style={{ alignItems: 'center', paddingVertical: 20, gap: 4 }}>
                <Ionicons name="shield-checkmark-outline" size={24} color={COLORS.sage} />
                <Text style={{ fontSize: 14, fontWeight: '700', color: COLORS.inkPrimary }}>All covered</Text>
                <Text style={styles.pageSubtitle}>Nothing needs your attention right now.</Text>
              </View>
            ) : (
              pendingNudges.map((n) => (
                <Pressable
                  key={n.id}
                  style={styles.nudgeRow}
                  onPress={() => onDeepLink(n.targetMode, n.targetDate)}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <Text style={styles.nudgeTitle}>{n.title}</Text>
                    <View style={styles.kindTag}>
                      <Text style={styles.kindTagText}>{n.kind}</Text>
                    </View>
                  </View>
                  <Text style={styles.nudgeDetail}>{n.detail}</Text>
                </Pressable>
              ))
            )}
          </View>

          <View style={[styles.card, isWide && { flex: 1.3 }]}>
            <Text style={styles.cardTitle}>Do Not Disturb &amp; Timing</Text>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, marginBottom: 5 }}>
              <Text style={[styles.fieldLabel, { marginTop: 0, marginBottom: 0 }]}>Time Zone</Text>
              {timezone !== detectedTz && (
                <Pressable onPress={() => setTimezone(detectedTz)}>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: COLORS.primary }}>
                    Use my device ({detectedTz})
                  </Text>
                </Pressable>
              )}
            </View>
            <View style={styles.pillRow}>
              {timezoneOptions.map((tz) => (
                <Pressable
                  key={tz}
                  style={[styles.pill, timezone === tz && styles.pillActive]}
                  onPress={() => setTimezone(tz)}
                >
                  <Text style={[styles.pillText, timezone === tz && styles.pillTextActive]}>{tz}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.fieldLabel}>Do Not Disturb Starts</Text>
                <DateTimeInput mode="time" value={quietStart} onChange={setQuietStart} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.fieldLabel}>Do Not Disturb Ends</Text>
                <DateTimeInput mode="time" value={quietEnd} onChange={setQuietEnd} />
              </View>
            </View>

            <View style={[styles.twoCol, { alignItems: 'flex-end' }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.fieldLabel}>Morning Summary</Text>
                <DateTimeInput mode="time" value={morningDigestTime} onChange={setMorningDigestTime} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.fieldLabel}>Heads-Up (mins)</Text>
                <TextInput
                  style={[styles.input, { height: 38 }]}
                  value={leadMinutes}
                  onChangeText={setLeadMinutes}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Remind me when pickup, driving, or snacks still need someone</Text>
              <Switch value={logisticsNudges} onValueChange={setLogisticsNudges} />
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Bundle waiting Inbox items into my morning summary</Text>
              <Switch value={triageSummaryEnabled} onValueChange={setTriageSummaryEnabled} />
            </View>

            <Pressable style={styles.primaryBtn} onPress={handleSave} disabled={saving}>
              <Ionicons name="save-outline" size={15} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>{saving ? 'Saving...' : 'Save Settings'}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <FamilySharingPanel
          user={user}
          installMode={installMode}
          onOpenInstallGuide={onOpenInstallGuide}
          onToast={onToast}
        />
      )}

      {user && (
        <View style={styles.resetCard}>
          <View style={styles.resetHeaderRow}>
            <View style={{ flex: 1, minWidth: 200 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="refresh-circle-outline" size={18} color={COLORS.error} />
                <Text style={styles.cardTitle}>Account &amp; Calendar Reset</Text>
              </View>
              <Text style={styles.pageSubtitle}>
                Purge your calendars for a clean reimport, or wipe all account data. Instant Undo is always included.
              </Text>
            </View>
            <View style={styles.resetCountsPill}>
              <Text style={styles.resetCountsText}>
                {ownedEventsCount} {ownedEventsCount === 1 ? 'plan' : 'plans'} · {triageDiffs.length} inbox · {tasksCount}{' '}
                {tasksCount === 1 ? 'reminder' : 'reminders'}
              </Text>
            </View>
          </View>

          {lastPurgeUndo && (
            <View style={styles.inlineUndoBox}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Text style={styles.inlineUndoTitle}>Undo available</Text>
                <Text style={styles.inlineUndoDetail}>
                  Last cleared {formatPurgeSummary(lastPurgeUndo.counts, lastPurgeUndo.scope)}.
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Pressable
                  style={[styles.restoreBtn, purgeBusy && { opacity: 0.6 }]}
                  onPress={() => void onUndoLastPurge()}
                  disabled={purgeBusy}
                >
                  <Ionicons name="arrow-undo-outline" size={14} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    {purgeBusy ? 'Restoring...' : 'Undo & Restore'}
                  </Text>
                </Pressable>
                <Pressable style={styles.dismissMiniBtn} onPress={onDismissPurgeUndo}>
                  <Text style={styles.dismissMiniText}>Dismiss</Text>
                </Pressable>
              </View>
            </View>
          )}

          <View style={styles.resetBtnRow}>
            <Pressable
              style={[styles.resetOutlineBtn, purgeBusy && { opacity: 0.6 }]}
              onPress={() => onOpenResetModal('calendars')}
              disabled={purgeBusy}
            >
              <Ionicons name="calendar-clear-outline" size={15} color={COLORS.primary} />
              <Text style={[styles.resetOutlineBtnText, { color: COLORS.primary }]}>
                Purge Calendars to Reimport
              </Text>
            </Pressable>
            <Pressable
              style={[styles.resetDangerBtn, purgeBusy && { opacity: 0.6 }]}
              onPress={() => onOpenResetModal('account')}
              disabled={purgeBusy}
            >
              <Ionicons name="trash-outline" size={15} color={COLORS.error} />
              <Text style={styles.resetDangerBtnText}>Blow Away Account Data</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 16 },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pageTitle: { fontSize: 24, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.5 },
  pageSubtitle: { fontSize: 13, color: COLORS.inkSecondary, marginTop: 2 },
  quietBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.sageBg,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  quietBadgeActive: { backgroundColor: COLORS.slateBg },
  quietBadgeText: { fontSize: 12, fontWeight: '600', color: COLORS.sage },
  layout: { flexDirection: 'column', gap: 16 },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start' },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 16,
    padding: 16,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.inkPrimary },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary, marginTop: 12, marginBottom: 5 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  pillActive: { backgroundColor: COLORS.inkPrimary, borderColor: COLORS.inkPrimary },
  pillText: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary },
  pillTextActive: { color: '#FFFFFF' },
  twoCol: { flexDirection: 'row', gap: 10 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.inkPrimary,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 14,
  },
  switchLabel: { flex: 1, fontSize: 13, color: COLORS.inkPrimary },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 9,
    marginTop: 16,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  nudgeRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.subtle },
  nudgeTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: COLORS.inkPrimary },
  nudgeDetail: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 3 },
  kindTag: { backgroundColor: COLORS.subtle, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  kindTagText: { fontSize: 11, fontWeight: '600', color: COLORS.inkSecondary },
  subTabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.subtle,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    gap: 4,
    alignSelf: 'flex-start',
  },
  subTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9,
  },
  subTabBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  subTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  subTabTextActive: {
    color: COLORS.inkPrimary,
    fontWeight: '700',
  },
  resetCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  resetHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  resetCountsPill: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  resetCountsText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  inlineUndoBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    borderRadius: 12,
    padding: 12,
  },
  inlineUndoTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.onSageContainer,
  },
  inlineUndoDetail: {
    fontSize: 12,
    color: COLORS.onSageContainer,
    marginTop: 2,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.sage,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  dismissMiniBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  dismissMiniText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  resetBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  resetOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  resetOutlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  resetDangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.error,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  resetDangerBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.error,
  },
});
