package reminders

import (
	"fmt"
	"strings"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

const (
	TriggerMorningBrief        = "morning_brief"
	TriggerPendingTriageDecay  = "pending_triage_decay"
	TriggerPaperReconcile      = "paper_reconcile"
	TriggerUnclaimedLogistics  = "unclaimed_logistics"
	decayThreshold             = 6 * time.Hour
)

// IsWithinQuietHours evaluates whether nowHHMM falls inside [quietStart, quietEnd),
// handling overnight wrap such as 21:30–06:30 (cur >= start || cur < end).
func IsWithinQuietHours(nowHHMM, quietStart, quietEnd string) bool {
	if quietStart <= quietEnd {
		return nowHHMM >= quietStart && nowHHMM < quietEnd
	}
	return nowHHMM >= quietStart || nowHHMM < quietEnd
}

// DeterministicNudgeID builds `<trigger>_<YYYY-MM-DD>` so duplicate Cloud
// Scheduler ticks never double-fire when persisted with Firestore Create.
func DeterministicNudgeID(trigger, dateISO string) string {
	return fmt.Sprintf("%s_%s", trigger, dateISO)
}

// EvaluateScheduledTriggers evaluates the three Phase 1 scheduled triggers
// (morning_brief @ 07:00, pending_triage_decay @ 17:00 for >6h pending items,
// paper_reconcile @ Sunday 19:00) with zero-noise suppression and quiet hours.
func EvaluateScheduledTriggers(
	now time.Time,
	prefs models.ReminderPreferences,
	diffs []models.TriageDiff,
) []models.SyncNudgeRecord {
	loc := loadTZ(prefs.Timezone)
	localNow := now.In(loc)
	today := localNow.Format("2006-01-02")
	nowHHMM := localNow.Format("15:04")

	quietStart, quietEnd := normalizeQuiet(prefs.QuietStart, prefs.QuietEnd)
	if IsWithinQuietHours(nowHHMM, quietStart, quietEnd) {
		return nil
	}

	pending := make([]models.TriageDiff, 0)
	stalePending := 0
	for _, d := range diffs {
		if d.Status != "pending" {
			continue
		}
		pending = append(pending, d)
		if created, err := time.Parse(time.RFC3339, d.CreatedAt); err == nil {
			if now.Sub(created) > decayThreshold {
				stalePending++
			}
		}
	}

	out := make([]models.SyncNudgeRecord, 0, 3)
	nowIso := now.UTC().Format(time.RFC3339)

	// 1. morning_brief (07:00 local window) — only if pending triage items exist
	if prefs.TriageSummaryEnabled && len(pending) > 0 && nowHHMM >= "07:00" && nowHHMM < "07:15" {
		out = append(out, models.SyncNudgeRecord{
			ID:         DeterministicNudgeID(TriggerMorningBrief, today),
			OwnerID:    prefs.OwnerID,
			Trigger:    TriggerMorningBrief,
			Kind:       "Morning Brief",
			Title:      fmt.Sprintf("%d pending %s awaiting triage", len(pending), pluralize("item", len(pending))),
			Detail:     "Review your morning triage queue before the day kicks off.",
			TargetMode: "triage",
			TargetDate: today,
			CreatedAt:  nowIso,
		})
	}

	// 2. pending_triage_decay (17:00 local window) — only if pending items > 6 hours old
	if prefs.TriageSummaryEnabled && stalePending > 0 && nowHHMM >= "17:00" && nowHHMM < "17:15" {
		out = append(out, models.SyncNudgeRecord{
			ID:         DeterministicNudgeID(TriggerPendingTriageDecay, today),
			OwnerID:    prefs.OwnerID,
			Trigger:    TriggerPendingTriageDecay,
			Kind:       "Triage Decay",
			Title:      fmt.Sprintf("%d triage %s waiting over 6 hours", stalePending, pluralize("item", stalePending)),
			Detail:     "Clear lingering SMS, flyer, or paper updates before evening.",
			TargetMode: "triage",
			TargetDate: today,
			CreatedAt:  nowIso,
		})
	}

	// 3. paper_reconcile (Sunday 19:00 local window) — print/snap prompt
	if localNow.Weekday() == time.Sunday && nowHHMM >= "19:00" && nowHHMM < "19:15" {
		out = append(out, models.SyncNudgeRecord{
			ID:         DeterministicNudgeID(TriggerPaperReconcile, today),
			OwnerID:    prefs.OwnerID,
			Trigger:    TriggerPaperReconcile,
			Kind:       "Paper Bridge",
			Title:      "Sunday Paper Bridge check-in",
			Detail:     "Print next week's kitchen-counter sheet or capture handwritten notes.",
			TargetMode: "paper",
			TargetDate: today,
			CreatedAt:  nowIso,
		})
	}

	return out
}

// EvaluatePendingNudges produces the live zero-noise actionable nudge queue for
// GET /v1/reminders/pending with deep-link target_mode and target_date.
func EvaluatePendingNudges(
	now time.Time,
	prefs models.ReminderPreferences,
	events []models.HouseholdEvent,
	diffs []models.TriageDiff,
) []models.SyncNudgeRecord {
	loc := loadTZ(prefs.Timezone)
	localNow := now.In(loc)
	today := localNow.Format("2006-01-02")
	nowHHMM := localNow.Format("15:04")
	quietStart, quietEnd := normalizeQuiet(prefs.QuietStart, prefs.QuietEnd)
	quiet := IsWithinQuietHours(nowHHMM, quietStart, quietEnd)
	nowIso := now.UTC().Format(time.RFC3339)

	nudges := make([]models.SyncNudgeRecord, 0)

	pendingCount := 0
	staleCount := 0
	for _, d := range diffs {
		if d.Status == "pending" {
			pendingCount++
			if created, err := time.Parse(time.RFC3339, d.CreatedAt); err == nil && now.Sub(created) > decayThreshold {
				staleCount++
			}
		}
	}

	if prefs.TriageSummaryEnabled && pendingCount > 0 {
		trigger := TriggerMorningBrief
		detail := fmt.Sprintf("Batched for %s digest (%s).", prefs.MorningDigestTime, loc.String())
		if staleCount > 0 {
			trigger = TriggerPendingTriageDecay
			detail = fmt.Sprintf("%d waiting >6h · Tap to clear Triage Firewall.", staleCount)
		}
		nudges = append(nudges, models.SyncNudgeRecord{
			ID:          DeterministicNudgeID(trigger, today),
			OwnerID:     prefs.OwnerID,
			Trigger:     trigger,
			Kind:        "Triage Digest",
			Title:       fmt.Sprintf("%d pending %s in Triage Firewall", pendingCount, pluralize("item", pendingCount)),
			Detail:      detail,
			TargetMode:  "triage",
			TargetDate:  today,
			HeldByQuiet: quiet,
			CreatedAt:   nowIso,
		})
	}

	if prefs.LogisticsNudges {
		for _, ev := range events {
			if ev.Date < today {
				continue
			}
			unclaimed := make([]string, 0)
			for _, chip := range ev.LogisticsChips {
				if !chip.Claimed {
					unclaimed = append(unclaimed, fmt.Sprintf("%s: %s", chip.Type, chip.Label))
				}
			}
			if len(unclaimed) > 0 {
				nudges = append(nudges, models.SyncNudgeRecord{
					ID:          fmt.Sprintf("%s_%s", TriggerUnclaimedLogistics, ev.ID),
					OwnerID:     prefs.OwnerID,
					Trigger:     TriggerUnclaimedLogistics,
					Kind:        "Logistics Gap",
					Title:       fmt.Sprintf("Unclaimed logistics for %s", ev.Title),
					Detail:      fmt.Sprintf("%s · Nudge %dm before %s", strings.Join(unclaimed, ", "), prefs.LeadMinutes, ev.StartTime),
					TargetMode:  "day",
					TargetDate:  ev.Date,
					HeldByQuiet: quiet,
					CreatedAt:   nowIso,
				})
			}
		}
	}

	if localNow.Weekday() == time.Sunday && nowHHMM >= "18:00" {
		nudges = append(nudges, models.SyncNudgeRecord{
			ID:          DeterministicNudgeID(TriggerPaperReconcile, today),
			OwnerID:     prefs.OwnerID,
			Trigger:     TriggerPaperReconcile,
			Kind:        "Paper Bridge",
			Title:       "Sunday Paper Bridge check-in",
			Detail:      "Print next week's counter sheet or capture handwritten additions.",
			TargetMode:  "paper",
			TargetDate:  today,
			HeldByQuiet: quiet,
			CreatedAt:   nowIso,
		})
	}

	return nudges
}

func loadTZ(tzName string) *time.Location {
	if tzName == "" {
		tzName = "America/Detroit"
	}
	loc, err := time.LoadLocation(tzName)
	if err != nil {
		return time.UTC
	}
	return loc
}

func normalizeQuiet(start, end string) (string, string) {
	if start == "" {
		start = "21:30"
	}
	if end == "" {
		end = "06:30"
	}
	return start, end
}

func pluralize(word string, count int) string {
	if count == 1 {
		return word
	}
	return word + "s"
}
