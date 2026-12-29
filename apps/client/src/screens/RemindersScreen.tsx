import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import type { HouseholdEvent, NavTab, ReminderPreferences, TriageDiff } from '../types';
import { formatDateISO, formatTime12h, isWithinQuietHours } from '../utils/schedule';

interface RemindersScreenProps {
  prefs: ReminderPreferences;
  events: HouseholdEvent[];
  triageDiffs: TriageDiff[];
  onSavePrefs: (updated: Omit<ReminderPreferences, 'id' | 'ownerId' | 'updatedAt'>) => Promise<void>;
  onDeepLink: (mode: NavTab, dateISO: string) => void;
}

const TIMEZONES = ['America/Detroit', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'];

export const RemindersScreen: React.FC<RemindersScreenProps> = ({
  prefs,
  events,
  triageDiffs,
  onSavePrefs,
  onDeepLink,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 860;

  const [timezone, setTimezone] = useState(prefs.timezone);
  const [quietStart, setQuietStart] = useState(prefs.quietStart);
  const [quietEnd, setQuietEnd] = useState(prefs.quietEnd);
  const [morningDigestTime, setMorningDigestTime] = useState(prefs.morningDigestTime);
  const [leadMinutes, setLeadMinutes] = useState(String(prefs.leadMinutes));
  const [logisticsNudges, setLogisticsNudges] = useState(prefs.logisticsNudges);
  const [triageSummaryEnabled, setTriageSummaryEnabled] = useState(prefs.triageSummaryEnabled);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTimezone(prefs.timezone);
    setQuietStart(prefs.quietStart);
    setQuietEnd(prefs.quietEnd);
    setMorningDigestTime(prefs.morningDigestTime);
    setLeadMinutes(String(prefs.leadMinutes));
    setLogisticsNudges(prefs.logisticsNudges);
    setTriageSummaryEnabled(prefs.triageSummaryEnabled);
  }, [prefs]);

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
        title: `${pendingCount} pending ${pendingCount === 1 ? 'item' : 'items'} in Triage Firewall`,
        detail: `Batched for ${formatTime12h(morningDigestTime)} digest · Tap to open Triage`,
        kind: 'Triage Digest',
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
            title: `Unclaimed logistics for ${ev.title}`,
            detail: `${unclaimed.map((c) => `${c.type}: ${c.label}`).join(', ')} · Tap to open ${ev.date}`,
            kind: 'Logistics Gap',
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
          <Text style={styles.pageTitle}>Zero-Noise Reminders</Text>
          <Text style={styles.pageSubtitle}>
            Actionable nudges for unclaimed logistics and pending triage — never buzzing during quiet hours.
          </Text>
        </View>
        <View style={[styles.quietBadge, quietActive && styles.quietBadgeActive]}>
          <Ionicons name="moon-outline" size={14} color={quietActive ? COLORS.slate : COLORS.sage} />
          <Text style={[styles.quietBadgeText, quietActive && { color: COLORS.slate }]}>
            {quietActive ? 'Quiet hours active now' : `Quiet window ${quietStart}–${quietEnd}`}
          </Text>
        </View>
      </View>

      <View style={[styles.layout, isWide && styles.layoutWide]}>
        <View style={[styles.card, isWide && { flex: 1.3 }]}>
          <Text style={styles.cardTitle}>Quiet Hours & Cadence</Text>

          <Text style={styles.fieldLabel}>Household Timezone</Text>
          <View style={styles.pillRow}>
            {TIMEZONES.map((tz) => (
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
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Quiet Start (HH:MM)</Text>
              <TextInput style={styles.input} value={quietStart} onChangeText={setQuietStart} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Quiet End (HH:MM)</Text>
              <TextInput style={styles.input} value={quietEnd} onChangeText={setQuietEnd} />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Morning Digest</Text>
              <TextInput style={styles.input} value={morningDigestTime} onChangeText={setMorningDigestTime} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Departure Lead (mins)</Text>
              <TextInput
                style={styles.input}
                value={leadMinutes}
                onChangeText={setLeadMinutes}
                keyboardType="numeric"
              />
            </View>
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Alert when driver, pickup, or snack chips remain unclaimed</Text>
            <Switch value={logisticsNudges} onValueChange={setLogisticsNudges} />
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Batch pending Triage Firewall items into morning digest</Text>
            <Switch value={triageSummaryEnabled} onValueChange={setTriageSummaryEnabled} />
          </View>

          <Pressable style={styles.primaryBtn} onPress={handleSave} disabled={saving}>
            <Ionicons name="save-outline" size={15} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>{saving ? 'Saving...' : 'Save Preferences'}</Text>
          </Pressable>
        </View>

        <View style={[styles.card, isWide && { flex: 1 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
            <Ionicons name="notifications-outline" size={17} color={COLORS.inkPrimary} />
            <Text style={styles.cardTitle}>Pending Nudges ({pendingNudges.length})</Text>
          </View>

          {pendingNudges.length === 0 ? (
            <View style={{ alignItems: 'center', paddingVertical: 20, gap: 4 }}>
              <Ionicons name="shield-checkmark-outline" size={24} color={COLORS.sage} />
              <Text style={{ fontSize: 14, fontWeight: '700', color: COLORS.inkPrimary }}>All logistics covered</Text>
              <Text style={styles.pageSubtitle}>No nudges queued right now.</Text>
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
      </View>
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
});
