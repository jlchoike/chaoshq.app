import React, { useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import type { HouseholdEvent, TriageDiff, TriageSourceType, TriageStatus } from '../types';
import { formatReadableDate, formatTime12h } from '../utils/schedule';
import { preparePhotoForUpload, type PreparedPhoto } from '../utils/imageUpload';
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
  onIngestPhoto: (params: {
    imageBase64: string;
    mimeType: string;
    fileName: string;
    sourceType: TriageSourceType;
    hintMonth?: string;
    rawNote?: string;
  }) => Promise<void>;
  onApproveAllPending: (pendingDiffs: TriageDiff[]) => Promise<void>;
  onResolveDiff: (
    diff: TriageDiff,
    resolution: 'approved' | 'merged' | 'dismissed',
    targetEventId?: string
  ) => Promise<void>;
}

const SOURCES: { id: TriageSourceType; label: string }[] = [
  { id: 'sms', label: 'Text Message' },
  { id: 'flyer', label: 'Photo / Calendar' },
  { id: 'ics', label: 'Calendar Feed' },
  { id: 'paper_snapshot', label: 'Fridge Sheet' },
];

const SOURCE_DISPLAY: Record<TriageSourceType, string> = {
  sms: 'Parsed from SMS',
  flyer: 'Parsed from Photo',
  ics: 'Parsed from Calendar',
  paper_snapshot: 'Parsed from Fridge Sheet',
};

