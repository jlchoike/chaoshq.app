import { describe, expect, test } from 'bun:test';
import {
  buildGoogleCalendarEventPayload,
  buildGoogleTaskPayload,
  mapGoogleEventToTriageDraft,
  mapGoogleTaskToHouseholdTask,
} from './workspaceSync';
import type { HouseholdEvent, HouseholdTask } from '../types';

describe('workspaceSync mappers', () => {
  test('mapGoogleEventToTriageDraft always enforces Triage Firewall pending status', () => {
    const draft = mapGoogleEventToTriageDraft(
      {
        id: 'g-1',
        summary: 'U10 Soccer Tournament',
        location: 'Northville Park',
        start: { dateTime: '2026-12-30T17:30:00-05:00' },
        end: { dateTime: '2026-12-30T19:00:00-05:00' },
      },
      'uid-123',
      '2026-12-28T12:00:00Z'
    );

    expect(draft.status).toBe('pending');
    expect(draft.ownerId).toBe('uid-123');
    expect(draft.proposedTitle).toBe('U10 Soccer Tournament');
    expect(draft.proposedCategory).toBe('sports');
    expect(draft.proposedLocation).toBe('Northville Park');
    expect(draft.resolvedAt).toBe('');
  });

  test('buildGoogleCalendarEventPayload includes logistics chips in description and timezone', () => {
    const ev: HouseholdEvent = {
      id: 'e1',
      ownerId: 'u1',
      title: 'Soccer Practice',
      date: '2026-12-28',
      startTime: '17:30',
      endTime: '18:45',
      location: 'Field 4',
      category: 'sports',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c1', type: 'driver', label: 'Drop-off', assignee: 'Jamie', claimed: true },
        { id: 'c2', type: 'pickup', label: 'Pickup', assignee: '', claimed: false },
      ],
      notes: 'Bring extra water',
      createdAt: '2026-12-28T00:00:00Z',
      updatedAt: '2026-12-28T00:00:00Z',
    };

    const payload = buildGoogleCalendarEventPayload(ev, 'America/Detroit') as {
      summary: string;
      description: string;
      start: { dateTime: string; timeZone: string };
      end: { dateTime: string; timeZone: string };
    };

    expect(payload.summary).toBe('Soccer Practice');
    expect(payload.start.dateTime).toBe('2026-12-28T17:30:00');
    expect(payload.start.timeZone).toBe('America/Detroit');
    expect(payload.description).toContain('Bring extra water');
    expect(payload.description).toContain('[x] driver: Drop-off (Jamie)');
    expect(payload.description).toContain('[ ] pickup: Pickup');
  });

  test('mapGoogleTaskToHouseholdTask and buildGoogleTaskPayload preserve due date and clock fallback note', () => {
    const mapped = mapGoogleTaskToHouseholdTask(
      { id: 'gt-1', title: 'Sign permission slip', due: '2026-12-29T00:00:00.000Z', status: 'needsAction' },
      'uid-1',
      '2026-12-28',
      '2026-12-28T12:00:00Z'
    );
    expect(mapped.dueDate).toBe('2026-12-29');
    expect(mapped.completed).toBe(false);

    const task: HouseholdTask = {
      id: 't1',
      ownerId: 'uid-1',
      title: 'Pack cleats',
      dueDate: '2026-12-28',
      dueTime: '16:45',
      eventId: 'e1',
      relativeOffsetMinutes: 45,
      completed: false,
      assignee: 'Jamie',
      createdAt: '2026-12-28T00:00:00Z',
      updatedAt: '2026-12-28T00:00:00Z',
    };

    const payload = buildGoogleTaskPayload(task) as { title: string; notes: string; due: string };
    expect(payload.title).toBe('Pack cleats');
    expect(payload.notes).toContain('⏰ 16:45');
    expect(payload.notes).toContain('-45m before event');
    expect(payload.due).toBe('2026-12-28T00:00:00.000Z');
  });
});
