import type { HouseholdEvent, HouseholdTask, LogisticsChip } from '../types';
import { addDays } from '../utils/schedule';

export type PlaybookId =
  | 'school_carpool'
  | 'sports_season'
  | 'sitter_night'
  | 'after_school'
  | 'out_of_town'
  | 'sick_snow_day'
  | 'birthday_hosting'
  | 'meal_train';

export type PlaybookPermission = 'view_only' | 'claim_logistics' | 'propose_changes';

export interface PlaybookTemplate {
  id: PlaybookId;
  name: string;
  tagline: string;
  icon: string;
  featured: boolean;
  badge?: string;
  setupTime: string;
  outcome: string;
  defaultTitle: string;
  defaultLocation: string;
  defaultNotePlaceholder: string;
  defaultWeeks: number;
  maxWeeks: number;
  usesWeeks: boolean;
  defaultPermission: PlaybookPermission;
  shareAudience: string;
}

export const FEATURED_PLAYBOOK_IDS: readonly PlaybookId[] = [
  'school_carpool',
  'sports_season',
  'sitter_night',
] as const;

export interface PlaybookConfig {
  title: string;
  location: string;
  startDate: string; // YYYY-MM-DD
  weeks: number;
  note: string;
  morningTime?: string; // HH:MM
  afternoonTime?: string; // HH:MM
  morningRiders?: string[];
  afternoonRiders?: string[];
}

export type PlaybookEventDraft = Omit<HouseholdEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
export type PlaybookTaskDraft = Omit<HouseholdTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export interface GeneratedPlaybookPlan {
  templateId: PlaybookId;
  groupTag: string;
  shareLabel: string;
  permission: PlaybookPermission;
  events: PlaybookEventDraft[];
  tasks: PlaybookTaskDraft[];
}

