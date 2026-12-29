import React, { useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  getStandaloneUrl,
  handleFirestoreError,
  isEmbeddedPreview,
  OperationType,
  signInWithGooglePopup,
  signOutUser,
} from './src/firebase';
import { buildSampleData } from './src/sampleData';
import { COLORS } from './src/theme';
import type {
  HouseholdEvent,
  HouseholdTask,
  LogisticsChip,
  NavTab,
  ReminderPreferences,
  TriageDiff,
  TriageSourceType,
} from './src/types';
import { formatDateISO } from './src/utils/schedule';
import { BoardScreen } from './src/screens/BoardScreen';
import { TriageScreen } from './src/screens/TriageScreen';
import { PaperBridgeScreen } from './src/screens/PaperBridgeScreen';
import { RemindersScreen } from './src/screens/RemindersScreen';

export default function App() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsExternalBrowser, setNeedsExternalBrowser] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('day');
  const [selectedDate, setSelectedDate] = useState<string>(() => formatDateISO(new Date()));
  const [toast, setToast] = useState<string | null>(null);

  const sample = useMemo(() => buildSampleData('preview'), []);
  const [events, setEvents] = useState<HouseholdEvent[]>(sample.events);
  const [tasks, setTasks] = useState<HouseholdTask[]>(sample.tasks);
  const [triageDiffs, setTriageDiffs] = useState<TriageDiff[]>(sample.triageDiffs);
  const [reminderPrefs, setReminderPrefs] = useState<ReminderPreferences>(sample.reminderPrefs);

  // Inject Paper Bridge @media print CSS on Web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.title = 'ChaosHQ — Household Triage, Schedule & Paper Bridge';
    const styleEl = document.createElement('style');
    styleEl.id = 'chaoshq-print-css';
    styleEl.textContent = `
      @media print {
        body { background: #ffffff !important; }
        #top-header, #mobile-nav, #preview-banner, #auth-alert, #paper-no-print-header, #paper-no-print-intake, #toast-bar {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(styleEl);
    return () => {
      styleEl.remove();
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  };

  useEffect(() => {
    let unsubEvents: Unsubscribe | null = null;
    let unsubTasks: Unsubscribe | null = null;
    let unsubDiffs: Unsubscribe | null = null;
    let unsubPrefs: Unsubscribe | null = null;

    const cleanup = () => {
      unsubEvents?.();
      unsubTasks?.();
      unsubDiffs?.();
      unsubPrefs?.();
      unsubEvents = null;
      unsubTasks = null;
      unsubDiffs = null;
      unsubPrefs = null;
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      cleanup();
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        const preview = buildSampleData('preview');
        setEvents(preview.events);
        setTasks(preview.tasks);
        setTriageDiffs(preview.triageDiffs);
        setReminderPrefs(preview.reminderPrefs);
        return;
      }

      setAuthError(null);
      setNeedsExternalBrowser(false);

      unsubEvents = onSnapshot(
        query(collection(db, 'events'), where('ownerId', '==', currentUser.uid)),
        (snap) => setEvents(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HouseholdEvent, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'events')
      );

      unsubTasks = onSnapshot(
        query(collection(db, 'tasks'), where('ownerId', '==', currentUser.uid)),
        (snap) => setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HouseholdTask, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
      );

      unsubDiffs = onSnapshot(
        query(collection(db, 'triage_diffs'), where('ownerId', '==', currentUser.uid)),
        (snap) => setTriageDiffs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TriageDiff, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'triage_diffs')
      );

      unsubPrefs = onSnapshot(
        query(collection(db, 'reminder_prefs'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          if (!snap.empty) {
            const first = snap.docs[0];
            setReminderPrefs({ id: first.id, ...(first.data() as Omit<ReminderPreferences, 'id'>) });
          } else {
            setReminderPrefs(buildSampleData(currentUser.uid).reminderPrefs);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'reminder_prefs')
      );
    });

    return () => {
      cleanup();
      unsubAuth();
    };
  }, []);

  const ensureSignedIn = async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const res = await signInWithGooglePopup();
    if (!res.ok) {
      if (res.needsExternalBrowser) setNeedsExternalBrowser(true);
      if (res.error) setAuthError(res.error);
      return null;
    }
    return auth.currentUser;
  };

  const handleManualSignIn = async () => {
    const res = await signInWithGooglePopup();
    if (!res.ok) {
      if (res.needsExternalBrowser) setNeedsExternalBrowser(true);
      if (res.error) setAuthError(res.error);
    } else {
      showToast('Signed in with Google.');
    }
  };

  const handleSeedHouseholdWeek = async () => {
    const u = await ensureSignedIn();
    if (!u) return;
    const seeded = buildSampleData(u.uid);
    try {
      const idMap = new Map<string, string>();
      for (const ev of seeded.events) {
        const { id, ...payload } = ev;
        const created = await addDoc(collection(db, 'events'), payload);
        idMap.set(id, created.id);
      }
      for (const t of seeded.tasks) {
        const { id: _id, ...payload } = t;
        await addDoc(collection(db, 'tasks'), {
          ...payload,
          eventId: payload.eventId ? idMap.get(payload.eventId) || '' : '',
        });
      }
      for (const diff of seeded.triageDiffs) {
        const { id: _id, ...payload } = diff;
        await addDoc(collection(db, 'triage_diffs'), {
          ...payload,
          targetEventId: payload.targetEventId ? idMap.get(payload.targetEventId) || '' : '',
        });
      }
      const { id: _prefId, ...prefPayload } = seeded.reminderPrefs;
      await setDoc(doc(db, 'reminder_prefs', u.uid), prefPayload);
      showToast('Loaded starter household week into your account.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'events');
    }
  };

  const handleCreateEvent = async (
    draft: Omit<HouseholdEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'events'), { ...draft, ownerId: u.uid, createdAt: now, updatedAt: now });
      showToast('Event added to household board.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'events');
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await deleteDoc(doc(db, 'events', eventId));
      showToast('Event removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${eventId}`);
    }
  };

  const handleToggleChip = async (event: HouseholdEvent, chipId: string) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const displayName = u.displayName?.split(' ')[0] || 'Me';
    const nextChips = event.logisticsChips.map((c) =>
      c.id === chipId ? { ...c, claimed: !c.claimed, assignee: !c.claimed ? c.assignee || displayName : '' } : c
    );
    try {
      await updateDoc(doc(db, 'events', event.id), {
        logisticsChips: nextChips,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${event.id}`);
    }
  };

  const handleAddChip = async (event: HouseholdEvent, chip: Omit<LogisticsChip, 'id'>) => {
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await updateDoc(doc(db, 'events', event.id), {
        logisticsChips: [...event.logisticsChips, { ...chip, id: `chip-${Date.now()}` }],
        updatedAt: new Date().toISOString(),
      });
      showToast('Logistics chip attached.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${event.id}`);
    }
  };

  const handleCreateTask = async (
    draft: Omit<HouseholdTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'tasks'), { ...draft, ownerId: u.uid, createdAt: now, updatedAt: now });
      showToast('Task added.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'tasks');
    }
  };

  const handleToggleTask = async (task: HouseholdTask) => {
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        completed: !task.completed,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await deleteDoc(doc(db, 'tasks', taskId));
      showToast('Task deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`);
    }
  };

  const handleIngestRaw = async (rawInput: string, sourceType: TriageSourceType) => {
    const u = await ensureSignedIn();
    if (!u) return;

    const idToken = await u.getIdToken();
    const res = await fetch('/v1/intake/parse', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ rawInput, sourceType }),
    });

    if (!res.ok) {
      showToast('Could not parse intake text. Please try again.');
      return;
    }

    const { parsed } = await res.json();
    const now = new Date().toISOString();

    try {
      await addDoc(collection(db, 'triage_diffs'), {
        ownerId: u.uid,
        sourceType,
        rawInput: rawInput.slice(0, 2000),
        actionType: parsed.actionType || 'create_event',
        status: 'pending',
        proposedTitle: parsed.proposedTitle || 'New Candidate Event',
        proposedDate: parsed.proposedDate || selectedDate,
        proposedStartTime: parsed.proposedStartTime || '17:00',
        proposedEndTime: parsed.proposedEndTime || '18:00',
        proposedLocation: parsed.proposedLocation || '',
        proposedCategory: parsed.proposedCategory || 'family',
        proposedChips: Array.isArray(parsed.proposedChips) ? parsed.proposedChips : [],
        targetEventId: '',
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.8,
        createdAt: now,
        resolvedAt: '',
      });
      setActiveTab('triage');
      showToast('Queued in Triage Firewall for your review.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'triage_diffs');
    }
  };

  const handleResolveDiff = async (
    diff: TriageDiff,
    resolution: 'approved' | 'merged' | 'dismissed',
    targetEventId?: string
  ) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const now = new Date().toISOString();

    try {
      if (resolution === 'approved') {
        await addDoc(collection(db, 'events'), {
          ownerId: u.uid,
          title: diff.proposedTitle,
          date: diff.proposedDate,
          startTime: diff.proposedStartTime,
          endTime: diff.proposedEndTime,
          location: diff.proposedLocation,
          category: diff.proposedCategory,
          visibility: 'family_shared',
          source: diff.sourceType === 'paper_snapshot' ? 'paper' : diff.sourceType,
          logisticsChips: diff.proposedChips || [],
          notes: `Approved from Triage (${diff.sourceType})`,
          createdAt: now,
          updatedAt: now,
        });
      } else if (resolution === 'merged' && targetEventId) {
        const existing = events.find((e) => e.id === targetEventId);
        if (existing) {
          await updateDoc(doc(db, 'events', targetEventId), {
            title: diff.proposedTitle || existing.title,
            date: diff.proposedDate || existing.date,
            startTime: diff.proposedStartTime || existing.startTime,
            endTime: diff.proposedEndTime || existing.endTime,
            location: diff.proposedLocation || existing.location,
            logisticsChips: [...existing.logisticsChips, ...(diff.proposedChips || [])],
            updatedAt: now,
          });
        }
      }

      await updateDoc(doc(db, 'triage_diffs', diff.id), {
        status: resolution,
        resolvedAt: now,
      });

      showToast(
        resolution === 'approved'
          ? 'Approved and added to your board.'
          : resolution === 'merged'
          ? 'Merged into existing event.'
          : 'Dismissed from Triage.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `triage_diffs/${diff.id}`);
    }
  };

  const handleSaveReminderPrefs = async (
    updated: Omit<ReminderPreferences, 'id' | 'ownerId' | 'updatedAt'>
  ) => {
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await setDoc(doc(db, 'reminder_prefs', u.uid), {
        ...updated,
        ownerId: u.uid,
        updatedAt: new Date().toISOString(),
      });
      showToast('Reminder preferences saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `reminder_prefs/${u.uid}`);
    }
  };

  const pendingTriageCount = triageDiffs.filter((d) => d.status === 'pending').length;
  const embedded = isEmbeddedPreview();

  const navItems: { id: NavTab; label: string; icon: keyof typeof Ionicons.glyphMap; badge?: number }[] = [
    { id: 'day', label: 'Day', icon: 'today-outline' },
    { id: 'week', label: 'Week', icon: 'calendar-outline' },
    { id: 'month', label: 'Month', icon: 'grid-outline' },
    { id: 'triage', label: 'Triage', icon: 'shield-outline', badge: pendingTriageCount },
    { id: 'paper', label: 'Paper', icon: 'document-text-outline' },
    { id: 'reminders', label: 'Alerts', icon: 'notifications-outline' },
  ];

  const openStandalone = () => {
    const url = getStandaloneUrl();
    if (url) Linking.openURL(url);
  };

  return (
    <SafeAreaView style={styles.shell}>
      <StatusBar style="dark" />

      <View style={styles.topHeader} nativeID="top-header">
        <View style={styles.headerInner}>
          <View style={styles.brandLockup}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>C</Text>
            </View>
            <View>
              <Text style={styles.brandTitle}>ChaosHQ</Text>
              {isDesktop && <Text style={styles.brandTag}>Household Triage & Paper Bridge</Text>}
            </View>
          </View>

          {isDesktop && (
            <View style={styles.desktopNav}>
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <Pressable
                    key={item.id}
                    style={[styles.navPill, active && styles.navPillActive]}
                    onPress={() => setActiveTab(item.id)}
                  >
                    <Ionicons
                      name={item.icon}
                      size={15}
                      color={active ? COLORS.inkPrimary : COLORS.inkSecondary}
                    />
                    <Text style={[styles.navPillText, active && styles.navPillTextActive]}>
                      {item.label}
                    </Text>
                    {item.badge ? (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{item.badge}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          )}

          {user ? (
            <Pressable style={styles.secondaryBtn} onPress={() => signOutUser()}>
              <Ionicons name="log-out-outline" size={15} color={COLORS.inkPrimary} />
              <Text style={styles.secondaryBtnText}>Sign out</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.primaryBtn} onPress={handleManualSignIn}>
              <Ionicons name="log-in-outline" size={15} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Sign in with Google</Text>
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.mainContainer, !isDesktop && { paddingBottom: 92 }]}
      >
        {(authError || needsExternalBrowser) && (
          <View style={styles.alertBanner} nativeID="auth-alert">
            <Text style={styles.alertText}>
              {authError || 'Open ChaosHQ in a standalone browser window to complete Google Sign-In.'}
            </Text>
            <Pressable style={styles.triageBtn} onPress={openStandalone}>
              <Ionicons name="open-outline" size={14} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Open in Browser to Sign In</Text>
            </Pressable>
          </View>
        )}

        {authReady && !user && (
          <View style={styles.previewBanner} nativeID="preview-banner">
            <Text style={styles.previewText}>
              <Text style={{ fontWeight: '700' }}>Interactive Preview Mode</Text> — Explore the Day board, Triage Firewall, and Paper Bridge. Sign in with Google when you save or approve your first item.
            </Text>
            {embedded ? (
              <Pressable style={styles.primaryBtn} onPress={openStandalone}>
                <Ionicons name="open-outline" size={14} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Open in Browser to Sign In</Text>
              </Pressable>
            ) : (
              <Pressable style={styles.primaryBtn} onPress={handleManualSignIn}>
                <Ionicons name="log-in-outline" size={14} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Sign in with Google</Text>
              </Pressable>
            )}
          </View>
        )}

        {authReady && user && events.length === 0 && triageDiffs.length === 0 && (
          <View style={styles.previewBanner} nativeID="preview-banner">
            <Text style={styles.previewText}>
              <Text style={{ fontWeight: '700' }}>Welcome, {user.displayName?.split(' ')[0] || 'there'}!</Text> Your household board is empty. Start fresh or load a sample week to test Triage & Paper Bridge.
            </Text>
            <Pressable style={styles.secondaryBtn} onPress={handleSeedHouseholdWeek}>
              <Ionicons name="sparkles-outline" size={14} color={COLORS.inkPrimary} />
              <Text style={styles.secondaryBtnText}>Load Sample Week</Text>
            </Pressable>
          </View>
        )}

        {(activeTab === 'day' || activeTab === 'week' || activeTab === 'month') && (
          <BoardScreen
            mode={activeTab}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onSwitchMode={setActiveTab}
            events={events}
            tasks={tasks}
            onCreateEvent={handleCreateEvent}
            onDeleteEvent={handleDeleteEvent}
            onToggleChip={handleToggleChip}
            onAddChip={handleAddChip}
            onCreateTask={handleCreateTask}
            onToggleTask={handleToggleTask}
            onDeleteTask={handleDeleteTask}
            onToast={showToast}
          />
        )}

        {activeTab === 'triage' && (
          <TriageScreen
            diffs={triageDiffs}
            events={events}
            onIngestRaw={handleIngestRaw}
            onResolveDiff={handleResolveDiff}
          />
        )}

        {activeTab === 'paper' && (
          <PaperBridgeScreen
            selectedDate={selectedDate}
            events={events}
            onIngestPaperNote={handleIngestRaw}
          />
        )}

        {activeTab === 'reminders' && (
          <RemindersScreen
            prefs={reminderPrefs}
            events={events}
            triageDiffs={triageDiffs}
            onSavePrefs={handleSaveReminderPrefs}
          />
        )}
      </ScrollView>

      {!isDesktop && (
        <View style={styles.mobileNav} nativeID="mobile-nav">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <Pressable key={item.id} style={styles.mobileNavBtn} onPress={() => setActiveTab(item.id)}>
                <View style={{ position: 'relative' }}>
                  <Ionicons
                    name={item.icon}
                    size={20}
                    color={active ? COLORS.inkPrimary : COLORS.inkMuted}
                  />
                  {item.badge ? (
                    <View style={styles.mobileBadge}>
                      <Text style={styles.mobileBadgeText}>{item.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.mobileNavLabel, active && styles.mobileNavLabelActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {toast && (
        <View style={styles.toast} nativeID="toast-bar">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: COLORS.canvas },
  topHeader: {
    backgroundColor: COLORS.canvas,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSubtle,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerInner: {
    width: '100%',
    maxWidth: 1160,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: COLORS.inkPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: { color: COLORS.canvas, fontWeight: '700', fontSize: 15 },
  brandTitle: { fontSize: 18, fontWeight: '700', color: COLORS.inkPrimary, letterSpacing: -0.4 },
  brandTag: { fontSize: 11, color: COLORS.inkMuted },
  desktopNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.subtle,
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  navPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  navPillActive: { backgroundColor: COLORS.surface },
  navPillText: { fontSize: 13, fontWeight: '500', color: COLORS.inkSecondary },
  navPillTextActive: { color: COLORS.inkPrimary, fontWeight: '700' },
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 999,
    backgroundColor: COLORS.triage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  secondaryBtnText: { color: COLORS.inkPrimary, fontSize: 13, fontWeight: '600' },
  triageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.triage,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  mainContainer: {
    width: '100%',
    maxWidth: 1160,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 36,
    gap: 14,
  },
  previewBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 12,
    padding: 12,
  },
  previewText: { flex: 1, minWidth: 220, fontSize: 13, color: COLORS.inkPrimary, lineHeight: 19 },
  alertBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.triageBg,
    borderWidth: 1,
    borderColor: COLORS.triageBorder,
    borderRadius: 12,
    padding: 12,
  },
  alertText: { flex: 1, minWidth: 220, fontSize: 13, color: '#7C2D12' },
  mobileNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.97)',
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSubtle,
    paddingVertical: 6,
  },
  mobileNavBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 4 },
  mobileNavLabel: { fontSize: 11, color: COLORS.inkMuted, fontWeight: '500' },
  mobileNavLabelActive: { color: COLORS.inkPrimary, fontWeight: '700' },
  mobileBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: COLORS.triage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  toast: {
    position: 'absolute',
    bottom: 72,
    right: 16,
    backgroundColor: COLORS.inkPrimary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '500' },
});
