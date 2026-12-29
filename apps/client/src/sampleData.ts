import type { HouseholdEvent, HouseholdTask, ReminderPreferences, TriageDiff } from './types';
import { addDays, formatDateISO } from './utils/schedule';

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
  const day4 = addDays(today, 4);
  const nowIso = new Date().toISOString();

  const events: HouseholdEvent[] = [
    {
      id: 'sample-ev-dropoff',
      ownerId,
      title: 'School Drop-Off — Oakwood Elementary',
      date: today,
      startTime: '08:00',
      endTime: '08:25',
      location: 'Oakwood Elementary (North Kiss & Ride)',
      category: 'school',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c-drop-1', type: 'driver', label: 'Morning drop-off', assignee: 'Jamie', claimed: true },
        { id: 'c-drop-2', type: 'bring', label: 'Library books & signed folder', assignee: 'Maya', claimed: true },
      ],
      notes: 'Doors open at 8:05 AM; Leo has gym so wear sneakers.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-work',
      ownerId,
      title: 'Work Call — Quarterly Review',
      date: today,
      startTime: '13:30',
      endTime: '14:30',
      location: 'Home Office',
      category: 'work',
      visibility: 'private_busy',
      source: 'manual',
      logisticsChips: [],
      notes: 'Details hidden when texting today’s plan.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-pickup',
      ownerId,
      title: 'After-School Pickup & Carpool',
      date: today,
      startTime: '15:15',
      endTime: '15:45',
      location: 'Oakwood Elementary — Carpool Lane B',
      category: 'school',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c-pick-1', type: 'pickup', label: 'School pickup', assignee: 'Grandma Linda', claimed: true },
        { id: 'c-pick-2', type: 'carpool', label: 'Drop off Chloe on the way home', assignee: '', claimed: false },
        { id: 'c-pick-3', type: 'snack', label: 'After-school apples & pretzels', assignee: 'Alex', claimed: true },
      ],
      notes: 'Hang blue carpool tag #214 on the mirror.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-soccer',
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
        { id: 'c-soc-1', type: 'driver', label: 'Drop-off', assignee: 'Jamie', claimed: true },
        { id: 'c-soc-2', type: 'pickup', label: 'Pickup at 6:45', assignee: '', claimed: false },
        { id: 'c-soc-3', type: 'bring', label: 'Cleats, shin guards & water', assignee: 'Leo', claimed: true },
      ],
      notes: 'Coach asked kids to arrive 10 min early for warmups.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-piano',
      ownerId,
      title: 'Piano Lesson (Leo)',
      date: tomorrow,
      startTime: '16:15',
      endTime: '17:00',
      location: 'Ms. Chen’s Music Studio',
      category: 'school',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c-pia-1', type: 'driver', label: 'Drive after school', assignee: 'Alex', claimed: true },
        { id: 'c-pia-2', type: 'bring', label: 'Blue piano binder', assignee: '', claimed: false },
      ],
      notes: 'Practicing recital piece for next month.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-swim',
      ownerId,
      title: 'Swim Class (Maya)',
      date: day2,
      startTime: '16:30',
      endTime: '17:15',
      location: 'Community Rec Center Pool',
      category: 'sports',
      visibility: 'family_shared',
      source: 'flyer',
      logisticsChips: [
        { id: 'c-swm-1', type: 'driver', label: 'Take Maya & wait', assignee: '', claimed: false },
        { id: 'c-swm-2', type: 'bring', label: 'Goggles, towel & dry hoodie', assignee: 'Jamie', claimed: true },
      ],
      notes: 'Parent viewing bleachers are open this week.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-pizza',
      ownerId,
      title: 'Family Pizza & Movie Night',
      date: day3,
      startTime: '18:00',
      endTime: '20:30',
      location: 'Home — Living Room',
      category: 'family',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c-piz-1', type: 'pickup', label: 'Pick up 2 cheese pizzas', assignee: 'Alex', claimed: true },
        { id: 'c-piz-2', type: 'snack', label: 'Popcorn & movie treats', assignee: '', claimed: false },
      ],
      notes: 'Maya’s turn to pick the movie!',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-ev-bday',
      ownerId,
      title: 'Grandma Linda’s Birthday Dinner',
      date: day4,
      startTime: '17:00',
      endTime: '19:30',
      location: 'Grandma & Grandpa’s House',
      category: 'family',
      visibility: 'family_shared',
      source: 'manual',
      logisticsChips: [
        { id: 'c-bd-1', type: 'bring', label: 'Birthday cake & candles', assignee: 'Jamie', claimed: true },
        { id: 'c-bd-2', type: 'bring', label: 'Kids’ handmade cards', assignee: '', claimed: false },
      ],
      notes: 'Uncle Dave is bringing salad and drinks.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const tasks: HouseholdTask[] = [
    {
      id: 'sample-t-1',
      ownerId,
      title: 'Pack lunchboxes, library books & sneakers',
      dueDate: today,
      dueTime: '07:35',
      eventId: 'sample-ev-dropoff',
      relativeOffsetMinutes: 25,
      completed: false,
      assignee: 'Jamie',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-t-2',
      ownerId,
      title: 'Text Grandma Linda the carpool tag reminder',
      dueDate: today,
      dueTime: '14:45',
      eventId: 'sample-ev-pickup',
      relativeOffsetMinutes: 30,
      completed: false,
      assignee: 'Alex',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-t-3',
      ownerId,
      title: 'Grab cleats, shin guards & extra sweatshirt',
      dueDate: today,
      dueTime: '17:00',
      eventId: 'sample-ev-soccer',
      relativeOffsetMinutes: 30,
      completed: false,
      assignee: 'Jamie',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'sample-t-4',
      ownerId,
      title: 'Put Leo’s blue piano binder by the front door',
      dueDate: tomorrow,
      dueTime: '15:45',
      eventId: 'sample-ev-piano',
      relativeOffsetMinutes: 30,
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
        'Hey parents! Coach moved soccer practice to 6:00pm-7:15pm at Field 6 because of wet grass. Can anyone help with carpool?',
      actionType: 'update_event',
      status: 'pending',
      proposedTitle: 'U10 Soccer Practice (Field 6)',
      proposedDate: today,
      proposedStartTime: '18:00',
      proposedEndTime: '19:15',
      proposedLocation: 'Northville Community Park — Field 6',
      proposedCategory: 'sports',
      proposedChips: [
        { id: 'tc1', type: 'carpool', label: 'Carpool ride home', assignee: '', claimed: false },
      ],
      targetEventId: 'sample-ev-soccer',
      confidence: 0.92,
      createdAt: nowIso,
      resolvedAt: '',
    },
    {
      id: 'sample-diff-2',
      ownerId,
      sourceType: 'flyer',
      rawInput:
        'Oakwood Elementary Flyer: Family Book Fair Night this Thursday 5:30pm-7:00pm in the School Library. Free cookies & cocoa!',
      actionType: 'create_event',
      status: 'pending',
      proposedTitle: 'Oakwood Family Book Fair Night',
      proposedDate: day2,
      proposedStartTime: '17:30',
      proposedEndTime: '19:00',
      proposedLocation: 'Oakwood Elementary Library',
      proposedCategory: 'school',
      proposedChips: [
        { id: 'tc2', type: 'bring', label: 'Reusable tote bag for books', assignee: '', claimed: false },
      ],
      targetEventId: '',
      confidence: 0.9,
      createdAt: nowIso,
      resolvedAt: '',
    },
    {
      id: 'sample-diff-3',
      ownerId,
      sourceType: 'paper_snapshot',
      rawInput:
        'Jotted on the fridge sheet: "Leo dentist checkup Fri 3:15pm @ Bright Smile Dental — bring insurance card"',
      actionType: 'create_event',
      status: 'pending',
      proposedTitle: 'Leo Dentist Checkup',
      proposedDate: day3,
      proposedStartTime: '15:15',
      proposedEndTime: '16:15',
      proposedLocation: 'Bright Smile Dental',
      proposedCategory: 'medical',
      proposedChips: [
        { id: 'tc3', type: 'bring', label: 'Dental insurance card', assignee: '', claimed: false },
      ],
      targetEventId: '',
      confidence: 0.89,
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
