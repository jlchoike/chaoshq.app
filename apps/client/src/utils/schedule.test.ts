import { describe, expect, test } from 'bun:test';
import {
  addDays,
  formatCopyDayText,
  formatTime12h,
  getWeekStart,
  isWithinQuietHours,
} from './schedule';
import type { HouseholdEvent, HouseholdTask } from '../types';

describe('schedule utilities', () => {
  test('addDays crosses month and year boundaries cleanly', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });

  test('getWeekStart aligns to Monday including when date is Sunday', () => {
    // 2026-12-27 is Sunday -> Monday should be 2026-12-21
    expect(getWeekStart('2026-12-27')).toBe('2026-12-21');
    // 2026-12-28 is Monday -> stays 2026-12-28
    expect(getWeekStart('2026-12-28')).toBe('2026-12-28');
  });

  test('formatTime12h formats midnight, noon, and evening correctly', () => {
    expect(formatTime12h('00:05')).toBe('12:05 AM');
    expect(formatTime12h('12:00')).toBe('12:00 PM');
    expect(formatTime12h('17:45')).toBe('5:45 PM');
  });

  test('isWithinQuietHours handles overnight and same-day windows', () => {
    expect(isWithinQuietHours('22:00', '21:30', '06:30')).toBe(true);
    expect(isWithinQuietHours('06:00', '21:30', '06:30')).toBe(true);
    expect(isWithinQuietHours('14:00', '21:30', '06:30')).toBe(false);
    expect(isWithinQuietHours('13:00', '12:00', '14:00')).toBe(true);
  });

  test('formatCopyDayText strips private_busy events by default and includes chips & open tasks', () => {
    const events: HouseholdEvent[] = [
      {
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
        logisticsChips: [
          { id: 'c1', type: 'driver', label: 'Drop-off', assignee: 'Jamie', claimed: true },
          { id: 'c2', type: 'pickup', label: 'Pickup', assignee: '', claimed: false },
        ],
        notes: '',
        createdAt: '2026-12-28T00:00:00Z',
        updatedAt: '2026-12-28T00:00:00Z',
      },
      {
        id: 'e2',
        ownerId: 'u1',
        title: 'Confidential 1:1',
        date: '2026-12-28',
        startTime: '14:00',
        endTime: '15:00',
        location: 'Office',
        category: 'work',
        visibility: 'private_busy',
        source: 'manual',
        logisticsChips: [],
        notes: '',
        createdAt: '2026-12-28T00:00:00Z',
        updatedAt: '2026-12-28T00:00:00Z',
      },
    ];

    const tasks: HouseholdTask[] = [
      {
        id: 't1',
        ownerId: 'u1',
        title: 'Pack cleats',
        dueDate: '2026-12-28',
        dueTime: '16:45',
        eventId: 'e1',
        relativeOffsetMinutes: 45,
        completed: false,
        assignee: 'Jamie',
        createdAt: '2026-12-28T00:00:00Z',
        updatedAt: '2026-12-28T00:00:00Z',
      },
      {
        id: 't2',
        ownerId: 'u1',
        title: 'Already done',
        dueDate: '2026-12-28',
        dueTime: '',
        eventId: '',
        relativeOffsetMinutes: null,
        completed: true,
        assignee: '',
        createdAt: '2026-12-28T00:00:00Z',
        updatedAt: '2026-12-28T00:00:00Z',
      },
    ];

    const out = formatCopyDayText('2026-12-28', events, tasks, false);
    expect(out).toContain('Soccer Practice @ Field 4');
    expect(out).toContain('driver: Drop-off (Jamie)');
    expect(out).toContain('pickup: Pickup [needs someone]');
    expect(out).toContain('[ ] Pack cleats (45 min before)');
    expect(out).not.toContain('Confidential 1:1');
    expect(out).not.toContain('Already done');
  });
});
