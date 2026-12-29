import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import type { HouseholdEvent, TriageDiff, TriageSourceType } from '../types';
import { formatReadableDate, formatTime12h } from '../utils/schedule';

import { GoogleAuthorizeButton } from '../components/GoogleAuthorizeButton';

interface TriageScreenProps {
  diffs: TriageDiff[];
  events: HouseholdEvent[];
  workspaceAuthorized: boolean;
  workspaceBusy: boolean;
  onAuthorizeWorkspace: () => Promise<void>;
  onPullGoogleCalendar: () => Promise<void>;
  onPullGoogleTasks: () => Promise<void>;
  onIngestRaw: (rawInput: string, sourceType: TriageSourceType) => Promise<void>;
  onResolveDiff: (
    diff: TriageDiff,
    resolution: 'approved' | 'merged' | 'dismissed',
    targetEventId?: string
  ) => Promise<void>;
}

const SOURCES: { id: TriageSourceType; label: string }[] = [
  { id: 'sms', label: 'SMS / Text' },
  { id: 'flyer', label: 'Flyer / Email' },
  { id: 'ics', label: '.ics Feed' },
  { id: 'paper_snapshot', label: 'Paper Note' },
];

export const TriageScreen: React.FC<TriageScreenProps> = ({
  diffs,
  events,
  workspaceAuthorized,
  workspaceBusy,
  onAuthorizeWorkspace,
  onPullGoogleCalendar,
  onPullGoogleTasks,
  onIngestRaw,
  onResolveDiff,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  const [sourceType, setSourceType] = useState<TriageSourceType>('sms');
  const [rawInput, setRawInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});

  const pendingDiffs = diffs.filter((d) => d.status === 'pending');
  const resolvedDiffs = diffs.filter((d) => d.status !== 'pending').slice(0, 6);

  const handleIngest = async () => {
    if (!rawInput.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onIngestRaw(rawInput.trim(), sourceType);
      setRawInput('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <View>
        <Text style={styles.pageTitle}>Triage Firewall</Text>
        <Text style={styles.pageSubtitle}>
          Every SMS paste, flyer, .ics update, or Google Calendar pull lands here first — nothing touches your schedule without approval.
        </Text>
      </View>

      <View style={styles.card}>
        <View style={[styles.cardHeaderRow, { flexWrap: 'wrap', gap: 10, marginBottom: 0 }]}>
          <View style={{ flex: 1, minWidth: 220 }}>
            <Text style={styles.cardTitle}>Google Calendar & Tasks Sync</Text>
            <Text style={styles.pageSubtitle}>
              Pull upcoming Google Calendar events into Triage or import open Google Tasks.
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {!workspaceAuthorized ? (
              <GoogleAuthorizeButton onPress={onAuthorizeWorkspace} disabled={workspaceBusy} />
            ) : (
              <>
                <Pressable style={styles.darkBtn} onPress={onPullGoogleCalendar} disabled={workspaceBusy}>
                  <Ionicons name="sync-outline" size={15} color="#FFFFFF" />
                  <Text style={styles.btnWhiteText}>
                    {workspaceBusy ? 'Syncing...' : 'Pull Calendar → Triage'}
                  </Text>
                </Pressable>
                <Pressable style={styles.secondaryBtn} onPress={onPullGoogleTasks} disabled={workspaceBusy}>
                  <Ionicons name="checkbox-outline" size={15} color={COLORS.inkPrimary} />
                  <Text style={styles.secondaryBtnText}>Pull Google Tasks</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>

      <View style={[styles.grid, isWide && styles.gridWide]}>
        <View style={[styles.card, isWide && { flex: 1 }]}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="sparkles-outline" size={17} color={COLORS.triage} />
              <Text style={styles.cardTitle}>Intake to Firewall</Text>
            </View>
            <Pressable
              onPress={() => {
                setSourceType('sms');
                setRawInput(
                  'Coach Mike: Practice moved to 5:45pm-7:00pm at West Park Field 2. Please bring cleats and let us know who can cover pickup!'
                );
              }}
            >
              <Text style={styles.linkText}>Try sample SMS</Text>
            </Pressable>
          </View>

          <Text style={styles.fieldLabel}>Channel</Text>
          <View style={styles.pillRow}>
            {SOURCES.map((s) => (
              <Pressable
                key={s.id}
                style={[styles.pill, sourceType === s.id && styles.pillActive]}
                onPress={() => setSourceType(s.id)}
              >
                <Text style={[styles.pillText, sourceType === s.id && styles.pillTextActive]}>
                  {s.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.fieldLabel}>Paste text, ICS block, or handwritten note</Text>
          <TextInput
            style={[styles.input, { minHeight: 110, textAlignVertical: 'top' }]}
            value={rawInput}
            onChangeText={setRawInput}
            placeholder="Paste a coach text, school flyer excerpt, VEVENT block, or kitchen counter note..."
            multiline
            maxLength={2000}
          />

          <Pressable
            style={[styles.triageBtn, submitting && { opacity: 0.7 }]}
            onPress={handleIngest}
            disabled={submitting}
          >
            <Ionicons name="shield-checkmark-outline" size={16} color="#FFFFFF" />
            <Text style={styles.triageBtnText}>
              {submitting ? 'Parsing into Triage...' : 'Parse & Queue in Triage'}
            </Text>
          </Pressable>
        </View>

        <View style={[{ gap: 12 }, isWide && { flex: 1.4 }]}>
          <Text style={styles.cardTitle}>Pending Review ({pendingDiffs.length})</Text>

          {pendingDiffs.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="checkmark-circle-outline" size={28} color={COLORS.sage} />
              <Text style={styles.cardTitle}>Triage queue is clear</Text>
              <Text style={styles.pageSubtitle}>
                All incoming changes have been reviewed. Paste an SMS or paper note to queue a candidate change.
              </Text>
            </View>
          ) : (
            pendingDiffs.map((diff) => {
              const selectedTarget = mergeTargets[diff.id] ?? diff.targetEventId ?? '';
              return (
                <View key={diff.id} style={styles.diffCard}>
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.sourceBadge}>
                      <Text style={styles.sourceBadgeText}>{diff.sourceType.replace('_', ' ')}</Text>
                    </View>
                    <Text style={styles.confidenceText}>
                      {Math.round(diff.confidence * 100)}% parse · {diff.actionType.replace('_', ' ')}
                    </Text>
                  </View>

                  <View style={styles.rawQuote}>
                    <Text style={styles.rawQuoteText}>{diff.rawInput}</Text>
                  </View>

                  <Text style={styles.proposedTitle}>{diff.proposedTitle}</Text>
                  <Text style={styles.proposedMeta}>
                    {formatReadableDate(diff.proposedDate)} · {formatTime12h(diff.proposedStartTime)}–
                    {formatTime12h(diff.proposedEndTime)}
                    {diff.proposedLocation ? ` · ${diff.proposedLocation}` : ''}
                  </Text>

                  {diff.proposedChips.length > 0 && (
                    <View style={styles.pillRow}>
                      {diff.proposedChips.map((chip) => (
                        <View key={chip.id} style={styles.chipBadge}>
                          <Text style={styles.chipBadgeText}>
                            {chip.type.toUpperCase()}: {chip.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {events.length > 0 && (
                    <View style={{ marginTop: 10 }}>
                      <Text style={styles.fieldLabel}>Merge target (optional)</Text>
                      <View style={styles.pillRow}>
                        <Pressable
                          style={[styles.pill, !selectedTarget && styles.pillActive]}
                          onPress={() => setMergeTargets((p) => ({ ...p, [diff.id]: '' }))}
                        >
                          <Text style={[styles.pillText, !selectedTarget && styles.pillTextActive]}>
                            New Event
                          </Text>
                        </Pressable>
                        {events.slice(0, 4).map((ev) => (
                          <Pressable
                            key={ev.id}
                            style={[styles.pill, selectedTarget === ev.id && styles.pillActive]}
                            onPress={() => setMergeTargets((p) => ({ ...p, [diff.id]: ev.id }))}
                          >
                            <Text style={[styles.pillText, selectedTarget === ev.id && styles.pillTextActive]}>
                              {ev.title}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}

                  <View style={styles.resolveRow}>
                    <Pressable style={styles.sageBtn} onPress={() => onResolveDiff(diff, 'approved')}>
                      <Ionicons name="checkmark-circle-outline" size={15} color="#FFFFFF" />
                      <Text style={styles.btnWhiteText}>Approve as New</Text>
                    </Pressable>
                    {selectedTarget ? (
                      <Pressable
                        style={styles.darkBtn}
                        onPress={() => onResolveDiff(diff, 'merged', selectedTarget)}
                      >
                        <Ionicons name="git-merge-outline" size={15} color="#FFFFFF" />
                        <Text style={styles.btnWhiteText}>Merge</Text>
                      </Pressable>
                    ) : null}
                    <Pressable style={styles.secondaryBtn} onPress={() => onResolveDiff(diff, 'dismissed')}>
                      <Ionicons name="close-circle-outline" size={15} color={COLORS.inkPrimary} />
                      <Text style={styles.secondaryBtnText}>Dismiss</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}

          {resolvedDiffs.length > 0 && (
            <View style={styles.card}>
              <Text style={[styles.fieldLabel, { marginTop: 0 }]}>Recently Resolved</Text>
              {resolvedDiffs.map((d) => (
                <View key={d.id} style={styles.resolvedRow}>
                  <Text style={styles.resolvedTitle}>{d.proposedTitle}</Text>
                  <View style={styles.statusTag}>
                    <Text style={styles.statusTagText}>{d.status}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 16 },
  pageTitle: { fontSize: 24, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.5 },
  pageSubtitle: { fontSize: 13, color: COLORS.inkSecondary, marginTop: 3 },
  grid: { flexDirection: 'column', gap: 16 },
  gridWide: { flexDirection: 'row', alignItems: 'flex-start' },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 16,
    padding: 16,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  diffCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    borderRadius: 16,
    padding: 16,
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.inkPrimary },
  linkText: { fontSize: 12, fontWeight: '600', color: COLORS.triage },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary, marginTop: 10, marginBottom: 6 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  pillActive: { backgroundColor: COLORS.inkPrimary, borderColor: COLORS.inkPrimary },
  pillText: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary },
  pillTextActive: { color: '#FFFFFF' },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    padding: 11,
    fontSize: 14,
    color: COLORS.inkPrimary,
    backgroundColor: COLORS.surface,
  },
  triageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.triage,
    paddingVertical: 11,
    borderRadius: 10,
    marginTop: 14,
  },
  triageBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  sourceBadge: { backgroundColor: COLORS.triageBg, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  sourceBadgeText: { fontSize: 11, fontWeight: '700', color: COLORS.triage, textTransform: 'uppercase' },
  confidenceText: { fontSize: 11, color: COLORS.inkMuted },
  rawQuote: {
    backgroundColor: COLORS.canvas,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.borderStrong,
    padding: 10,
    borderRadius: 6,
    marginVertical: 8,
  },
  rawQuoteText: { fontSize: 13, color: COLORS.inkSecondary },
  proposedTitle: { fontSize: 16, fontWeight: '700', color: COLORS.inkPrimary },
  proposedMeta: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 3, marginBottom: 8 },
  chipBadge: {
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  chipBadgeText: { fontSize: 11, fontWeight: '600', color: '#92400E' },
  resolveRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  sageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.sage,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  darkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  btnWhiteText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  secondaryBtnText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
  resolvedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.subtle,
  },
  resolvedTitle: { fontSize: 13, color: COLORS.inkPrimary },
  statusTag: { backgroundColor: COLORS.subtle, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  statusTagText: { fontSize: 11, fontWeight: '600', color: COLORS.inkSecondary, textTransform: 'capitalize' },
});
