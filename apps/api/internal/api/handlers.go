package api

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"firebase.google.com/go/v4/auth"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/intake"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/reminders"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/store"
	synceng "github.com/jlchoike/chaoshq.app/apps/api/internal/sync"
)

// TokenVerifier decouples HTTP handlers from the concrete Firebase Auth SDK
// client so authenticated routes can be tested with a lightweight fake.
type TokenVerifier interface {
	VerifyIDToken(ctx context.Context, idToken string) (*auth.Token, error)
}

type Server struct {
	AuthClient TokenVerifier
	Store      store.HouseholdStore
	SyncEngine synceng.Engine
	Timezone   string
	DistDir    string
	Now        func() time.Time
}

func (s *Server) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /v1/health", s.handleHealth)
	mux.HandleFunc("POST /v1/intake/parse", s.handleIntakeParse)
	mux.HandleFunc("GET /v1/reminders/pending", s.handleRemindersPending)
	mux.HandleFunc("POST /v1/webhooks/google-calendar", s.handleCalendarWebhook)
	mux.HandleFunc("POST /internal/tick", s.handleInternalTick)
	mux.HandleFunc("/", s.handleSPA)

	return mux
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *Server) verifyBearer(ctx context.Context, r *http.Request) (*auth.Token, error) {
	header := r.Header.Get("Authorization")
	if !strings.HasPrefix(header, "Bearer ") {
		return nil, nil
	}
	raw := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
	if raw == "" || s.AuthClient == nil {
		return nil, nil
	}
	return s.AuthClient.VerifyIDToken(ctx, raw)
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":    "ok",
		"service":   "chaoshq-api",
		"runtime":   "go",
		"timezone":  s.Timezone,
		"timestamp": s.now().UTC().Format(time.RFC3339),
	})
}

func (s *Server) handleIntakeParse(w http.ResponseWriter, r *http.Request) {
	var body struct {
		RawInput   string `json:"rawInput"`
		SourceType string `json:"sourceType"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	if strings.TrimSpace(body.RawInput) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "rawInput is required"})
		return
	}
	if r.Header.Get("Authorization") != "" && s.AuthClient != nil {
		if _, err := s.verifyBearer(r.Context(), r); err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid auth token"})
			return
		}
	}
	if body.SourceType == "" {
		body.SourceType = "sms"
	}
	parsed := intake.ParseRawIntakeAt(body.RawInput, body.SourceType, s.Timezone, s.now())
	writeJSON(w, http.StatusOK, map[string]any{"parsed": parsed})
}

func (s *Server) handleRemindersPending(w http.ResponseWriter, r *http.Request) {
	if s.AuthClient == nil || s.Store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "store not initialized"})
		return
	}
	tok, err := s.verifyBearer(r.Context(), r)
	if err != nil || tok == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "authentication required"})
		return
	}

	ctx := r.Context()
	uid := tok.UID

	prefs, err := s.Store.GetReminderPrefs(ctx, uid, s.Timezone)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load reminder preferences"})
		return
	}
	events, err := s.Store.ListEvents(ctx, uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load events"})
		return
	}
	diffs, err := s.Store.ListTriageDiffs(ctx, uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load triage queue"})
		return
	}

	nudges := reminders.EvaluatePendingNudges(s.now(), prefs, events, diffs)
	writeJSON(w, http.StatusOK, map[string]any{"nudges": nudges})
}

func (s *Server) handleCalendarWebhook(w http.ResponseWriter, r *http.Request) {
	if s.SyncEngine != nil {
		channelID := r.Header.Get("X-Goog-Channel-ID")
		resourceState := r.Header.Get("X-Goog-Resource-State")
		_ = s.SyncEngine.HandleCalendarWebhook(r.Context(), channelID, resourceState)
	}
	writeJSON(w, http.StatusOK, map[string]any{"received": true})
}

func (s *Server) handleInternalTick(w http.ResponseWriter, r *http.Request) {
	if s.Store == nil {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                  true,
			"evaluatedHouseholds": 0,
			"checkedAt":           s.now().UTC().Format(time.RFC3339),
		})
		return
	}
	count, err := s.Store.CountConfiguredHouseholds(r.Context(), 50)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "tick evaluation failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":                  true,
		"evaluatedHouseholds": count,
		"checkedAt":           s.now().UTC().Format(time.RFC3339),
	})
}

func (s *Server) handleSPA(w http.ResponseWriter, r *http.Request) {
	cleanPath := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
	if cleanPath != "." && cleanPath != "" && !strings.HasPrefix(cleanPath, "..") {
		candidate := filepath.Join(s.DistDir, cleanPath)
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			http.ServeFile(w, r, candidate)
			return
		}
	}
	indexPath := filepath.Join(s.DistDir, "index.html")
	if _, err := os.Stat(indexPath); err == nil {
		http.ServeFile(w, r, indexPath)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"service": "chaoshq-api",
		"status":  "web bundle not found in ./dist",
	})
}
