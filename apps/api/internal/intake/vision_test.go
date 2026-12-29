package intake

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestParsePhotoWithGeminiExtractsEntireMonth(t *testing.T) {
	now := time.Date(2027, 1, 2, 12, 0, 0, 0, time.UTC)

	mockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Fatalf("expected POST, got %s", r.Method)
		}
		if r.URL.Query().Get("key") != "test-api-key" {
			t.Fatalf("expected api key query param")
		}
		payload := map[string]any{
			"candidates": []map[string]any{
				{
					"content": map[string]any{
						"parts": []map[string]any{
							{
								"text": `{
									"events": [
										{
											"title": "Early Dismissal — Oak Ridge",
											"date": "2027-01-08",
											"startTime": "12:15",
											"endTime": "12:45",
											"location": "Oak Ridge Elementary",
											"category": "school",
											"confidence": 0.94,
											"helpers": [{"type": "pickup", "label": "Early pickup"}]
										},
										{
											"title": "Soccer Tournament",
											"date": "2027-01-16",
											"startTime": "09:00",
											"endTime": "11:30",
											"location": "West Park Fields",
											"category": "sports",
											"confidence": 0.91,
											"helpers": [{"type": "snack", "label": "Team oranges"}]
										},
										{
											"title": "No School — MLK Day",
											"date": "2027-01-18",
											"startTime": "invalid-time",
											"endTime": "",
											"location": "",
											"category": "school",
											"confidence": 0.96
										}
									]
								}`,
							},
						},
					},
				},
			},
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(payload)
	}))
	defer mockServer.Close()

	res := ParsePhotoWithGemini(
		context.Background(),
		VisionConfig{
			APIKey:     "test-api-key",
			Model:      "gemini-2.5-flash",
			Endpoint:   mockServer.URL,
			HTTPClient: mockServer.Client(),
		},
		PhotoParseRequest{
			ImageBase64: "dGVzdA==",
			MimeType:    "image/jpeg",
			FileName:    "january-school-calendar.jpg",
			SourceType:  "flyer",
			HintMonth:   "January 2027",
			Timezone:    "America/Detroit",
		},
		now,
	)

	if !res.UsedVision {
		t.Fatalf("expected UsedVision=true, got false (warning=%q)", res.Warning)
	}
	if len(res.Items) != 3 {
		t.Fatalf("expected 3 extracted monthly events, got %d", len(res.Items))
	}
	if res.Items[0].ProposedDate != "2027-01-08" || res.Items[0].ProposedCategory != "school" {
		t.Fatalf("unexpected first item: %+v", res.Items[0])
	}
	if len(res.Items[0].ProposedChips) != 1 || res.Items[0].ProposedChips[0].Type != "pickup" {
		t.Fatalf("expected pickup helper chip, got %+v", res.Items[0].ProposedChips)
	}
	// Invalid time should normalize cleanly to 09:00-10:00
	if res.Items[2].ProposedStartTime != "09:00" || res.Items[2].ProposedEndTime != "10:00" {
		t.Fatalf("expected normalized 09:00-10:00, got %s-%s", res.Items[2].ProposedStartTime, res.Items[2].ProposedEndTime)
	}
}

func TestParsePhotoWithGeminiFallsBackCleanlyWithoutAPIKey(t *testing.T) {
	now := time.Date(2027, 1, 2, 12, 0, 0, 0, time.UTC)

	res := ParsePhotoWithGemini(
		context.Background(),
		VisionConfig{APIKey: ""},
		PhotoParseRequest{
			ImageBase64: "dGVzdA==",
			MimeType:    "image/jpeg",
			FileName:    "january-wall-calendar.jpg",
			SourceType:  "flyer",
			Timezone:    "America/Detroit",
		},
		now,
	)

	if res.UsedVision {
		t.Fatalf("expected UsedVision=false when APIKey is empty")
	}
	if res.Warning == "" {
		t.Fatalf("expected helpful warning when APIKey is empty")
	}
	if len(res.Items) != 1 {
		t.Fatalf("expected 1 fallback placeholder item, got %d", len(res.Items))
	}
}

func TestParsePhotoWithGeminiFallsBackOnUpstreamError(t *testing.T) {
	now := time.Date(2027, 1, 2, 12, 0, 0, 0, time.UTC)
	mockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer mockServer.Close()

	res := ParsePhotoWithGemini(
		context.Background(),
		VisionConfig{
			APIKey:     "test-key",
			Endpoint:   mockServer.URL,
			HTTPClient: mockServer.Client(),
		},
		PhotoParseRequest{
			ImageBase64: "dGVzdA==",
			MimeType:    "image/png",
			FileName:    "school-sheet.png",
			SourceType:  "flyer",
			Timezone:    "America/Detroit",
		},
		now,
	)

	if res.UsedVision {
		t.Fatalf("expected UsedVision=false on HTTP 429")
	}
	if len(res.Items) != 1 || res.Warning == "" {
		t.Fatalf("expected graceful fallback item + warning, got %+v", res)
	}
}

func TestResolveGeminiEndpoint(t *testing.T) {
	if got := ResolveGeminiEndpoint("AQ.Ab8test", ""); got != DefaultVertexExpressEndpoint {
		t.Fatalf("AQ. key endpoint = %q, want %q", got, DefaultVertexExpressEndpoint)
	}
	if got := ResolveGeminiEndpoint("AIzaSyTest", ""); got != DefaultGeminiEndpoint {
		t.Fatalf("AIza key endpoint = %q, want %q", got, DefaultGeminiEndpoint)
	}
	if got := ResolveGeminiEndpoint("AQ.Ab8test", "https://custom.example/"); got != "https://custom.example" {
		t.Fatalf("override endpoint = %q", got)
	}
}
