import type {
  HouseholdEvent,
  HouseholdTask,
  ReminderPreferences,
  TriageDiff,
} from '../types';

export type PurgeScope = 'calendars' | 'account';

export interface PurgeCounts {
  events: number;
  triageDiffs: number;
  tasks: number;
  reminderPrefsReset: boolean;
}

export interface PurgeUndoSnapshot {
  version: 1;
  id: string;
  uid: string;
  scope: PurgeScope;
  createdAt: string;
  events: HouseholdEvent[];
  triageDiffs: TriageDiff[];
  tasks: HouseholdTask[];
  reminderPrefs: ReminderPreferences | null;
  counts: PurgeCounts;
}

const STORAGE_PREFIX = 'chaoshq_purge_undo_v1_';

function isOwnedEvent(ev: HouseholdEvent, uid: string): boolean {
  return !ev.sharedToken && ev.ownerId === uid;
}

/**
 * Captures an exact, restorable snapshot of the user's owned records before
 * purging calendars (events + inbox history) or blowing away all account data.
 * Shared events followed from other families are intentionally excluded so we
 * never attempt to delete or overwrite another household's records.
 */
export function buildPurgeSnapshot(params: {
  uid: string;
  scope: PurgeScope;
  events: HouseholdEvent[];
  triageDiffs: TriageDiff[];
  tasks: HouseholdTask[];
  reminderPrefs: ReminderPreferences | null;
  nowIso?: string;
}): PurgeUndoSnapshot {
  const nowIso = params.nowIso || new Date().toISOString();
  const ownedEvents = params.events.filter((ev) => isOwnedEvent(ev, params.uid));
  const ownedDiffs = params.triageDiffs.filter((d) => d.ownerId === params.uid);
  const ownedTasks =
    params.scope === 'account'
      ? params.tasks.filter((t) => t.ownerId === params.uid)
      : [];
  const savedPrefs =
    params.scope === 'account' && params.reminderPrefs && params.reminderPrefs.ownerId === params.uid
      ? params.reminderPrefs
      : null;

  return {
    version: 1,
    id: `purge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    uid: params.uid,
    scope: params.scope,
    createdAt: nowIso,
    events: ownedEvents,
    triageDiffs: ownedDiffs,
    tasks: ownedTasks,
    reminderPrefs: savedPrefs,
    counts: {
      events: ownedEvents.length,
      triageDiffs: ownedDiffs.length,
      tasks: ownedTasks.length,
      reminderPrefsReset: savedPrefs !== null,
    },
  };
}

export function getTotalSnapshotItems(counts: PurgeCounts): number {
  return (
    counts.events +
    counts.triageDiffs +
    counts.tasks +
    (counts.reminderPrefsReset ? 1 : 0)
  );
}

export function formatPurgeSummary(counts: PurgeCounts, scope: PurgeScope): string {
  const parts: string[] = [];
  if (counts.events > 0) {
    parts.push(`${counts.events} calendar ${counts.events === 1 ? 'plan' : 'plans'}`);
  }
  if (counts.triageDiffs > 0) {
    parts.push(`${counts.triageDiffs} inbox ${counts.triageDiffs === 1 ? 'item' : 'items'}`);
  }
  if (counts.tasks > 0) {
    parts.push(`${counts.tasks} ${counts.tasks === 1 ? 'reminder' : 'reminders'}`);
  }
  if (counts.reminderPrefsReset) {
    parts.push('Heads-Up settings');
  }
  if (parts.length === 0) {
    return scope === 'calendars' ? 'your calendar data' : 'your account data';
  }
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
}

/**
 * Serializes a HouseholdEvent into a Firestore document payload that strictly
 * satisfies firestore.rules (no client-only keys, no undefined fields).
 */
export function serializeEventForFirestore(
  uid: string,
  ev: HouseholdEvent
): Record<string, unknown> {
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: (ev.title || 'Untitled Plan').slice(0, 140),
    date: ev.date,
    startTime: ev.startTime,
    endTime: ev.endTime,
    location: (ev.location || '').slice(0, 200),
    category: ev.category,
    visibility: ev.visibility,
    source: ev.source,
    logisticsChips: Array.isArray(ev.logisticsChips) ? ev.logisticsChips.slice(0, 20) : [],
    notes: (ev.notes || '').slice(0, 600),
    createdAt: ev.createdAt || now,
    updatedAt: ev.updatedAt || now,
  };
  if (Array.isArray(ev.riders)) payload.riders = ev.riders.slice(0, 15);
  if (typeof ev.planOwner === 'string') payload.planOwner = ev.planOwner.slice(0, 60);
  if (Array.isArray(ev.participants)) payload.participants = ev.participants.slice(0, 20);
  if (typeof ev.groupTag === 'string') payload.groupTag = ev.groupTag.slice(0, 80);
  return payload;
}

export function serializeTaskForFirestore(
  uid: string,
  task: HouseholdTask
): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    ownerId: uid,
    title: (task.title || 'Reminder').slice(0, 160),
    dueDate: task.dueDate,
    dueTime: (task.dueTime || '').slice(0, 10),
    eventId: (task.eventId || '').slice(0, 128),
    relativeOffsetMinutes:
      typeof task.relativeOffsetMinutes === 'number' ? task.relativeOffsetMinutes : null,
    completed: Boolean(task.completed),
    assignee: (task.assignee || '').slice(0, 60),
    createdAt: task.createdAt || now,
    updatedAt: task.updatedAt || now,
  };
}

/**
 * Serializes a TriageDiff for initial Firestore creation.
 * firestore.rules requires status === 'pending' and resolvedAt === '' on create;
 * resolved diffs are then updated to their original status/resolvedAt in a second pass.
 */
export function serializeTriageDiffForCreate(
  uid: string,
  diff: TriageDiff
): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    ownerId: uid,
    sourceType: diff.sourceType,
    rawInput: (diff.rawInput || diff.proposedTitle || 'Restored item').slice(0, 2000),
    actionType: diff.actionType,
    status: 'pending',
    proposedTitle: (diff.proposedTitle || 'Restored Plan').slice(0, 140),
    proposedDate: diff.proposedDate,
    proposedStartTime: diff.proposedStartTime,
    proposedEndTime: diff.proposedEndTime,
    proposedLocation: (diff.proposedLocation || '').slice(0, 200),
    proposedCategory: diff.proposedCategory,
    proposedChips: Array.isArray(diff.proposedChips) ? diff.proposedChips.slice(0, 20) : [],
    targetEventId: (diff.targetEventId || '').slice(0, 128),
    confidence: typeof diff.confidence === 'number' ? Math.max(0, Math.min(1, diff.confidence)) : 0.8,
    createdAt: diff.createdAt || now,
    resolvedAt: '',
  };
}

export function serializeReminderPrefsForFirestore(
  uid: string,
  prefs: ReminderPreferences
): Record<string, unknown> {
  return {
    ownerId: uid,
    timezone: (prefs.timezone || 'America/Detroit').slice(0, 64),
    quietStart: prefs.quietStart,
    quietEnd: prefs.quietEnd,
    morningDigestTime: prefs.morningDigestTime,
    leadMinutes: Math.max(5, Math.min(240, Number(prefs.leadMinutes) || 30)),
    logisticsNudges: Boolean(prefs.logisticsNudges),
    triageSummaryEnabled: Boolean(prefs.triageSummaryEnabled),
    updatedAt: prefs.updatedAt || new Date().toISOString(),
  };
}

export function saveUndoSnapshot(snapshot: PurgeUndoSnapshot): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${snapshot.uid}`, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadUndoSnapshot(uid: string): PurgeUndoSnapshot | null {
  if (!uid || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PurgeUndoSnapshot;
    if (parsed && parsed.version === 1 && parsed.uid === uid && parsed.counts) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearUndoSnapshot(uid: string): void {
  if (!uid || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${uid}`);
  } catch {
    // Ignore storage cleanup errors
  }
}
