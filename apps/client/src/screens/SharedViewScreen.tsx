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
import { auth, signInWithGooglePopup } from '../firebase';
import {
  buildSampleSharedDemoScenarios,
  type DemoShareScenarioId,
} from '../sampleData';
import { getSharedLinkGuide } from '../services/guideEngine';
import { COLORS } from '../theme';
import { BrandAccentBar, BrandLogo } from '../components/BrandLogo';
import type { EventCategory, LogisticsChip, RiderStatus } from '../types';
import { formatReadableDate, formatShortWeekday, formatTime12h } from '../utils/schedule';

const GUEST_NAME_KEY = 'chaoshq_guest_name_v1';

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
  groupTag?: string;
  logisticsChips: LogisticsChip[];
  riders?: RiderStatus[];
  planOwner?: string;
  participants?: string[];
}

interface SharedSchedulePayload {
  label: string;
  permission: 'view_only' | 'claim_logistics' | 'propose_changes';
  groupTag?: string;
  expiresAt: string;
  events: SharedEvent[];
}

interface SharedViewScreenProps {
  token: string;
}

function loadSavedGuestName(): string {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  try {
    return window.localStorage.getItem(GUEST_NAME_KEY) || '';
  } catch {
    return '';
  }
}

function saveGuestName(name: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(GUEST_NAME_KEY, name);
  } catch {
    // ignore private browsing storage errors
  }
}

function getLegLabel(ev: SharedEvent): string {
  const { weekday } = formatShortWeekday(ev.date);
  const hour = Number(ev.startTime.split(':')[0] || '12');
  return `${weekday} ${hour < 12 ? 'AM' : 'PM'}`;
}

/**
 * Zero-login public caregiver & carpool coordination view for /share/[token].
 * Strictly backed by SharedEventProjection (private_busy work blocks, Google
 * Calendar IDs, and internal Don't Forget tasks are never sent by the server).
 */
