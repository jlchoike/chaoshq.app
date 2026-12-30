import React, { useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, RADII } from '../theme';
import type { HouseholdEvent, HouseholdTask, TriageSourceType } from '../types';
import {
  addDays,
  formatDateISO,
  formatShortWeekday,
  formatTime12h,
  getWeekStart,
} from '../utils/schedule';
import { preparePhotoForUpload, type PreparedPhoto } from '../utils/imageUpload';
import { shareOrCopyText } from '../utils/pwa';

interface PaperBridgeScreenProps {
  selectedDate: string;
  events: HouseholdEvent[];
  tasks: HouseholdTask[];
  pendingInboxCount: number;
  familyLabel?: string;
  onJumpToInbox: () => void;
  onToast?: (msg: string) => void;
  onIngestPaperNote: (rawInput: string, sourceType: TriageSourceType) => Promise<void>;
  onIngestPaperPhoto: (params: {
    imageBase64: string;
    mimeType: string;
    fileName: string;
    sourceType: TriageSourceType;
    hintMonth?: string;
    rawNote?: string;
  }) => Promise<void>;
}

interface PaperPreset {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  sourceType: TriageSourceType;
  hint: string;
}

const PAPER_PRESETS: PaperPreset[] = [
  {
    id: 'wall_calendar',
    label: 'Wall Calendar',
    icon: 'calendar-outline',
    sourceType: 'paper_snapshot',
    hint: 'Wall calendar photo',
  },
  {
    id: 'school_activity',
    label: 'School Activity Sheet',
    icon: 'document-text-outline',
    sourceType: 'flyer',
    hint: 'School activity schedule',
  },
  {
    id: 'lunch_order',
    label: 'Lunch Order',
    icon: 'restaurant-outline',
    sourceType: 'flyer',
    hint: 'School lunch order calendar',
  },
  {
    id: 'fridge_sheet',
    label: 'Marked-up Fridge Sheet',
    icon: 'create-outline',
    sourceType: 'paper_snapshot',
    hint: 'Marked-up weekly fridge sheet',
  },
];

