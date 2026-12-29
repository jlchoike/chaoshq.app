import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import type { HouseholdEvent, TriageSourceType } from '../types';
import { addDays, formatReadableDate, formatShortWeekday, formatTime12h, getWeekStart } from '../utils/schedule';
import { preparePhotoForUpload, type PreparedPhoto } from '../utils/imageUpload';

interface PaperBridgeScreenProps {
  selectedDate: string;
  events: HouseholdEvent[];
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

export const PaperBridgeScreen: React.FC<PaperBridgeScreenProps> = ({
  selectedDate,
  events,
  onIngestPaperNote,
  onIngestPaperPhoto,
}) => {
  const [counterNote, setCounterNote] = useState('');
  const [preparedPhoto, setPreparedPhoto] = useState<PreparedPhoto | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const weekDates = useMemo(() => {
    const start = getWeekStart(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDate]);

  const handlePrint = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (preparedPhoto) {
      setSubmitting(true);
      try {
        await onIngestPaperPhoto({
          imageBase64: preparedPhoto.base64,
          mimeType: preparedPhoto.mimeType,
          fileName: preparedPhoto.fileName,
          sourceType: 'paper_snapshot',
          rawNote: counterNote.trim() || undefined,
        });
        setPreparedPhoto(null);
        setCounterNote('');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!counterNote.trim()) return;
    setSubmitting(true);
    try {
      await onIngestPaperNote(counterNote.trim(), 'paper_snapshot');
      setCounterNote('');
    } finally {
      setSubmitting(false);
    }
  };

  const printedAt = useMemo(() => {
    const now = new Date();
    return now.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow} nativeID="paper-no-print-header">
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={styles.pageTitle}>Fridge Sheet</Text>
          <Text style={styles.pageSubtitle}>
            Print a clean weekly sheet for the fridge or kitchen counter, then jot down handwritten changes to send to your Inbox.
          </Text>
        </View>
        {Platform.OS === 'web' && (
          <Pressable style={styles.primaryBtn} onPress={handlePrint}>
            <Ionicons name="print-outline" size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Print Fridge Sheet</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.paperSheet} nativeID="paper-print-sheet">
        <View style={styles.sheetHeader}>
          <View>
            <Text style={styles.sheetTitle}>ChaosHQ — This Week on the Fridge</Text>
            <Text style={styles.sheetSub}>Week of {formatReadableDate(weekDates[0])}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.sheetHint}>Printed {printedAt}</Text>
            <Text style={styles.sheetHint}>Jot new plans below → drop them in your Inbox</Text>
          </View>
        </View>

        <View style={styles.sheetGrid}>
          {weekDates.map((iso) => {
            const { weekday, dayNum, monthShort } = formatShortWeekday(iso);
            const colEvents = events
              .filter((e) => e.date === iso && e.visibility !== 'private_busy')
              .sort((a, b) => a.startTime.localeCompare(b.startTime));

            return (
              <View key={iso} style={styles.dayBox}>
                <View>
                  <View style={styles.dayBoxHeader}>
                    <Text style={styles.dayBoxWeekday}>{weekday}</Text>
                    <Text style={styles.dayBoxDate}>
                      {monthShort} {dayNum}
                    </Text>
                  </View>
                  {colEvents.length === 0 ? (
                    <Text style={styles.openDay}>Open day</Text>
                  ) : (
                    colEvents.map((ev) => (
                      <View key={ev.id} style={styles.sheetEvent}>
                        <Text style={styles.sheetEventTime}>{formatTime12h(ev.startTime)}</Text>
                        <Text style={styles.sheetEventTitle}>{ev.title}</Text>
                        {ev.logisticsChips.length > 0 && (
                          <Text style={styles.sheetEventChips}>
                            {ev.logisticsChips
                              .map((c) => `[${c.claimed ? 'x' : ' '}] ${c.type}: ${c.label}`)
                              .join(' · ')}
                          </Text>
                        )}
                      </View>
                    ))
                  )}
                </View>

                <View style={styles.ruledBlock}>
                  <Text style={styles.ruledLabel}>JOT DOWN</Text>
                  <View style={styles.ruledLine} />
                  <View style={styles.ruledLine} />
                  <View style={styles.ruledLine} />
                </View>
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.card} nativeID="paper-no-print-intake">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <Ionicons name="camera-outline" size={17} color={COLORS.triage} />
          <Text style={styles.cardTitle}>Add Handwritten Notes or Snap a Photo</Text>
        </View>
        <Text style={styles.pageSubtitle}>
          Snap a photo of your marked-up fridge sheet or wall calendar, or type scribbles below — everything lands in your Inbox to confirm.
        </Text>
        {Platform.OS === 'web' && (
          <View style={{ marginTop: 10, gap: 6 }}>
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
              <Text style={{ fontSize: 12, color: COLORS.inkSecondary }}>
                Photo ready: {preparedPhoto.fileName}
              </Text>
            )}
          </View>
        )}
        <TextInput
          style={[styles.input, { minHeight: 84, textAlignVertical: 'top', marginTop: 10 }]}
          value={counterNote}
          onChangeText={setCounterNote}
          placeholder='e.g., "Piano recital moved to 6:30pm at Community Center — bring music binder"'
          multiline
          maxLength={2000}
        />
        <Pressable
          style={[styles.triageBtn, submitting && { opacity: 0.7 }]}
          onPress={handleSubmit}
          disabled={submitting}
        >
          <Ionicons name={preparedPhoto ? 'camera-outline' : 'send-outline'} size={15} color="#FFFFFF" />
          <Text style={styles.triageBtnText}>
            {submitting
              ? preparedPhoto
                ? 'Reading photo...'
                : 'Sending to Inbox...'
              : preparedPhoto
              ? 'Scan Photo to Inbox'
              : 'Send Note to Inbox'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 16 },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pageTitle: { fontSize: 24, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.5 },
  pageSubtitle: { fontSize: 13, color: COLORS.inkSecondary, marginTop: 2 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  paperSheet: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 14,
    padding: 18,
  },
  sheetHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    borderBottomWidth: 2,
    borderBottomColor: COLORS.inkPrimary,
    paddingBottom: 8,
    marginBottom: 14,
    gap: 6,
  },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: COLORS.inkPrimary },
  sheetSub: { fontSize: 12, color: COLORS.inkSecondary, marginTop: 2 },
  sheetHint: { fontSize: 11, color: COLORS.inkMuted },
  sheetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dayBox: {
    flexGrow: 1,
    flexBasis: 138,
    minHeight: 205,
    borderWidth: 1,
    borderColor: '#292524',
    borderRadius: 6,
    padding: 8,
    justifyContent: 'space-between',
  },
  dayBoxHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#D6D3D1',
    paddingBottom: 4,
    marginBottom: 6,
  },
  dayBoxWeekday: { fontSize: 12, fontWeight: '700', color: COLORS.inkPrimary },
  dayBoxDate: { fontSize: 11, color: COLORS.inkSecondary },
  openDay: { fontSize: 11, color: COLORS.inkMuted },
  sheetEvent: { marginBottom: 7 },
  sheetEventTime: { fontSize: 10, color: COLORS.inkSecondary },
  sheetEventTitle: { fontSize: 12, fontWeight: '700', color: COLORS.inkPrimary },
  sheetEventChips: { fontSize: 10, color: '#44403C', marginTop: 2 },
  ruledBlock: { marginTop: 10, paddingTop: 6, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#A8A29E' },
  ruledLabel: { fontSize: 9, color: COLORS.inkMuted, letterSpacing: 0.6 },
  ruledLine: { height: 18, borderBottomWidth: 1, borderStyle: 'dotted', borderBottomColor: '#D6D3D1' },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 16,
    padding: 16,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.inkPrimary },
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
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: COLORS.triage,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 9,
    marginTop: 12,
  },
  triageBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
