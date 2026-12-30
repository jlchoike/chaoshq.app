import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGooglePopup, signOutUser } from '../firebase';
import { buildSampleData } from '../sampleData';
import type { WorkspaceMutationRequest } from '../components/WorkspaceConfirmModal';
import {
  clearAccessToken,
  getAccessToken,
  hasValidAccessToken,
  revokeAccessToken,
} from '../services/googleAuth';
import { householdStore } from '../services/householdStore';
import {
  buildPurgeSnapshot,
  clearUndoSnapshot,
  formatPurgeSummary,
  getTotalSnapshotItems,
  loadUndoSnapshot,
  saveUndoSnapshot,
  type PurgeScope,
  type PurgeUndoSnapshot,
} from '../services/accountReset';
import {
  mapGoogleEventToTriageDraft,
  mapGoogleTaskToHouseholdTask,
  pullGoogleCalendarEvents,
  pullGoogleTasks,
  pushEventToGoogleCalendar,
  pushTaskToGoogleTasks,
} from '../services/workspaceSync';
import type {
  HouseholdContact,
  HouseholdEvent,
  HouseholdTask,
  LogisticsChip,
  ReminderPreferences,
  TriageDiff,
  TriageSourceType,
} from '../types';
import type { ContactDraft } from '../services/contactsDomain';

