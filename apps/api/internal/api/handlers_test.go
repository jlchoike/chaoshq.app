package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"firebase.google.com/go/v4/auth"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/store"
	synceng "github.com/jlchoike/chaoshq.app/apps/api/internal/sync"
)

type fakeVerifier struct {
	uid string
	err error
}

func (f fakeVerifier) VerifyIDToken(_ context.Context, _ string) (*auth.Token, error) {
	if f.err != nil {
		return nil, f.err
	}
	return &auth.Token{UID: f.uid}, nil
}

type fakeStore struct {
	prefs        models.ReminderPreferences
	allPrefs     []models.ReminderPreferences
	events       []models.HouseholdEvent
	tasks        []models.HouseholdTask
	diffs        []models.TriageDiff
	createdIDs   map[string]bool
	err          error
}

func (f *fakeStore) GetReminderPrefs(_ context.Context, ownerID, defaultTZ string) (models.ReminderPreferences, error) {
	if f.err != nil {
		return models.ReminderPreferences{}, f.err
	}
	if f.prefs.OwnerID == "" {
		return store.DefaultReminderPrefs(ownerID, defaultTZ), nil
	}
	return f.prefs, nil
}

func (f *fakeStore) SaveReminderPrefs(_ context.Context, prefs models.ReminderPreferences) error {
	f.prefs = prefs
	return f.err
}

func (f *fakeStore) ListEvents(_ context.Context, _ string) ([]models.HouseholdEvent, error) {
	return f.events, f.err
}

func (f *fakeStore) ListTasks(_ context.Context, _ string) ([]models.HouseholdTask, error) {
	return f.tasks, f.err
}

func (f *fakeStore) ListTriageDiffs(_ context.Context, _ string) ([]models.TriageDiff, error) {
	return f.diffs, f.err
}

func (f *fakeStore) CreateTriageDiff(_ context.Context, diff models.TriageDiff) (string, error) {
	if f.err != nil {
		return "", f.err
	}
	diff.ID = "diff-new"
	f.diffs = append(f.diffs, diff)
	return diff.ID, nil
}

func (f *fakeStore) ResolveTriageDiff(_ context.Context, _, _, _, _ string) error {
	return f.err
}

func (f *fakeStore) ListAllReminderPrefs(_ context.Context, _ int) ([]models.ReminderPreferences, error) {
	return f.allPrefs, f.err
}

func (f *fakeStore) CreateNudgeIfNotExists(_ context.Context, nudge models.SyncNudgeRecord) (bool, error) {
	if f.createdIDs == nil {
		f.createdIDs = make(map[string]bool)
	}
	if f.createdIDs[nudge.ID] {
		return false, nil
	}
	f.createdIDs[nudge.ID] = true
	return true, nil
}

func newTestServer(v TokenVerifier, st store.HouseholdStore, now time.Time) *Server {
	return &Server{
		AuthClient: v,
		Store:      st,
		SyncEngine: synceng.NewDefaultEngine(),
		Timezone:   "America/Detroit",
		DistDir:    "nonexistent-dist",
		Now:        func() time.Time { return now },
	}
}

func TestBoardAndTriageEndpoints(t *testing.T) {
	detroit, _ := time.LoadLocation("America/Detroit")
	now := time.Date(2026, 12, 28, 15, 0, 0, 0, detroit)
	st := &fakeStore{
		events: []models.HouseholdEvent{{ID: "e1", Title: "Soccer", Date: "2026-12-28"}},
		tasks:  []models.HouseholdTask{{ID: "t1", Title: "Pack cleats"}},
		diffs: []models.TriageDiff{
			{ID: "d1", Status: "pending"},
			{ID: "d2", Status: "approved"},
		},
	}
	srv := newTestServer(fakeVerifier{uid: "u1"}, st, now)

	t.Run("GET /v1/board returns events, tasks, and pending triage count", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/board?view=day&date=2026-12-28", nil)
		req.Header.Set("Authorization", "Bearer good")
		rec := httptest.NewRecorder()
		srv.Routes().ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", rec.Code)
		}
		var body struct {
			PendingTriageCount int `json:"pendingTriageCount"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		if body.PendingTriageCount != 1 {
			t.Errorf("pendingTriageCount = %d, want 1", body.PendingTriageCount)
		}
	})

	t.Run("GET /v1/triage filters by status", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/v1/triage?status=pending", nil)
		req.Header.Set("Authorization", "Bearer good")
		rec := httptest.NewRecorder()
		srv.Routes().ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", rec.Code)
		}
		var body struct {
			Items []models.TriageDiff `json:"items"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		if len(body.Items) != 1 || body.Items[0].ID != "d1" {
			t.Errorf("unexpected filtered triage items: %+v", body.Items)
		}
	})

	t.Run("POST /v1/intake supports photo_upload fallback without 500", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/v1/intake", bytes.NewBufferString(`{"channel":"photo_upload","imageName":"flyer.jpg"}`))
		req.Header.Set("Authorization", "Bearer good")
		rec := httptest.NewRecorder()
		srv.Routes().ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200: %s", rec.Code, rec.Body.String())
		}
	})
}

