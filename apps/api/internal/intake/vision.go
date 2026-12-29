package intake

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
)

const (
	DefaultGeminiModel           = "gemini-2.5-flash"
	DefaultGeminiEndpoint        = "https://generativelanguage.googleapis.com/v1beta/models"
	DefaultVertexExpressEndpoint = "https://aiplatform.googleapis.com/v1/publishers/google/models"
	MaxPhotoEvents               = 60
)

// ResolveGeminiEndpoint selects the Vertex AI Express endpoint for AQ.* keys
// and the Google AI Studio endpoint for standard AIza* keys unless overridden.
func ResolveGeminiEndpoint(apiKey, override string) string {
	if trimmed := strings.TrimRight(strings.TrimSpace(override), "/"); trimmed != "" {
		return trimmed
	}
	if strings.HasPrefix(strings.TrimSpace(apiKey), "AQ.") {
		return DefaultVertexExpressEndpoint
	}
	return DefaultGeminiEndpoint
}

// VisionConfig configures multimodal photo extraction via the Gemini API.
type VisionConfig struct {
	APIKey     string
	Model      string
	Endpoint   string
	HTTPClient *http.Client
}

// PhotoParseRequest carries a base64-encoded image (monthly calendar, flyer,
// or handwritten fridge sheet) along with optional context hints.
type PhotoParseRequest struct {
	ImageBase64 string
	MimeType    string
	FileName    string
	SourceType  string
	HintMonth   string
	RawNote     string
	Timezone    string
}

// PhotoParseResult is returned by ParsePhotoWithGemini. By Triage Firewall
// invariant, failures never drop the user's submission: they fall back to a
// manual pending candidate with a user-facing Warning.
type PhotoParseResult struct {
	Items      []ParsedCandidate `json:"items"`
	UsedVision bool              `json:"usedVision"`
	Warning    string            `json:"warning,omitempty"`
}

type visionEvent struct {
	Title      string  `json:"title"`
	Date       string  `json:"date"`
	StartTime  string  `json:"startTime"`
	EndTime    string  `json:"endTime"`
	Location   string  `json:"location"`
	Category   string  `json:"category"`
	Notes      string  `json:"notes"`
	Confidence float64 `json:"confidence"`
	Helpers    []struct {
		Type  string `json:"type"`
		Label string `json:"label"`
	} `json:"helpers"`
}

var (
	reStrictDate = regexp.MustCompile(`^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`)
	reStrictTime = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
)

// ParsePhotoWithGemini extracts one or many calendar events (including entire
// monthly calendars or school schedules) from a single photo.
func ParsePhotoWithGemini(
	ctx context.Context,
	cfg VisionConfig,
	req PhotoParseRequest,
	now time.Time,
) PhotoParseResult {
	loc, err := time.LoadLocation(req.Timezone)
	if err != nil {
		loc = time.UTC
	}
	fallbackDate := now.In(loc).Format("2006-01-02")

	if strings.TrimSpace(cfg.APIKey) == "" {
		return fallbackPhotoResult(
			req,
			fallbackDate,
			now,
			"Automatic photo reading needs GEMINI_API_KEY configured on the server — added a placeholder card so you can fill in details.",
		)
	}

	model := strings.TrimSpace(cfg.Model)
	if model == "" {
		model = DefaultGeminiModel
	}
	endpoint := ResolveGeminiEndpoint(cfg.APIKey, cfg.Endpoint)
	client := cfg.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 45 * time.Second}
	}

	prompt := buildMonthlyCalendarPrompt(req, fallbackDate)
	payload := map[string]any{
		"contents": []map[string]any{
			{
				"role": "user",
				"parts": []map[string]any{
					{"text": prompt},
					{
						"inlineData": map[string]string{
							"mimeType": normalizeMimeType(req.MimeType),
							"data":     strings.TrimSpace(req.ImageBase64),
						},
					},
				},
			},
		},
		"generationConfig": map[string]any{
			"temperature":      0.1,
			"responseMimeType": "application/json",
		},
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return fallbackPhotoResult(req, fallbackDate, now, "Could not prepare photo request — added a placeholder card instead.")
	}

	url := fmt.Sprintf("%s/%s:generateContent?key=%s", endpoint, model, cfg.APIKey)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(bodyBytes))
	if err != nil {
		return fallbackPhotoResult(req, fallbackDate, now, "Could not create photo request — added a placeholder card instead.")
	}
	httpReq.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(httpReq)
	if err != nil {
		return fallbackPhotoResult(req, fallbackDate, now, "Photo reader was temporarily unreachable — added a placeholder card so nothing is lost.")
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil || resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fallbackPhotoResult(req, fallbackDate, now, "Photo reader returned an error — added a placeholder card so you can review manually.")
	}

	rawText, err := extractGeminiText(respBody)
	if err != nil {
		return fallbackPhotoResult(req, fallbackDate, now, "Could not read events from that photo — added a placeholder card so you can fill in details.")
	}

	rawEvents, err := decodeVisionEvents(rawText)
	if err != nil || len(rawEvents) == 0 {
		return fallbackPhotoResult(req, fallbackDate, now, "No clear calendar dates were found in that photo — added a placeholder card so you can enter them manually.")
	}

	items := NormalizeVisionCandidates(rawEvents, fallbackDate, now)
	if len(items) == 0 {
		return fallbackPhotoResult(req, fallbackDate, now, "No clear calendar dates were found in that photo — added a placeholder card so you can enter them manually.")
	}

	return PhotoParseResult{
		Items:      items,
		UsedVision: true,
	}
}

