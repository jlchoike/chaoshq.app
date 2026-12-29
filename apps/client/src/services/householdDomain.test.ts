import { describe, expect, test } from 'bun:test';
import { mergeDiffIntoEvent, toggleChipInList } from './householdDomain';
import type { HouseholdEvent, LogisticsChip, TriageDiff } from '../types';

describe('householdDomain transitions', () => {
  test('toggleChipInList claims open chip with fallback assignee and clears on unclaim', () => {
    const initial: LogisticsChip[] = [
      { id: 'c1', type: 'pickup', label: 'Pickup', assignee: '', claimed: false },
    ];
    const claimed = toggleChipInList(initial, 'c1', 'Jamie');
    expect(claimed[0].claimed).toBe(true);
    expect(claimed[0].assignee).toBe('Jamie');

    const unclaimed = toggleChipInList(claimed, 'c1', 'Jamie');
    expect(unclaimed[0].claimed).toBe(false);
    expect(unclaimed[0].assignee).toBe('');
  });

  test('mergeDiffIntoEvent updates time/location and preserves existing chips', () => {
    const existing: HouseholdEvent = {
      id: 'e1',
      ownerId: 'u1',
      title: 'Soccer Practice',
      date: '2026-12-28',
      startTime: '17:30',
      endTime: '18:45',
      location: 'Field 4',
      category: 'sports',
      visibility: 'family_shared',
      source: 'ics',
      logisticsChips: [{ id: 'c1', type: 'driver', label: 'Drop-off', assignee: 'Jamie', claimed: true }],
      notes: '',
      createdAt: '2026-12-28T00:00:00Z',
      updatedAt: '2026-12-28T00:00:00Z',
    };

    const diff: TriageDiff = {
      id: 'd1',
      ownerId: 'u1',
      sourceType: 'sms',
      rawInput: 'Moved to Field 6 at 6pm',
      actionType: 'update_event',
      status: 'pending',
      proposedTitle: 'Soccer Practice (Field 6)',
      proposedDate: '2026-12-28',
      proposedStartTime: '18:00',
      proposedEndTime: '19:15',
      proposedLocation: 'Field 6',
      proposedCategory: 'sports',
      proposedChips: [{ id: 'c2', type: 'carpool', label: 'Carpool', assignee: '', claimed: false }],
      targetEventId: 'e1',
      confidence: 0.9,
      createdAt: '2026-12-28T00:00:00Z',
      resolvedAt: '',
    };

    const merged = mergeDiffIntoEvent(existing, diff, '2026-12-28T16:00:00Z');
    expect(merged.startTime).toBe('18:00');
    expect(merged.location).toBe('Field 6');
    expect(merged.logisticsChips).toHaveLength(2);
    expect(merged.updatedAt).toBe('2026-12-28T16:00:00Z');
  });
});