func TestInternalTickIdempotencyAndCalendarSyncPing(t *testing.T) {
	detroit, _ := time.LoadLocation("America/Detroit")
	morning := time.Date(2026, 12, 28, 7, 5, 0, 0, detroit)
	st := &fakeStore{
		allPrefs: []models.ReminderPreferences{store.DefaultReminderPrefs("u1", "America/Detroit")},
		diffs:    []models.TriageDiff{{ID: "d1", Status: "pending", CreatedAt: morning.Add(-1 * time.Hour).UTC().Format(time.RFC3339)}},
	}
	srv := newTestServer(fakeVerifier{uid: "u1"}, st, morning)

	// First tick creates 1 morning_brief nudge; second duplicate tick creates 0 (idempotent)
	for i, wantCreated := range []int{1, 0} {
		req := httptest.NewRequest(http.MethodPost, "/internal/tick", nil)
		rec := httptest.NewRecorder()
		srv.Routes().ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("tick %d status = %d, want 200", i, rec.Code)
		}
		var body struct {
			CreatedNudges int `json:"createdNudges"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		if body.CreatedNudges != wantCreated {
			t.Errorf("tick %d createdNudges = %d, want %d", i, body.CreatedNudges, wantCreated)
		}
	}

	// Google Calendar webhook verification ping
	hookReq := httptest.NewRequest(http.MethodPost, "/v1/webhooks/google-calendar", nil)
	hookReq.Header.Set("X-Goog-Resource-State", "sync")
	hookRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(hookRec, hookReq)
	if hookRec.Code != http.StatusOK {
		t.Fatalf("webhook sync status = %d, want 200", hookRec.Code)
	}
}

func TestIntakeParseRejectsInvalidToken(t *testing.T) {
	srv := newTestServer(fakeVerifier{err: errors.New("bad token")}, &fakeStore{}, time.Now())
	req := httptest.NewRequest(http.MethodPost, "/v1/intake/parse", bytes.NewBufferString(`{"rawInput":"Soccer 5pm"}`))
	req.Header.Set("Authorization", "Bearer bad")
	rec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rec.Code)
	}
}

func TestIntakeParsePhotoValidationAndFallback(t *testing.T) {
	srv := newTestServer(fakeVerifier{uid: "u1"}, &fakeStore{}, time.Date(2027, 1, 2, 12, 0, 0, 0, time.UTC))

	// Missing imageBase64 -> 400
	badReq := httptest.NewRequest(http.MethodPost, "/v1/intake/parse-photo", bytes.NewBufferString(`{"fileName":"cal.jpg"}`))
	badRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for missing imageBase64, got %d", badRec.Code)
	}

	// Valid photo payload without GEMINI_API_KEY -> 200 with graceful fallback item & warning
	okReq := httptest.NewRequest(http.MethodPost, "/v1/intake/parse-photo", bytes.NewBufferString(`{"imageBase64":"dGVzdA==","mimeType":"image/jpeg","fileName":"january-calendar.jpg","sourceType":"flyer"}`))
	okRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200 fallback, got %d: %s", okRec.Code, okRec.Body.String())
	}
	var body struct {
		Items      []any  `json:"items"`
		UsedVision bool   `json:"usedVision"`
		Warning    string `json:"warning"`
	}
	if err := json.Unmarshal(okRec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body.UsedVision || len(body.Items) != 1 || body.Warning == "" {
		t.Fatalf("unexpected fallback response: %+v", body)
	}
}
