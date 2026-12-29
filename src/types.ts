export type ChipType = 'driver' | 'pickup' | 'bring' | 'carpool' | 'snack' | 'custom';

export type EventCategory = 'sports' | 'school' | 'family' | 'medical' | 'work' | 'errands';

export type Visibility = 'family_shared' | 'private_busy';

export type EventSource = 'manual' | 'sms' | 'ics' | 'paper' | 'flyer';

export type TriageSourceType = 'sms' | 'flyer' | 'ics' | 'paper_snapshot';

export type TriageActionType = 'create_event' | 'update_event' | 'create_task';

export type TriageStatus = 'pending' | 'approved' | 'merged' | 'dismissed';

export type NavTab = 'day' | 'week' | 'month' | 'triage' | 'paper' | 'reminders';

export interface LogisticsChip {
  id: string;
  type: ChipType;
  label: string;
  assignee: string;
  claimed: boolean;
}

export interface HouseholdEvent {
  id: string;
  ownerId: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  location: string;
  category: EventCategory;
  visibility: Visibility;
  source: EventSource;
  logisticsChips: LogisticsChip[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface HouseholdTask {
  id: string;
  ownerId: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  dueTime: string; // HH:MM or ''
  eventId: string; // '' if standalone
  relativeOffsetMinutes: number | null;
  completed: boolean;
  assignee: string;
  createdAt: string;
  updatedAt: string;
}

export interface TriageDiff {
  id: string;
  ownerId: string;
  sourceType: TriageSourceType;
  rawInput: string;
  actionType: TriageActionType;
  status: TriageStatus;
  proposedTitle: string;
  proposedDate: string;
  proposedStartTime: string;
  proposedEndTime: string;
  proposedLocation: string;
  proposedCategory: EventCategory;
  proposedChips: LogisticsChip[];
  targetEventId: string;
  confidence: number;
  createdAt: string;
  resolvedAt: string;
}

export interface ReminderPreferences {
  id: string;
  ownerId: string;
  timezone: string;
  quietStart: string; // HH:MM
  quietEnd: string; // HH:MM
  morningDigestTime: string; // HH:MM
  leadMinutes: number;
  logisticsNudges: boolean;
  triageSummaryEnabled: boolean;
  updatedAt: string;
}
