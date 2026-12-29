package intake

import (
	"strings"
	"testing"
	"time"
)

func TestParseRawIntakeAt(t *testing.T) {
	fixedNow := time.Date(2026, 12, 28, 15, 0, 0, 0, time.UTC)

	tests := []struct {
		name           string
		raw            string
		sourceType     string
		wantAction     string
		wantDate       string
		wantStart      string
		wantEnd        string
		wantCategory   string
		wantLocation   string
		wantChipTypes  []string
		minConfidence  float64
	}{
		{
			name:          "SMS coach reschedule with range and chips",
			raw:           "Coach Mike: Soccer practice moved to 5:45pm-7:00pm at West Park Field 2. Please bring cleats and let us know who can cover pickup!",
			sourceType:    "sms",
			wantAction:    "update_event",
			wantDate:      "2026-12-28",
			wantStart:     "17:45",
			wantEnd:       "19:00",
			wantCategory:  "sports",
			wantLocation:  "West Park Field 2",
			wantChipTypes: []string{"pickup", "bring"},
			minConfidence: 0.85,
		},
		{
			name:          "ICS VEVENT block",
			raw:           "BEGIN:VEVENT\nSUMMARY:Elementary Science Fair\nLOCATION:Oakwood Gym\nDTSTART:20261230T180000\nDTEND:20261230T193000\nEND:VEVENT",
			sourceType:    "ics",
			wantAction:    "create_event",
			wantDate:      "2026-12-30",
			wantStart:     "18:00",
			wantEnd:       "19:30",
			wantCategory:  "school",
			wantLocation:  "Oakwood Gym",
			wantChipTypes: nil,
			minConfidence: 0.90,
		},
		{
			name:          "Paper counter handwritten medical note",
			raw:           "Note: Dentist cleaning 2026-12-31 3:15pm @ Bright Smile Dental - bring insurance form",
			sourceType:    "paper_snapshot",
			wantAction:    "create_event",
			wantDate:      "2026-12-31",
			wantStart:     "15:15",
			wantEnd:       "16:15",
			wantCategory:  "medical",
			wantLocation:  "Bright Smile Dental - bring insurance form",
			wantChipTypes: []string{"bring"},
			minConfidence: 0.85,
		},
		{
			name:          "Unstructured family note without time falls back cleanly",
			raw:           "Grandma visiting for dinner with snacks and carpool",
			sourceType:    "sms",
			wantAction:    "create_event",
			wantDate:      "2026-12-28",
			wantStart:     "16:30",
			wantEnd:       "17:30",
			wantCategory:  "family",
			wantLocation:  "",
			wantChipTypes: []string{"snack", "carpool"},
			minConfidence: 0.70,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := ParseRawIntakeAt(tc.raw, tc.sourceType, "America/Detroit", fixedNow)
			if got.ActionType != tc.wantAction {
				t.Errorf("ActionType = %q, want %q", got.ActionType, tc.wantAction)
			}
			if got.ProposedDate != tc.wantDate {
				t.Errorf("ProposedDate = %q, want %q", got.ProposedDate, tc.wantDate)
			}
			if got.ProposedStartTime != tc.wantStart {
				t.Errorf("ProposedStartTime = %q, want %q", got.ProposedStartTime, tc.wantStart)
			}
			if got.ProposedEndTime != tc.wantEnd {
				t.Errorf("ProposedEndTime = %q, want %q", got.ProposedEndTime, tc.wantEnd)
			}
			if got.ProposedCategory != tc.wantCategory {
				t.Errorf("ProposedCategory = %q, want %q", got.ProposedCategory, tc.wantCategory)
			}
			if tc.wantLocation != "" && got.ProposedLocation != tc.wantLocation {
				t.Errorf("ProposedLocation = %q, want %q", got.ProposedLocation, tc.wantLocation)
			}
			if got.Confidence < tc.minConfidence {
				t.Errorf("Confidence = %.2f, want >= %.2f", got.Confidence, tc.minConfidence)
			}
			gotTypes := make(map[string]bool)
			for _, c := range got.ProposedChips {
				gotTypes[c.Type] = true
			}
			for _, wantType := range tc.wantChipTypes {
				if !gotTypes[wantType] {
					t.Errorf("missing expected chip type %q in %+v", wantType, got.ProposedChips)
				}
			}
		})
	}
}

func TestTruncateRunesPreservesMultibyteUTF8(t *testing.T) {
	input := strings.Repeat("⏰", 90)
	got := truncateRunes(input, 10)
	if len([]rune(got)) != 10 {
		t.Fatalf("expected 10 runes, got %d", len([]rune(got)))
	}
	if !strings.HasPrefix(got, "⏰⏰") {
		t.Fatalf("expected valid UTF-8 emoji prefix, got %q", got)
	}
}