export const PaperBridgeScreen: React.FC<PaperBridgeScreenProps> = ({
  selectedDate,
  events,
  tasks,
  pendingInboxCount,
  familyLabel = 'Family Week',
  onJumpToInbox,
  onToast,
  onIngestPaperNote,
  onIngestPaperPhoto,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 820;

  const [selectedPreset, setSelectedPreset] = useState<PaperPreset>(PAPER_PRESETS[0]);
  const activePresetRef = useRef<PaperPreset>(PAPER_PRESETS[0]);
  const [counterNote, setCounterNote] = useState('');
  const [showNoteComposer, setShowNoteComposer] = useState(false);
  const [preparedPhoto, setPreparedPhoto] = useState<PreparedPhoto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const todayISO = formatDateISO(new Date());

  const weekDates = useMemo(() => {
    const start = getWeekStart(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDate]);

  const weekSet = useMemo(() => new Set(weekDates), [weekDates]);

  const weekRangeLabel = useMemo(() => {
    const first = formatShortWeekday(weekDates[0]);
    const last = formatShortWeekday(weekDates[6]);
    return `${first.monthShort} ${first.dayNum} – ${last.monthShort} ${last.dayNum}`;
  }, [weekDates]);

  const hiddenPrivateCount = useMemo(
    () => events.filter((e) => weekSet.has(e.date) && e.visibility === 'private_busy').length,
    [events, weekSet]
  );

  const visibleDays = useMemo(() => {
    const mapped = weekDates.map((iso) => {
      const info = formatShortWeekday(iso);
      const dayEvents = events
        .filter((e) => e.date === iso && e.visibility !== 'private_busy')
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      return { iso, info, dayEvents };
    });
    const withEvents = mapped.filter((d) => d.dayEvents.length > 0);
    // Show days that have plans, or first 3 days if the week is completely empty
    return withEvents.length > 0 ? withEvents : mapped.slice(0, 3);
  }, [weekDates, events]);

  const weekTasks = useMemo(
    () =>
      tasks
        .filter((t) => !t.completed && (weekSet.has(t.dueDate) || !t.dueDate))
        .slice(0, 6),
    [tasks, weekSet]
  );

  const printedAt = useMemo(() => {
    const now = new Date();
    return now.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }, []);

  const handlePrint = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleShareWeekSummary = async () => {
    const lines = visibleDays.map((d) => {
      const header = `${d.info.weekday}, ${d.info.monthShort} ${d.info.dayNum}`;
      const evLines =
        d.dayEvents.length === 0
          ? ['  • Open day']
          : d.dayEvents.map((ev) => `  • ${formatTime12h(ev.startTime)} ${ev.title}`);
      return [header, ...evLines].join('\n');
    });
    const text = `ChaosHQ Weekly Fridge Sheet (${weekRangeLabel}):\n\n${lines.join('\n\n')}`;
    await shareOrCopyText({ title: `ChaosHQ — ${weekRangeLabel}`, text });
    onToast?.('Weekly Fridge Sheet summary copied to share!');
  };

  const triggerFilePicker = (preset?: PaperPreset) => {
    if (preset) {
      setSelectedPreset(preset);
      activePresetRef.current = preset;
    }
    if (Platform.OS === 'web' && fileInputRef.current) {
      fileInputRef.current.click();
    } else {
      setShowNoteComposer(true);
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (preparedPhoto) {
      setSubmitting(true);
      try {
        const notePrefix = counterNote.trim()
          ? `${selectedPreset.hint}: ${counterNote.trim()}`
          : selectedPreset.hint;
        await onIngestPaperPhoto({
          imageBase64: preparedPhoto.base64,
          mimeType: preparedPhoto.mimeType,
          fileName: preparedPhoto.fileName,
          sourceType: selectedPreset.sourceType,
          rawNote: notePrefix,
        });
        setPreparedPhoto(null);
        setCounterNote('');
        setShowNoteComposer(false);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!counterNote.trim()) return;
    setSubmitting(true);
    try {
      await onIngestPaperNote(counterNote.trim(), selectedPreset.sourceType);
      setCounterNote('');
      setShowNoteComposer(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Hidden native file input for 1-tap camera / photo upload (auto-scans immediately) */}
      {Platform.OS === 'web' && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file || submitting) return;
            const preset = activePresetRef.current;
            setSubmitting(true);
            try {
              onToast?.(`Scanning ${preset.label.toLowerCase()}…`);
              const ready = await preparePhotoForUpload(file);
              await onIngestPaperPhoto({
                imageBase64: ready.base64,
                mimeType: ready.mimeType,
                fileName: ready.fileName,
                sourceType: preset.sourceType,
                rawNote: preset.hint,
              });
            } finally {
              setSubmitting(false);
            }
          }}
        />
      )}

      {/* Page Header */}
      <View style={styles.pageHeader} nativeID="paper-no-print-header">
        <View style={styles.titleRow}>
          <Text style={styles.pageTitle}>Paper &amp; Fridge</Text>
          <View style={styles.bridgePill}>
            <Text style={styles.bridgePillText}>Paper ↔ Digital</Text>
          </View>
        </View>
        <Text style={styles.pageSubtitle}>
          Keep your wall calendar and fridge sheets in sync with your phone — print a clean weekly
          Fridge Sheet, or snap a photo of a wall calendar, school schedule, or lunch order.
        </Text>
      </View>

      {/* Top 2-Card Action Row (Desktop 2-col, Mobile stacked) */}
      <View
        style={[styles.topCardsRow, isWide && styles.topCardsRowWide]}
        nativeID="paper-no-print-intake"
      >
        {/* Left Card: Snap Paper Into ChaosHQ */}
        <View style={[styles.snapCard, isWide && { flex: 1.75 }]}>
          <View style={styles.cardHeaderRow}>
            <Ionicons name="scan-outline" size={18} color={COLORS.triage} />
            <Text style={styles.cardTitle}>Snap Paper Into ChaosHQ</Text>
          </View>
          {isWide && (
            <Text style={styles.cardSubtitle}>
              Turn kitchen paper into structured plans in seconds — review before anything hits the
              family week.
            </Text>
          )}

          {isWide ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Pressable style={styles.snapBtn} onPress={() => triggerFilePicker()}>
                  <Ionicons name="camera-outline" size={16} color={COLORS.primary} />
                  <Text style={styles.snapBtnText}>Snap Paper</Text>
                </Pressable>
                <Pressable
                  style={styles.textNoteToggleBtn}
                  onPress={() => setShowNoteComposer((v) => !v)}
                >
                  <Ionicons name="pencil-outline" size={14} color={COLORS.inkSecondary} />
                  <Text style={styles.textNoteToggleText}>
                    {showNoteComposer ? 'Hide note box' : 'Type handwritten note'}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.presetPillsRow}>
                {PAPER_PRESETS.map((preset) => {
                  const active = selectedPreset.id === preset.id;
                  return (
                    <Pressable
                      key={preset.id}
                      style={[styles.presetPill, active && styles.presetPillActive]}
                      onPress={() => triggerFilePicker(preset)}
                    >
                      <Ionicons
                        name={preset.icon}
                        size={13}
                        color={active ? COLORS.primary : COLORS.inkSecondary}
                      />
                      <Text style={[styles.presetPillText, active && styles.presetPillTextActive]}>
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : (
            <>
              <View style={styles.presetPillsRow}>
                {PAPER_PRESETS.map((preset) => {
                  const active = selectedPreset.id === preset.id;
                  return (
                    <Pressable
                      key={preset.id}
                      style={[styles.presetPill, active && styles.presetPillActive]}
                      onPress={() => triggerFilePicker(preset)}
                    >
                      <Text style={[styles.presetPillText, active && styles.presetPillTextActive]}>
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable
                style={[styles.snapBtn, { width: '100%', justifyContent: 'center' }]}
                onPress={() => triggerFilePicker()}
              >
                <Ionicons name="camera-outline" size={16} color={COLORS.primary} />
                <Text style={styles.snapBtnText}>Snap Wall Calendar, Schedule, or Lunch Order</Text>
              </Pressable>
              <Pressable
                style={{ alignSelf: 'flex-start', paddingVertical: 2 }}
                onPress={() => setShowNoteComposer((v) => !v)}
              >
                <Text style={styles.textNoteToggleText}>
                  {showNoteComposer ? 'Hide handwritten note box' : 'Or type a handwritten note →'}
                </Text>
              </Pressable>
            </>
          )}

          {(showNoteComposer || preparedPhoto) && (
            <View style={styles.composerBox}>
              {preparedPhoto && (
                <View style={styles.photoAttachedRow}>
                  <Ionicons name="image-outline" size={15} color={COLORS.sage} />
                  <Text style={styles.photoAttachedText} numberOfLines={1}>
                    {preparedPhoto.fileName} ({selectedPreset.label})
                  </Text>
                  <Pressable onPress={() => setPreparedPhoto(null)}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.triage }}>
                      Remove
                    </Text>
                  </Pressable>
                </View>
              )}
              <TextInput
                style={styles.noteInput}
                multiline
                value={counterNote}
                onChangeText={setCounterNote}
                placeholder='e.g., "Pizza day Fri · Soccer moved to 6pm Field 6 · Bring cleats"'
                maxLength={500}
              />
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => {
                    setPreparedPhoto(null);
                    setCounterNote('');
                    setShowNoteComposer(false);
                  }}
                >
                  <Text style={styles.secondaryBtnText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.primaryBtn,
                    ((!preparedPhoto && !counterNote.trim()) || submitting) && { opacity: 0.6 },
                  ]}
                  disabled={(!preparedPhoto && !counterNote.trim()) || submitting}
                  onPress={handleSubmit}
                >
                  <Ionicons name="send-outline" size={14} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    {submitting ? 'Sending...' : 'Send to Inbox'}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>

        {/* Right Card: Bridge Paper & Fridge */}
        <View style={[styles.bridgeCard, isWide && { flex: 1 }]}>
          <View style={{ gap: 6 }}>
            <View style={styles.cardHeaderRow}>
              <Ionicons name="swap-horizontal-outline" size={17} color={COLORS.primary} />
              <Text style={styles.cardTitle}>Bridge Paper &amp; Fridge</Text>
            </View>
            <Text style={styles.cardSubtitle}>
              Print a weekly Fridge Sheet, or snap your wall calendar, activity sheet, or lunch
              order into Inbox.
            </Text>
          </View>
          <View style={styles.bridgeCardFooter}>
            <Text style={styles.pendingText}>
              {pendingInboxCount > 0
                ? `${pendingInboxCount} paper ${pendingInboxCount === 1 ? 'item' : 'items'} waiting`
                : 'Inbox is all caught up'}
            </Text>
            <Pressable onPress={onJumpToInbox}>
              <Text style={styles.reviewLink}>Review Inbox →</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Print Weekly Fridge Sheet Toolbar */}
      <View style={styles.printToolbar} nativeID="paper-no-print-toolbar">
        <View style={{ flex: 1, minWidth: 220, gap: 4 }}>
          <View style={styles.printTitleRow}>
            <Text style={styles.sectionTitle}>Print Weekly Fridge Sheet</Text>
            <View style={styles.monoBadge}>
              <Text style={styles.monoBadgeText}>
                {isWide ? '8.5×11" PRINTABLE PAPER · INK-FRIENDLY' : '8.5×11" · INK-FRIENDLY'}
              </Text>
            </View>
          </View>
          <Text style={styles.loopWhisper}>Print it → Write with a pen → Snap it back in</Text>
        </View>

        <View style={[styles.printActionsRow, !isWide && { width: '100%' }]}>
          {isWide && hiddenPrivateCount > 0 && (
            <View style={styles.privateHiddenPill}>
              <Ionicons name="eye-off-outline" size={13} color={COLORS.onSageContainer} />
              <Text style={styles.privateHiddenText}>
                Private notes hidden ({hiddenPrivateCount})
              </Text>
            </View>
          )}
          <Pressable
            style={[styles.secondaryBtn, !isWide && { flex: 1, justifyContent: 'center' }]}
            onPress={handleShareWeekSummary}
          >
            <Ionicons name="share-outline" size={15} color={COLORS.inkPrimary} />
            <Text style={styles.secondaryBtnText}>Share Link</Text>
          </Pressable>
          {Platform.OS === 'web' && (
            <Pressable
              style={[styles.primaryBtn, !isWide && { flex: 1, justifyContent: 'center' }]}
              onPress={handlePrint}
            >
              <Ionicons name="print-outline" size={15} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Print / PDF</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Physical Printout Preview Frame */}
      <View style={styles.printFrame}>
        <View style={styles.printFrameHeader} nativeID="paper-no-print-frame-header">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="pin-outline" size={14} color={COLORS.triage} />
            <Text style={styles.printFrameCaption}>
              {isWide
                ? 'Pin to fridge · 1-page physical printout preview'
                : 'Pin to fridge · 1-page printout'}
            </Text>
          </View>
          <Text style={styles.pageNumText}>{isWide ? 'Page 1 of 1' : '1/1'}</Text>
        </View>

        <View style={styles.paperSheet} nativeID="paper-print-sheet">
          {/* Sheet Header */}
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetKicker}>WEEKLY FRIDGE SHEET</Text>
              <Text style={styles.sheetTitle}>
                {familyLabel} · {weekRangeLabel}
              </Text>
            </View>
            {!isWide && hiddenPrivateCount > 0 ? (
              <View style={styles.privateHiddenPill}>
                <Text style={styles.privateHiddenText}>{hiddenPrivateCount} private hidden</Text>
              </View>
            ) : (
              <Text style={styles.sheetMeta}>Printed {printedAt}</Text>
            )}
          </View>

          {/* Day-by-Day Rows */}
          <View style={styles.daysList}>
            {visibleDays.map(({ iso, info, dayEvents }, idx) => {
              const isToday = iso === todayISO;
              return (
                <View
                  key={iso}
                  style={[
                    styles.dayRow,
                    isWide && styles.dayRowWide,
                    idx > 0 && styles.dayRowDivider,
                  ]}
                >
                  <View style={[styles.dayLabelCol, isWide && { width: 150 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={styles.dayLabelText}>
                        {info.weekday}, {info.monthShort} {info.dayNum}
                      </Text>
                      {isToday && (
                        <View style={styles.todayPill}>
                          <Text style={styles.todayPillText}>Today</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  <View style={styles.dayEventsCol}>
                    {dayEvents.length === 0 ? (
                      <Text style={styles.openDayText}>Open day — jot plans below</Text>
                    ) : (
                      dayEvents.map((ev) => {
                        const openChips = ev.logisticsChips.filter((c) => !c.claimed);
                        const claimedChips = ev.logisticsChips.filter((c) => c.claimed);
                        const primaryChip = openChips[0] || claimedChips[0];
                        return (
                          <View
                            key={ev.id}
                            style={[styles.eventLine, isWide && styles.eventLineWide]}
                          >
                            <View style={styles.eventLeft}>
                              <Text style={styles.eventTime}>{formatTime12h(ev.startTime)}</Text>
                              <Text style={styles.eventTitleText} numberOfLines={2}>
                                {ev.title}
                                {ev.location ? (
                                  <Text style={styles.eventLocText}> · {ev.location}</Text>
                                ) : null}
                              </Text>
                            </View>
                            {primaryChip ? (
                              <View
                                style={[
                                  styles.rolePill,
                                  primaryChip.claimed ? styles.rolePillClaimed : styles.rolePillOpen,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.rolePillText,
                                    primaryChip.claimed
                                      ? styles.rolePillTextClaimed
                                      : styles.rolePillTextOpen,
                                  ]}
                                  numberOfLines={1}
                                >
                                  {primaryChip.claimed
                                    ? `${primaryChip.type === 'driver' ? 'Driver: ' : ''}${primaryChip.assignee}`
                                    : `${primaryChip.label}: Needs someone`}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        );
                      })
                    )}
                  </View>
                </View>
              );
            })}
          </View>

          {/* Don't Forget This Week + Handwritten Jot Down Lines */}
          <View style={styles.dontForgetBox}>
            <Text style={styles.dontForgetTitle}>
              {isWide ? "Don't Forget This Week" : "Don't Forget"}
            </Text>
            {weekTasks.length > 0 ? (
              <View style={[styles.tasksGrid, isWide && styles.tasksGridWide]}>
                {weekTasks.map((t) => (
                  <View key={t.id} style={[styles.taskItem, isWide && { width: '48%' }]}>
                    <View style={styles.printCheckbox} />
                    <Text style={styles.taskText}>
                      {t.title}
                      {t.assignee ? (
                        <Text style={styles.taskAssignee}> · {t.assignee}</Text>
                      ) : null}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.openDayText}>No open reminders — enjoy a calm week.</Text>
            )}

            <View style={styles.jotBlock}>
              <Text style={styles.jotLabel}>JOT DOWN NEW PLANS WITH A PEN</Text>
              <View style={styles.jotLine} />
              <View style={styles.jotLine} />
            </View>
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 18, width: '100%', maxWidth: '100%' },
  pageHeader: { gap: 6 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  pageTitle: {
    fontFamily: FONTS.display,
    fontSize: 28,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    letterSpacing: -0.3,
  },
  bridgePill: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  bridgePillText: {
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  pageSubtitle: {
    fontFamily: FONTS.body,
    fontSize: 13.5,
    color: COLORS.inkSecondary,
    lineHeight: 20,
    maxWidth: 740,
  },
  topCardsRow: {
    gap: 14,
  },
  topCardsRowWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  snapCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.card,
    padding: 16,
    gap: 11,
  },
  bridgeCard: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.card,
    padding: 16,
    justifyContent: 'space-between',
    gap: 14,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  cardTitle: {
    fontFamily: FONTS.body,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  cardSubtitle: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.inkSecondary,
    lineHeight: 18.5,
  },
  snapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.control,
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignSelf: 'flex-start',
  },
  snapBtnText: {
    fontFamily: FONTS.body,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  textNoteToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  textNoteToggleText: {
    fontFamily: FONTS.body,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  presetPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  presetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  presetPillActive: {
    backgroundColor: COLORS.surfaceLow,
    borderColor: COLORS.primary,
  },
  presetPillText: {
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkPrimary,
  },
  presetPillTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  composerBox: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.control,
    padding: 10,
    gap: 8,
  },
  photoAttachedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    borderRadius: RADII.sm,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  photoAttachedText: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.sage,
  },
  noteInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.control,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 62,
    textAlignVertical: 'top',
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.inkPrimary,
  },
  bridgeCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
    gap: 8,
  },
  pendingText: {
    fontFamily: FONTS.body,
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  reviewLink: {
    fontFamily: FONTS.body,
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  printToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 4,
  },
  printTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: FONTS.display,
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  monoBadge: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.full,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  monoBadgeText: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    color: COLORS.inkSecondary,
    letterSpacing: 0.2,
  },
  loopWhisper: {
    fontFamily: FONTS.body,
    fontSize: 12.5,
    color: COLORS.inkSecondary,
  },
  printActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  privateHiddenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.sageContainer,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  privateHiddenText: {
    fontFamily: FONTS.body,
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.onSageContainer,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    borderRadius: RADII.control,
  },
  primaryBtnText: {
    fontFamily: FONTS.body,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 13,
    borderRadius: RADII.control,
  },
  secondaryBtnText: {
    fontFamily: FONTS.body,
    color: COLORS.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  printFrame: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.lg,
    padding: 14,
    gap: 10,
  },
  printFrameHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  printFrameCaption: {
    fontFamily: FONTS.body,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  pageNumText: {
    fontFamily: FONTS.mono,
    fontSize: 11.5,
    color: COLORS.inkMuted,
  },
  paperSheet: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.card,
    padding: 18,
    gap: 16,
    shadowColor: '#0B1C30',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  sheetHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
  },
  sheetKicker: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    letterSpacing: 0.6,
  },
  sheetTitle: {
    fontFamily: FONTS.display,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    marginTop: 2,
  },
  sheetMeta: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkMuted,
  },
  daysList: {
    gap: 0,
  },
  dayRow: {
    paddingVertical: 12,
    gap: 8,
  },
  dayRowWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  dayRowDivider: {
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
  },
  dayLabelCol: {
    gap: 4,
  },
  dayLabelText: {
    fontFamily: FONTS.body,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  todayPill: {
    backgroundColor: COLORS.subtle,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  todayPillText: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  dayEventsCol: {
    flex: 1,
    gap: 8,
  },
  openDayText: {
    fontFamily: FONTS.body,
    fontSize: 12.5,
    color: COLORS.inkMuted,
    fontStyle: 'italic',
  },
  eventLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  eventLineWide: {
    flexWrap: 'nowrap',
  },
  eventLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    flex: 1,
    minWidth: 170,
  },
  eventTime: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.inkMuted,
    width: 66,
  },
  eventTitleText: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.inkPrimary,
    lineHeight: 18,
  },
  eventLocText: {
    fontWeight: '400',
    color: COLORS.inkSecondary,
  },
  rolePill: {
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: 230,
  },
  rolePillClaimed: {
    backgroundColor: COLORS.sageContainer,
  },
  rolePillOpen: {
    backgroundColor: COLORS.amberBg,
  },
  rolePillText: {
    fontFamily: FONTS.body,
    fontSize: 11.5,
    fontWeight: '700',
  },
  rolePillTextClaimed: {
    color: COLORS.onSageContainer,
  },
  rolePillTextOpen: {
    color: COLORS.amberInk,
  },
  dontForgetBox: {
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: RADII.control,
    padding: 14,
    gap: 10,
  },
  dontForgetTitle: {
    fontFamily: FONTS.body,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  tasksGrid: {
    gap: 8,
  },
  tasksGridWide: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  taskItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  printCheckbox: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: COLORS.inkMuted,
    backgroundColor: COLORS.surface,
  },
  taskText: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 12.5,
    color: COLORS.inkPrimary,
    lineHeight: 17,
  },
  taskAssignee: {
    color: COLORS.inkSecondary,
  },
  jotBlock: {
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
    gap: 12,
  },
  jotLabel: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.inkMuted,
    letterSpacing: 0.5,
  },
  jotLine: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderStrong,
    borderStyle: 'dashed',
    height: 8,
  },
});
