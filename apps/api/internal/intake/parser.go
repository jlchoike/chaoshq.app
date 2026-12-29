package intake

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

type ParsedCandidate struct {
	ActionType        string                 `json:"actionType"`
	ProposedTitle     string                 `json:"proposedTitle"`
	ProposedDate      string                 `json:"proposedDate"`
	ProposedStartTime string                 `json:"proposedStartTime"`
	ProposedEndTime   string                 `json:"proposedEndTime"`
	ProposedLocation  string                 `json:"proposedLocation"`
	ProposedCategory  string                 `json:"proposedCategory"`
	ProposedChips     []models.LogisticsChip `json:"proposedChips"`
	Confidence        float64                `json:"confidence"`
}

var (
	reISODate     = regexp.MustCompile(`\b(20\d{2}-\d{2}-\d{2})\b`)
	reTimeRange   = regexp.MustCompile(`(?i)(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*[-–to]+\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)`)
	reSingleTime  = regexp.MustCompile(`(?i)\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b`)
	reLocation    = regexp.MustCompile(`(?i)(?:at|@|location:)\s+([A-Za-z0-9\s.'#-]{3,60}?)(?:[.,;\n]|$)`)
	reICSSummary  = regexp.MustCompile(`(?i)SUMMARY:(.+)`)
	reICSLocation = regexp.MustCompile(`(?i)LOCATION:(.+)`)
	reICSDTStart  = regexp.MustCompile(`(?i)DTSTART[^:]*:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?`)
	reICSDTEnd    = regexp.MustCompile(`(?i)DTEND[^:]*:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?`)
	rePrefix      = regexp.MustCompile(`(?i)^(re:|fwd:|note:|sms:)\s*`)
)

func ParseRawIntake(rawInput, sourceType, tzName string) ParsedCandidate {
	loc, err := time.LoadLocation(tzName)
	if err != nil {
		loc = time.UTC
	}
	today := time.Now().In(loc).Format("2006-01-02")
	text := strings.TrimSpace(rawInput)

	if sourceType == "ics" || strings.Contains(text, "BEGIN:VEVENT") {
		title := "Imported Calendar Event"
		if m := reICSSummary.FindStringSubmatch(text); len(m) > 1 {
			title = strings.TrimSpace(m[1])
		}
		location := ""
		if m := reICSLocation.FindStringSubmatch(text); len(m) > 1 {
			location = strings.TrimSpace(m[1])
		}
		date := today
		startTime := "17:00"
		endTime := "18:00"
		if m := reICSDTStart.FindStringSubmatch(text); len(m) >= 4 {
			date = fmt.Sprintf("%s-%s-%s", m[1], m[2], m[3])
			if len(m) >= 6 && m[4] != "" {
				startTime = fmt.Sprintf("%s:%s", m[4], m[5])
			}
		}
		if m := reICSDTEnd.FindStringSubmatch(text); len(m) >= 6 && m[4] != "" {
			endTime = fmt.Sprintf("%s:%s", m[4], m[5])
		}
		return ParsedCandidate{
			ActionType:        "create_event",
			ProposedTitle:     truncate(title, 140),
			ProposedDate:      date,
			ProposedStartTime: startTime,
			ProposedEndTime:   endTime,
			ProposedLocation:  truncate(location, 200),
			ProposedCategory:  inferCategory(text),
			ProposedChips:     extractChips(text),
			Confidence:        0.94,
		}
	}

	date := today
	hasTimeOrDate := false
	if m := reISODate.FindStringSubmatch(text); len(m) > 1 {
		date = m[1]
		hasTimeOrDate = true
	}

	startTime := "16:30"
	endTime := "17:30"
	if m := reTimeRange.FindStringSubmatch(text); len(m) >= 7 {
		endMer := m[6]
		startMer := m[3]
		if startMer == "" {
			startMer = endMer
		}
		startTime = to24(m[1], m[2], startMer)
		endTime = to24(m[4], m[5], endMer)
		hasTimeOrDate = true
	} else if m := reSingleTime.FindStringSubmatch(text); len(m) >= 4 {
		startTime = to24(m[1], m[2], m[3])
		parts := strings.Split(startTime, ":")
		sh, _ := strconv.Atoi(parts[0])
		sm, _ := strconv.Atoi(parts[1])
		endTime = fmt.Sprintf("%02d:%02d", (sh+1)%24, sm)
		hasTimeOrDate = true
	}

	location := ""
	if m := reLocation.FindStringSubmatch(text); len(m) > 1 {
		location = strings.TrimSpace(m[1])
	}

	firstLine := "New Household Item"
	for _, line := range strings.Split(text, "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed != "" {
			firstLine = rePrefix.ReplaceAllString(trimmed, "")
			break
		}
	}
	if len(firstLine) > 80 {
		firstLine = firstLine[:77] + "..."
	}

	lower := strings.ToLower(text)
	actionType := "create_event"
	if strings.Contains(lower, "moved to") || strings.Contains(lower, "rescheduled") || strings.Contains(lower, "changed to") || strings.Contains(lower, "now at") {
		actionType = "update_event"
	}

	confidence := 0.72
	if hasTimeOrDate {
		confidence = 0.88
	}

	return ParsedCandidate{
		ActionType:        actionType,
		ProposedTitle:     truncate(firstLine, 140),
		ProposedDate:      date,
		ProposedStartTime: startTime,
		ProposedEndTime:   endTime,
		ProposedLocation:  truncate(location, 200),
		ProposedCategory:  inferCategory(text),
		ProposedChips:     extractChips(text),
		Confidence:        confidence,
	}
}

