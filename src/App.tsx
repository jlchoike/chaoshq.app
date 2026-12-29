import React, { useEffect, useMemo, useState } from 'react';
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
  Bell,
  CalendarDays,
  CalendarRange,
  ExternalLink,
  FileSpreadsheet,
  LayoutGrid,
  LogIn,
  LogOut,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  auth,
  db,
  getStandaloneUrl,
  handleFirestoreError,
  isEmbeddedPreview,
  OperationType,
  signInWithGooglePopup,
  signOutUser,
} from './firebase';
import type {
  HouseholdEvent,
  HouseholdTask,
  LogisticsChip,
  NavTab,
  ReminderPreferences,
  TriageDiff,
  TriageSourceType,
} from './types';
import { buildSampleData } from './sampleData';
import { formatDateISO } from './utils/intakeParser';
import { BoardView } from './components/BoardView';
import { TriageView } from './components/TriageView';
import { PaperBridgeView } from './components/PaperBridgeView';
import { RemindersView } from './components/RemindersView';

export function App() {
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

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  };

  // Gate all Firestore listeners strictly inside onAuthStateChanged
  useEffect(() => {
    let unsubEvents: Unsubscribe | null = null;
    let unsubTasks: Unsubscribe | null = null;
    let unsubDiffs: Unsubscribe | null = null;
    let unsubPrefs: Unsubscribe | null = null;

    const cleanupListeners = () => {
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
      cleanupListeners();
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        const previewData = buildSampleData('preview');
        setEvents(previewData.events);
        setTasks(previewData.tasks);
        setTriageDiffs(previewData.triageDiffs);
        setReminderPrefs(previewData.reminderPrefs);
        return;
      }

      setAuthError(null);
      setNeedsExternalBrowser(false);

      const evQuery = query(collection(db, 'events'), where('ownerId', '==', currentUser.uid));
      unsubEvents = onSnapshot(
        evQuery,
        (snap) => {
          setEvents(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HouseholdEvent, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'events')
      );

      const taskQuery = query(collection(db, 'tasks'), where('ownerId', '==', currentUser.uid));
      unsubTasks = onSnapshot(
        taskQuery,
        (snap) => {
          setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HouseholdTask, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
      );

      const diffQuery = query(collection(db, 'triage_diffs'), where('ownerId', '==', currentUser.uid));
      unsubDiffs = onSnapshot(
        diffQuery,
        (snap) => {
          setTriageDiffs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TriageDiff, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'triage_diffs')
      );

      const prefQuery = query(collection(db, 'reminder_prefs'), where('ownerId', '==', currentUser.uid));
      unsubPrefs = onSnapshot(
        prefQuery,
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
      cleanupListeners();
      unsubAuth();
    };
  }, []);

  // Deferred Sign-In on Save: require Google Sign-In before writing to Firestore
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
      await addDoc(collection(db, 'events'), {
        ...draft,
        ownerId: u.uid,
        createdAt: now,
        updatedAt: now,
      });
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
      c.id === chipId
        ? { ...c, claimed: !c.claimed, assignee: !c.claimed ? c.assignee || displayName : '' }
        : c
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
    const nextChips: LogisticsChip[] = [
      ...event.logisticsChips,
      { ...chip, id: `chip-${Date.now()}` },
    ];
    try {
      await updateDoc(doc(db, 'events', event.id), {
        logisticsChips: nextChips,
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
      await addDoc(collection(db, 'tasks'), {
        ...draft,
        ownerId: u.uid,
        createdAt: now,
        updatedAt: now,
      });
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
          const mergedChips = [...existing.logisticsChips, ...(diff.proposedChips || [])];
          await updateDoc(doc(db, 'events', targetEventId), {
            title: diff.proposedTitle || existing.title,
            date: diff.proposedDate || existing.date,
            startTime: diff.proposedStartTime || existing.startTime,
            endTime: diff.proposedEndTime || existing.endTime,
            location: diff.proposedLocation || existing.location,
            logisticsChips: mergedChips,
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

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'day', label: 'Day', icon: <CalendarDays size={16} /> },
    { id: 'week', label: 'Week', icon: <CalendarRange size={16} /> },
    { id: 'month', label: 'Month', icon: <LayoutGrid size={16} /> },
    { id: 'triage', label: 'Triage', icon: <ShieldAlert size={16} />, badge: pendingTriageCount },
    { id: 'paper', label: 'Paper', icon: <FileSpreadsheet size={16} /> },
    { id: 'reminders', label: 'Reminders', icon: <Bell size={16} /> },
  ];

  return (
    <div className="app-shell">
      <header className="top-header no-print">
        <div className="header-inner">
          <div className="brand-lockup">
            <span className="brand-title">
              <span className="brand-mark">C</span>
              ChaosHQ
            </span>
            <span className="brand-tagline">Household Triage & Paper Bridge</span>
          </div>

          <nav className="desktop-nav" aria-label="Primary navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-pill ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge ? <span className="badge-count">{item.badge}</span> : null}
              </button>
            ))}
          </nav>

          <div className="header-actions">
            {user ? (
              <>
                <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', display: 'none' }} className="user-email">
                  {user.email}
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => signOutUser()} id="sign-out-btn">
                  <LogOut size={14} />
                  Sign out
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={handleManualSignIn} id="sign-in-btn">
                <LogIn size={14} />
                Sign in with Google
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="main-container">
        {(authError || needsExternalBrowser) && (
          <div className="alert-banner no-print" role="alert">
            <span>{authError || 'Open ChaosHQ in a standalone browser window to complete Google Sign-In.'}</span>
            <a
              href={getStandaloneUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-triage btn-sm"
            >
              <ExternalLink size={14} />
              Open in Browser to Sign In
            </a>
          </div>
        )}

        {authReady && !user && (
          <div className="preview-banner no-print">
            <div>
              <strong>Interactive Preview Mode</strong> — Explore the Day board, Triage Firewall, and Paper Bridge. Sign in with Google when you save or approve your first item.
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              {embedded ? (
                <a
                  href={getStandaloneUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm"
                >
                  <ExternalLink size={14} />
                  Open in Browser to Sign In
                </a>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={handleManualSignIn}>
                  <LogIn size={14} />
                  Sign in with Google
                </button>
              )}
            </div>
          </div>
        )}

        {authReady && user && events.length === 0 && triageDiffs.length === 0 && (
          <div className="preview-banner no-print">
            <div>
              <strong>Welcome, {user.displayName?.split(' ')[0] || 'there'}!</strong> Your household board is empty. Start fresh or load a realistic sample week to test Triage & Paper Bridge.
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleSeedHouseholdWeek} id="seed-week-btn">
              <Sparkles size={14} />
              Load Sample Household Week
            </button>
          </div>
        )}

        {(activeTab === 'day' || activeTab === 'week' || activeTab === 'month') && (
          <BoardView
            mode={activeTab}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onSwitchMode={(m) => setActiveTab(m)}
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
          <TriageView
            diffs={triageDiffs}
            events={events}
            onIngestRaw={handleIngestRaw}
            onResolveDiff={handleResolveDiff}
          />
        )}

        {activeTab === 'paper' && (
          <PaperBridgeView
            selectedDate={selectedDate}
            events={events}
            onIngestPaperNote={handleIngestRaw}
          />
        )}

        {activeTab === 'reminders' && (
          <RemindersView
            prefs={reminderPrefs}
            events={events}
            triageDiffs={triageDiffs}
            onSavePrefs={handleSaveReminderPrefs}
          />
        )}
      </main>

      <nav className="mobile-nav no-print" aria-label="Mobile navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge ? <span className="mobile-badge">{item.badge}</span> : null}
          </button>
        ))}
      </nav>

      {toast && <div className="toast no-print" role="status">{toast}</div>}
    </div>
  );
}

export default App;