const STATUS_TABS: { id: TriageStatus; label: string }[] = [
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'merged', label: 'Updated' },
  { id: 'dismissed', label: 'Dismissed' },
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
  onIngestPhoto,
  onApproveAllPending,
  onResolveDiff,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  const [sourceType, setSourceType] = useState<TriageSourceType>('sms');
  const [rawInput, setRawInput] = useState('');
  const [hintMonth, setHintMonth] = useState('');
  const [preparedPhoto, setPreparedPhoto] = useState<PreparedPhoto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bulkApproving, setBulkApproving] = useState(false);
  const [statusFilter, setStatusFilter] = useState<TriageStatus>('pending');
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [draftEdits, setDraftEdits] = useState<Record<string, Partial<TriageDiff>>>({});
  const [showIntakePanel, setShowIntakePanel] = useState(false);

  const toggleExpanded = (diffId: string) => {
    setExpandedIds((prev) => ({ ...prev, [diffId]: !prev[diffId] }));
  };

  const filteredDiffs = diffs.filter((d) => d.status === statusFilter);
  const countsByStatus: Record<TriageStatus, number> = {
    pending: diffs.filter((d) => d.status === 'pending').length,
    approved: diffs.filter((d) => d.status === 'approved').length,
    merged: diffs.filter((d) => d.status === 'merged').length,
    dismissed: diffs.filter((d) => d.status === 'dismissed').length,
  };

  const handleIngest = async () => {
    if (submitting) return;
    if (preparedPhoto) {
      setSubmitting(true);
      try {
        await onIngestPhoto({
          imageBase64: preparedPhoto.base64,
          mimeType: preparedPhoto.mimeType,
          fileName: preparedPhoto.fileName,
          sourceType,
          hintMonth: hintMonth.trim() || undefined,
          rawNote: rawInput.trim() || undefined,
        });
        setPreparedPhoto(null);
        setHintMonth('');
        setRawInput('');
        setStatusFilter('pending');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const trimmed = rawInput.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      await onIngestRaw(trimmed, sourceType);
      setRawInput('');
      setStatusFilter('pending');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveAll = async () => {
    if (bulkApproving) return;
    const pending = diffs.filter((d) => d.status === 'pending').map((d) => getEffectiveDiff(d));
    if (pending.length === 0) return;
    setBulkApproving(true);
    try {
      await onApproveAllPending(pending);
    } finally {
      setBulkApproving(false);
    }
  };

  const getEffectiveDiff = (diff: TriageDiff): TriageDiff => ({
    ...diff,
    ...(draftEdits[diff.id] || {}),
  });

  const updateEditField = (diffId: string, field: keyof TriageDiff, value: string) => {
    setDraftEdits((prev) => ({
      ...prev,
      [diffId]: { ...(prev[diffId] || {}), [field]: value },
    }));
  };

  const intakeVisible = isWide || showIntakePanel || countsByStatus.pending === 0;

  return (
    <View style={styles.container}>
      <View style={[styles.cardHeaderRow, { flexWrap: 'wrap', gap: 10, marginBottom: 0 }]}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={styles.pageTitle}>Triage</Text>
            {countsByStatus.pending > 0 && (
              <View style={styles.pendingCountPill}>
                <Text style={styles.pendingCountText}>{countsByStatus.pending} pending</Text>
              </View>
            )}
          </View>
          <Text style={styles.pageSubtitle}>
            Nothing hits your week until you tap Approve.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', maxWidth: '100%' }}>
          {!isWide && countsByStatus.pending > 0 && (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => setShowIntakePanel((v) => !v)}
            >
              <Ionicons
                name={showIntakePanel ? 'chevron-up' : 'add-circle-outline'}
                size={15}
                color={COLORS.primary}
              />
              <Text style={[styles.secondaryBtnText, { color: COLORS.primary }]}>
                {showIntakePanel ? 'Hide Input' : 'Paste or Scan'}
              </Text>
            </Pressable>
          )}
          {!workspaceAuthorized ? (
            <GoogleAuthorizeButton
              onPress={onAuthorizeWorkspace}
              disabled={workspaceBusy}
              label={width < 520 ? 'Connect Google' : 'Connect Google Calendar & Tasks'}
            />
          ) : (
            <>
              <Pressable style={styles.darkBtn} onPress={onPullGoogleCalendar} disabled={workspaceBusy}>
                <Ionicons name="sync-outline" size={15} color="#FFFFFF" />
                <Text style={styles.btnWhiteText}>
                  {workspaceBusy ? 'Checking...' : 'Sync Calendar'}
                </Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={onPullGoogleTasks} disabled={workspaceBusy}>
                <Ionicons name="checkbox-outline" size={15} color={COLORS.inkPrimary} />
                <Text style={styles.secondaryBtnText}>Google Tasks</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>

      <View style={[styles.grid, isWide && styles.gridWide]}>
        {/* Add to Inbox (auto-collapsed on mobile when waiting items need review) */}
        {intakeVisible && (
        <View style={[styles.card, isWide && { flex: 1 }]}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="sparkles-outline" size={17} color={COLORS.triage} />
              <Text style={styles.cardTitle}>Add to Inbox</Text>
            </View>
            <Pressable
              onPress={() => {
                setSourceType('sms');
                setRawInput(
                  'Coach Mike: Practice moved to 5:45pm-7:00pm at West Park Field 2. Please bring cleats and let us know who can cover pickup!'
                );
              }}
            >
              <Text style={styles.linkText}>Try a sample text</Text>
            </Pressable>
          </View>

          <Text style={styles.fieldLabel}>Where is this from?</Text>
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

          {Platform.OS === 'web' && (sourceType === 'flyer' || sourceType === 'paper_snapshot') && (
            <View style={{ marginTop: 10, gap: 8 }}>
              <Text style={styles.fieldLabel}>
                Snap or upload a monthly calendar, school sheet, or flyer
              </Text>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const ready = await preparePhotoForUpload(file);
                    setPreparedPhoto(ready);
                  }
                }}
                style={{ fontSize: 13 }}
              />
              {preparedPhoto && (
                <View style={styles.photoPreviewRow}>
                  <Image source={{ uri: preparedPhoto.previewUrl }} style={styles.photoThumb} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.inkPrimary }} numberOfLines={1}>
                      {preparedPhoto.fileName}
                    </Text>
                    <Text style={{ fontSize: 11, color: COLORS.inkSecondary, marginTop: 2 }}>
                      Ready to scan — every date on this page will land in Waiting for you to review.
                    </Text>
                  </View>
                  <Pressable onPress={() => setPreparedPhoto(null)} style={styles.secondaryBtn}>
                    <Text style={styles.secondaryBtnText}>Remove</Text>
                  </Pressable>
                </View>
              )}
              <TextInput
                style={styles.input}
                value={hintMonth}
                onChangeText={setHintMonth}
                placeholder="Month & year hint (optional, e.g. January 2027)"
                maxLength={60}
              />
            </View>
          )}

          <Text style={styles.fieldLabel}>
            {preparedPhoto ? 'Extra note (optional)' : 'Paste a text, flyer, or note'}
          </Text>
          <TextInput
            style={[styles.input, { minHeight: preparedPhoto ? 64 : 105, textAlignVertical: 'top' }]}
            value={rawInput}
            onChangeText={setRawInput}
            placeholder={
              preparedPhoto
                ? 'Optional context (e.g. "Oak Ridge Elementary calendar for Maya")'
                : 'Paste a text, flyer, or handwritten note...'
            }
            multiline
            maxLength={2000}
          />

          <Pressable
            style={[styles.triageBtn, submitting && { opacity: 0.7 }]}
            onPress={handleIngest}
            disabled={submitting}
          >
            <Ionicons name={preparedPhoto ? 'camera-outline' : 'mail-unread-outline'} size={16} color="#FFFFFF" />
            <Text style={styles.triageBtnText}>
              {submitting
                ? preparedPhoto
                  ? 'Reading calendar photo...'
                  : 'Reading note...'
                : preparedPhoto
                ? 'Scan Photo to Inbox'
                : 'Send to Inbox'}
            </Text>
          </Pressable>
        </View>
        )}

        {/* Inbox Queue */}
        <View style={[{ gap: 12 }, isWide && { flex: 1.45 }]}>
          <View style={styles.filterHeaderRow}>
            <View style={styles.filterTabRow}>
              {STATUS_TABS.map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    style={[styles.filterTab, active && styles.filterTabActive]}
                    onPress={() => setStatusFilter(tab.id)}
                  >
                    <Text style={[styles.filterTabText, active && styles.filterTabTextActive]}>
                      {tab.label} ({countsByStatus[tab.id]})
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {statusFilter === 'pending' && countsByStatus.pending >= 2 && (
              <Pressable
                style={[styles.bulkApproveBtn, bulkApproving && { opacity: 0.7 }]}
                onPress={handleApproveAll}
                disabled={bulkApproving}
              >
                <Ionicons name="checkmark-done-outline" size={15} color="#FFFFFF" />
                <Text style={styles.btnWhiteText}>
                  {bulkApproving ? 'Adding...' : `Add All (${countsByStatus.pending})`}
                </Text>
              </Pressable>
            )}
          </View>

          {filteredDiffs.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="checkmark-circle-outline" size={28} color={COLORS.sage} />
              <Text style={styles.cardTitle}>
                {statusFilter === 'pending' ? "You're all caught up" : 'Nothing here yet'}
              </Text>
              <Text style={styles.pageSubtitle}>
                {statusFilter === 'pending'
                  ? 'Nothing waiting in your Inbox. Send a text, flyer, or note here anytime.'
                  : 'Updates you review will show up here.'}
              </Text>
            </View>
          ) : (
            filteredDiffs.map((rawDiff) => {
              const diff = getEffectiveDiff(rawDiff);
              const selectedTargetId = mergeTargets[diff.id] ?? diff.targetEventId ?? '';
              const targetEvent = events.find((e) => e.id === selectedTargetId);
              const isEditing = editingId === diff.id;
              const isExpanded = Boolean(expandedIds[diff.id]);
              const whoLabel =
                diff.proposedCategory.charAt(0).toUpperCase() + diff.proposedCategory.slice(1);
              const whoInitial = (diff.proposedTitle.trim()[0] || whoLabel[0] || 'F').toUpperCase();

              return (
                <View key={diff.id} style={[styles.diffCard, diff.status !== 'pending' && { borderColor: COLORS.borderSubtle }]}>
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.sourceBadge}>
                      <Text style={styles.sourceBadgeText}>{SOURCE_DISPLAY[diff.sourceType]}</Text>
                    </View>
                    <Pressable
                      style={styles.moreToggleBtn}
                      onPress={() => toggleExpanded(diff.id)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isExpanded }}
                    >
                      <Text style={styles.moreToggleText}>
                        {isExpanded ? 'Less ▴' : 'More ▾'}
                      </Text>
                    </Pressable>
                  </View>

                  {isEditing ? (
                    <View style={styles.editBox}>
                      <Text style={styles.fieldLabel}>What is it?</Text>
                      <TextInput
                        style={styles.input}
                        value={diff.proposedTitle}
                        onChangeText={(v) => updateEditField(diff.id, 'proposedTitle', v)}
                      />
                      <View style={styles.twoCol}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>Date</Text>
                          <TextInput
                            style={styles.input}
                            value={diff.proposedDate}
                            onChangeText={(v) => updateEditField(diff.id, 'proposedDate', v)}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>Where</Text>
                          <TextInput
                            style={styles.input}
                            value={diff.proposedLocation}
                            onChangeText={(v) => updateEditField(diff.id, 'proposedLocation', v)}
                          />
                        </View>
                      </View>
                      <View style={styles.twoCol}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>Starts</Text>
                          <TextInput
                            style={styles.input}
                            value={diff.proposedStartTime}
                            onChangeText={(v) => updateEditField(diff.id, 'proposedStartTime', v)}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>Ends</Text>
                          <TextInput
                            style={styles.input}
                            value={diff.proposedEndTime}
                            onChangeText={(v) => updateEditField(diff.id, 'proposedEndTime', v)}
                          />
                        </View>
                      </View>
                      <Pressable
                        style={[styles.secondaryBtn, { alignSelf: 'flex-end', marginTop: 10 }]}
                        onPress={() => setEditingId(null)}
                      >
                        <Text style={styles.secondaryBtnText}>Done editing</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <View style={styles.triageSummaryBlock}>
                      <Text style={styles.proposedTitle}>
                        {diff.proposedTitle} — {formatReadableDate(diff.proposedDate)}{' '}
                        {formatTime12h(diff.proposedStartTime)}
                      </Text>
                      <View style={styles.whoRow}>
                        <View style={styles.whoDot}>
                          <Text style={styles.whoDotText}>{whoInitial}</Text>
                        </View>
                        <Text style={styles.whoLabelText}>{whoLabel}</Text>
                      </View>
                    </View>
                  )}

                  {/* Optional diffs, source text, location, chips, and merge target hidden behind More toggle */}
                  {isExpanded && (
                    <View style={styles.moreDetailsBox}>
                      {diff.proposedLocation ? (
                        <Text style={styles.moreDetailLine}>Where: {diff.proposedLocation}</Text>
                      ) : null}
                      <Text style={styles.moreDetailLine}>
                        When: {formatReadableDate(diff.proposedDate)} · {formatTime12h(diff.proposedStartTime)}–{formatTime12h(diff.proposedEndTime)}
                      </Text>
                      <Text style={styles.moreDetailLine}>Source: &ldquo;{diff.rawInput}&rdquo;</Text>

                      {targetEvent && diff.status === 'pending' && (
                        <View style={styles.diffCompareBox}>
                          <Text style={styles.diffCompareHeader}>What changed (updating {targetEvent.title})</Text>
                          {(targetEvent.date !== diff.proposedDate ||
                            targetEvent.startTime !== diff.proposedStartTime ||
                            targetEvent.endTime !== diff.proposedEndTime) && (
                            <Text style={styles.diffCompareLine}>
                              Was {targetEvent.date} {formatTime12h(targetEvent.startTime)}–{formatTime12h(targetEvent.endTime)} →{' '}
                              <Text style={styles.diffAfter}>
                                Now {diff.proposedDate} {formatTime12h(diff.proposedStartTime)}–{formatTime12h(diff.proposedEndTime)}
                              </Text>
                            </Text>
                          )}
                          {targetEvent.location !== diff.proposedLocation && diff.proposedLocation ? (
                            <Text style={styles.diffCompareLine}>
                              Place: {targetEvent.location || '(none)'} → <Text style={styles.diffAfter}>{diff.proposedLocation}</Text>
                            </Text>
                          ) : null}
                          {targetEvent.title !== diff.proposedTitle && (
                            <Text style={styles.diffCompareLine}>
                              Name: {targetEvent.title} → <Text style={styles.diffAfter}>{diff.proposedTitle}</Text>
                            </Text>
                          )}
                        </View>
                      )}

                      {diff.proposedChips.length > 0 && (
                        <View style={[styles.pillRow, { marginTop: 6 }]}>
                          {diff.proposedChips.map((chip) => (
                            <View key={chip.id} style={styles.chipBadge}>
                              <Text style={styles.chipBadgeText}>
                                {chip.type.toUpperCase()}: {chip.label}
                              </Text>
                            </View>
                          ))}
                        </View>
                      )}

                      {diff.status === 'pending' && events.length > 0 && (
                        <View style={{ marginTop: 6 }}>
                          <Text style={styles.fieldLabel}>Update an existing plan? (optional)</Text>
                          <View style={styles.pillRow}>
                            <Pressable
                              style={[styles.pill, !selectedTargetId && styles.pillActive]}
                              onPress={() => setMergeTargets((p) => ({ ...p, [diff.id]: '' }))}
                            >
                              <Text style={[styles.pillText, !selectedTargetId && styles.pillTextActive]}>Brand New</Text>
                            </Pressable>
                            {events.slice(0, 4).map((ev) => (
                              <Pressable
                                key={ev.id}
                                style={[styles.pill, selectedTargetId === ev.id && styles.pillActive]}
                                onPress={() => setMergeTargets((p) => ({ ...p, [diff.id]: ev.id }))}
                              >
                                <Text style={[styles.pillText, selectedTargetId === ev.id && styles.pillTextActive]}>
                                  {ev.title}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      )}
                    </View>
                  )}

                  {diff.status === 'pending' ? (
                    <View style={styles.oneThumbResolveCol}>
                      <Pressable
                        style={styles.fullWidthApproveBtn}
                        onPress={() =>
                          selectedTargetId
                            ? onResolveDiff(diff, 'merged', selectedTargetId)
                            : onResolveDiff(diff, 'approved')
                        }
                        accessibilityRole="button"
                      >
                        <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                        <Text style={styles.fullWidthApproveText}>
                          {selectedTargetId ? 'Approve Update' : 'Approve'}
                        </Text>
                      </Pressable>
                      <View style={styles.quietLinksRow}>
                        <Pressable
                          style={styles.quietLinkBtn}
                          onPress={() => setEditingId(isEditing ? null : diff.id)}
                          accessibilityRole="button"
                        >
                          <Text style={styles.quietLinkText}>{isEditing ? 'Done' : 'Edit'}</Text>
                        </Pressable>
                        <Pressable
                          style={styles.quietLinkBtn}
                          onPress={() => onResolveDiff(diff, 'dismissed')}
                          accessibilityRole="button"
                        >
                          <Text style={styles.quietLinkText}>Dismiss</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <View style={{ marginTop: 8 }}>
                      <View style={[styles.statusTag, { alignSelf: 'flex-start' }]}>
                        <Text style={styles.statusTagText}>
                          {STATUS_TABS.find((t) => t.id === diff.status)?.label || diff.status}
                        </Text>
                      </View>
                    </View>
                  )}
                </View>
              );
            })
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
  fieldLabel: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary, marginTop: 10, marginBottom: 5 },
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
  filterTabRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    maxWidth: '100%',
    backgroundColor: COLORS.subtle,
    padding: 4,
    borderRadius: 10,
  },
  filterTab: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 7 },
  filterTabActive: { backgroundColor: COLORS.surface },
  filterTabText: { fontSize: 11.5, fontWeight: '600', color: COLORS.inkSecondary, textTransform: 'capitalize' },
  filterTabTextActive: { color: COLORS.inkPrimary, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    padding: 10,
    fontSize: 14,
    color: COLORS.inkPrimary,
    backgroundColor: COLORS.surface,
  },
  twoCol: { flexDirection: 'row', gap: 8 },
  editBox: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  diffCompareBox: {
    backgroundColor: COLORS.slateBg,
    borderWidth: 1,
    borderColor: COLORS.slateBorder,
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
    gap: 4,
  },
  diffCompareHeader: { fontSize: 11, fontWeight: '700', color: COLORS.slate, textTransform: 'uppercase' },
  diffCompareLine: { fontSize: 12, color: COLORS.inkSecondary },
  diffAfter: { fontWeight: '700', color: COLORS.inkPrimary },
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
  sourceBadgeText: { fontSize: 11, fontWeight: '700', color: COLORS.triage, textTransform: 'capitalize' },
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
  proposedMeta: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 3 },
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
    justifyContent: 'center',
    gap: 5,
    height: 36,
    backgroundColor: COLORS.sage,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  darkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 36,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  btnWhiteText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 36,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  secondaryBtnText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
  statusTag: { backgroundColor: COLORS.subtle, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  statusTagText: { fontSize: 11, fontWeight: '600', color: COLORS.inkSecondary, textTransform: 'capitalize' },
  photoPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    padding: 8,
  },
  photoThumb: {
    width: 52,
    height: 52,
    borderRadius: 8,
    backgroundColor: COLORS.subtle,
  },
  filterHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bulkApproveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 36,
    backgroundColor: COLORS.sage,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  pendingCountPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.amberBg,
  },
  pendingCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.amberInk,
  },
  moreToggleBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  moreToggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  triageSummaryBlock: {
    gap: 6,
    marginBottom: 12,
  },
  whoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  whoDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whoDotText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  whoLabelText: {
    fontSize: 14,
    color: COLORS.inkSecondary,
    fontWeight: '500',
  },
  moreDetailsBox: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 10,
    padding: 10,
    gap: 5,
    marginBottom: 12,
  },
  moreDetailLine: {
    fontSize: 13,
    color: COLORS.inkSecondary,
    lineHeight: 18,
  },
  oneThumbResolveCol: {
    gap: 4,
    marginTop: 4,
  },
  fullWidthApproveBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: COLORS.sage,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  fullWidthApproveText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  quietLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  quietLinkBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietLinkText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
});
