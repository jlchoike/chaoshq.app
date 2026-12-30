import { describe, expect, test } from 'bun:test';
import {
  buildPurgeSnapshot,
  formatPurgeSummary,
  getTotalSnapshotItems,
  serializeEventForFirestore,
  serializeReminderPrefsForFirestore,
  serializeTaskForFirestore,
  serializeTriageDiffForCreate,
} from './accountReset';
import type {
  HouseholdEvent,
  HouseholdTask,
  ReminderPreferences,
  TriageDiff,
} from '../types';

const sampleOwnedEvent: HouseholdEvent = {
  id: 'ev-1',
  ownerId: 'user-1',
  title: 'Soccer Practice',
  date: '2026-12-30',
  startTime: '17:00',
  endTime: '18:30',
  location: 'West Park',
  category: 'sports',
  visibility: 'family_shared',
  source: 'ics',
  logisticsChips: [{ id: 'c1', type: 'driver', label: 'Drive', assignee: 'Jamie', claimed: true }],
  riders: [{ name: 'Maya', riding: true }],
  planOwner: 'Jamie',
  participants: ['Maya'],
  notes: 'Bring cleats',
  groupTag: 'soccer-fall',
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt: '2026-12-20T10:00:00Z',
};

const sampleFollowedEvent: HouseholdEvent = {
  ...sampleOwnedEvent,
  id: 'ev-shared',
  ownerId: 'shared',
  sharedToken: 'tok-123',
  sharedGroupLabel: 'Carpool',
  canManageShared: false,
};

const sampleTask: HouseholdTask = {
  id: 't-1',
  ownerId: 'user-1',
  title: 'Pack cleats',
  dueDate: '2026-12-30',
  dueTime: '16:00',
  eventId: 'ev-1',
  relativeOffsetMinutes: 60,
  completed: false,
  assignee: 'Jamie',
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt: '2026-12-20T10:00:00Z',
};

const sampleApprovedDiff: TriageDiff = {
  id: 'd-1',
  ownerId: 'user-1',
  sourceType: 'ics',
  rawInput: 'Google Calendar: Soccer Practice',
  actionType: 'create_event',
  status: 'approved',
  proposedTitle: 'Soccer Practice',
  proposedDate: '2026-12-30',
  proposedStartTime: '17:00',
  proposedEndTime: '18:30',
  proposedLocation: 'West Park',
  proposedCategory: 'sports',
  proposedChips: [],
  targetEventId: '',
  confidence: 0.98,
  createdAt: '2026-12-20T09:00:00Z',
  resolvedAt: '2026-12-20T10:00:00Z',
};

const samplePrefs: ReminderPreferences = {
  id: 'user-1',
  ownerId: 'user-1',
  timezone: 'America/Detroit',
  quietStart: '21:30',
  quietEnd: '06:30',
  morningDigestTime: '07:15',
  leadMinutes: 30,
  logisticsNudges: true,
  triageSummaryEnabled: true,
  updatedAt: '2026-12-20T08:00:00Z',
};

describe('accountReset snapshot & serialization', () => {
  test('calendars scope captures owned events and triage diffs but excludes shared events, tasks, and prefs', () => {
    const snap = buildPurgeSnapshot({
      uid: 'user-1',
      scope: 'calendars',
      events: [sampleOwnedEvent, sampleFollowedEvent],
      triageDiffs: [sampleApprovedDiff],
      tasks: [sampleTask],
      reminderPrefs: samplePrefs,
      nowIso: '2026-12-30T00:00:00Z',
    });

    expect(snap.scope).toBe('calendars');
    expect(snap.events).toHaveLength(1);
    expect(snap.events[0].id).toBe('ev-1');
    expect(snap.triageDiffs).toHaveLength(1);
    expect(snap.tasks).toHaveLength(0);
    expect(snap.reminderPrefs).toBeNull();
    expect(snap.counts).toEqual({
      events: 1,
      triageDiffs: 1,
      tasks: 0,
      reminderPrefsReset: false,
    });
    expect(getTotalSnapshotItems(snap.counts)).toBe(2);
    expect(formatPurgeSummary(snap.counts, 'calendars')).toBe(
      '1 calendar plan and 1 inbox item'
    );
  });

  test('account scope captures owned events, triage diffs, tasks, and reminder prefs', () => {
    const snap = buildPurgeSnapshot({
      uid: 'user-1',
      scope: 'account',
      events: [sampleOwnedEvent, sampleFollowedEvent],
      triageDiffs: [sampleApprovedDiff],
      tasks: [sampleTask],
      reminderPrefs: samplePrefs,
      nowIso: '2026-12-30T00:00:00Z',
    });

    expect(snap.events).toHaveLength(1);
    expect(snap.triageDiffs).toHaveLength(1);
    expect(snap.tasks).toHaveLength(1);
    expect(snap.reminderPrefs?.timezone).toBe('America/Detroit');
    expect(getTotalSnapshotItems(snap.counts)).toBe(4);
    expect(formatPurgeSummary(snap.counts, 'account')).toBe(
      '1 calendar plan, 1 inbox item, 1 reminder, and Heads-Up settings'
    );
  });

  test('serializeEventForFirestore strips id and shared metadata while preserving optional fields', () => {
    const payload = serializeEventForFirestore('user-1', {
      ...sampleOwnedEvent,
      sharedToken: 'should-strip',
      sharedGroupLabel: 'should-strip',
      canManageShared: true,
    });

    expect(payload.id).toBeUndefined();
    expect(payload.sharedToken).toBeUndefined();
    expect(payload.sharedGroupLabel).toBeUndefined();
    expect(payload.canManageShared).toBeUndefined();
    expect(payload.ownerId).toBe('user-1');
    expect(payload.planOwner).toBe('Jamie');
    expect(payload.participants).toEqual(['Maya']);
    expect(payload.groupTag).toBe('soccer-fall');
  });

  test('serializeTriageDiffForCreate enforces pending status and empty resolvedAt for firestore.rules', () => {
    const payload = serializeTriageDiffForCreate('user-1', sampleApprovedDiff);
    expect(payload.status).toBe('pending');
    expect(payload.resolvedAt).toBe('');
    expect(payload.ownerId).toBe('user-1');
    expect(payload.id).toBeUndefined();
  });

  test('serializeTaskForFirestore and serializeReminderPrefsForFirestore produce clean Firestore payloads', () => {
    const taskPayload = serializeTaskForFirestore('user-1', sampleTask);
    expect(taskPayload.id).toBeUndefined();
    expect(taskPayload.ownerId).toBe('user-1');
    expect(taskPayload.eventId).toBe('ev-1');

    const prefsPayload = serializeReminderPrefsForFirestore('user-1', samplePrefs);
    expect(prefsPayload.id).toBeUndefined();
    expect(prefsPayload.ownerId).toBe('user-1');
    expect(prefsPayload.leadMinutes).toBe(30);
  });
});
