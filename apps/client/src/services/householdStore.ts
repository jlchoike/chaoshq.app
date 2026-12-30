import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { buildSampleData } from '../sampleData';
import type {
  HouseholdContact,
  HouseholdEvent,
  HouseholdTask,
  LogisticsChip,
  ReminderPreferences,
  TriageDiff,
  TriageSourceType,
} from '../types';
import {
  serializeEventForFirestore,
  serializeReminderPrefsForFirestore,
  serializeTaskForFirestore,
  serializeTriageDiffForCreate,
  type PurgeUndoSnapshot,
} from './accountReset';
import { normalizeContactDraft, type ContactDraft } from './contactsDomain';
import { mergeDiffIntoEvent, toggleChipInList } from './householdDomain';

export interface HouseholdSubscriptions {
  onEvents: (events: HouseholdEvent[]) => void;
  onTasks: (tasks: HouseholdTask[]) => void;
  onTriageDiffs: (diffs: TriageDiff[]) => void;
  onReminderPrefs: (prefs: ReminderPreferences) => void;
}

/**
 * Deep module encapsulating all Firestore persistence, ownership stamping,
 * error reporting, and Triage Firewall invariants behind a narrow domain API.
 */
export const householdStore = {
  subscribe(uid: string, handlers: HouseholdSubscriptions): Unsubscribe {
    const unsubEvents = onSnapshot(
      query(collection(db, 'events'), where('ownerId', '==', uid)),
      (snap) =>
        handlers.onEvents(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HouseholdEvent, 'id'>) }))
        ),
      (err) => handleFirestoreError(err, OperationType.LIST, 'events')
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'tasks'), where('ownerId', '==', uid)),
      (snap) =>
        handlers.onTasks(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HouseholdTask, 'id'>) }))
        ),
      (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
    );

    const unsubDiffs = onSnapshot(
      query(collection(db, 'triage_diffs'), where('ownerId', '==', uid)),
      (snap) =>
        handlers.onTriageDiffs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TriageDiff, 'id'>) }))
        ),
      (err) => handleFirestoreError(err, OperationType.LIST, 'triage_diffs')
    );

    const unsubPrefs = onSnapshot(
      query(collection(db, 'reminder_prefs'), where('ownerId', '==', uid)),
      (snap) => {
        if (!snap.empty) {
          const first = snap.docs[0];
          handlers.onReminderPrefs({
            id: first.id,
            ...(first.data() as Omit<ReminderPreferences, 'id'>),
          });
        } else {
          handlers.onReminderPrefs(buildSampleData(uid).reminderPrefs);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reminder_prefs')
    );

    return () => {
      unsubEvents();
      unsubTasks();
      unsubDiffs();
      unsubPrefs();
    };
  },

  async createEvent(
    uid: string,
    draft: Omit<HouseholdEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ): Promise<void> {
    const now = new Date().toISOString();
    const payload: Record<string, unknown> = {
      ...draft,
      ownerId: uid,
      createdAt: now,
      updatedAt: now,
    };
    if (draft.planOwner === undefined) delete payload.planOwner;
    if (draft.participants === undefined) delete payload.participants;
    if (draft.riders === undefined) delete payload.riders;
    if (draft.groupTag === undefined) delete payload.groupTag;
    try {
      await addDoc(collection(db, 'events'), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'events');
    }
  },

  async updateEvent(
    eventId: string,
    patch: Pick<
      HouseholdEvent,
      'title' | 'date' | 'startTime' | 'endTime' | 'location' | 'category' | 'visibility' | 'notes' | 'planOwner' | 'participants'
    >
  ): Promise<void> {
    try {
      const cleanPatch: Record<string, unknown> = {
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      if (patch.planOwner === undefined) delete cleanPatch.planOwner;
      if (patch.participants === undefined) delete cleanPatch.participants;
      await updateDoc(doc(db, 'events', eventId), cleanPatch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${eventId}`);
    }
  },

  async updateEventPeople(
    eventId: string,
    planOwner: string,
    participants: string[]
  ): Promise<void> {
    const cleanOwner = planOwner.trim().slice(0, 60);
    const seen = new Set<string>();
    const cleanParticipants: string[] = [];
    for (const raw of participants) {
      const trimmed = raw.trim().slice(0, 60);
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      cleanParticipants.push(trimmed);
      if (cleanParticipants.length >= 20) break;
    }
    try {
      await updateDoc(doc(db, 'events', eventId), {
        planOwner: cleanOwner,
        participants: cleanParticipants,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${eventId}`);
    }
  },

  async deleteEvent(eventId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'events', eventId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${eventId}`);
    }
  },

  async toggleEventChip(
    event: HouseholdEvent,
    chipId: string,
    fallbackAssignee: string
  ): Promise<void> {
    const nextChips = toggleChipInList(event.logisticsChips, chipId, fallbackAssignee);
    try {
      await updateDoc(doc(db, 'events', event.id), {
        logisticsChips: nextChips,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${event.id}`);
    }
  },

  async attachEventChip(event: HouseholdEvent, chip: Omit<LogisticsChip, 'id'>): Promise<void> {
    try {
      await updateDoc(doc(db, 'events', event.id), {
        logisticsChips: [...event.logisticsChips, { ...chip, id: `chip-${Date.now()}` }],
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${event.id}`);
    }
  },

  async toggleEventRider(event: HouseholdEvent, riderName: string): Promise<void> {
    const updated = (event.riders || []).map((r) =>
      r.name === riderName ? { ...r, riding: !r.riding } : r
    );
    try {
      await updateDoc(doc(db, 'events', event.id), {
        riders: updated,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${event.id}`);
    }
  },

  async createTask(
    uid: string,
    draft: Omit<HouseholdTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ): Promise<void> {
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'tasks'), {
        ...draft,
        ownerId: uid,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'tasks');
    }
  },

  async toggleTask(task: HouseholdTask): Promise<void> {
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        completed: !task.completed,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  },

  async deleteTask(taskId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'tasks', taskId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`);
    }
  },

  async clearAllTasks(tasks: HouseholdTask[]): Promise<number> {
    let deleted = 0;
    try {
      for (const task of tasks) {
        await deleteDoc(doc(db, 'tasks', task.id));
        deleted += 1;
      }
      return deleted;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'tasks');
    }
  },

  async queueTriageIntake(params: {
    uid: string;
    idToken: string;
    rawInput: string;
    sourceType: TriageSourceType;
    fallbackDate: string;
  }): Promise<boolean> {
    const res = await fetch('/v1/intake/parse', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({ rawInput: params.rawInput, sourceType: params.sourceType }),
    });
    if (!res.ok) return false;

    const { parsed } = await res.json();
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'triage_diffs'), {
        ownerId: params.uid,
        sourceType: params.sourceType,
        rawInput: params.rawInput.slice(0, 2000),
        actionType: parsed.actionType || 'create_event',
        status: 'pending',
        proposedTitle: parsed.proposedTitle || 'New Candidate Event',
        proposedDate: parsed.proposedDate || params.fallbackDate,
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
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'triage_diffs');
    }
  },

  async queuePhotoIntake(params: {
    uid: string;
    idToken: string;
    imageBase64: string;
    mimeType: string;
    fileName: string;
    sourceType: TriageSourceType;
    hintMonth?: string;
    rawNote?: string;
    fallbackDate: string;
  }): Promise<{ count: number; usedVision: boolean; warning?: string }> {
    const res = await fetch('/v1/intake/parse-photo', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({
        imageBase64: params.imageBase64,
        mimeType: params.mimeType,
        fileName: params.fileName,
        sourceType: params.sourceType,
        hintMonth: params.hintMonth || '',
        rawNote: params.rawNote || '',
      }),
    });
    if (!res.ok) {
      return { count: 0, usedVision: false, warning: 'Could not upload that photo — please try again.' };
    }

    const payload = (await res.json()) as {
      items?: Array<{
        actionType?: string;
        proposedTitle?: string;
        proposedDate?: string;
        proposedStartTime?: string;
        proposedEndTime?: string;
        proposedLocation?: string;
        proposedCategory?: HouseholdEvent['category'];
        proposedChips?: LogisticsChip[];
        confidence?: number;
      }>;
      usedVision?: boolean;
      warning?: string;
    };
    const items = Array.isArray(payload.items) ? payload.items : [];
    if (items.length === 0) {
      return {
        count: 0,
        usedVision: Boolean(payload.usedVision),
        warning: payload.warning || 'No calendar dates were found in that photo.',
      };
    }

    const now = new Date().toISOString();
    const rawSummary = `Photo: ${params.fileName}${params.hintMonth ? ` (${params.hintMonth})` : ''}`;
    const drafts: Omit<TriageDiff, 'id'>[] = items.map((item) => ({
      ownerId: params.uid,
      sourceType: params.sourceType,
      rawInput: (params.rawNote?.trim() ? `${rawSummary} — ${params.rawNote.trim()}` : rawSummary).slice(0, 2000),
      actionType: (item.actionType as TriageDiff['actionType']) || 'create_event',
      status: 'pending',
      proposedTitle: item.proposedTitle || 'New Family Plan',
      proposedDate: item.proposedDate || params.fallbackDate,
      proposedStartTime: item.proposedStartTime || '09:00',
      proposedEndTime: item.proposedEndTime || '10:00',
      proposedLocation: item.proposedLocation || '',
      proposedCategory: item.proposedCategory || 'family',
      proposedChips: Array.isArray(item.proposedChips) ? item.proposedChips : [],
      targetEventId: '',
      confidence: typeof item.confidence === 'number' ? item.confidence : 0.85,
      createdAt: now,
      resolvedAt: '',
    }));

    const count = await this.enqueueTriageDrafts(drafts);
    return {
      count,
      usedVision: Boolean(payload.usedVision),
      warning: payload.warning,
    };
  },

  async approveAllPendingDiffs(params: { uid: string; diffs: TriageDiff[] }): Promise<number> {
    const pending = params.diffs.filter((d) => d.status === 'pending');
    let added = 0;
    for (const diff of pending) {
      await this.resolveTriageDiff({ uid: params.uid, diff, resolution: 'approved' });
      added += 1;
    }
    return added;
  },

  async resolveTriageDiff(params: {
    uid: string;
    diff: TriageDiff;
    resolution: 'approved' | 'merged' | 'dismissed';
    targetEvent?: HouseholdEvent;
  }): Promise<void> {
    const now = new Date().toISOString();
    try {
      if (params.resolution === 'approved') {
        await addDoc(collection(db, 'events'), {
          ownerId: params.uid,
          title: params.diff.proposedTitle,
          date: params.diff.proposedDate,
          startTime: params.diff.proposedStartTime,
          endTime: params.diff.proposedEndTime,
          location: params.diff.proposedLocation,
          category: params.diff.proposedCategory,
          visibility: 'family_shared',
          source: params.diff.sourceType === 'paper_snapshot' ? 'paper' : params.diff.sourceType,
          logisticsChips: params.diff.proposedChips || [],
          notes: `Approved from Triage (${params.diff.sourceType})`,
          createdAt: now,
          updatedAt: now,
        });
      } else if (params.resolution === 'merged' && params.targetEvent) {
        const merged = mergeDiffIntoEvent(params.targetEvent, params.diff, now);
        await updateDoc(doc(db, 'events', params.targetEvent.id), merged);
      }

      await updateDoc(doc(db, 'triage_diffs', params.diff.id), {
        status: params.resolution,
        resolvedAt: now,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `triage_diffs/${params.diff.id}`);
    }
  },

  async saveReminderPrefs(
    uid: string,
    updated: Omit<ReminderPreferences, 'id' | 'ownerId' | 'updatedAt'>
  ): Promise<void> {
    try {
      await setDoc(doc(db, 'reminder_prefs', uid), {
        ...updated,
        ownerId: uid,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `reminder_prefs/${uid}`);
    }
  },

  async enqueueTriageDrafts(drafts: Omit<TriageDiff, 'id'>[]): Promise<number> {
    let added = 0;
    try {
      for (const draft of drafts) {
        await addDoc(collection(db, 'triage_diffs'), draft);
        added += 1;
      }
      return added;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'triage_diffs');
    }
  },

  async purgeUserData(uid: string, snapshot: PurgeUndoSnapshot): Promise<void> {
    const deleteRefs = [
      ...snapshot.events.map((ev) => doc(db, 'events', ev.id)),
      ...snapshot.triageDiffs.map((d) => doc(db, 'triage_diffs', d.id)),
      ...(snapshot.scope === 'account' ? snapshot.tasks.map((t) => doc(db, 'tasks', t.id)) : []),
    ];

    try {
      if (snapshot.scope === 'account') {
        const prefRef = doc(db, 'reminder_prefs', uid);
        const prefSnap = await getDoc(prefRef);
        if (prefSnap.exists()) {
          deleteRefs.push(prefRef);
        }
      }

      const CHUNK_SIZE = 400;
      for (let i = 0; i < deleteRefs.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        for (const ref of deleteRefs.slice(i, i + CHUNK_SIZE)) {
          batch.delete(ref);
        }
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, snapshot.scope === 'account' ? 'account' : 'events');
    }
  },

  async restorePurgeSnapshot(uid: string, snapshot: PurgeUndoSnapshot): Promise<void> {
    const CHUNK_SIZE = 400;
    type SetOp = { ref: ReturnType<typeof doc>; data: Record<string, unknown> };
    const setOps: SetOp[] = [];

    for (const ev of snapshot.events) {
      setOps.push({
        ref: doc(db, 'events', ev.id),
        data: serializeEventForFirestore(uid, ev),
      });
    }
    for (const task of snapshot.tasks) {
      setOps.push({
        ref: doc(db, 'tasks', task.id),
        data: serializeTaskForFirestore(uid, task),
      });
    }
    for (const diff of snapshot.triageDiffs) {
      setOps.push({
        ref: doc(db, 'triage_diffs', diff.id),
        data: serializeTriageDiffForCreate(uid, diff),
      });
    }
    if (snapshot.reminderPrefs) {
      setOps.push({
        ref: doc(db, 'reminder_prefs', uid),
        data: serializeReminderPrefsForFirestore(uid, snapshot.reminderPrefs),
      });
    }

    try {
      for (let i = 0; i < setOps.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        for (const op of setOps.slice(i, i + CHUNK_SIZE)) {
          batch.set(op.ref, op.data);
        }
        await batch.commit();
      }

      // Restore non-pending triage diff statuses in a second pass to comply with firestore.rules
      const resolvedDiffs = snapshot.triageDiffs.filter(
        (d) => d.status !== 'pending' || Boolean(d.resolvedAt)
      );
      for (let i = 0; i < resolvedDiffs.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        for (const diff of resolvedDiffs.slice(i, i + CHUNK_SIZE)) {
          batch.update(doc(db, 'triage_diffs', diff.id), {
            status: diff.status,
            resolvedAt: diff.resolvedAt || '',
          });
        }
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'restore');
    }
  },

  subscribeContacts(
    householdId: string,
    onContacts: (contacts: HouseholdContact[]) => void
  ): Unsubscribe {
    const colPath = `households/${householdId}/contacts`;
    return onSnapshot(
      collection(db, 'households', householdId, 'contacts'),
      (snap) => {
        onContacts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<HouseholdContact, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, colPath)
    );
  },

  async createContact(
    uid: string,
    householdId: string,
    draft: ContactDraft
  ): Promise<void> {
    const clean = normalizeContactDraft(draft);
    if (!clean.name) return;
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'households', householdId, 'contacts'), {
        ownerId: uid,
        householdId,
        name: clean.name,
        role: clean.role,
        phone: clean.phone,
        email: clean.email,
        notes: clean.notes,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `households/${householdId}/contacts`);
    }
  },

  async updateContact(
    householdId: string,
    contactId: string,
    draft: ContactDraft
  ): Promise<void> {
    const clean = normalizeContactDraft(draft);
    if (!clean.name) return;
    try {
      await updateDoc(doc(db, 'households', householdId, 'contacts', contactId), {
        name: clean.name,
        role: clean.role,
        phone: clean.phone,
        email: clean.email,
        notes: clean.notes,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `households/${householdId}/contacts/${contactId}`
      );
    }
  },

  async deleteContact(householdId: string, contactId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'households', householdId, 'contacts', contactId));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `households/${householdId}/contacts/${contactId}`
      );
    }
  },
};
