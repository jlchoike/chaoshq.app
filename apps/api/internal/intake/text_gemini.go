package intake

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

// ParseIntakeTextWithFallback routes routine text intake (Magic Bar, SMS paste,
// paper notes) to gemini-3.5-flash-lite by default with invisible scenario-aware
// defaults (sports, school, medical/appointment, family/general).
//
// Invariants:
//   - Structured .ics VEVENT payloads bypass AI completely (zero LLM cost).
//   - On any Gemini error, timeout, or invalid JSON, it never drops the input:
//     it returns a graceful fallback ParsedCandidate with Confidence: 0.0 so the
//     Triage Firewall still queues a pending item with the raw input preserved.
//   - Never mutates events/tasks or Google Calendar directly.
func ParseIntakeTextWithFallback(
	ctx context.Context,
	cfg VisionConfig,
	rawInput, sourceType, tzName string,
	now time.Time,
) ParsedCandidate {
	text := strings.TrimSpace(rawInput)
	// Structured ICS payloads always take the deterministic zero-LLM path.
	if sourceType == "ics" || strings.Contains(text, "BEGIN:VEVENT") {
		return ParseRawIntakeAt(text, sourceType, tzName, now)
	}

	// If no Gemini API key is configured, run the deterministic local parser
	// enriched with invisible scenario-aware defaults.
	if strings.TrimSpace(cfg.APIKey) == "" {
		cand := ParseRawIntakeAt(text, sourceType, tzName, now)
		return applyScenarioDefaults(cand, now)
	}

	cand, err := parseTextWithGemini(ctx, cfg, text, sourceType, tzName, now)
	if err != nil {
		// Graceful raw-text fallback: preserve title/date heuristically but mark
		// Confidence = 0.0 so the reviewer knows manual review is needed.
		fb := ParseRawIntakeAt(text, sourceType, tzName, now)
		fb.Confidence = 0.0
		return applyScenarioDefaults(fb, now)
	}
	return applyScenarioDefaults(cand, now)
}

