import React, { useEffect, useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import type { EventCategory, LogisticsChip } from '../types';
import { formatReadableDate, formatTime12h } from '../utils/schedule';

const CATEGORY_COLOR: Record<string, string> = {
  sports: COLORS.sage,
  school: COLORS.slate,
  medical: COLORS.triage,
  family: COLORS.amber,
  work: COLORS.inkMuted,
};

interface SharedEvent {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  category: EventCategory;
  logisticsChips: LogisticsChip[];
}

interface SharedSchedulePayload {
  label: string;
  permission: 'view_only' | 'claim_logistics' | 'propose_changes';
  expiresAt: string;
  events: SharedEvent[];
}

interface SharedViewScreenProps {
  token: string;
}

/**
 * Zero-login public caregiver & family coordination view for /share/[token].
 * Strictly backed by SharedEventProjection (private_busy work blocks, Google
 * Calendar IDs, and internal Don't Forget tasks are never sent by the server).
 */
export const SharedViewScreen: React.FC<SharedViewScreenProps> = ({ token }) => {
  const [data, setData] = useState<SharedSchedulePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [guestName, setGuestName] = useState('');
  const [proposalNote, setProposalNote] = useState('');
  const [busyChipId, setBusyChipId] = useState<string | null>(null);
  const [submittingProposal, setSubmittingProposal] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const loadShare = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/v1/share/${encodeURIComponent(token)}`);
      const body = await res.json();
      if (!res.ok) {
        setError(body.error || 'This share link is no longer active.');
        return;
      }
      setData(body as SharedSchedulePayload);
    } catch {
      setError('Could not load this shared schedule. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadShare();
  }, [token]);

  const canClaim = data?.permission === 'claim_logistics' || data?.permission === 'propose_changes';
  const canPropose = data?.permission === 'propose_changes';

  const handleToggleChip = async (chip: LogisticsChip) => {
    if (!canClaim || busyChipId) return;
    const trimmedName = guestName.trim();
    const unclaim = chip.claimed;
    if (!unclaim && !trimmedName) {
      setBanner('Enter your name above (e.g. Grandma or Uncle Ben) before claiming a spot.');
      return;
    }
    setBusyChipId(chip.id);
    setBanner(null);
    try {
      const res = await fetch(`/v1/share/${encodeURIComponent(token)}/chips/${encodeURIComponent(chip.id)}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guestName: trimmedName || chip.assignee, unclaim }),
      });
      const body = await res.json();
      if (!res.ok) {
        setBanner(body.error || 'Could not update that helper spot.');
        return;
      }
      const updatedEvent = body.event as SharedEvent;
      setData((prev) =>
        prev
          ? {
              ...prev,
              events: prev.events.map((ev) => (ev.id === updatedEvent.id ? updatedEvent : ev)),
            }
          : prev
      );
      setBanner(unclaim ? 'Marked spot as open again.' : `Thanks, ${trimmedName}! You're on "${chip.label}".`);
    } catch {
      setBanner('Network error — please try again.');
    } finally {
      setBusyChipId(null);
    }
  };

  const handleSubmitProposal = async () => {
    if (!canPropose || submittingProposal || !proposalNote.trim()) return;
    setSubmittingProposal(true);
    setBanner(null);
    try {
      const res = await fetch(`/v1/share/${encodeURIComponent(token)}/proposals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestName: guestName.trim() || 'Shared guest',
          note: proposalNote.trim(),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setBanner(body.error || 'Could not send your suggestion.');
        return;
      }
      setProposalNote('');
      setBanner("Sent to the family's Inbox to confirm. Thank you!");
    } catch {
      setBanner('Network error — please try again.');
    } finally {
      setSubmittingProposal(false);
    }
  };

  return (
    <SafeAreaView style={styles.shell}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.headerCard}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>C</Text>
            </View>
            <View>
              <Text style={styles.brandTitle}>ChaosHQ · Shared Schedule</Text>
              <Text style={styles.brandSub}>{data?.label || 'Family & Caregiver View'}</Text>
            </View>
          </View>
          <View style={styles.permPill}>
            <Ionicons name="shield-checkmark-outline" size={14} color={COLORS.sage} />
            <Text style={styles.permText}>
              {canPropose
                ? 'Can pitch in & suggest updates'
                : canClaim
                ? 'Can pitch in on helper spots'
                : 'View-only link'}
            </Text>
          </View>
        </View>

        {banner && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{banner}</Text>
          </View>
        )}

        {loading ? (
          <View style={styles.card}>
            <Text style={styles.muted}>Loading family schedule...</Text>
          </View>
        ) : error ? (
          <View style={styles.card}>
            <Text style={styles.title}>Link unavailable</Text>
            <Text style={styles.muted}>{error}</Text>
          </View>
        ) : data ? (
          <>
            {(canClaim || canPropose) && (
              <View style={styles.card}>
                <Text style={styles.fieldLabel}>Your name (so the family knows who's helping)</Text>
                <TextInput
                  style={styles.input}
                  value={guestName}
                  onChangeText={setGuestName}
                  placeholder="e.g., Grandma, Coach Sam, Sarah (carpool)"
                  maxLength={50}
                />
              </View>
            )}

            {data.events.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.title}>No shared plans yet</Text>
                <Text style={styles.muted}>Check back soon for upcoming family activities.</Text>
              </View>
            ) : (
              data.events.map((ev) => {
                const accentColor = CATEGORY_COLOR[ev.category] || COLORS.amber;
                return (
                  <View key={ev.id} style={[styles.eventCard, { borderLeftColor: accentColor }]}>
                    <View style={styles.eventTop}>
                      <Text style={styles.dateLabel}>{formatReadableDate(ev.date)}</Text>
                      <Text style={styles.timeLabel}>
                        {formatTime12h(ev.startTime)} – {formatTime12h(ev.endTime)}
                      </Text>
                    </View>
                    <Text style={styles.eventTitle}>{ev.title}</Text>
                    {ev.location ? (
                      <Text style={styles.locationText}>📍 {ev.location}</Text>
                    ) : null}

                    {ev.logisticsChips && ev.logisticsChips.length > 0 && (
                      <View style={{ marginTop: 10 }}>
                        <Text style={styles.whoLabel}>WHO'S ON IT?</Text>
                        <View style={styles.chipRow}>
                          {ev.logisticsChips.map((chip) => {
                            const claimed = chip.claimed;
                            return (
                              <Pressable
                                key={chip.id}
                                style={[
                                  styles.chip,
                                  claimed ? styles.chipClaimed : styles.chipOpen,
                                  !canClaim && { opacity: 0.85 },
                                ]}
                                onPress={() => handleToggleChip(chip)}
                                disabled={!canClaim || busyChipId === chip.id}
                              >
                                <Ionicons
                                  name={claimed ? 'checkmark-circle' : 'hand-left-outline'}
                                  size={14}
                                  color={claimed ? COLORS.sage : '#92400E'}
                                />
                                <Text style={[styles.chipText, claimed ? { color: COLORS.sage } : { color: '#92400E' }]}>
                                  {chip.label} · {claimed ? `${chip.assignee}'s on it` : 'Pitch in'}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    )}
                  </View>
                );
              })
            )}

            {canPropose && (
              <View style={styles.card}>
                <Text style={styles.title}>Quick Update or Suggest a Change</Text>
                <Text style={styles.muted}>
                  Tap a quick status below or type a note — it lands in the family's Inbox to confirm.
                </Text>
                <View style={styles.chipRow}>
                  {[
                    'Need a swap for my next run!',
                    'Not riding today — skip our house',
                    'Running 5 minutes late',
                    'In the pickup line now',
                  ].map((quickText) => (
                    <Pressable
                      key={quickText}
                      style={[styles.chip, styles.chipOpen]}
                      onPress={() => setProposalNote(quickText)}
                    >
                      <Text style={[styles.chipText, { color: '#92400E' }]}>{quickText}</Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  style={[styles.input, { minHeight: 74, textAlignVertical: 'top', marginTop: 8 }]}
                  value={proposalNote}
                  onChangeText={setProposalNote}
                  placeholder='e.g., "Need a swap Thursday PM" or "Maya is out sick today"'
                  multiline
                  maxLength={500}
                />
                <Pressable
                  style={[styles.primaryBtn, submittingProposal && { opacity: 0.7 }]}
                  onPress={handleSubmitProposal}
                  disabled={submittingProposal}
                >
                  <Ionicons name="send-outline" size={15} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    {submittingProposal ? 'Sending...' : 'Send to Family Inbox'}
                  </Text>
                </Pressable>
              </View>
            )}
          </>
        ) : null}

        <Text style={styles.footerText}>Shared safely with ChaosHQ · chaoshq.app</Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: COLORS.canvas },
  container: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: 16, gap: 12, paddingBottom: 40 },
  headerCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: COLORS.inkPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: { color: COLORS.canvas, fontWeight: '700', fontSize: 16 },
  brandTitle: { fontSize: 16, fontWeight: '700', color: COLORS.inkPrimary },
  brandSub: { fontSize: 13, color: COLORS.inkSecondary },
  permPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  permText: { fontSize: 12, fontWeight: '600', color: COLORS.sage },
  banner: {
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    borderRadius: 10,
    padding: 11,
  },
  bannerText: { fontSize: 13, color: '#92400E', fontWeight: '500' },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderRadius: 14,
    padding: 16,
    gap: 6,
  },
  eventCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    borderLeftWidth: 4,
    borderRadius: 14,
    padding: 14,
  },
  eventTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  dateLabel: { fontSize: 12, fontWeight: '700', color: COLORS.triage },
  timeLabel: { fontSize: 12, color: COLORS.inkSecondary, fontWeight: '600' },
  eventTitle: { fontSize: 16, fontWeight: '700', color: COLORS.inkPrimary, marginTop: 4 },
  locationText: { fontSize: 13, color: COLORS.inkSecondary, marginTop: 2 },
  whoLabel: { fontSize: 10, fontWeight: '700', color: COLORS.inkMuted, letterSpacing: 0.6, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipOpen: { backgroundColor: COLORS.amberBg, borderColor: COLORS.amberBorder },
  chipClaimed: { backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder },
  chipText: { fontSize: 12, fontWeight: '600' },
  title: { fontSize: 15, fontWeight: '700', color: COLORS.inkPrimary },
  muted: { fontSize: 13, color: COLORS.inkSecondary, lineHeight: 19 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.inkPrimary,
  },
  primaryBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.inkPrimary,
    paddingVertical: 10,
    borderRadius: 9,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  footerText: { textAlign: 'center', fontSize: 12, color: COLORS.inkMuted, marginTop: 10 },
});
