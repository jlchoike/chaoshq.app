import type { HouseholdEvent, HouseholdTask, ReminderPreferences, TriageDiff } from '../types';
import { addDays, formatDateISO } from './utils/intakeParser';

export function buildSampleData(ownerId = 'preview'): {
  events: HouseholdEvent[];
  tasks: HouseholdTask[];
  triageDiffs: TriageDiff[];
  reminderPrefs: ReminderPreferences;
} {
  const today = formatDateISO(new Date());
  const tomorrow = addDays(today, 1);
  const day2 = addDays(today, 2);
  const day3 = addDays(today, 3);
  const nowIso = new Date().toISOString();

  const events: HouseholdEvent[] = [
    {
      id: 'sample-ev-1',
      ownerId,
      title: 'U10 Soccer Practice',
      date: today,
      startTime: '17:30',
      endTime: '18:45',
      location: 'Northville Community Park — Field 4',
      category: 'sports',
      visibility: 'family_shared',
      source: 'ics',
      logisticsChips: [
        { id: 'c1', type: 'driver', label: 'Drop-off', assignee: 'Jamie', claimed: true },
        { id: 'c2', type: 'pickup', label: 'Pickup', assignee: '', claimed: false },
        { id: 'c3', type: 'bring', label: 'Shin guards + water', assignee: 'Sam', claimed: true },
      ],
      notes: 'Coach requested players arrive 10 mins early for warmups.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-2',
      ownerId,
      title: 'Quarterly Planning Sync',
      date: today,
      startTime: '14:00',
      endTime: '15:00',
      location: 'Home Office',
      category: 'work',
      visibility: 'private_busy',
      source: 'manual',
      logisticsChips: [],
      notes: 'Hidden from Copy Day external summary by default.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-3',
      ownerId,
      title: 'Pediatrician Checkup (Maya)',
      date: tomorrow,
      startTime: '09:30',
      endTime: '10:30',
      location: 'Huron Valley Pediatrics',
      category: 'medical',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c4', type: 'driver', label: 'Parent escort', assignee: 'Alex', claimed: true },
        { id: 'c5', type: 'bring', label: 'School sports physical form', assignee: '', claimed: false },
      ],
      notes: 'Need doctor signature for spring athletics.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-4',
      ownerId,
      title: 'Elementary Science Fair Setup',
      date: day2,
      startTime: '18:00',
      endTime: '19:30',
      location: 'Oakwood Elementary Gym',
      category: 'school',
      visibility: 'family_shared',
      source: 'flyer',
      logisticsChips: [
        { id: 'c6', type: 'bring', label: 'Tri-fold poster & volcano kit', assignee: 'Jamie', claimed: true },
        { id: 'c7', type: 'snack', label: '24 apple slices', assignee: '', claimed: false },
      ],
      notes: 'Tables assigned alphabetically by last name.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-5',
      ownerId,
      title: 'Saturday Morning Match vs. Saline',
      date: day3,
      startTime: '10:00',
      endTime: '11:30',
      location: 'Saline Rec Fields — Pitch B',
      category: 'sports',
      visibility: 'family_shared',
      source: 'ics',
      logisticsChips: [
        { id: 'c8', type: 'carpool', label: 'Carpool with Rivera family', assignee: '', claimed: false },
        { id: 'c9', type: 'snack', label: 'Halftime oranges', assignee: 'Alex', claimed: true },
      ],
      notes: 'Wear away blue jerseys.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const tasks: HouseholdTask[] = [
    {
      id: 'sample-t-1',
      ownerId,
      title: 'Pack cleats, shin guards & extra sweatshirt',
      dueDate: today,
      dueTime: '16:45',
      eventId: 'sample-ev-1',
      relativeOffsetMinutes: 45,
      completed: false,
      assignee: 'Jamie',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-t-2',
      ownerId,
      title: 'Confirm who has 6:45 PM soccer pickup',
      dueDate: today,
      dueTime: '15:30',
      eventId: 'sample-ev-1',
      relativeOffsetMinutes: 120,
      completed: false,
      assignee: 'Alex',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-t-3',
      ownerId,
      title: 'Print sports physical form for pediatrician',
      dueDate: tomorrow,
      dueTime: '08:30',
      eventId: 'sample-ev-3',
      relativeOffsetMinutes: 60,
      completed: false,
      assignee: 'Alex',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const triageDiffs: TriageDiff[] = [
    {
      id: 'sample-diff-1',
      ownerId,
      sourceType: 'sms',
      rawInput:
        'Hey! Coach moved Thursday soccer practice to 6:00pm-7:15pm at Field 6 because of rain. Can someone cover carpool?',
      actionType: 'update_event',
      status: 'pending',
      proposedTitle: 'U10 Soccer Practice (Moved to Field 6)',
      proposedDate: today,
      proposedStartTime: '18:00',
      proposedEndTime: '19:15',
      proposedLocation: 'Northville Community Park — Field 6',
      proposedCategory: 'sports',
      proposedChips: [
        { id: 'tc1', type: 'carpool', label: 'Carpool coverage', assignee: '', claimed: false },
      ],
      targetEventId: 'sample-ev-1',
      confidence: 0.91,
      createdAt: nowIso,
      resolvedAt: '',
    },
    {
      id: 'sample-diff-2',
      ownerId,
      sourceType: 'paper_snapshot',
      rawInput:
        'Handwritten on kitchen counter sheet: "Dentist cleaning Fri 3:15pm @ Bright Smile - bring insurance card"',
      actionType: 'create_event',
      status: 'pending',
      proposedTitle: 'Dentist Cleaning',
      proposedDate: day2,
      proposedStartTime: '15:15',
      proposedEndTime: '16:15',
      proposedLocation: 'Bright Smile Dental',
      proposedCategory: 'medical',
      proposedChips: [
        { id: 'tc2', type: 'bring', label: 'Insurance card', assignee: '', claimed: false },
      ],
      targetEventId: '',
      confidence: 0.88,
      createdAt: nowIso,
      resolvedAt: '',
    },
  ];

  const reminderPrefs: ReminderPreferences = {
    id: ownerId === 'preview' ? 'preview-prefs' : ownerId,
    ownerId,
    timezone: 'America/Detroit',
    quietStart: '21:30',
    quietEnd: '06:30',
    morningDigestTime: '07:15',
    leadMinutes: 30,
    logisticsNudges: true,
    triageSummaryEnabled: true,
    updatedAt: nowIso,
  };

  return { events, tasks, triageDiffs, reminderPrefs };
}