func parseTextWithGemini(
	ctx context.Context,
	cfg VisionConfig,
	rawInput, sourceType, tzName string,
	now time.Time,
) (ParsedCandidate, error) {
	loc, err := time.LoadLocation(tzName)
	if err != nil {
		loc = time.UTC
	}
	fallbackDate := now.In(loc).Format("2006-01-02")

	model := strings.TrimSpace(cfg.Model)
	if model == "" {
		model = DefaultGeminiModel // gemini-3.5-flash-lite
	}
	endpoint := ResolveGeminiEndpoint(cfg.Endpoint)
	client := cfg.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}

	prompt := fmt.Sprintf(`Extract a single family schedule candidate from this %s message.
Today's reference date is %s (%s).
Return ONLY valid JSON:
{
  "actionType": "create_event | update_event | create_task",
  "title": "Concise event title",
  "date": "YYYY-MM-DD",
  "startTime": "HH:MM (24-hour)",
  "endTime": "HH:MM (24-hour)",
  "location": "Location if mentioned, else empty string",
  "category": "sports | school | medical | family",
  "confidence": 0.9,
  "helpers": [
    { "type": "driver | pickup | bring | carpool | snack | custom", "label": "Short label" }
  ]
}
Input:
%s`, sourceType, fallbackDate, tzName, rawInput)

	payload := map[string]any{
		"contents": []map[string]any{
			{
				"role":  "user",
				"parts": []map[string]any{{"text": prompt}},
			},
		},
		"generationConfig": map[string]any{
			"temperature":      0.1,
			"responseMimeType": "application/json",
		},
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return ParsedCandidate{}, err
	}

	url := fmt.Sprintf("%s/%s:generateContent", endpoint, model)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(bodyBytes))
	if err != nil {
		return ParsedCandidate{}, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("x-goog-api-key", strings.TrimSpace(cfg.APIKey))

	resp, err := client.Do(httpReq)
	if err != nil {
		return ParsedCandidate{}, err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return ParsedCandidate{}, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return ParsedCandidate{}, fmt.Errorf("gemini text intake returned status %d", resp.StatusCode)
	}

	rawJSON, err := extractGeminiText(respBody)
	if err != nil {
		return ParsedCandidate{}, err
	}
	cleaned := strings.TrimSpace(rawJSON)
	cleaned = strings.TrimPrefix(cleaned, "```json")
	cleaned = strings.TrimPrefix(cleaned, "```")
	cleaned = strings.TrimSuffix(cleaned, "```")
	cleaned = strings.TrimSpace(cleaned)

	var out struct {
		ActionType string  `json:"actionType"`
		Title      string  `json:"title"`
		Date       string  `json:"date"`
		StartTime  string  `json:"startTime"`
		EndTime    string  `json:"endTime"`
		Location   string  `json:"location"`
		Category   string  `json:"category"`
		Confidence float64 `json:"confidence"`
		Helpers    []struct {
			Type  string `json:"type"`
			Label string `json:"label"`
		} `json:"helpers"`
	}
	if err := json.Unmarshal([]byte(cleaned), &out); err != nil {
		return ParsedCandidate{}, err
	}

	title := strings.TrimSpace(out.Title)
	if title == "" {
		return ParsedCandidate{}, fmt.Errorf("empty title from gemini")
	}

	actionType := strings.TrimSpace(out.ActionType)
	switch actionType {
	case "create_event", "update_event", "create_task":
	default:
		actionType = "create_event"
	}

	date := strings.TrimSpace(out.Date)
	if !reStrictDate.MatchString(date) {
		date = fallbackDate
	}
	startTime := strings.TrimSpace(out.StartTime)
	if !reStrictTime.MatchString(startTime) {
		startTime = "16:30"
	}
	endTime := strings.TrimSpace(out.EndTime)
	if !reStrictTime.MatchString(endTime) {
		endTime = "17:30"
	}

	category := normalizeScenarioCategory(out.Category, rawInput)

	ts := now.UnixMilli()
	chips := make([]models.LogisticsChip, 0, len(out.Helpers))
	for i, h := range out.Helpers {
		label := strings.TrimSpace(h.Label)
		if label == "" {
			continue
		}
		chipType := normalizeChipType(h.Type)
		chips = append(chips, models.LogisticsChip{
			ID:      fmt.Sprintf("chip-%d-%d", ts, i+1),
			Type:    chipType,
			Label:   truncateRunes(label, 60),
			Claimed: false,
		})
	}

	conf := out.Confidence
	if conf <= 0 || conf > 1 {
		conf = 0.85
	}

	return ParsedCandidate{
		ActionType:        actionType,
		ProposedTitle:     truncateRunes(title, 140),
		ProposedDate:      date,
		ProposedStartTime: startTime,
		ProposedEndTime:   endTime,
		ProposedLocation:  truncateRunes(strings.TrimSpace(out.Location), 200),
		ProposedCategory:  category,
		ProposedChips:     chips,
		Confidence:        conf,
	}, nil
}

func normalizeScenarioCategory(cat, fallbackText string) string {
	switch strings.ToLower(strings.TrimSpace(cat)) {
	case "sports":
		return "sports"
	case "school":
		return "school"
	case "medical", "appointment":
		return "medical"
	case "family", "general":
		return "family"
	default:
		return inferCategory(fallbackText)
	}
}

// applyScenarioDefaults replaces user-facing Playbook pickers with invisible,
// scenario-aware defaults (sports, school, medical/appointment, family/general)
// so parsed intake candidates automatically pre-fill ride/gear slots when none
// were explicitly extracted.
func applyScenarioDefaults(cand ParsedCandidate, now time.Time) ParsedCandidate {
	if len(cand.ProposedChips) > 0 {
		return cand
	}
	ts := now.UnixMilli()
	switch cand.ProposedCategory {
	case "sports":
		cand.ProposedChips = []models.LogisticsChip{
			{ID: fmt.Sprintf("chip-%d-sc1", ts), Type: "driver", Label: "Ride / Drop-off", Claimed: false},
			{ID: fmt.Sprintf("chip-%d-sc2", ts), Type: "bring", Label: "Gear & Water", Claimed: false},
		}
	case "school":
		cand.ProposedChips = []models.LogisticsChip{
			{ID: fmt.Sprintf("chip-%d-sc1", ts), Type: "pickup", Label: "School Pickup", Claimed: false},
		}
	case "medical":
		cand.ProposedChips = []models.LogisticsChip{
			{ID: fmt.Sprintf("chip-%d-sc1", ts), Type: "driver", Label: "Appointment Ride", Claimed: false},
		}
	}
	return cand
}
