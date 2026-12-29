package reminders

import (
	"fmt"
	"strings"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

// IsWithinQuietHours evaluates whether nowHHMM falls inside [quietStart, quietEnd],
// supporting overnight windows such as 21:30–06:30.
func IsWithinQuietHours(nowHHMM, quietStart, quietEnd string) bool {
	if quietStart <= quietEnd {
		return nowHHMM >= quietStart && nowHHMM <= quietEnd
	}
	return nowHHMM >= quietStart || nowHHMM <= quietEnd
}

// EvaluatePendingNudges produces zero-noise actionable nudges for a household,
// marking items held when quiet hours are active.
func EvaluatePendingNudges(
	now time.Time,
	prefs models.ReminderPreferences,
	events []models.HouseholdEvent,
	diffs []models.TriageDiff,
) []models.PendingNudge {
	tzName := prefs.Timezone
	if tzName == "" {
		tzName = "America/Detroit"
	}
	loc, err := time.LoadLocation(tzName)
	if err != nil {
		loc = time.UTC
	}
	localNow := now.In(loc)
	today := localNow.Format("2006-01-02")
	nowHHMM := localNow.Format("15:04")

	quietStart := prefs.QuietStart
	if quietStart == "" {
		quietStart = "21:30"
	}
	quietEnd := prefs.QuietEnd
	if quietEnd == "" {
		quietEnd = "06:30"
	}
	quiet := IsWithinQuietHours(nowHHMM, quietStart, quietEnd)

	nudges := make([]models.PendingNudge, 0)

	pendingCount := 0
	for _, d := range diffs {
		if d.Status == "pending" {
			pendingCount++
		}
	}
	if prefs.TriageSummaryEnabled && pendingCount > 0 {
		noun := "items"
		if pendingCount == 1 {
			noun = "item"
		}
		nudges = append(nudges, models.PendingNudge{
			ID:          "nudge-triage",
			Kind:        "Triage Digest",
			Title:       fmt.Sprintf("%d pending %s in Triage Firewall", pendingCount, noun),
			Detail:      fmt.Sprintf("Batched for %s digest (%s).", prefs.MorningDigestTime, tzName),
			HeldByQuiet: quiet,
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
				nudges = append(nudges, models.PendingNudge{
					ID:          "nudge-chip-" + ev.ID,
					Kind:        "Logistics Gap",
					Title:       fmt.Sprintf("Unclaimed logistics for %s", ev.Title),
					Detail:      fmt.Sprintf("%s · Nudge %dm before %s", strings.Join(unclaimed, ", "), prefs.LeadMinutes, ev.StartTime),
					HeldByQuiet: quiet,
				})
			}
		}
	}

	return nudges
}
