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
  const dayOfWeek = dt.getDay(); // 0 = Sun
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
    lines.push('No scheduled events.');
  } else {
    for (const ev of dayEvents) {
      const loc = ev.location ? ` @ ${ev.location}` : '';
      lines.push(`• ${formatTime12h(ev.startTime)}–${formatTime12h(ev.endTime)} | ${ev.title}${loc}`);
      if (ev.logisticsChips.length > 0) {
        const chipSummary = ev.logisticsChips
          .map((c: LogisticsChip) => `${c.type}: ${c.label}${c.assignee ? ` (${c.assignee})` : ' [open]'}`)
          .join(' · ');
        lines.push(`  Logistics: ${chipSummary}`);
      }
    }
  }

  if (dayTasks.length > 0) {
    lines.push('');
    lines.push('Checklist:');
    for (const t of dayTasks) {
      const timeTag =
        t.relativeOffsetMinutes !== null && t.eventId
          ? ` (-${t.relativeOffsetMinutes}m before event)`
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
  // Overnight quiet window (e.g., 21:30–06:30)
  return nowHHMM >= quietStart || nowHHMM <= quietEnd;
}
