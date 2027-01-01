package intake

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestParseIntakeTextWithFallback_UsesFlashLiteAndScenarioDefaults(t *testing.T) {
	fixedNow := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	var hitPath string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hitPath = r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"candidates": [{
				"content": {
					"parts": [{
						"text": "{\"actionType\":\"create_event\",\"title\":\"Ellie Soccer Practice\",\"date\":\"2027-01-05\",\"startTime\":\"17:30\",\"endTime\":\"19:00\",\"location\":\"Oak Ridge Field 2\",\"category\":\"sports\",\"confidence\":0.92,\"helpers\":[]}"
					}]
				}
			}]
		}`))
	}))
	defer srv.Close()

	got := ParseIntakeTextWithFallback(
		context.Background(),
		VisionConfig{APIKey: "test-key", Endpoint: srv.URL, HTTPClient: srv.Client()},
		"Ellie soccer Tue 5:30pm at Oak Ridge Field 2",
		"sms",
		"America/Detroit",
		fixedNow,
	)

	if !strings.Contains(hitPath, DefaultGeminiModel) {
		t.Fatalf("expected request path to use %q, got %q", DefaultGeminiModel, hitPath)
	}
	if got.ProposedTitle != "Ellie Soccer Practice" {
		t.Errorf("ProposedTitle = %q, want %q", got.ProposedTitle, "Ellie Soccer Practice")
	}
	if got.ProposedCategory != "sports" {
		t.Errorf("ProposedCategory = %q, want sports", got.ProposedCategory)
	}
	if got.Confidence < 0.9 {
		t.Errorf("Confidence = %.2f, want >= 0.90", got.Confidence)
	}
	// Invisible scenario-aware defaults should populate sports driver + gear chips
	if len(got.ProposedChips) < 2 {
		t.Fatalf("expected invisible sports scenario defaults (>=2 chips), got %+v", got.ProposedChips)
	}
}

func TestParseIntakeTextWithFallback_GracefulFallbackOnGeminiError(t *testing.T) {
	fixedNow := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte(`{"error":"upstream overloaded"}`))
	}))
	defer srv.Close()

	got := ParseIntakeTextWithFallback(
		context.Background(),
		VisionConfig{APIKey: "test-key", Endpoint: srv.URL, HTTPClient: srv.Client()},
		"Dentist appointment next week maybe",
		"sms",
		"America/Detroit",
		fixedNow,
	)

	if got.Confidence != 0.0 {
		t.Errorf("Confidence = %.2f, want 0.0 on Gemini fallback", got.Confidence)
	}
	if !strings.Contains(got.ProposedTitle, "Dentist appointment") {
		t.Errorf("expected preserved raw text in title, got %q", got.ProposedTitle)
	}
	if got.ProposedCategory != "medical" {
		t.Errorf("ProposedCategory = %q, want medical", got.ProposedCategory)
	}
	if len(got.ProposedChips) == 0 || got.ProposedChips[0].Type != "driver" {
		t.Errorf("expected invisible medical scenario default chip, got %+v", got.ProposedChips)
	}
}

func TestParseIntakeTextWithFallback_ICSBypassesAI(t *testing.T) {
	fixedNow := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	called := false

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer srv.Close()

	got := ParseIntakeTextWithFallback(
		context.Background(),
		VisionConfig{APIKey: "test-key", Endpoint: srv.URL, HTTPClient: srv.Client()},
		"BEGIN:VEVENT\nSUMMARY:School Assembly\nDTSTART:20270106T100000\nDTEND:20270106T110000\nEND:VEVENT",
		"ics",
		"America/Detroit",
		fixedNow,
	)

	if called {
		t.Fatal("expected ICS intake to bypass Gemini completely")
	}
	if got.ProposedTitle != "School Assembly" {
		t.Errorf("ProposedTitle = %q, want School Assembly", got.ProposedTitle)
	}
}
