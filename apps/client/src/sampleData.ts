import type {
  HouseholdContact,
  HouseholdEvent,
  HouseholdTask,
  ReminderPreferences,
  TriageDiff,
} from './types';
import { addDays, formatDateISO } from './utils/schedule';

export function buildSampleData(ownerId = 'preview'): {
  events: HouseholdEvent[];
  tasks: HouseholdTask[];
  triageDiffs: TriageDiff[];
  reminderPrefs: ReminderPreferences;
  contacts: HouseholdContact[];
} {
  const today = formatDateISO(new Date());
  const tomorrow = addDays(today, 1);
  const day3 = addDays(today, 3);
  const nowIso = new Date().toISOString();

  const events: HouseholdEvent[] = [
    {
      id: 'sample-ev-pickup',
      ownerId,
      title: 'Idea: After-School Pickup',
      date: today,
      startTime: '15:15',
      endTime: '15:45',
      location: 'School pickup lane',
      category: 'school',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c-pick-1', type: 'pickup', label: 'Pickup', assignee: '', claimed: false },
      ],
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-activity',
      ownerId,
      title: 'Idea: Evening Practice or Activity',
      date: today,
      startTime: '17:30',
      endTime: '18:30',
      location: 'Local park or studio',
      category: 'sports',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c-act-1', type: 'driver', label: 'Drop-off', assignee: 'You', claimed: true },
        { id: 'c-act-2', type: 'pickup', label: 'Pickup', assignee: '', claimed: false },
      ],
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-lesson',
      ownerId,
      title: 'Idea: Weekly Lesson or Appointment',
      date: tomorrow,
      startTime: '16:30',
      endTime: '17:15',
      location: 'Rec center or studio',
      category: 'school',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c-les-1', type: 'driver', label: 'Drive', assignee: '', claimed: false },
      ],
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-family',
      ownerId,
      title: 'Idea: Family Dinner or Movie Night',
      date: day3,
      startTime: '18:00',
      endTime: '20:00',
      location: 'Home',
      category: 'family',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c-fam-1', type: 'snack', label: 'Snacks', assignee: '', claimed: false },
      ],
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const tasks: HouseholdTask[] = [
    {
      id: 'sample-t-1',
      ownerId,
      title: 'Idea: Pack gear & water bottle',
      dueDate: today,
      dueTime: '17:00',
      eventId: 'sample-ev-activity',
      relativeOffsetMinutes: 30,
      completed: false,
      assignee: '',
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
        'Example text: "Practice moved to 6:00 PM at Field 2 — can anyone grab pickup?"',
      actionType: 'update_event',
      status: 'pending',
      proposedTitle: 'Idea: Evening Practice (Field 2)',
      proposedDate: today,
      proposedStartTime: '18:00',
      proposedEndTime: '19:00',
      proposedLocation: 'Local park — Field 2',
      proposedCategory: 'sports',
      proposedChips: [
        { id: 'tc1', type: 'pickup', label: 'Pickup', assignee: '', claimed: false },
      ],
      targetEventId: 'sample-ev-activity',
      confidence: 0.92,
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

  const contacts: HouseholdContact[] = [
    {
      id: 'sample-c-grandma',
      ownerId,
      householdId: ownerId,
      name: 'Grandma Linda',
      role: 'family',
      phone: '(555) 234-5678',
      email: '',
      notes: 'Happy to help with Thursday pickups',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-c-sitter',
      ownerId,
      householdId: ownerId,
      name: 'Maya',
      role: 'sitter',
      phone: '(555) 876-5432',
      email: '',
      notes: 'Friday evening sitter',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-c-coach',
      ownerId,
      householdId: ownerId,
      name: 'Coach Sam',
      role: 'coach',
      phone: '',
      email: 'coach.sam@example.com',
      notes: 'Soccer practice Field 2',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  return { events, tasks, triageDiffs, reminderPrefs, contacts };
}

export type DemoShareScenarioId = 'carpool' | 'sports' | 'sitter';

export interface DemoShareScenario {
  id: DemoShareScenarioId;
  tabLabel: string;
  label: string;
  audience: string;
  hiddenPrivateCount: number;
  permission: 'claim_logistics' | 'propose_changes';
  suggestedNames: string[];
  events: {
    id: string;
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    location: string;
    category: HouseholdEvent['category'];
    groupTag: string;
    logisticsChips: HouseholdEvent['logisticsChips'];
    riders?: HouseholdEvent['riders'];
  }[];
}

/**
 * Curated, realistic Magic Link demo scenarios for /share/demo so visitors
 * immediately see how scoped zero-login links work without unrelated private
 * family events leaking into the view.
 */
export function buildSampleSharedDemoScenarios(): Record<DemoShareScenarioId, DemoShareScenario> {
  const today = formatDateISO(new Date());
  const tomorrow = addDays(today, 1);
  const day2 = addDays(today, 2);
  const day4 = addDays(today, 4);

  return {
    carpool: {
      id: 'carpool',
      tabLabel: 'School Carpool',
      label: 'Oak Ridge Elementary Carpool',
      audience: 'Neighbors & carpool parents only',
      hiddenPrivateCount: 5,
      permission: 'propose_changes',
      suggestedNames: ['Sarah', 'Mike', 'Priya'],
      events: [
        {
          id: 'demo-cp-1',
          title: 'Oak Ridge Carpool — Morning Drop-Off',
          date: today,
          startTime: '07:45',
          endTime: '08:15',
          location: 'Oak Ridge Elementary (North Kiss & Ride)',
          category: 'school',
          groupTag: 'demo-carpool',
          logisticsChips: [
            { id: 'dc-1', type: 'carpool', label: 'Drop-off Driver', assignee: 'Sarah', claimed: true },
          ],
          riders: [
            { name: 'Maya', riding: true },
            { name: 'Leo', riding: true },
            { name: 'Sam', riding: true },
          ],
        },
        {
          id: 'demo-cp-2',
          title: 'Oak Ridge Carpool — Afternoon Pick-Up',
          date: today,
          startTime: '15:15',
          endTime: '15:45',
          location: 'Oak Ridge Elementary — Lane B (Tag #214)',
          category: 'school',
          groupTag: 'demo-carpool',
          logisticsChips: [
            { id: 'dc-2', type: 'pickup', label: 'Pick-up Driver', assignee: '', claimed: false },
          ],
          riders: [
            { name: 'Maya', riding: true },
            { name: 'Leo', riding: true },
            { name: 'Sam', riding: false },
          ],
        },
        {
          id: 'demo-cp-3',
          title: 'Oak Ridge Carpool — Morning Drop-Off',
          date: tomorrow,
          startTime: '07:45',
          endTime: '08:15',
          location: 'Oak Ridge Elementary (North Kiss & Ride)',
          category: 'school',
          groupTag: 'demo-carpool',
          logisticsChips: [
            { id: 'dc-3', type: 'carpool', label: 'Drop-off Driver', assignee: '', claimed: false },
          ],
          riders: [
            { name: 'Maya', riding: true },
            { name: 'Leo', riding: true },
            { name: 'Sam', riding: true },
          ],
        },
        {
          id: 'demo-cp-4',
          title: 'Oak Ridge Carpool — Afternoon Pick-Up',
          date: tomorrow,
          startTime: '15:15',
          endTime: '15:45',
          location: 'Oak Ridge Elementary — Lane B (Tag #214)',
          category: 'school',
          groupTag: 'demo-carpool',
          logisticsChips: [
            { id: 'dc-4', type: 'pickup', label: 'Pick-up Driver', assignee: 'Mike', claimed: true },
          ],
          riders: [
            { name: 'Maya', riding: true },
            { name: 'Leo', riding: true },
            { name: 'Sam', riding: true },
          ],
        },
      ],
    },
    sports: {
      id: 'sports',
      tabLabel: 'Sports Season',
      label: 'U10 Blue Jays Soccer — Team & Carpool',
      audience: 'Team parents & grandparents',
      hiddenPrivateCount: 6,
      permission: 'propose_changes',
      suggestedNames: ['Coach Sam', 'Grandpa Bob', 'Jamie'],
      events: [
        {
          id: 'demo-sp-1',
          title: 'U10 Soccer Practice',
          date: today,
          startTime: '17:30',
          endTime: '18:45',
          location: 'West Park — Field 4',
          category: 'sports',
          groupTag: 'demo-sports',
          logisticsChips: [
            { id: 'ds-1', type: 'driver', label: 'Drop-off', assignee: 'Jamie', claimed: true },
            { id: 'ds-2', type: 'pickup', label: 'Pick-up at 6:45', assignee: '', claimed: false },
          ],
        },
        {
          id: 'demo-sp-2',
          title: 'U10 Soccer Practice',
          date: day2,
          startTime: '17:30',
          endTime: '18:45',
          location: 'West Park — Field 4',
          category: 'sports',
          groupTag: 'demo-sports',
          logisticsChips: [
            { id: 'ds-3', type: 'driver', label: 'Drop-off', assignee: '', claimed: false },
            { id: 'ds-4', type: 'pickup', label: 'Pick-up at 6:45', assignee: 'Alex', claimed: true },
          ],
        },
        {
          id: 'demo-sp-3',
          title: 'Saturday Match vs. Eagles',
          date: day4,
          startTime: '09:30',
          endTime: '11:00',
          location: 'West Park — Main Turf Field 1',
          category: 'sports',
          groupTag: 'demo-sports',
          logisticsChips: [
            { id: 'ds-5', type: 'driver', label: 'Team Carpool', assignee: 'Jamie', claimed: true },
            { id: 'ds-6', type: 'snack', label: 'Halftime Oranges & Water', assignee: '', claimed: false },
            { id: 'ds-7', type: 'bring', label: 'Blue Jersey & Shin Guards', assignee: 'Leo', claimed: true },
          ],
        },
      ],
    },
    sitter: {
      id: 'sitter',
      tabLabel: 'Sitter Night',
      label: 'Kids Evening Routine — Sitter View',
      audience: 'Babysitter or grandparents only',
      hiddenPrivateCount: 7,
      permission: 'claim_logistics',
      suggestedNames: ['Grandma Linda', 'Chloe (Sitter)'],
      events: [
        {
          id: 'demo-st-1',
          title: 'Dinner & Cleanup (No Peanuts)',
          date: today,
          startTime: '17:30',
          endTime: '19:00',
          location: 'Home Kitchen · Baked mac & cheese in fridge',
          category: 'family',
          groupTag: 'demo-sitter',
          logisticsChips: [
            { id: 'dt-1', type: 'custom', label: 'Heat dinner & fruit', assignee: '', claimed: false },
          ],
        },
        {
          id: 'demo-st-2',
          title: 'Pajamas, Reading & Lights Out',
          date: today,
          startTime: '19:45',
          endTime: '20:30',
          location: 'Upstairs Bedrooms · Pediatrician: (555) 014-2200',
          category: 'family',
          groupTag: 'demo-sitter',
          logisticsChips: [
            { id: 'dt-2', type: 'custom', label: 'Bedtime by 8:15pm', assignee: '', claimed: false },
          ],
        },
      ],
    },
  };
}