export const PLAYBOOK_TEMPLATES: PlaybookTemplate[] = [
  {
    id: 'school_carpool',
    name: 'School Carpool',
    tagline: 'Mon–Fri drop-off & pick-up runs with neighbor driver spots and swap notes.',
    icon: 'car-outline',
    featured: true,
    badge: 'Most Popular',
    setupTime: '30 sec',
    outcome: 'Auto-builds Mon–Fri AM/PM runs, riders & a neighbor-only link',
    defaultTitle: 'Oak Ridge Carpool',
    defaultLocation: 'Oak Ridge Elementary',
    defaultNotePlaceholder: 'e.g., Riders: Maya (124 Oak), Leo (128 Oak) · 3 booster seats',
    defaultWeeks: 2,
    maxWeeks: 6,
    usesWeeks: true,
    defaultPermission: 'propose_changes',
    shareAudience: 'Neighbors & carpool parents (carpool runs only)',
  },
  {
    id: 'sports_season',
    name: 'Sports Season',
    tagline: 'Tue/Thu practices & Saturday games with driver, pickup, snacks, and gear spots.',
    icon: 'football-outline',
    featured: true,
    badge: 'Team Favorite',
    setupTime: '30 sec',
    outcome: 'Builds practices, games & driver/snack spots for the whole season',
    defaultTitle: 'Youth Soccer',
    defaultLocation: 'West Park Field 2',
    defaultNotePlaceholder: 'e.g., Blue jersey for home games, bring cleats & shin guards',
    defaultWeeks: 3,
    maxWeeks: 8,
    usesWeeks: true,
    defaultPermission: 'propose_changes',
    shareAudience: 'Team parents, grandparents & carpool',
  },
  {
    id: 'sitter_night',
    name: 'Sitter / Grandparent Night',
    tagline: 'Dinner, evening routine, bedtime, and emergency notes — zero login needed.',
    icon: 'heart-outline',
    featured: true,
    badge: 'Instant Win',
    setupTime: '20 sec',
    outcome: 'Shares dinner, bedtime & emergency notes with zero login needed',
    defaultTitle: 'Kids Evening Routine',
    defaultLocation: 'Home',
    defaultNotePlaceholder: 'e.g., No peanuts · Bedtime 8:15pm · Pediatrician: (555) 014-2200',
    defaultWeeks: 1,
    maxWeeks: 1,
    usesWeeks: false,
    defaultPermission: 'claim_logistics',
    shareAudience: 'Babysitter or grandparents',
  },
  {
    id: 'after_school',
    name: 'After-School Activities',
    tagline: 'Weekly lessons (piano, dance, tutoring) plus Don’t Forget gear reminders.',
    icon: 'musical-notes-outline',
    featured: false,
    setupTime: '25 sec',
    outcome: 'Weekly lessons with drop-off/pick-up spots & gear reminders',
    defaultTitle: 'Piano Lesson',
    defaultLocation: 'Community Music Studio',
    defaultNotePlaceholder: 'e.g., Pack lesson book & metronome before leaving',
    defaultWeeks: 3,
    maxWeeks: 8,
    usesWeeks: true,
    defaultPermission: 'claim_logistics',
    shareAudience: 'Partner, nanny, or family helper',
  },
  {
    id: 'out_of_town',
    name: 'Out-of-Town / Pet & House',
    tagline: 'Daily morning & evening pet feeding, mail, and house check-in spots.',
    icon: 'airplane-outline',
    featured: false,
    setupTime: '25 sec',
    outcome: 'AM/PM pet feeding, mail & house check-ins for neighbors',
    defaultTitle: 'Trip Coverage',
    defaultLocation: 'Home',
    defaultNotePlaceholder: 'e.g., Spare key under blue pot · Dog food in pantry (1 scoop AM/PM)',
    defaultWeeks: 1,
    maxWeeks: 2,
    usesWeeks: true,
    defaultPermission: 'propose_changes',
    shareAudience: 'Neighbors, pet sitter, or family',
  },
  {
    id: 'sick_snow_day',
    name: 'Sick Day / Snow Day',
    tagline: 'Instant morning & afternoon coverage blocks when school cancels or a kid is sick.',
    icon: 'snow-outline',
    featured: false,
    setupTime: '15 sec',
    outcome: 'Instant AM/PM coverage shifts to split with partner or backup',
    defaultTitle: 'Home Coverage',
    defaultLocation: 'Home',
    defaultNotePlaceholder: 'e.g., Morning work call 9–11am; afternoon flexible',
    defaultWeeks: 1,
    maxWeeks: 1,
    usesWeeks: false,
    defaultPermission: 'propose_changes',
    shareAudience: 'Partner & local backup family',
  },
  {
    id: 'birthday_hosting',
    name: 'Birthday Party / Hosting',
    tagline: 'Prep countdown, cake & drinks spots, party timeline, and cleanup helpers.',
    icon: 'gift-outline',
    featured: false,
    setupTime: '25 sec',
    outcome: 'Prep countdown, cake/drinks spots, timeline & cleanup crew',
    defaultTitle: 'Birthday Party',
    defaultLocation: 'Home / Backyard',
    defaultNotePlaceholder: 'e.g., Cake pickup at Main St Bakery under Choike',
    defaultWeeks: 1,
    maxWeeks: 1,
    usesWeeks: false,
    defaultPermission: 'claim_logistics',
    shareAudience: 'Spouse, siblings, or co-hosts',
  },
  {
    id: 'meal_train',
    name: 'Meal Train / New Baby',
    tagline: '5 evening dinner drop-off slots with dietary & porch instructions.',
    icon: 'restaurant-outline',
    featured: false,
    setupTime: '25 sec',
    outcome: '5 evening dinner drop-off slots with dietary & porch notes',
    defaultTitle: 'Family Meal Train',
    defaultLocation: 'Front Porch Drop-Off',
    defaultNotePlaceholder: 'e.g., Cooler on porch · Dairy-free appreciated · Text when here',
    defaultWeeks: 1,
    maxWeeks: 2,
    usesWeeks: true,
    defaultPermission: 'claim_logistics',
    shareAudience: 'Friends, neighbors & school community',
  },
];

export function getFeaturedPlaybooks(): PlaybookTemplate[] {
  return FEATURED_PLAYBOOK_IDS.map((id) => PLAYBOOK_TEMPLATES.find((t) => t.id === id)).filter(
    (t): t is PlaybookTemplate => Boolean(t)
  );
}

export function getMorePlaybookIdeas(): PlaybookTemplate[] {
  const featuredSet = new Set<PlaybookId>(FEATURED_PLAYBOOK_IDS);
  return PLAYBOOK_TEMPLATES.filter((t) => !featuredSet.has(t.id));
}

export function getPlaybookById(id: PlaybookId): PlaybookTemplate | undefined {
  return PLAYBOOK_TEMPLATES.find((t) => t.id === id);
}

export function buildGroupTag(templateId: PlaybookId, title: string, suffix: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const cleanPrefix = templateId.replace(/_/g, '-');
  return `${cleanPrefix}-${slug || 'plan'}-${suffix}`.slice(0, 72);
}

function chip(id: string, type: LogisticsChip['type'], label: string): LogisticsChip {
  return { id, type, label, assignee: '', claimed: false };
}

