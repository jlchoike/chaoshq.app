import type { HouseholdEvent, LogisticsChip, TriageDiff } from '../types';

/**
 * Pure domain helpers shared by the household store and unit tests.
 * Keeping state transitions pure isolates business invariants from Firestore I/O.
 */

export function toggleChipInList(
  chips: LogisticsChip[],
  chipId: string,
  fallbackAssignee: string
): LogisticsChip[] {
  return chips.map((chip) => {
    if (chip.id !== chipId) return chip;
    const nextClaimed = !chip.claimed;
    return {
      ...chip,
      claimed: nextClaimed,
      assignee: nextClaimed ? chip.assignee || fallbackAssignee : '',
    };
  });
}

export function mergeDiffIntoEvent(
  existing: HouseholdEvent,
  diff: TriageDiff,
  nowIso: string
): Pick<
  HouseholdEvent,
  'title' | 'date' | 'startTime' | 'endTime' | 'location' | 'logisticsChips' | 'updatedAt'
> {
  return {
    title: diff.proposedTitle || existing.title,
    date: diff.proposedDate || existing.date,
    startTime: diff.proposedStartTime || existing.startTime,
    endTime: diff.proposedEndTime || existing.endTime,
    location: diff.proposedLocation || existing.location,
    logisticsChips: [...existing.logisticsChips, ...(diff.proposedChips || [])],
    updatedAt: nowIso,
  };
}
