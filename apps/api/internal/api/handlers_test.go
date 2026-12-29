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
	prefs  models.ReminderPreferences
	events []models.HouseholdEvent
	diffs  []models.TriageDiff
	count  int
	err    error
}

func (f fakeStore) GetReminderPrefs(_ context.Context, ownerID, defaultTZ string) (models.ReminderPreferences, error) {
	if f.err != nil {
		return models.ReminderPreferences{}, f.err
	}
	if f.prefs.OwnerID == "" {
		return store.DefaultReminderPrefs(ownerID, defaultTZ), nil
	}
	return f.prefs, nil
}

func (f fakeStore) ListEvents(_ context.Context, _ string) ([]models.HouseholdEvent, error) {
	return f.events, f.err
}

func (f fakeStore) ListTriageDiffs(_ context.Context, _ string) ([]models.TriageDiff, error) {
	return f.diffs, f.err
}

func (f fakeStore) CountConfiguredHouseholds(_ context.Context, _ int) (int, error) {
	return f.count, f.err
}

func newTestServer(v TokenVerifier, st store.HouseholdStore) *Server {
	detroit, _ := time.LoadLocation("America/Detroit")
	return &Server{
		AuthClient: v,
		Store:      st,
		SyncEngine: synceng.NewDefaultEngine(),
		Timezone:   "America/Detroit",
		DistDir:    "nonexistent-dist",
		Now:        func() time.Time { return time.Date(2026, 12, 28, 15, 0, 0, 0, detroit) },
	}
}

func TestHealthEndpoint(t *testing.T) {
	srv := newTestServer(nil, nil)
	req := httptest.NewRequest(http.MethodGet, "/v1/health", nil)
	rec := httptest.NewRecorder()

	srv.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if body["runtime"] != "go" || body["status"] != "ok" {
		t.Errorf("unexpected health payload: %+v", body)
	}
}

func TestIntakeParseEndpoint(t *testing.T) {
	t.Run("rejects empty rawInput", func(t *testing.T) {
		srv := newTestServer(nil, nil)
		req := httptest.NewRequest(http.MethodPost, "/v1/intake/parse", bytes.NewBufferString(`{"rawInput":"   "}`))
		rec := httptest.NewRecorder()
		srv.Routes().ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, want 400", rec.Code)
		}
	})

	t.Run("rejects invalid bearer token", func(t *testing.T) {
		srv := newTestServer(fakeVerifier{err: errors.New("bad token")}, nil)
		req := httptest.NewRequest(http.MethodPost, "/v1/intake/parse", bytes.NewBufferString(`{"rawInput":"Soccer 5pm"}`))
		req.Header.Set("Authorization", "Bearer invalid")
		rec := httptest.NewRecorder()
		srv.Routes().ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", rec.Code)
		}
	})

	t.Run("parses valid SMS into candidate", func(t *testing.T) {
		srv := newTestServer(fakeVerifier{uid: "u1"}, nil)
		req := httptest.NewRequest(http.MethodPost, "/v1/intake/parse", bytes.NewBufferString(`{"rawInput":"Soccer practice 5pm-6:15pm at Field 4","sourceType":"sms"}`))
		req.Header.Set("Authorization", "Bearer valid")
		rec := httptest.NewRecorder()
		srv.Routes().ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200: %s", rec.Code, rec.Body.String())
		}
	})
}

func TestRemindersPendingEndpoint(t *testing.T) {
	st := fakeStore{
		events: []models.HouseholdEvent{
			{
				ID:        "e1",
				Title:     "Soccer",
				Date:      "2026-12-28",
				StartTime: "17:30",
				LogisticsChips: []models.LogisticsChip{
					{ID: "c1", Type: "pickup", Label: "Pickup", Claimed: false},
				},
			},
		},
		diffs: []models.TriageDiff{{ID: "d1", Status: "pending"}},
	}

	t.Run("requires authentication", func(t *testing.T) {
		srv := newTestServer(fakeVerifier{uid: "u1"}, st)
		req := httptest.NewRequest(http.MethodGet, "/v1/reminders/pending", nil)
		rec := httptest.NewRecorder()
		srv.Routes().ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", rec.Code)
		}
	})

	t.Run("returns evaluated nudges for authenticated user", func(t *testing.T) {
		srv := newTestServer(fakeVerifier{uid: "u1"}, st)
		req := httptest.NewRequest(http.MethodGet, "/v1/reminders/pending", nil)
		req.Header.Set("Authorization", "Bearer good")
		rec := httptest.NewRecorder()
		srv.Routes().ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", rec.Code)
		}
		var payload struct {
			Nudges []models.PendingNudge `json:"nudges"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
			t.Fatalf("invalid JSON: %v", err)
		}
		if len(payload.Nudges) != 2 {
			t.Fatalf("expected 2 nudges, got %d", len(payload.Nudges))
		}
	})
}

func TestInternalTickAndCalendarWebhook(t *testing.T) {
	srv := newTestServer(nil, fakeStore{count: 3})

	tickReq := httptest.NewRequest(http.MethodPost, "/internal/tick", nil)
	tickRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(tickRec, tickReq)
	if tickRec.Code != http.StatusOK {
		t.Fatalf("tick status = %d, want 200", tickRec.Code)
	}

	hookReq := httptest.NewRequest(http.MethodPost, "/v1/webhooks/google-calendar", nil)
	hookReq.Header.Set("X-Goog-Channel-ID", "chan-1")
	hookRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(hookRec, hookReq)
	if hookRec.Code != http.StatusOK {
		t.Fatalf("webhook status = %d, want 200", hookRec.Code)
	}
}
