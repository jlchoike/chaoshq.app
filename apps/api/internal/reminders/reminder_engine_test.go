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
		{"overnight boundary end", "06:30", "21:30", "06:30", true},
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

func TestEvaluatePendingNudges(t *testing.T) {
	detroit, err := time.LoadLocation("America/Detroit")
	if err != nil {
		t.Fatalf("failed to load America/Detroit: %v", err)
	}

	prefs := models.ReminderPreferences{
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
			ID:        "past-ev",
			Title:     "Yesterday Event",
			Date:      "2026-12-27",
			StartTime: "10:00",
			LogisticsChips: []models.LogisticsChip{
				{ID: "c0", Type: "driver", Label: "Old", Claimed: false},
			},
		},
		{
			ID:        "today-ev",
			Title:     "U10 Soccer Practice",
			Date:      "2026-12-28",
			StartTime: "17:30",
			LogisticsChips: []models.LogisticsChip{
				{ID: "c1", Type: "driver", Label: "Drop-off", Claimed: true},
				{ID: "c2", Type: "pickup", Label: "Pickup", Claimed: false},
			},
		},
	}

	diffs := []models.TriageDiff{
		{ID: "d1", Status: "pending"},
		{ID: "d2", Status: "approved"},
	}

	t.Run("daytime emits active nudges for pending triage and unclaimed future chips", func(t *testing.T) {
		daytime := time.Date(2026, 12, 28, 15, 0, 0, 0, detroit)
		got := EvaluatePendingNudges(daytime, prefs, events, diffs)
		if len(got) != 2 {
			t.Fatalf("expected 2 nudges, got %d: %+v", len(got), got)
		}
		for _, n := range got {
			if n.HeldByQuiet {
				t.Errorf("expected daytime nudge %q not to be held by quiet hours", n.ID)
			}
		}
	})

	t.Run("quiet hours marks nudges held without dropping them", func(t *testing.T) {
		lateNight := time.Date(2026, 12, 28, 22, 45, 0, 0, detroit)
		got := EvaluatePendingNudges(lateNight, prefs, events, diffs)
		if len(got) != 2 {
			t.Fatalf("expected 2 nudges, got %d", len(got))
		}
		for _, n := range got {
			if !n.HeldByQuiet {
				t.Errorf("expected late-night nudge %q to have HeldByQuiet=true", n.ID)
			}
		}
	})
}
