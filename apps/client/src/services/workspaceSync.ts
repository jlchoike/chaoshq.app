import { fetchWorkspaceApi } from './googleAuth';
import type { EventCategory, HouseholdEvent, HouseholdTask, TriageDiff } from '../types';

export interface GoogleCalendarEventItem {
  id: string;
  summary?: string;
  location?: string;
  description?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

export interface GoogleTaskItem {
  id: string;
  title?: string;
  notes?: string;
  due?: string;
  status?: 'needsAction' | 'completed';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function extractDateAndHHMM(dt?: { dateTime?: string; date?: string }, fallbackHHMM = '09:00'): {
  date: string;
  hhmm: string;
} {
  if (dt?.dateTime) {
    const parsed = new Date(dt.dateTime);
    if (!Number.isNaN(parsed.getTime())) {
      return {
        date: `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`,
        hhmm: `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`,
      };
    }
  }
  if (dt?.date && /^\d{4}-\d{2}-\d{2}$/.test(dt.date)) {
    return { date: dt.date, hhmm: fallbackHHMM };
  }
  const now = new Date();
  return {
    date: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`,
    hhmm: fallbackHHMM,
  };
}

function inferCategoryFromText(text: string): EventCategory {
  const lower = text.toLowerCase();
  if (/soccer|practice|game|swim|baseball|coach|field/.test(lower)) return 'sports';
  if (/school|teacher|pta|science|class|bus/.test(lower)) return 'school';
  if (/doctor|dentist|pediatric|clinic|checkup/.test(lower)) return 'medical';
  if (/meeting|standup|sync|review|work/.test(lower)) return 'work';
  return 'family';
}

/**
 * Maps an upstream Google Calendar event into a pending TriageDiff draft so
 * external calendar entries enter through the Triage Firewall.
 */
export function mapGoogleEventToTriageDraft(
  item: GoogleCalendarEventItem,
  ownerId: string,
  nowIso: string
): Omit<TriageDiff, 'id'> {
  const start = extractDateAndHHMM(item.start, '09:00');
  const end = extractDateAndHHMM(item.end, '10:00');
  const title = (item.summary || 'Google Calendar Event').trim().slice(0, 140);
  const location = (item.location || '').trim().slice(0, 200);
  const rawSummary = `Google Calendar: ${title} (${start.date} ${start.hhmm}–${end.hhmm}${
    location ? ` @ ${location}` : ''
  })`;

  return {
    ownerId,
    sourceType: 'ics',
    rawInput: rawSummary.slice(0, 2000),
    actionType: 'create_event',
    status: 'pending',
    proposedTitle: title,
    proposedDate: start.date,
    proposedStartTime: start.hhmm,
    proposedEndTime: end.hhmm,
    proposedLocation: location,
    proposedCategory: inferCategoryFromText(`${title} ${item.description || ''}`),
    proposedChips: [],
    targetEventId: '',
    confidence: 0.98,
    createdAt: nowIso,
    resolvedAt: '',
  };
}

/**
 * Builds a Google Calendar v3 event insert payload from a ChaosHQ HouseholdEvent.
 */
export function buildGoogleCalendarEventPayload(
  event: HouseholdEvent,
  timeZone = 'America/Detroit'
): Record<string, unknown> {
  const chipNotes =
    event.logisticsChips.length > 0
      ? `\n\nWho's On It:\n${event.logisticsChips
          .map((c) => `- [${c.claimed ? 'x' : ' '}] ${c.type}: ${c.label}${c.assignee ? ` (${c.assignee})` : ''}`)
          .join('\n')}`
      : '';

  return {
    summary: event.title,
    location: event.location || undefined,
    description: `${event.notes || ''}${chipNotes}`.trim() || undefined,
    start: {
      dateTime: `${event.date}T${event.startTime}:00`,
      timeZone,
    },
    end: {
      dateTime: `${event.date}T${event.endTime}:00`,
      timeZone,
    },
  };
}

export function mapGoogleTaskToHouseholdTask(
  item: GoogleTaskItem,
  ownerId: string,
  fallbackDate: string,
  nowIso: string
): Omit<HouseholdTask, 'id'> {
  const dueDate = item.due && /^\d{4}-\d{2}-\d{2}/.test(item.due) ? item.due.slice(0, 10) : fallbackDate;
  return {
    ownerId,
    title: (item.title || 'Google Task').trim().slice(0, 160),
    dueDate,
    dueTime: '',
    eventId: '',
    relativeOffsetMinutes: null,
    completed: item.status === 'completed',
    assignee: '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Builds a Google Tasks v1 insert payload with the ⏰ HH:MM fallback note
 * when a task is pinned relative to a calendar event.
 */
export function buildGoogleTaskPayload(task: HouseholdTask): Record<string, unknown> {
  const noteParts: string[] = [];
  if (task.dueTime) noteParts.push(`⏰ ${task.dueTime}`);
  if (task.relativeOffsetMinutes !== null) {
    noteParts.push(`(-${task.relativeOffsetMinutes}m before event)`);
  }
  if (task.assignee) noteParts.push(`Assignee: ${task.assignee}`);

  return {
    title: task.title,
    notes: noteParts.join(' '),
    due: `${task.dueDate}T00:00:00.000Z`,
    status: task.completed ? 'completed' : 'needsAction',
  };
}

export async function pullGoogleCalendarEvents(daysAhead = 14): Promise<GoogleCalendarEventItem[]> {
  const now = new Date();
  const max = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '25',
    timeMin: now.toISOString(),
    timeMax: max.toISOString(),
  });
  const data = await fetchWorkspaceApi<{ items?: GoogleCalendarEventItem[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    { method: 'GET' },
    { interactive: true }
  );
  return data.items || [];
}

export async function pushEventToGoogleCalendar(
  event: HouseholdEvent,
  timeZone = 'America/Detroit'
): Promise<{ id: string; htmlLink?: string }> {
  const payload = buildGoogleCalendarEventPayload(event, timeZone);
  return fetchWorkspaceApi<{ id: string; htmlLink?: string }>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { interactive: true }
  );
}

export async function pullGoogleTasks(): Promise<GoogleTaskItem[]> {
  const data = await fetchWorkspaceApi<{ items?: GoogleTaskItem[] }>(
    'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=25',
    { method: 'GET' },
    { interactive: true }
  );
  return data.items || [];
}

export async function pushTaskToGoogleTasks(task: HouseholdTask): Promise<{ id: string }> {
  const payload = buildGoogleTaskPayload(task);
  return fetchWorkspaceApi<{ id: string }>(
    'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { interactive: true }
  );
}
