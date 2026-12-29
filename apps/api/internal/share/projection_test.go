package share

import (
	"errors"
	"testing"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

func TestProjectSharedEventsStripsPrivateBusyAndSorts(t *testing.T) {
	events := []models.HouseholdEvent{
		{
			ID:         "e2",
			OwnerID:    "secret-uid",
			Title:      "Soccer Practice",
			Date:       "2026-12-30",
			StartTime:  "17:00",
			EndTime:    "18:30",
			Location:   "West Park",
			Category:   "sports",
			Visibility: "family_shared",
			Notes:      "Internal private note",
			LogisticsChips: []models.LogisticsChip{
				{ID: "c1", Type: "pickup", Label: "Pickup Maya"},
			},
		},
		{
			ID:         "e-private",
			OwnerID:    "secret-uid",
			Title:      "Confidential Performance Review",
			Date:       "2026-12-29",
			StartTime:  "10:00",
			EndTime:    "11:00",
			Category:   "work",
			Visibility: "private_busy",
		},
		{
			ID:         "e1",
			OwnerID:    "secret-uid",
			Title:      "School Drop-Off",
			Date:       "2026-12-29",
			StartTime:  "08:00",
			EndTime:    "08:25",
			Category:   "school",
			Visibility: "family_shared",
		},
	}

	projected := ProjectSharedEvents(events)
	if len(projected) != 2 {
		t.Fatalf("expected 2 public events (private_busy stripped), got %d", len(projected))
	}
	if projected[0].ID != "e1" || projected[1].ID != "e2" {
		t.Fatalf("expected chronological sort [e1, e2], got [%s, %s]", projected[0].ID, projected[1].ID)
	}
	if len(projected[1].LogisticsChips) != 1 || projected[1].LogisticsChips[0].ID != "c1" {
		t.Fatalf("expected helper chips preserved, got %+v", projected[1].LogisticsChips)
	}
}

func TestClaimChipOnEventsPreventsDoubleClaimAndSupportsUnclaim(t *testing.T) {
	events := []models.HouseholdEvent{
		{
			ID:         "e1",
			Visibility: "family_shared",
			LogisticsChips: []models.LogisticsChip{
				{ID: "c1", Type: "pickup", Label: "Pickup Maya", Claimed: false},
			},
		},
	}

	// First guest claims cleanly
	updated, err := ClaimChipOnEvents(events, "c1", "Grandma", false)
	if err != nil {
		t.Fatalf("unexpected claim error: %v", err)
	}
	if !updated.LogisticsChips[0].Claimed || updated.LogisticsChips[0].Assignee != "Grandma" {
		t.Fatalf("expected Grandma claimed, got %+v", updated.LogisticsChips[0])
	}

	// Second guest cannot overwrite Grandma's claim
	_, err = ClaimChipOnEvents([]models.HouseholdEvent{updated}, "c1", "Uncle Ben", false)
	if !errors.Is(err, ErrChipAlreadyClaimed) {
		t.Fatalf("expected ErrChipAlreadyClaimed, got %v", err)
	}

	// Unclaim succeeds cleanly
	unclaimed, err := ClaimChipOnEvents([]models.HouseholdEvent{updated}, "c1", "Grandma", true)
	if err != nil {
		t.Fatalf("unexpected unclaim error: %v", err)
	}
	if unclaimed.LogisticsChips[0].Claimed || unclaimed.LogisticsChips[0].Assignee != "" {
		t.Fatalf("expected chip unclaimed, got %+v", unclaimed.LogisticsChips[0])
	}
}

func TestExtractEmailAlias(t *testing.T) {
	cases := map[string]string{
		"inbox+fam8a9b2c@chaoshq.app":            "fam8a9b2c",
		"ChaosHQ <INBOX+Fam_1234@chaoshq.app>":   "fam_1234",
		"someone@example.com":                    "",
		"inbox+ab@chaoshq.app":                   "", // too short
	}
	for input, want := range cases {
		if got := ExtractEmailAlias(input); got != want {
			t.Errorf("ExtractEmailAlias(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestProjectAndClaimRespectsGroupTagScope(t *testing.T) {
	events := []models.HouseholdEvent{
		{
			ID:         "carpool-1",
			Title:      "Oak Ridge Drop-Off",
			Date:       "2027-01-04",
			StartTime:  "07:45",
			Visibility: "family_shared",
			GroupTag:   "carpool-oak-ridge",
			LogisticsChips: []models.LogisticsChip{
				{ID: "c-carpool", Type: "driver", Label: "Drop-off Driver"},
			},
		},
		{
			ID:         "dentist-1",
			Title:      "Maya Dentist",
			Date:       "2027-01-04",
			StartTime:  "14:00",
			Visibility: "family_shared",
			GroupTag:   "",
			LogisticsChips: []models.LogisticsChip{
				{ID: "c-dentist", Type: "driver", Label: "Drive to dentist"},
			},
		},
	}

	scoped := ProjectSharedEventsForGroup(events, "carpool-oak-ridge")
	if len(scoped) != 1 || scoped[0].ID != "carpool-1" {
		t.Fatalf("expected only carpool-1 in scoped projection, got %+v", scoped)
	}

	// Claiming a chip outside the scoped group must fail with ErrChipNotFound
	if _, err := ClaimChipOnEventsForGroup(events, "carpool-oak-ridge", "c-dentist", "Neighbor Sarah", false); !errors.Is(err, ErrChipNotFound) {
		t.Fatalf("expected ErrChipNotFound for out-of-scope chip, got %v", err)
	}
}

func TestClaimRecurringChipsAndToggleRider(t *testing.T) {
	// 2027-01-05, 2027-01-12, 2027-01-19 are Tuesdays
	events := []models.HouseholdEvent{
		{
			ID: "tue-1-am", Date: "2027-01-05", StartTime: "07:45", Visibility: "family_shared", GroupTag: "carpool-1",
			LogisticsChips: []models.LogisticsChip{{ID: "c1", Type: "carpool", Label: "Drop-off Driver"}},
			Riders:         []models.RiderStatus{{Name: "Maya", Riding: true}, {Name: "Leo", Riding: true}},
		},
		{
			ID: "tue-1-pm", Date: "2027-01-05", StartTime: "15:15", Visibility: "family_shared", GroupTag: "carpool-1",
			LogisticsChips: []models.LogisticsChip{{ID: "c1-pm", Type: "pickup", Label: "Pick-up Driver"}},
			Riders:         []models.RiderStatus{{Name: "Maya", Riding: true}, {Name: "Leo", Riding: true}},
		},
		{
			ID: "tue-2-am", Date: "2027-01-12", StartTime: "07:45", Visibility: "family_shared", GroupTag: "carpool-1",
			LogisticsChips: []models.LogisticsChip{{ID: "c2", Type: "carpool", Label: "Drop-off Driver", Claimed: true, Assignee: "Mike"}},
		},
		{
			ID: "tue-3-am", Date: "2027-01-19", StartTime: "07:45", Visibility: "family_shared", GroupTag: "carpool-1",
			LogisticsChips: []models.LogisticsChip{{ID: "c3", Type: "carpool", Label: "Drop-off Driver"}},
		},
	}

	// Sarah claims all Tuesday AMs -> claims tue-1-am and tue-3-am, skips Mike's tue-2-am, ignores PM
	updated, skipped, err := ClaimRecurringChips(events, "carpool-1", "c1", "Sarah", false)
	if err != nil {
		t.Fatalf("ClaimRecurringChips error: %v", err)
	}
	if len(updated) != 2 || skipped != 1 {
		t.Fatalf("expected 2 updated and 1 skipped (Mike), got updated=%d skipped=%d", len(updated), skipped)
	}

	// Toggle Leo to Not Riding on Tuesday AM ONLY (PM remains untouched)
	toggled, err := ToggleRiderOnEvent(events, "carpool-1", "tue-1-am", "Leo", false)
	if err != nil {
		t.Fatalf("ToggleRiderOnEvent error: %v", err)
	}
	if toggled.Riders[1].Name != "Leo" || toggled.Riders[1].Riding != false {
		t.Fatalf("expected Leo riding=false on AM, got %+v", toggled.Riders)
	}
	if events[1].Riders[1].Riding != true {
		t.Fatalf("expected PM rider status unchanged")
	}
}
