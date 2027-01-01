import type { HouseholdEvent, HouseholdTask, LogisticsChip } from '../types';

export function formatDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return formatDateISO(dt);
}

export function getWeekStart(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayOfWeek = dt.getDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  dt.setDate(dt.getDate() + mondayOffset);
  return formatDateISO(dt);
}

export function formatTime12h(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatReadableDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

export function formatShortWeekday(isoDate: string): { weekday: string; dayNum: string; monthShort: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return {
    weekday: dt.toLocaleDateString('en-US', { weekday: 'short' }),
    dayNum: String(d),
    monthShort: dt.toLocaleDateString('en-US', { month: 'short' }),
  };
}

export function formatCopyDayText(
  isoDate: string,
  events: HouseholdEvent[],
  tasks: HouseholdTask[],
  includePrivate = false
): string {
  const dayEvents = events
    .filter((e) => e.date === isoDate && (includePrivate || e.visibility !== 'private_busy'))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const dayTasks = tasks.filter((t) => t.dueDate === isoDate && !t.completed);

  const lines: string[] = [
    `ChaosHQ — ${formatReadableDate(isoDate)}`,
    '──────────────────────────',
  ];

  if (dayEvents.length === 0) {
    lines.push('Nothing planned for today.');
  } else {
    for (const ev of dayEvents) {
      const loc = ev.location ? ` @ ${ev.location}` : '';
      lines.push(`• ${formatTime12h(ev.startTime)}–${formatTime12h(ev.endTime)} | ${ev.title}${loc}`);
      if (ev.logisticsChips.length > 0) {
        const chipSummary = ev.logisticsChips
          .map((c: LogisticsChip) => `${c.type}: ${c.label}${c.assignee ? ` (${c.assignee})` : ' [needs someone]'}`)
          .join(' · ');
        lines.push(`  Who's On It: ${chipSummary}`);
      }
    }
  }

  if (dayTasks.length > 0) {
    lines.push('');
    lines.push("Don't forget:");
    for (const t of dayTasks) {
      const timeTag =
        t.relativeOffsetMinutes !== null && t.eventId
          ? ` (${t.relativeOffsetMinutes} min before)`
          : t.dueTime
          ? ` (by ${formatTime12h(t.dueTime)})`
          : '';
      lines.push(`[ ] ${t.title}${timeTag}`);
    }
  }

  return lines.join('\n');
}

export function isWithinQuietHours(nowHHMM: string, quietStart: string, quietEnd: string): boolean {
  if (quietStart <= quietEnd) {
    return nowHHMM >= quietStart && nowHHMM <= quietEnd;
  }
  return nowHHMM >= quietStart || nowHHMM <= quietEnd;
}

function toMinutes(hhmm: string): number {
  const m = (hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Returns true when another event on the same date genuinely overlaps in time
 * (true double-booking, the only push notification trigger).
 */
export function hasEventConflict(target: HouseholdEvent, allEvents: HouseholdEvent[]): boolean {
  const s1 = toMinutes(target.startTime);
  const e1 = toMinutes(target.endTime);
  if (s1 < 0 || e1 <= s1) return false;
  return allEvents.some((other) => {
    if (other.id === target.id || other.date !== target.date) return false;
    const s2 = toMinutes(other.startTime);
    const e2 = toMinutes(other.endTime);
    if (s2 < 0 || e2 <= s2) return false;
    return s1 < e2 && s2 < e1;
  });
}

const PARTICIPANT_PALETTE = ['#0037B0', '#8E004B', '#006A63', '#4F46E5'] as const;

/**
 * Computes the tiny circular kid/participant initial dot shown on collapsed
 * mobile event cards (e.g., M for Maya, L for Leo).
 */
export function getParticipantBadge(ev: HouseholdEvent): {
  initial: string;
  name: string;
  color: string;
} {
  const name =
    ev.participants?.find((p) => p.trim()) ||
    ev.riders?.find((r) => r.riding)?.name ||
    ev.riders?.[0]?.name ||
    ev.title.trim() ||
    'F';
  const clean = name.trim();
  const initial = (clean[0] || 'F').toUpperCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) % PARTICIPANT_PALETTE.length;
  }
  return {
    initial,
    name: clean,
    color: PARTICIPANT_PALETTE[Math.abs(hash) % PARTICIPANT_PALETTE.length],
  };
}

export type OwnerPillKind = 'conflict' | 'needs_ride' | 'claimed';

/**
 * Resolves the single tappable owner/status pill for collapsed mobile cards:
 * - Red (`! Conflict`): true double-booking
 * - Amber (`? Ride`): unassigned ride/logistics gap
 * - Teal (`Jamie` / owner): claimed owner
 */
export function getEventOwnerPillStatus(
  ev: HouseholdEvent,
  allEvents: HouseholdEvent[]
): { kind: OwnerPillKind; label: string; ownerName: string } {
  const claimedChip = ev.logisticsChips.find((c) => c.claimed && c.assignee.trim());
  const ownerName = (ev.planOwner || claimedChip?.assignee || '').trim();
  const hasOpenRideOrChip = ev.logisticsChips.some((c) => !c.claimed);

  if (hasEventConflict(ev, allEvents)) {
    return { kind: 'conflict', label: '! Conflict', ownerName };
  }
  if (hasOpenRideOrChip || !ownerName) {
    return { kind: 'needs_ride', label: '? Ride', ownerName };
  }
  const firstWord = ownerName.split(/\s+/)[0] || ownerName;
  return { kind: 'claimed', label: firstWord, ownerName };
}