export function useHousehold(
  selectedDate: string,
  onToast: (msg: string, action?: { label: string; onPress: () => void }) => void,
  onQueuedTriage: () => void
) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsExternalBrowser, setNeedsExternalBrowser] = useState(false);

  const [workspaceAuthorized, setWorkspaceAuthorized] = useState(false);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [pendingMutation, setPendingMutation] = useState<WorkspaceMutationRequest | null>(null);
  const [lastPurgeUndo, setLastPurgeUndo] = useState<PurgeUndoSnapshot | null>(null);
  const [purgeBusy, setPurgeBusy] = useState(false);

  const defaultPrefs = useMemo(() => buildSampleData('preview').reminderPrefs, []);
  const [events, setEvents] = useState<HouseholdEvent[]>([]);
  const [followedEvents, setFollowedEvents] = useState<HouseholdEvent[]>([]);
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [householdMembers, setHouseholdMembers] = useState<
    { uid: string; name: string; email: string; role: string }[]
  >([]);
  const [contacts, setContacts] = useState<HouseholdContact[]>([]);
  const [tasks, setTasks] = useState<HouseholdTask[]>([]);
  const [triageDiffs, setTriageDiffs] = useState<TriageDiff[]>([]);
  const [reminderPrefs, setReminderPrefs] = useState<ReminderPreferences>(defaultPrefs);

  const loadHouseholdMembers = async (u: User) => {
    try {
      const idToken = await u.getIdToken();
      const qs = new URLSearchParams({
        name: u.displayName || '',
        email: u.email || '',
      });
      const res = await fetch(`/v1/household?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        household?: {
          id?: string;
          members?: { uid: string; name: string; email: string; role: string }[];
        };
      };
      if (body.household?.id) {
        setHouseholdId(body.household.id);
      }
      if (Array.isArray(body.household?.members)) {
        setHouseholdMembers(body.household.members);
      }
    } catch {
      // Offline or server unavailable
    }
  };

  const loadFollowedEvents = async (u: User) => {
    try {
      const idToken = await u.getIdToken();
      const res = await fetch('/v1/shared-groups/events', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        events?: {
          id: string;
          title: string;
          date: string;
          startTime: string;
          endTime: string;
          location: string;
          category: HouseholdEvent['category'];
          groupTag?: string;
          logisticsChips?: LogisticsChip[];
          riders?: HouseholdEvent['riders'];
          planOwner?: string;
          participants?: string[];
          shareToken: string;
          groupLabel: string;
          canManage: boolean;
        }[];
      };
      const mapped: HouseholdEvent[] = (body.events || []).map((item) => ({
        id: item.id,
        ownerId: 'shared',
        title: item.title,
        date: item.date,
        startTime: item.startTime,
        endTime: item.endTime,
        location: item.location || '',
        category: item.category || 'school',
        visibility: 'family_shared',
        source: 'manual',
        logisticsChips: item.logisticsChips || [],
        riders: item.riders || [],
        planOwner: item.planOwner || '',
        participants: item.participants || [],
        notes: '',
        groupTag: item.groupTag,
        sharedToken: item.shareToken,
        sharedGroupLabel: item.groupLabel,
        canManageShared: item.canManage,
        createdAt: '',
        updatedAt: '',
      }));
      setFollowedEvents(mapped);
    } catch {
      // Offline or server unavailable
    }
  };

  useEffect(() => {
    let unsubData: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubData?.();
      unsubData = null;
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        clearAccessToken();
        setWorkspaceAuthorized(false);
        setFollowedEvents([]);
        setHouseholdId(null);
        setHouseholdMembers([]);
        setLastPurgeUndo(null);
        const preview = buildSampleData('preview');
        setEvents(preview.events);
        setTasks(preview.tasks);
        setTriageDiffs(preview.triageDiffs);
        setReminderPrefs(preview.reminderPrefs);
        setContacts(preview.contacts);
        return;
      }

      // Signed-in users start cleanly from their real Firestore data (never sample data)
      setEvents([]);
      setTasks([]);
      setTriageDiffs([]);
      setFollowedEvents([]);
      setContacts([]);
      setHouseholdId(currentUser.uid);
      setLastPurgeUndo(loadUndoSnapshot(currentUser.uid));
      setAuthError(null);
      setNeedsExternalBrowser(false);
      unsubData = householdStore.subscribe(currentUser.uid, {
        onEvents: setEvents,
        onTasks: setTasks,
        onTriageDiffs: setTriageDiffs,
        onReminderPrefs: setReminderPrefs,
      });
      void loadFollowedEvents(currentUser);
      void loadHouseholdMembers(currentUser);
    });

    return () => {
      unsubData?.();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!user || !householdId) return;
    const unsub = householdStore.subscribeContacts(householdId, setContacts);
    return () => unsub();
  }, [user, householdId]);

  const mergedEvents = useMemo(() => {
    if (followedEvents.length === 0) return events;
    const seen = new Set(events.map((e) => e.id));
    const extras = followedEvents.filter((e) => !seen.has(e.id));
    return [...events, ...extras].sort((a, b) =>
      a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)
    );
  }, [events, followedEvents]);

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

  const handleWorkspaceFailure = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    setWorkspaceAuthorized(hasValidAccessToken());
    setWorkspaceError(msg);
  };

  const pullFromGoogleCalendarInternal = async (options?: { skipExistingCheck?: boolean }) => {
    const u = await ensureSignedIn();
    if (!u) return;
    setWorkspaceError(null);
    setWorkspaceBusy(true);
    try {
      const items = await pullGoogleCalendarEvents(14);
      setWorkspaceAuthorized(hasValidAccessToken());
      const nowIso = new Date().toISOString();
      const existingTitles = options?.skipExistingCheck
        ? new Set<string>()
        : new Set([
            ...events.map((e) => `${e.date}|${e.title}`),
            ...triageDiffs.map((d) => `${d.proposedDate}|${d.proposedTitle}`),
          ]);
      const drafts = items
        .map((item) => mapGoogleEventToTriageDraft(item, u.uid, nowIso))
        .filter((d) => !existingTitles.has(`${d.proposedDate}|${d.proposedTitle}`));

      if (drafts.length === 0) {
        onToast('Google Calendar is up to date — nothing new for your Inbox.');
        return;
      }
      const added = await householdStore.enqueueTriageDrafts(drafts);
      onQueuedTriage();
      onToast(`Dropped ${added} Google Calendar ${added === 1 ? 'plan' : 'plans'} into your Inbox.`);
    } catch (err) {
      handleWorkspaceFailure(err);
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const undoPurgeInternal = async (explicitSnapshot?: PurgeUndoSnapshot | null): Promise<boolean> => {
    const u = await ensureSignedIn();
    if (!u) return false;
    const target = explicitSnapshot ?? lastPurgeUndo;
    if (!target || target.uid !== u.uid) return false;

    setPurgeBusy(true);
    try {
      await householdStore.restorePurgeSnapshot(u.uid, target);
      clearUndoSnapshot(u.uid);
      setLastPurgeUndo(null);
      onToast(`Restored ${formatPurgeSummary(target.counts, target.scope)}.`);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not restore your previous data.';
      onToast(msg);
      return false;
    } finally {
      setPurgeBusy(false);
    }
  };

  const runPurge = async (
    scope: PurgeScope,
    options?: { reimportAfter?: boolean }
  ): Promise<boolean> => {
    const u = await ensureSignedIn();
    if (!u) return false;

    const snapshot = buildPurgeSnapshot({
      uid: u.uid,
      scope,
      events,
      triageDiffs,
      tasks,
      reminderPrefs,
    });

    if (getTotalSnapshotItems(snapshot.counts) === 0) {
      if (options?.reimportAfter) {
        await pullFromGoogleCalendarInternal({ skipExistingCheck: true });
      } else {
        onToast(
          scope === 'calendars'
            ? 'Your calendar and Inbox are already empty.'
            : 'Your account data is already clear.'
        );
      }
      return false;
    }

    setPurgeBusy(true);
    try {
      await householdStore.purgeUserData(u.uid, snapshot);
      saveUndoSnapshot(snapshot);
      setLastPurgeUndo(snapshot);
      const summary = formatPurgeSummary(snapshot.counts, scope);
      onToast(
        scope === 'calendars'
          ? `Purged ${summary}. Ready to reimport.`
          : `Cleared ${summary}.`,
        {
          label: 'Undo',
          onPress: () => {
            void undoPurgeInternal(snapshot);
          },
        }
      );
      if (options?.reimportAfter) {
        await pullFromGoogleCalendarInternal({ skipExistingCheck: true });
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not clear your data. Please try again.';
      onToast(msg);
      return false;
    } finally {
      setPurgeBusy(false);
    }
  };

  return {
    user,
    authReady,
    authError,
    needsExternalBrowser,
    workspaceAuthorized,
    workspaceBusy,
    workspaceError,
    pendingMutation,
    events: mergedEvents,
    ownedEventsCount: events.length,
    householdId,
    householdMembers,
    contacts,
    tasks,
    triageDiffs,
    reminderPrefs,
    lastPurgeUndo,
    purgeBusy,

    refreshHousehold: async () => {
      if (auth.currentUser) {
        await loadHouseholdMembers(auth.currentUser);
      }
    },

    createContact: async (draft: ContactDraft) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const targetHouseholdId = householdId || u.uid;
      await householdStore.createContact(u.uid, targetHouseholdId, draft);
      onToast(`Saved "${draft.name.trim()}" to Contacts.`);
    },

    updateContact: async (contactId: string, draft: ContactDraft) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const targetHouseholdId = householdId || u.uid;
      await householdStore.updateContact(targetHouseholdId, contactId, draft);
      onToast(`Updated "${draft.name.trim()}".`);
    },

    deleteContact: async (contactId: string, contactName?: string) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const targetHouseholdId = householdId || u.uid;
      await householdStore.deleteContact(targetHouseholdId, contactId);
      onToast(contactName ? `Removed "${contactName}" from Contacts.` : 'Contact removed.');
    },

    dismissWorkspaceError: () => setWorkspaceError(null),

    signIn: async () => {
      const res = await signInWithGooglePopup();
      if (!res.ok) {
        if (res.needsExternalBrowser) setNeedsExternalBrowser(true);
        if (res.error) setAuthError(res.error);
      } else {
        onToast('Signed in with Google.');
      }
    },
    signOut: async () => {
      revokeAccessToken();
      setWorkspaceAuthorized(false);
      await signOutUser();
    },

    authorizeWorkspace: async () => {
      setWorkspaceError(null);
      setWorkspaceBusy(true);
      try {
        await getAccessToken({ interactive: true });
        setWorkspaceAuthorized(true);
        onToast('Connected to Google Calendar & Tasks.');
      } catch (err) {
        handleWorkspaceFailure(err);
      } finally {
        setWorkspaceBusy(false);
      }
    },

    pullFromGoogleCalendar: () => pullFromGoogleCalendarInternal(),

    purgeCalendars: (options?: { reimportAfter?: boolean }) =>
      runPurge('calendars', options),

    purgeAccountData: () => runPurge('account'),

    undoLastPurge: () => undoPurgeInternal(),

    dismissPurgeUndo: () => {
      if (user) clearUndoSnapshot(user.uid);
      setLastPurgeUndo(null);
    },

    pullFromGoogleTasks: async () => {
      const u = await ensureSignedIn();
      if (!u) return;
      setWorkspaceError(null);
      setWorkspaceBusy(true);
      try {
        const items = await pullGoogleTasks();
        setWorkspaceAuthorized(hasValidAccessToken());
        const nowIso = new Date().toISOString();
        const existingTitles = new Set(tasks.map((t) => t.title.toLowerCase()));
        let added = 0;
        for (const item of items) {
          const mapped = mapGoogleTaskToHouseholdTask(item, u.uid, selectedDate, nowIso);
          if (!existingTitles.has(mapped.title.toLowerCase())) {
            const { ownerId: _o, createdAt: _c, updatedAt: _u, ...draft } = mapped;
            await householdStore.createTask(u.uid, draft);
            added += 1;
          }
        }
        onToast(
          added > 0
            ? `Brought in ${added} ${added === 1 ? 'reminder' : 'reminders'} from Google Tasks.`
            : 'Google Tasks is already up to date.'
        );
      } catch (err) {
        handleWorkspaceFailure(err);
      } finally {
        setWorkspaceBusy(false);
      }
    },

    requestPushEventToCalendar: (event: HouseholdEvent) => {
      setWorkspaceError(null);
      setPendingMutation({
        actionLabel: 'Add to Google Calendar',
        targetTitle: `${event.title} (${event.date} ${event.startTime}–${event.endTime})`,
        affectedCount: 1,
        detail:
          'This adds the plan (along with who’s got pickup, driving, or snacks) to your primary Google Calendar.',
        onConfirm: async () => {
          await pushEventToGoogleCalendar(event, reminderPrefs.timezone || 'America/Detroit');
          setWorkspaceAuthorized(hasValidAccessToken());
          onToast(`Added "${event.title}" to Google Calendar.`);
        },
      });
    },

    requestPushTaskToGoogleTasks: (task: HouseholdTask) => {
      setWorkspaceError(null);
      setPendingMutation({
        actionLabel: 'Add to Google Tasks',
        targetTitle: task.title,
        affectedCount: 1,
        detail:
          'This adds the reminder to your default Google Tasks list, keeping any reminder time note attached.',
        onConfirm: async () => {
          await pushTaskToGoogleTasks(task);
          setWorkspaceAuthorized(hasValidAccessToken());
          onToast(`Added "${task.title}" to Google Tasks.`);
        },
      });
    },

    confirmWorkspaceMutation: async () => {
      if (!pendingMutation) return;
      setWorkspaceBusy(true);
      try {
        await pendingMutation.onConfirm();
        setPendingMutation(null);
      } catch (err) {
        handleWorkspaceFailure(err);
        setPendingMutation(null);
      } finally {
        setWorkspaceBusy(false);
      }
    },

    cancelWorkspaceMutation: () => setPendingMutation(null),

    createEvent: async (draft: Omit<HouseholdEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.createEvent(u.uid, draft);
      onToast('Added to your family calendar.');
    },

    updateEvent: async (
      eventId: string,
      patch: Pick<
        HouseholdEvent,
        'title' | 'date' | 'startTime' | 'endTime' | 'location' | 'category' | 'visibility' | 'notes' | 'planOwner' | 'participants'
      >
    ) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.updateEvent(eventId, patch);
      onToast('Updated plan.');
    },

    updateEventPeople: async (
      eventId: string,
      planOwner: string,
      participants: string[]
    ) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.updateEventPeople(eventId, planOwner, participants);
      onToast('Updated plan owner & participants.');
    },

    deleteEvent: async (eventId: string) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const existing = events.find((e) => e.id === eventId);
      await householdStore.deleteEvent(eventId);
      if (existing) {
        const {
          id: _id,
          ownerId: _ownerId,
          createdAt: _createdAt,
          updatedAt: _updatedAt,
          sharedToken: _sharedToken,
          sharedGroupLabel: _sharedGroupLabel,
          ...rest
        } = existing;
        onToast(`Removed "${existing.title}".`, {
          label: 'Undo',
          onPress: () => {
            void householdStore.createEvent(u.uid, rest).then(() => {
              onToast(`Restored "${existing.title}".`);
            });
          },
        });
      } else {
        onToast('Removed from calendar.');
      }
    },

    toggleChip: async (event: HouseholdEvent, chipId: string) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const firstName = u.displayName?.split(' ')[0] || 'Me';
      if (event.sharedToken) {
        const chip = event.logisticsChips.find((c) => c.id === chipId);
        if (!chip) return;
        const res = await fetch(
          `/v1/share/${encodeURIComponent(event.sharedToken)}/chips/${encodeURIComponent(chipId)}/claim`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ guestName: firstName, unclaim: chip.claimed }),
          }
        );
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          onToast(body.error || 'Could not update that shared spot.');
          return;
        }
        await loadFollowedEvents(u);
        return;
      }
      await householdStore.toggleEventChip(event, chipId, firstName);
    },

    addChip: async (event: HouseholdEvent, chip: Omit<LogisticsChip, 'id'>) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.attachEventChip(event, chip);
      onToast("Added to Who's On It.");
    },

    toggleRider: async (event: HouseholdEvent, riderName: string) => {
      const u = await ensureSignedIn();
      if (!u) return;
      if (event.sharedToken) {
        const rider = (event.riders || []).find((r) => r.name === riderName);
        if (!rider) return;
        const res = await fetch(
          `/v1/share/${encodeURIComponent(event.sharedToken)}/events/${encodeURIComponent(event.id)}/riders`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ riderName: rider.name, riding: !rider.riding }),
          }
        );
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          onToast(body.error || 'Could not update rider status.');
          return;
        }
        await loadFollowedEvents(u);
        return;
      }
      await householdStore.toggleEventRider(event, riderName);
    },

    createTask: async (draft: Omit<HouseholdTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.createTask(u.uid, draft);
      onToast('Added to Don’t Forget.');
    },

    toggleTask: async (task: HouseholdTask) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.toggleTask(task);
    },

    deleteTask: async (taskId: string) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const existing = tasks.find((t) => t.id === taskId);
      await householdStore.deleteTask(taskId);
      if (existing) {
        const {
          id: _id,
          ownerId: _ownerId,
          createdAt: _createdAt,
          updatedAt: _updatedAt,
          ...rest
        } = existing;
        onToast(`Removed "${existing.title}".`, {
          label: 'Undo',
          onPress: () => {
            void householdStore.createTask(u.uid, rest).then(() => {
              onToast(`Restored "${existing.title}".`);
            });
          },
        });
      } else {
        onToast('Removed reminder.');
      }
    },

    clearAllTasks: async () => {
      const u = await ensureSignedIn();
      if (!u) return;
      const count = await householdStore.clearAllTasks(tasks);
      onToast(`Cleared ${count} ${count === 1 ? 'reminder' : 'reminders'}.`);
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
        onToast('Could not read that note — please try again.');
        return;
      }
      onQueuedTriage();
      onToast('Sent to your Inbox for review.');
    },

    ingestPhoto: async (params: {
      imageBase64: string;
      mimeType: string;
      fileName: string;
      sourceType: TriageSourceType;
      hintMonth?: string;
      rawNote?: string;
    }) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const idToken = await u.getIdToken();
      const res = await householdStore.queuePhotoIntake({
        uid: u.uid,
        idToken,
        imageBase64: params.imageBase64,
        mimeType: params.mimeType,
        fileName: params.fileName,
        sourceType: params.sourceType,
        hintMonth: params.hintMonth,
        rawNote: params.rawNote,
        fallbackDate: selectedDate,
      });
      if (res.count > 0) {
        onQueuedTriage();
      }
      if (res.warning) {
        onToast(res.warning);
      } else if (res.count > 0) {
        onToast(`Found ${res.count} ${res.count === 1 ? 'plan' : 'plans'} from your photo — review in Inbox.`);
      } else {
        onToast('No calendar dates were found in that photo.');
      }
    },

    approveAllPendingDiffs: async (pendingDiffs: TriageDiff[]) => {
      const u = await ensureSignedIn();
      if (!u) return;
      const count = await householdStore.approveAllPendingDiffs({ uid: u.uid, diffs: pendingDiffs });
      if (count > 0) {
        onToast(`Added ${count} ${count === 1 ? 'plan' : 'plans'} to your family calendar.`);
      }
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
          ? 'Added to your family calendar.'
          : resolution === 'merged'
          ? 'Updated existing plan.'
          : 'Skipped.'
      );
    },

    saveReminderPrefs: async (updated: Omit<ReminderPreferences, 'id' | 'ownerId' | 'updatedAt'>) => {
      const u = await ensureSignedIn();
      if (!u) return;
      await householdStore.saveReminderPrefs(u.uid, updated);
      onToast('Heads-Up settings saved.');
    },

    launchPlaybook: async (
      plan: {
        groupTag: string;
        shareLabel: string;
        permission: 'view_only' | 'claim_logistics' | 'propose_changes';
        events: Omit<HouseholdEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[];
        tasks: Omit<HouseholdTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[];
      },
      createScopedLink: boolean
    ): Promise<{ sharePath?: string } | null> => {
      const u = await ensureSignedIn();
      if (!u) return null;

      for (const ev of plan.events) {
        await householdStore.createEvent(u.uid, ev);
      }
      for (const t of plan.tasks) {
        await householdStore.createTask(u.uid, t);
      }

      let sharePath: string | undefined;
      if (createScopedLink) {
        try {
          const token = await u.getIdToken();
          const res = await fetch('/v1/magic-links', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              label: plan.shareLabel,
              permission: plan.permission,
              groupTag: plan.groupTag,
              expiresInDays: 45,
            }),
          });
          if (res.ok) {
            const body = (await res.json()) as { sharePath?: string };
            sharePath = body.sharePath;
          }
        } catch {
          // Events are still saved even if link creation failed offline
        }
      }

      onToast(
        `Added ${plan.events.length} ${plan.events.length === 1 ? 'plan' : 'plans'} from "${plan.shareLabel}".`
      );
      return { sharePath };
    },
  };
}