function dayOfWeek(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getDay(); // 0=Sun..6=Sat
}

function addMinutesHHMM(hhmm: string, mins: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const total = ((Number(hStr) || 0) * 60 + (Number(mStr) || 0) + mins) % (24 * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Generates deterministic recurring events, pre-attached "Who's On It?" helper
 * pills, prep tasks, and a scoped groupTag for any of the 8 Family Playbooks.
 */
export function generatePlaybookPlan(
  templateId: PlaybookId,
  config: PlaybookConfig,
  idSeed = String(Date.now())
): GeneratedPlaybookPlan {
  const tpl = PLAYBOOK_TEMPLATES.find((t) => t.id === templateId) || PLAYBOOK_TEMPLATES[0];
  const title = (config.title || tpl.defaultTitle).trim().slice(0, 100);
  const location = (config.location || tpl.defaultLocation).trim().slice(0, 180);
  const note = (config.note || '').trim().slice(0, 500);
  const weeks = Math.max(1, Math.min(tpl.maxWeeks, Math.round(config.weeks || tpl.defaultWeeks)));
  const startDate = config.startDate;
  const suffix = idSeed.slice(-5);
  const groupTag = buildGroupTag(templateId, title, suffix);

  const events: PlaybookEventDraft[] = [];
  const tasks: PlaybookTaskDraft[] = [];
  let seq = 0;
  const nextChipId = () => `pb-${suffix}-${++seq}`;

  if (templateId === 'school_carpool') {
    const amStart = config.morningTime || '07:45';
    const pmStart = config.afternoonTime || '15:15';
    const amRiderList = (config.morningRiders && config.morningRiders.length > 0
      ? config.morningRiders
      : ['Maya', 'Leo', 'Sam']
    )
      .map((n) => n.trim())
      .filter(Boolean)
      .slice(0, 12);
    const pmRiderList = (config.afternoonRiders && config.afternoonRiders.length > 0
      ? config.afternoonRiders
      : amRiderList
    )
      .map((n) => n.trim())
      .filter(Boolean)
      .slice(0, 12);

    const totalDays = weeks * 7;
    for (let i = 0; i < totalDays; i++) {
      const date = addDays(startDate, i);
      const dow = dayOfWeek(date);
      if (dow === 0 || dow === 6) continue;
      events.push({
        title: `${title} — Morning Drop-Off`,
        date,
        startTime: amStart,
        endTime: addMinutesHHMM(amStart, 30),
        location,
        category: 'school',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note || 'Carpool drop-off run',
        logisticsChips: [chip(nextChipId(), 'carpool', 'Drop-off Driver')],
        riders: amRiderList.map((name) => ({ name, riding: true })),
      });
      events.push({
        title: `${title} — Afternoon Pick-Up`,
        date,
        startTime: pmStart,
        endTime: addMinutesHHMM(pmStart, 30),
        location,
        category: 'school',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note || 'Carpool pick-up run',
        logisticsChips: [chip(nextChipId(), 'pickup', 'Pick-up Driver')],
        riders: pmRiderList.map((name) => ({ name, riding: true })),
      });
    }
  } else if (templateId === 'sports_season') {
    const practiceTime = config.afternoonTime || '17:30';
    const gameTime = config.morningTime || '09:30';
    const totalDays = weeks * 7;
    for (let i = 0; i < totalDays; i++) {
      const date = addDays(startDate, i);
      const dow = dayOfWeek(date);
      if (dow === 2 || dow === 4) {
        events.push({
          title: `${title} Practice`,
          date,
          startTime: practiceTime,
          endTime: addMinutesHHMM(practiceTime, 90),
          location,
          category: 'sports',
          visibility: 'family_shared',
          source: 'manual',
          groupTag,
          notes: note,
          logisticsChips: [
            chip(nextChipId(), 'driver', 'Drop-off'),
            chip(nextChipId(), 'pickup', 'Pick-up'),
          ],
        });
      } else if (dow === 6) {
        events.push({
          title: `${title} Game`,
          date,
          startTime: gameTime,
          endTime: addMinutesHHMM(gameTime, 90),
          location,
          category: 'sports',
          visibility: 'family_shared',
          source: 'manual',
          groupTag,
          notes: note,
          logisticsChips: [
            chip(nextChipId(), 'driver', 'Driver'),
            chip(nextChipId(), 'snack', 'Team Snacks'),
            chip(nextChipId(), 'bring', 'Gear / Jersey'),
          ],
        });
      }
    }
  } else if (templateId === 'sitter_night') {
    events.push(
      {
        title: `${title} — Dinner & Hangout`,
        date: startDate,
        startTime: '17:30',
        endTime: '19:30',
        location,
        category: 'family',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note,
        logisticsChips: [chip(nextChipId(), 'custom', 'Dinner & Cleanup')],
      },
      {
        title: `${title} — Bedtime Routine`,
        date: startDate,
        startTime: '19:45',
        endTime: '20:30',
        location,
        category: 'family',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note,
        logisticsChips: [chip(nextChipId(), 'custom', 'Bedtime')],
      }
    );
  } else if (templateId === 'after_school') {
    const startTime = config.afternoonTime || '16:00';
    for (let w = 0; w < weeks; w++) {
      const date = addDays(startDate, w * 7);
      events.push({
        title,
        date,
        startTime,
        endTime: addMinutesHHMM(startTime, 60),
        location,
        category: 'school',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note,
        logisticsChips: [
          chip(nextChipId(), 'driver', 'Drop-off'),
          chip(nextChipId(), 'pickup', 'Pick-up'),
          chip(nextChipId(), 'bring', 'Pack Bag / Gear'),
        ],
      });
    }
    tasks.push({
      title: `Pack bag & gear for ${title}`,
      dueDate: startDate,
      dueTime: addMinutesHHMM(startTime, -30),
      eventId: '',
      relativeOffsetMinutes: 30,
      completed: false,
      assignee: '',
    });
  } else if (templateId === 'out_of_town') {
    const days = weeks * 4;
    for (let i = 0; i < days; i++) {
      const date = addDays(startDate, i);
      events.push(
        {
          title: `${title} — Morning Check-In`,
          date,
          startTime: '08:00',
          endTime: '08:30',
          location,
          category: 'family',
          visibility: 'family_shared',
          source: 'manual',
          groupTag,
          notes: note,
          logisticsChips: [chip(nextChipId(), 'custom', 'Feed Pet / Morning Check')],
        },
        {
          title: `${title} — Evening Check-In`,
          date,
          startTime: '18:00',
          endTime: '18:30',
          location,
          category: 'family',
          visibility: 'family_shared',
          source: 'manual',
          groupTag,
          notes: note,
          logisticsChips: [
            chip(nextChipId(), 'custom', 'Feed Pet / Mail & Plants'),
          ],
        }
      );
    }
  } else if (templateId === 'sick_snow_day') {
    events.push(
      {
        title: `${title} — Morning Shift`,
        date: startDate,
        startTime: '08:00',
        endTime: '12:00',
        location,
        category: 'family',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note,
        logisticsChips: [chip(nextChipId(), 'custom', 'Morning Coverage')],
      },
      {
        title: `${title} — Afternoon Shift`,
        date: startDate,
        startTime: '12:00',
        endTime: '17:00',
        location,
        category: 'family',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note,
        logisticsChips: [chip(nextChipId(), 'custom', 'Afternoon Coverage')],
      }
    );
  } else if (templateId === 'birthday_hosting') {
    events.push(
      {
        title: `${title} — Setup & Pickups`,
        date: startDate,
        startTime: '11:00',
        endTime: '13:00',
        location,
        category: 'family',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note,
        logisticsChips: [
          chip(nextChipId(), 'pickup', 'Pickup Cake'),
          chip(nextChipId(), 'bring', 'Ice & Drinks'),
          chip(nextChipId(), 'custom', 'Setup'),
        ],
      },
      {
        title,
        date: startDate,
        startTime: '13:30',
        endTime: '16:30',
        location,
        category: 'family',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note,
        logisticsChips: [chip(nextChipId(), 'custom', 'Cleanup Crew')],
      }
    );
    tasks.push({
      title: `Confirm cake & RSVPs for ${title}`,
      dueDate: startDate,
      dueTime: '09:30',
      eventId: '',
      relativeOffsetMinutes: null,
      completed: false,
      assignee: '',
    });
  } else if (templateId === 'meal_train') {
    const count = weeks * 5;
    for (let i = 0; i < count; i++) {
      const date = addDays(startDate, i);
      events.push({
        title: `${title} — Dinner Drop-Off`,
        date,
        startTime: '17:30',
        endTime: '18:30',
        location,
        category: 'family',
        visibility: 'family_shared',
        source: 'manual',
        groupTag,
        notes: note,
        logisticsChips: [chip(nextChipId(), 'snack', 'Dinner Drop-Off')],
      });
    }
  }

  return {
    templateId,
    groupTag,
    shareLabel: title,
    permission: tpl.defaultPermission,
    events,
    tasks,
  };
}
