package reminders

import (
	"testing"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

func TestIsWithinQuietHours(t *testing.T) {
	tests := []struct {
		name  string
		now   string
		start string
		end   string
		want  bool
	}{
		{"overnight late evening", "22:15", "21:30", "06:30", true},
		{"overnight early morning", "05:45", "21:30", "06:30", true},
		{"overnight daytime", "14:00", "21:30", "06:30", false},
		{"overnight boundary start", "21:30", "21:30", "06:30", true},
		{"overnight boundary end exclusive", "06:30", "21:30", "06:30", false},
		{"same-day window inside", "13:00", "12:00", "14:00", true},
		{"same-day window outside", "15:00", "12:00", "14:00", false},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := IsWithinQuietHours(tc.now, tc.start, tc.end); got != tc.want {
				t.Errorf("IsWithinQuietHours(%q, %q, %q) = %v, want %v", tc.now, tc.start, tc.end, got, tc.want)
			}
		})
	}
}

func TestEvaluateScheduledTriggers(t *testing.T) {
	detroit, err := time.LoadLocation("America/Detroit")
	if err != nil {
		t.Fatalf("failed to load America/Detroit: %v", err)
	}

	prefs := models.ReminderPreferences{
		OwnerID:              "u1",
		Timezone:             "America/Detroit",
		QuietStart:           "21:30",
		QuietEnd:             "06:30",
		MorningDigestTime:    "07:00",
		LeadMinutes:          30,
		LogisticsNudges:      true,
		TriageSummaryEnabled: true,
	}

	t.Run("morning_brief fires at 07:00 only when pending triage exists", func(t *testing.T) {
		morning := time.Date(2026, 12, 28, 7, 5, 0, 0, detroit)
		// Zero-noise suppression when no pending items
		if got := EvaluateScheduledTriggers(morning, prefs, nil); len(got) != 0 {
			t.Fatalf("expected 0 nudges with no pending triage, got %d", len(got))
		}
		diffs := []models.TriageDiff{{ID: "d1", Status: "pending", CreatedAt: morning.Add(-1 * time.Hour).UTC().Format(time.RFC3339)}}
		got := EvaluateScheduledTriggers(morning, prefs, diffs)
		if len(got) != 1 || got[0].ID != "morning_brief_2026-12-28" || got[0].TargetMode != "triage" {
			t.Fatalf("unexpected morning_brief nudge: %+v", got)
		}
	})

	t.Run("pending_triage_decay fires at 17:00 only for pending items older than 6h", func(t *testing.T) {
		evening := time.Date(2026, 12, 28, 17, 5, 0, 0, detroit)
		fresh := []models.TriageDiff{{ID: "d1", Status: "pending", CreatedAt: evening.Add(-2 * time.Hour).UTC().Format(time.RFC3339)}}
		if got := EvaluateScheduledTriggers(evening, prefs, fresh); len(got) != 0 {
			t.Fatalf("expected 0 decay nudges for fresh items, got %d", len(got))
		}
		stale := []models.TriageDiff{{ID: "d2", Status: "pending", CreatedAt: evening.Add(-7 * time.Hour).UTC().Format(time.RFC3339)}}
		got := EvaluateScheduledTriggers(evening, prefs, stale)
		if len(got) != 1 || got[0].ID != "pending_triage_decay_2026-12-28" || got[0].TargetMode != "triage" {
			t.Fatalf("unexpected decay nudge: %+v", got)
		}
	})

	t.Run("paper_reconcile fires Sunday 19:00 with deep link to paper mode", func(t *testing.T) {
		sundayEve := time.Date(2026, 12, 27, 19, 5, 0, 0, detroit)
		got := EvaluateScheduledTriggers(sundayEve, prefs, nil)
		if len(got) != 1 || got[0].ID != "paper_reconcile_2026-12-27" || got[0].TargetMode != "paper" {
			t.Fatalf("unexpected paper_reconcile nudge: %+v", got)
		}
	})

	t.Run("quiet hours suppress all scheduled triggers", func(t *testing.T) {
		quiet := time.Date(2026, 12, 28, 22, 0, 0, 0, detroit)
		stale := []models.TriageDiff{{ID: "d2", Status: "pending", CreatedAt: quiet.Add(-10 * time.Hour).UTC().Format(time.RFC3339)}}
		if got := EvaluateScheduledTriggers(quiet, prefs, stale); len(got) != 0 {
			t.Fatalf("expected quiet hours suppression, got %+v", got)
		}
	})
}

func TestEvaluatePendingNudgesDeepLinks(t *testing.T) {
	detroit, _ := time.LoadLocation("America/Detroit")
	prefs := models.ReminderPreferences{
		OwnerID:              "u1",
		Timezone:             "America/Detroit",
		QuietStart:           "21:30",
		QuietEnd:             "06:30",
		MorningDigestTime:    "07:15",
		LeadMinutes:          30,
		LogisticsNudges:      true,
		TriageSummaryEnabled: true,
	}
	events := []models.HouseholdEvent{
		{
			ID:        "ev-1",
			Title:     "Soccer Practice",
			Date:      "2026-12-28",
			StartTime: "17:30",
			LogisticsChips: []models.LogisticsChip{
				{ID: "c1", Type: "pickup", Label: "Pickup", Claimed: false},
			},
		},
	}
	diffs := []models.TriageDiff{{ID: "d1", Status: "pending", CreatedAt: "2026-12-28T10:00:00Z"}}
	daytime := time.Date(2026, 12, 28, 15, 0, 0, 0, detroit)

	got := EvaluatePendingNudges(daytime, prefs, events, diffs)
	if len(got) != 2 {
		t.Fatalf("expected 2 nudges, got %d", len(got))
	}
	if got[0].TargetMode != "triage" || got[1].TargetMode != "day" || got[1].TargetDate != "2026-12-28" {
		t.Errorf("expected deep-link targets triage and day/2026-12-28, got %+v", got)
	}
}