func buildMonthlyCalendarPrompt(req PhotoParseRequest, fallbackDate string) string {
	hintLine := ""
	if h := strings.TrimSpace(req.HintMonth); h != "" {
		hintLine = fmt.Sprintf("User month/year hint: %s.\n", h)
	}
	noteLine := ""
	if n := strings.TrimSpace(req.RawNote); n != "" {
		noteLine = fmt.Sprintf("Extra note from user: %s.\n", n)
	}
	return fmt.Sprintf(`You are reading a photo of a family calendar, monthly wall calendar, school schedule, sports season flyer, or handwritten fridge sheet.
Today's reference date is %s.
%s%sExtract EVERY distinct event or schedule item visible in the image (including all dates across an entire month if this is a monthly calendar grid).
Return ONLY valid JSON matching this exact shape:
{
  "events": [
    {
      "title": "Short clear event title",
      "date": "YYYY-MM-DD",
      "startTime": "HH:MM (24-hour, use 09:00 if all-day or time not shown)",
      "endTime": "HH:MM (24-hour, default 1 hour after startTime if not shown)",
      "location": "Location if shown, otherwise empty string",
      "category": "school | sports | medical | family",
      "notes": "Any extra details like bring jersey, half day, wear spirit shirt",
      "confidence": 0.90,
      "helpers": [
        { "type": "driver | pickup | bring | carpool | snack | custom", "label": "Short helper label" }
      ]
    }
  ]
}
Rules:
- Infer the month and year from the calendar header on the image (or the user hint, or today's year if omitted).
- Never invent events that are not written on the image.
- Keep each event concise and accurate.`, fallbackDate, hintLine, noteLine)
}

func extractGeminiText(respBody []byte) (string, error) {
	var parsed struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(respBody, &parsed); err != nil {
		return "", err
	}
	for _, c := range parsed.Candidates {
		for _, p := range c.Content.Parts {
			if strings.TrimSpace(p.Text) != "" {
				return p.Text, nil
			}
		}
	}
	return "", fmt.Errorf("empty gemini candidate text")
}

func decodeVisionEvents(rawText string) ([]visionEvent, error) {
	cleaned := strings.TrimSpace(rawText)
	cleaned = strings.TrimPrefix(cleaned, "```json")
	cleaned = strings.TrimPrefix(cleaned, "```")
	cleaned = strings.TrimSuffix(cleaned, "```")
	cleaned = strings.TrimSpace(cleaned)

	var wrapped struct {
		Events []visionEvent `json:"events"`
	}
	if err := json.Unmarshal([]byte(cleaned), &wrapped); err == nil && len(wrapped.Events) > 0 {
		return wrapped.Events, nil
	}

	var list []visionEvent
	if err := json.Unmarshal([]byte(cleaned), &list); err == nil && len(list) > 0 {
		return list, nil
	}
	return nil, fmt.Errorf("unable to decode vision events JSON")
}

