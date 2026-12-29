import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGooglePopup, signOutUser } from '../firebase';
import { buildSampleData } from '../sampleData';
import { householdStore } from '../services/householdStore';
import type {
  HouseholdEvent,
  HouseholdTask,
  LogisticsChip,
  ReminderPreferences,
  TriageDiff,
  TriageSourceType,
} from '../types';

export function useHousehold(selectedDate: string, onToast: (msg: string) => void, onQueuedTriage: () => void) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsExternalBrowser, setNeedsExternalBrowser] = useState(false);

  const sample = useMemo(() => buildSampleData('preview'), []);
  const [events, setEvents] = useState<HouseholdEvent[]>(sample.events);
  const [tasks, setTasks] = useState<HouseholdTask[]>(sample.tasks);
  const [triageDiffs, setTriageDiffs] = useState<TriageDiff[]>(sample.triageDiffs);
  const [reminderPrefs, setReminderPrefs] = useState<ReminderPreferences>(sample.reminderPrefs);

  useEffect(() => {
    let unsubData: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubData?.();
      unsubData = null;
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
      unsubData = householdStore.subscribe(currentUser.uid, {
        onEvents: setEvents,
        onTasks: setTasks,
        onTriageDiffs: setTriageDiffs,
        onReminderPrefs: setReminderPrefs,
      });
    });

    return () => {
      unsubData?.();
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

  return {
    user,
    authReady,
    authError,
    needsExternalBrowser,
    events,
    tasks,
    triageDiffs,
    reminderPrefs,

    signIn: async () => {
      const res = await signInWithGooglePopup();
      if (!res.ok) {
        if (res.needsExternalBrowser) setNeedsExternalBrowser(true);
        if (res.error) setAuthError(res.error);
      } else {
        onToast('Signed in with Google.');
      }
    },
    signOut: signOutUser,

    seedSampleWeek: async () => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.seedSampleWeek(u.uid);
      onToast('Loaded starter household week into your account.');
    },

    createEvent: async (draft: Omit<HouseholdEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.createEvent(u.uid, draft);
      onToast('Event added to household board.');
    },

    deleteEvent: async (eventId: string) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.deleteEvent(eventId);
      onToast('Event removed.');
    },

    toggleChip: async (event: HouseholdEvent, chipId: string) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.toggleEventChip(event, chipId, u.displayName?.split(' ')[0] || 'Me');
    },

    addChip: async (event: HouseholdEvent, chip: Omit<LogisticsChip, 'id'>) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.attachEventChip(event, chip);
      onToast('Logistics chip attached.');
    },

    createTask: async (draft: Omit<HouseholdTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.createTask(u.uid, draft);
      onToast('Task added.');
    },

    toggleTask: async (task: HouseholdTask) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.toggleTask(task);
    },

    deleteTask: async (taskId: string) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.deleteTask(taskId);
      onToast('Task deleted.');
    },

    ingestRaw: async (rawInput: string, sourceType: TriageSourceType) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const idToken = await u.getIdToken();
      const ok = await householdStore.queueTriageIntake({
        uid: u.uid,
        idToken,
        rawInput,
        sourceType,
        fallbackDate: selectedDate,
      });
      if (!ok) {
        onToast('Could not parse intake text. Please try again.');
        return;
      }
      onQueuedTriage();
      onToast('Queued in Triage Firewall for your review.');
    },

    resolveDiff: async (
      diff: TriageDiff,
      resolution: 'approved' | 'merged' | 'dismissed',
      targetEventId?: string
    ) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const targetEvent = targetEventId ? events.find((e) => e.id === targetEventId) : undefined;
      await householdStore.resolveTriageDiff({ uid: u.uid, diff, resolution, targetEvent });
      onToast(
        resolution === 'approved'
          ? 'Approved and added to your board.'
          : resolution === 'merged'
          ? 'Merged into existing event.'
          : 'Dismissed from Triage.'
      );
    },

    saveReminderPrefs: async (updated: Omit<ReminderPreferences, 'id' | 'ownerId' | 'updatedAt'>) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.saveReminderPrefs(u.uid, updated);
      onToast('Reminder preferences saved.');
    },
  };
}