func to24(hStr, mStr, mer string) string {
	h, _ := strconv.Atoi(hStr)
	m := 0
	if mStr != "" {
		m, _ = strconv.Atoi(mStr)
	}
	switch strings.ToLower(mer) {
	case "pm":
		if h < 12 {
			h += 12
		}
	case "am":
		if h == 12 {
			h = 0
		}
	}
	if h < 0 {
		h = 0
	}
	if h > 23 {
		h = 23
	}
	if m < 0 {
		m = 0
	}
	if m > 59 {
		m = 59
	}
	return fmt.Sprintf("%02d:%02d", h, m)
}

func inferCategory(text string) string {
	l := strings.ToLower(text)
	for _, kw := range []string{"soccer", "practice", "game", "field", "coach", "swim", "baseball", "basketball", "tournament"} {
		if strings.Contains(l, kw) {
			return "sports"
		}
	}
	for _, kw := range []string{"school", "teacher", "pta", "science", "class", "bus", "field trip", "homework"} {
		if strings.Contains(l, kw) {
			return "school"
		}
	}
	for _, kw := range []string{"doctor", "dentist", "pediatric", "clinic", "checkup", "ortho"} {
		if strings.Contains(l, kw) {
			return "medical"
		}
	}
	return "family"
}

func extractChips(text string) []models.LogisticsChip {
	l := strings.ToLower(text)
	now := time.Now().UnixMilli()
	chips := make([]models.LogisticsChip, 0, 5)
	if strings.Contains(l, "drive") || strings.Contains(l, "drop-off") || strings.Contains(l, "dropoff") {
		chips = append(chips, models.LogisticsChip{ID: fmt.Sprintf("chip-%d-1", now), Type: "driver", Label: "Driver needed"})
	}
	if strings.Contains(l, "pickup") || strings.Contains(l, "pick up") || strings.Contains(l, "pick-up") {
		chips = append(chips, models.LogisticsChip{ID: fmt.Sprintf("chip-%d-2", now), Type: "pickup", Label: "Pickup coverage"})
	}
	if strings.Contains(l, "snack") || strings.Contains(l, "orange") || strings.Contains(l, "treat") {
		chips = append(chips, models.LogisticsChip{ID: fmt.Sprintf("chip-%d-3", now), Type: "snack", Label: "Team snack"})
	}
	if strings.Contains(l, "carpool") {
		chips = append(chips, models.LogisticsChip{ID: fmt.Sprintf("chip-%d-4", now), Type: "carpool", Label: "Carpool seat"})
	}
	if strings.Contains(l, "bring") || strings.Contains(l, "jersey") || strings.Contains(l, "cleats") || strings.Contains(l, "form") || strings.Contains(l, "uniform") {
		chips = append(chips, models.LogisticsChip{ID: fmt.Sprintf("chip-%d-5", now), Type: "bring", Label: "Pack gear / form"})
	}
	return chips
}

func truncate(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max]
}