// NormalizeVisionCandidates validates and normalizes raw vision output into
// Triage Firewall-safe ParsedCandidate records.
func NormalizeVisionCandidates(raw []visionEvent, fallbackDate string, now time.Time) []ParsedCandidate {
	limit := len(raw)
	if limit > MaxPhotoEvents {
		limit = MaxPhotoEvents
	}
	out := make([]ParsedCandidate, 0, limit)
	baseTS := now.UnixMilli()

	for i := 0; i < limit; i++ {
		ev := raw[i]
		title := strings.TrimSpace(ev.Title)
		if title == "" {
			continue
		}
		date := strings.TrimSpace(ev.Date)
		if !reStrictDate.MatchString(date) {
			date = fallbackDate
		}
		startTime := strings.TrimSpace(ev.StartTime)
		if !reStrictTime.MatchString(startTime) {
			startTime = "09:00"
		}
		endTime := strings.TrimSpace(ev.EndTime)
		if !reStrictTime.MatchString(endTime) {
			endTime = addOneHour(startTime)
		}
		category := normalizeCategory(ev.Category, title+" "+ev.Notes)
		conf := ev.Confidence
		if conf <= 0 {
			conf = 0.85
		}
		if conf < 0.1 {
			conf = 0.1
		}
		if conf > 0.99 {
			conf = 0.99
		}

		chips := make([]models.LogisticsChip, 0, len(ev.Helpers))
		for j, h := range ev.Helpers {
			label := strings.TrimSpace(h.Label)
			if label == "" {
				continue
			}
			chips = append(chips, models.LogisticsChip{
				ID:    fmt.Sprintf("chip-%d-%d-%d", baseTS, i, j),
				Type:  normalizeChipType(h.Type),
				Label: truncateRunes(label, 60),
			})
		}
		if len(chips) == 0 && strings.TrimSpace(ev.Notes) != "" {
			chips = extractChips(title+" "+ev.Notes, now.Add(time.Duration(i)*time.Millisecond))
		}

		out = append(out, ParsedCandidate{
			ActionType:        "create_event",
			ProposedTitle:     truncateRunes(title, 140),
			ProposedDate:      date,
			ProposedStartTime: startTime,
			ProposedEndTime:   endTime,
			ProposedLocation:  truncateRunes(strings.TrimSpace(ev.Location), 200),
			ProposedCategory:  category,
			ProposedChips:     chips,
			Confidence:        conf,
		})
	}
	return out
}

func fallbackPhotoResult(req PhotoParseRequest, fallbackDate string, now time.Time, warning string) PhotoParseResult {
	raw := strings.TrimSpace(req.RawNote)
	if raw == "" {
		name := strings.TrimSpace(req.FileName)
		if name == "" {
			name = "calendar-photo.jpg"
		}
		raw = fmt.Sprintf("Photo (%s) — review details", name)
	}
	candidate := ParseRawIntakeAt(raw, req.SourceType, req.Timezone, now)
	if candidate.ProposedDate == "" {
		candidate.ProposedDate = fallbackDate
	}
	candidate.Confidence = 0.55
	return PhotoParseResult{
		Items:      []ParsedCandidate{candidate},
		UsedVision: false,
		Warning:    warning,
	}
}

func normalizeMimeType(m string) string {
	switch strings.ToLower(strings.TrimSpace(m)) {
	case "image/png", "image/webp", "image/heic", "image/heif":
		return strings.ToLower(strings.TrimSpace(m))
	default:
		return "image/jpeg"
	}
}

func normalizeCategory(cat, fallbackText string) string {
	switch strings.ToLower(strings.TrimSpace(cat)) {
	case "sports", "school", "medical", "family":
		return strings.ToLower(strings.TrimSpace(cat))
	default:
		return inferCategory(fallbackText)
	}
}

func normalizeChipType(t string) string {
	switch strings.ToLower(strings.TrimSpace(t)) {
	case "driver", "pickup", "bring", "carpool", "snack", "custom":
		return strings.ToLower(strings.TrimSpace(t))
	default:
		return "custom"
	}
}

func addOneHour(hhmm string) string {
	parts := strings.Split(hhmm, ":")
	if len(parts) != 2 {
		return "10:00"
	}
	var h, m int
	fmt.Sscanf(parts[0], "%d", &h)
	fmt.Sscanf(parts[1], "%d", &m)
	return fmt.Sprintf("%02d:%02d", (h+1)%24, m)
}