export const SharedViewScreen: React.FC<SharedViewScreenProps> = ({ token }) => {
  const [data, setData] = useState<SharedSchedulePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [guestName, setGuestName] = useState(() => loadSavedGuestName());
  const [proposalNote, setProposalNote] = useState('');
  const [busyChipId, setBusyChipId] = useState<string | null>(null);
  const [busyRiderKey, setBusyRiderKey] = useState<string | null>(null);
  const [submittingProposal, setSubmittingProposal] = useState(false);
  const [following, setFollowing] = useState(false);
  const [followed, setFollowed] = useState(false);
  const [showSharedGuide, setShowSharedGuide] = useState(() => {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    try {
      return window.localStorage.getItem('chaoshq_shared_guide_v1') !== 'dismissed';
    } catch {
      return true;
    }
  });
  const [banner, setBanner] = useState<string | null>(null);

  const dismissSharedGuide = () => {
    setShowSharedGuide(false);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('chaoshq_shared_guide_v1', 'dismissed');
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleAddToMyBoard = async () => {
    if (following || followed) return;
    setFollowing(true);
    setBanner(null);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        const res = await signInWithGooglePopup();
        if (!res.ok) {
          setBanner(res.error || 'Sign in with Google to add this schedule to your ChaosHQ board.');
          return;
        }
        currentUser = auth.currentUser;
      }
      if (!currentUser) return;
      const idToken = await currentUser.getIdToken();
      const resp = await fetch(`/v1/share/${encodeURIComponent(token)}/follow`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          name: guestName.trim() || currentUser.displayName || '',
          email: currentUser.email || '',
        }),
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        setBanner(errBody.error || 'Could not add this schedule to your board.');
        return;
      }
      setFollowed(true);
      setBanner('Added to your ChaosHQ board! Open Today to see it right alongside your family plans.');
    } catch {
      setBanner('Network error — please try again.');
    } finally {
      setFollowing(false);
    }
  };

  const handleGuestNameChange = (val: string) => {
    setGuestName(val);
    saveGuestName(val);
  };

  const isDemoLink = token.toLowerCase() === 'demo';
  const [demoScenarioId, setDemoScenarioId] = useState<DemoShareScenarioId>('carpool');
  const demoScenarios = React.useMemo(() => buildSampleSharedDemoScenarios(), []);
  const activeDemoScenario = demoScenarios[demoScenarioId];

  const loadShare = async (scenarioOverride?: DemoShareScenarioId) => {
    setLoading(true);
    setError(null);
    if (isDemoLink) {
      const scenario = demoScenarios[scenarioOverride || demoScenarioId];
      setData({
        label: scenario.label,
        permission: scenario.permission,
        groupTag: scenario.events[0]?.groupTag,
        expiresAt: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
        events: scenario.events.map((ev) => ({
          ...ev,
          logisticsChips: ev.logisticsChips.map((c) => ({ ...c })),
          riders: ev.riders ? ev.riders.map((r) => ({ ...r })) : undefined,
        })),
      });
      setLoading(false);
      return;
    }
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
  }, [token, demoScenarioId]);

  const canClaim = data?.permission === 'claim_logistics' || data?.permission === 'propose_changes';
  const canPropose = data?.permission === 'propose_changes';

  const countMatchingFutureRuns = (seed: SharedEvent, chipType: string): number => {
    if (!data) return 0;
    const seedLeg = getLegLabel(seed);
    return data.events.filter(
      (ev) =>
        ev.date >= seed.date &&
        ev.startTime === seed.startTime &&
        getLegLabel(ev) === seedLeg &&
        ev.logisticsChips.some((c) => c.type === chipType)
    ).length;
  };

  const handleToggleChip = async (chip: LogisticsChip) => {
    if (!canClaim || busyChipId) return;
    const trimmedName = guestName.trim();
    const unclaim = chip.claimed;
    if (!unclaim && !trimmedName) {
      setBanner('Enter your name above (e.g. Sarah or Mike) before claiming a spot.');
      return;
    }
    if (isDemoLink) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              events: prev.events.map((ev) => ({
                ...ev,
                logisticsChips: ev.logisticsChips.map((c) =>
                  c.id === chip.id
                    ? { ...c, claimed: !unclaim, assignee: unclaim ? '' : trimmedName }
                    : c
                ),
              })),
            }
          : prev
      );
      setBanner(unclaim ? 'Preview: Marked spot as open again.' : `Preview: Thanks, ${trimmedName}! You're on "${chip.label}".`);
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

  const handleClaimRecurring = async (ev: SharedEvent, chip: LogisticsChip) => {
    if (!canClaim || busyChipId) return;
    const trimmedName = guestName.trim();
    if (!trimmedName) {
      setBanner('Enter your name above (e.g. Sarah) before claiming recurring runs.');
      return;
    }
    setBusyChipId(chip.id);
    setBanner(null);
    try {
      const res = await fetch(`/v1/share/${encodeURIComponent(token)}/chips/claim-recurring`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chipId: chip.id, guestName: trimmedName, unclaim: false }),
      });
      const body = await res.json();
      if (!res.ok) {
        setBanner(body.error || 'Could not claim recurring runs.');
        return;
      }
      const updatedList = (body.events || []) as SharedEvent[];
      const byId = new Map(updatedList.map((u) => [u.id, u]));
      setData((prev) =>
        prev
          ? {
              ...prev,
              events: prev.events.map((item) => byId.get(item.id) || item),
            }
          : prev
      );
      const leg = getLegLabel(ev);
      const skippedMsg = body.skippedCount > 0 ? ` (${body.skippedCount} already claimed by another parent)` : '';
      setBanner(`Claimed ${body.updatedCount} ${leg} runs for ${trimmedName}${skippedMsg}.`);
    } catch {
      setBanner('Network error — please try again.');
    } finally {
      setBusyChipId(null);
    }
  };

  const handleToggleRider = async (ev: SharedEvent, rider: RiderStatus) => {
    if (!canClaim || busyRiderKey) return;
    if (isDemoLink) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              events: prev.events.map((item) =>
                item.id === ev.id
                  ? {
                      ...item,
                      riders: (item.riders || []).map((r) =>
                        r.name === rider.name ? { ...r, riding: !r.riding } : r
                      ),
                    }
                  : item
              ),
            }
          : prev
      );
      setBanner(
        !rider.riding
          ? `Preview: ${rider.name} is back on for ${formatReadableDate(ev.date)}.`
          : `Preview: Marked ${rider.name} as NOT riding on ${formatReadableDate(ev.date)}.`
      );
      return;
    }
    const key = `${ev.id}:${rider.name}`;
    setBusyRiderKey(key);
    setBanner(null);
    try {
      const res = await fetch(`/v1/share/${encodeURIComponent(token)}/events/${encodeURIComponent(ev.id)}/riders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ riderName: rider.name, riding: !rider.riding }),
      });
      const body = await res.json();
      if (!res.ok) {
        setBanner(body.error || 'Could not update rider status.');
        return;
      }
      const updatedEvent = body.event as SharedEvent;
      setData((prev) =>
        prev
          ? {
              ...prev,
              events: prev.events.map((item) => (item.id === updatedEvent.id ? updatedEvent : item)),
            }
          : prev
      );
      setBanner(
        !rider.riding
          ? `${rider.name} is back on for ${formatReadableDate(ev.date)} (${formatTime12h(ev.startTime)}).`
          : `Marked ${rider.name} as NOT riding on ${formatReadableDate(ev.date)} (${formatTime12h(ev.startTime)}).`
      );
    } catch {
      setBanner('Network error — please try again.');
    } finally {
      setBusyRiderKey(null);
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
          <BrandAccentBar height={3} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
            <BrandLogo
              variant="lockup"
              size="sm"
              suffix={isDemoLink ? ' · Interactive Preview' : ' · Shared Schedule'}
              tagline={data?.label || 'Family & Caregiver View'}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {isDemoLink && (
                <Pressable
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor: COLORS.primary,
                  }}
                  onPress={() => {
                    if (typeof window !== 'undefined') window.location.href = '/';
                  }}
                >
                  <Ionicons name="arrow-back" size={13} color="#FFFFFF" />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>Back to App</Text>
                </Pressable>
              )}
              <Pressable
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingHorizontal: 9,
                  paddingVertical: 5,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: COLORS.borderStrong,
                  backgroundColor: COLORS.surface,
                }}
                onPress={() => setShowSharedGuide((v) => !v)}
              >
                <Ionicons name="help-circle-outline" size={14} color={COLORS.inkSecondary} />
                <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.inkSecondary }}>Guide</Text>
              </Pressable>
            </View>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <View style={styles.permPill}>
              <Ionicons name="shield-checkmark-outline" size={14} color={COLORS.sage} />
              <Text style={styles.permText}>
                {canPropose
                  ? 'Zero login · Claim runs, toggle riders & suggest swaps'
                  : canClaim
                  ? 'Zero login · Claim open spots & check routine'
                  : 'View-only link'}
              </Text>
            </View>
            {isDemoLink && (
              <View style={[styles.permPill, { backgroundColor: COLORS.surfaceLow, borderColor: COLORS.borderStrong }]}>
                <Ionicons name="eye-off-outline" size={14} color={COLORS.primary} />
                <Text style={[styles.permText, { color: COLORS.primary }]}>
                  {activeDemoScenario.hiddenPrivateCount} private family/work events hidden · {activeDemoScenario.audience}
                </Text>
              </View>
            )}
          </View>

          {isDemoLink && (
            <View style={{ gap: 6, marginTop: 2 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: COLORS.inkMuted, letterSpacing: 0.4 }}>
                TRY A SAMPLE SHARED LINK SCENARIO:
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(['carpool', 'sports', 'sitter'] as DemoShareScenarioId[]).map((sid) => {
                  const sc = demoScenarios[sid];
                  const active = demoScenarioId === sid;
                  return (
                    <Pressable
                      key={sid}
                      onPress={() => {
                        setDemoScenarioId(sid);
                        setBanner(null);
                      }}
                      style={{
                        paddingHorizontal: 11,
                        paddingVertical: 6,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: active ? COLORS.primary : COLORS.borderStrong,
                        backgroundColor: active ? COLORS.primary : COLORS.surface,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: active ? '#FFFFFF' : COLORS.inkPrimary,
                        }}
                      >
                        {sc.tabLabel}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </View>

        {showSharedGuide && (() => {
          const sharedGuide = getSharedLinkGuide(data?.permission || 'view_only', isDemoLink);
          return (
            <View
              style={[
                styles.card,
                { backgroundColor: COLORS.slateBg, borderColor: COLORS.slateBorder, gap: 6 },
              ]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Ionicons name="compass-outline" size={16} color={COLORS.slate} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary }}>
                    {sharedGuide.title}
                  </Text>
                </View>
                <Pressable onPress={dismissSharedGuide}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.slate }}>Got it</Text>
                </Pressable>
              </View>
              {sharedGuide.steps.map((s) => (
                <Text key={s.bold} style={{ fontSize: 12, color: COLORS.inkSecondary, lineHeight: 18 }}>
                  <Text style={{ fontWeight: '700', color: COLORS.inkPrimary }}>{s.bold}</Text>
                  {s.detail}
                </Text>
              ))}
            </View>
          );
        })()}

        {data && !isDemoLink && (
          <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, backgroundColor: COLORS.sageBg, borderColor: COLORS.sageBorder }]}>
            <View style={{ flex: 1, minWidth: 200 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.inkPrimary }}>
                {followed ? 'Added to your ChaosHQ board!' : 'Already use ChaosHQ?'}
              </Text>
              <Text style={{ fontSize: 12, color: COLORS.inkSecondary, marginTop: 2 }}>
                {followed
                  ? 'These runs now appear right alongside your own family calendar.'
                  : 'Add this carpool to your own Today & Week board — your family calendar stays completely private.'}
              </Text>
            </View>
            {followed ? (
              <Pressable
                style={{ backgroundColor: COLORS.sage, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                onPress={() => {
                  if (typeof window !== 'undefined') window.location.href = '/';
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Open Today →</Text>
              </Pressable>
            ) : (
              <Pressable
                style={{ backgroundColor: COLORS.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                onPress={handleAddToMyBoard}
                disabled={following}
              >
                <Ionicons name="add-circle-outline" size={14} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                  {following ? 'Adding...' : 'Add to My Board'}
                </Text>
              </Pressable>
            )}
          </View>
        )}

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
                <Text style={styles.fieldLabel}>
                  Your name (saved on this device so you only type it once)
                </Text>
                <TextInput
                  style={styles.input}
                  value={guestName}
                  onChangeText={handleGuestNameChange}
                  placeholder="e.g., Sarah, Mike, Grandma, Coach Sam"
                  maxLength={50}
                />
                {isDemoLink && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                    <Text style={{ fontSize: 11.5, color: COLORS.inkMuted, fontWeight: '600' }}>Quick try as:</Text>
                    {activeDemoScenario.suggestedNames.map((name) => (
                      <Pressable
                        key={name}
                        onPress={() => handleGuestNameChange(name)}
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: guestName === name ? COLORS.primary : COLORS.borderStrong,
                          backgroundColor: guestName === name ? COLORS.surfaceLow : COLORS.surface,
                        }}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '700', color: guestName === name ? COLORS.primary : COLORS.inkPrimary }}>
                          {name}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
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
                const isMorning = Number(ev.startTime.split(':')[0] || '12') < 12;
                const legLabel = getLegLabel(ev);
                const riders = ev.riders || [];
                const activeCount = riders.filter((r) => r.riding).length;

                return (
                  <View key={ev.id} style={[styles.eventCard, { borderLeftColor: accentColor }]}>
                    <View style={styles.eventTop}>
                      <Text style={styles.dateLabel}>{formatReadableDate(ev.date)}</Text>
                      <Text style={styles.timeLabel}>
                        {formatTime12h(ev.startTime)} – {formatTime12h(ev.endTime)}
                      </Text>
                    </View>
                    <Text style={styles.eventTitle}>{ev.title}</Text>
                    {ev.location ? <Text style={styles.locationText}>📍 {ev.location}</Text> : null}

                    {(ev.planOwner || (ev.participants && ev.participants.length > 0)) && (
                      <View style={[styles.chipRow, { marginTop: 8 }]}>
                        {ev.planOwner ? (
                          <View style={[styles.riderPill, styles.riderOn]}>
                            <Ionicons name="person-circle-outline" size={13} color={COLORS.slate} />
                            <Text style={[styles.riderText, { color: COLORS.slate }]}>
                              Owner: {ev.planOwner}
                            </Text>
                          </View>
                        ) : null}
                        {(ev.participants || []).map((p) => (
                          <View
                            key={p}
                            style={[styles.riderPill, { backgroundColor: COLORS.subtle, borderColor: COLORS.borderSubtle }]}
                          >
                            <Ionicons name="people-outline" size={12} color={COLORS.inkSecondary} />
                            <Text style={[styles.riderText, { color: COLORS.inkSecondary }]}>{p}</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {riders.length > 0 && (
                      <View style={{ marginTop: 10 }}>
                        <Text style={styles.whoLabel}>
                          {isMorning ? 'AM DROP-OFF RIDERS' : 'PM PICK-UP RIDERS'} ({activeCount}/{riders.length} riding · tap to toggle)
                        </Text>
                        <View style={styles.chipRow}>
                          {riders.map((rider) => (
                            <Pressable
                              key={rider.name}
                              style={[
                                styles.riderPill,
                                rider.riding ? styles.riderOn : styles.riderOff,
                              ]}
                              onPress={() => handleToggleRider(ev, rider)}
                              disabled={!canClaim || busyRiderKey === `${ev.id}:${rider.name}`}
                            >
                              <Ionicons
                                name={rider.riding ? 'checkmark-circle' : 'close-circle-outline'}
                                size={14}
                                color={rider.riding ? COLORS.slate : COLORS.inkMuted}
                              />
                              <Text
                                style={[
                                  styles.riderText,
                                  rider.riding
                                    ? { color: COLORS.slate }
                                    : { color: COLORS.inkMuted, textDecorationLine: 'line-through' },
                                ]}
                              >
                                {rider.name}
                                {!rider.riding ? ' · Not riding' : ''}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    )}

                    {ev.logisticsChips && ev.logisticsChips.length > 0 && (
                      <View style={{ marginTop: 10 }}>
                        <Text style={styles.whoLabel}>WHO'S ON IT?</Text>
                        <View style={styles.chipRow}>
                          {ev.logisticsChips.map((chip) => {
                            const claimed = chip.claimed;
                            const futureCount = !claimed ? countMatchingFutureRuns(ev, chip.type) : 0;
                            return (
                              <React.Fragment key={chip.id}>
                                <Pressable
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
                                  <Text
                                    style={[
                                      styles.chipText,
                                      claimed ? { color: COLORS.sage } : { color: '#92400E' },
                                    ]}
                                  >
                                    {chip.label} · {claimed ? `${chip.assignee}'s on it` : 'Pitch in'}
                                  </Text>
                                </Pressable>

                                {canClaim && !claimed && futureCount >= 2 && (
                                  <Pressable
                                    style={styles.recurringBtn}
                                    onPress={() => handleClaimRecurring(ev, chip)}
                                    disabled={busyChipId === chip.id}
                                  >
                                    <Ionicons name="repeat-outline" size={13} color={COLORS.inkPrimary} />
                                    <Text style={styles.recurringBtnText}>
                                      Claim all {legLabel}s ({futureCount})
                                    </Text>
                                  </Pressable>
                                )}
                              </React.Fragment>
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
    maxWidth: '100%',
    flexShrink: 1,
    backgroundColor: COLORS.sageBg,
    borderWidth: 1,
    borderColor: COLORS.sageBorder,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  permText: { fontSize: 12, fontWeight: '600', color: COLORS.sage, flexShrink: 1, lineHeight: 16 },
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
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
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
  recurringBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.subtle,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  recurringBtnText: { fontSize: 11, fontWeight: '700', color: COLORS.inkPrimary },
  riderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  riderOn: { backgroundColor: COLORS.slateBg, borderColor: COLORS.slateBorder },
  riderOff: { backgroundColor: COLORS.subtle, borderColor: COLORS.borderSubtle },
  riderText: { fontSize: 12, fontWeight: '600' },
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
