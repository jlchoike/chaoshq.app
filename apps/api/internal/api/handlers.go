package api

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"firebase.google.com/go/v4/auth"
	"google.golang.org/api/iterator"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/intake"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/reminders"
	synceng "github.com/jlchoike/chaoshq.app/apps/api/internal/sync"
)

type Server struct {
	AuthClient *auth.Client
	DB         *firestore.Client
	SyncEngine *synceng.DefaultEngine
	Timezone   string
	DistDir    string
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
	if raw == "" {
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
		"timestamp": time.Now().UTC().Format(time.RFC3339),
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
	parsed := intake.ParseRawIntake(body.RawInput, body.SourceType, s.Timezone)
	writeJSON(w, http.StatusOK, map[string]any{"parsed": parsed})
}

func (s *Server) handleRemindersPending(w http.ResponseWriter, r *http.Request) {
	if s.AuthClient == nil || s.DB == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "firestore not initialized"})
		return
	}
	tok, err := s.verifyBearer(r.Context(), r)
	if err != nil || tok == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "authentication required"})
		return
	}
	uid := tok.UID
	ctx := r.Context()

	prefs := models.ReminderPreferences{
		OwnerID:              uid,
		Timezone:             s.Timezone,
		QuietStart:           "21:30",
		QuietEnd:             "06:30",
		MorningDigestTime:    "07:15",
		LeadMinutes:          30,
		LogisticsNudges:      true,
		TriageSummaryEnabled: true,
	}
	if snap, err := s.DB.Collection("reminder_prefs").Doc(uid).Get(ctx); err == nil {
		_ = snap.DataTo(&prefs)
	}

	var events []models.HouseholdEvent
	evIter := s.DB.Collection("events").Where("ownerId", "==", uid).Documents(ctx)
	for {
		doc, err := evIter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			break
		}
		var ev models.HouseholdEvent
		if doc.DataTo(&ev) == nil {
			ev.ID = doc.Ref.ID
			events = append(events, ev)
		}
	}

	var diffs []models.TriageDiff
	diffIter := s.DB.Collection("triage_diffs").Where("ownerId", "==", uid).Documents(ctx)
	for {
		doc, err := diffIter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			break
		}
		var d models.TriageDiff
		if doc.DataTo(&d) == nil {
			d.ID = doc.Ref.ID
			diffs = append(diffs, d)
		}
	}

	nudges := reminders.EvaluatePendingNudges(time.Now(), prefs, events, diffs)
	writeJSON(w, http.StatusOK, map[string]any{"nudges": nudges})
}

func (s *Server) handleCalendarWebhook(w http.ResponseWriter, r *http.Request) {
	channelID := r.Header.Get("X-Goog-Channel-ID")
	resourceState := r.Header.Get("X-Goog-Resource-State")
	_ = s.SyncEngine.HandleCalendarWebhook(r.Context(), channelID, resourceState)
	writeJSON(w, http.StatusOK, map[string]any{"received": true})
}

func (s *Server) handleInternalTick(w http.ResponseWriter, r *http.Request) {
	if s.DB == nil {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                  true,
			"evaluatedHouseholds": 0,
			"checkedAt":           time.Now().UTC().Format(time.RFC3339),
		})
		return
	}
	iter := s.DB.Collection("reminder_prefs").Limit(50).Documents(r.Context())
	count := 0
	for {
		_, err := iter.Next()
		if err == iterator.Done {
			break
		}
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		count++
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":                  true,
		"evaluatedHouseholds": count,
		"checkedAt":           time.Now().UTC().Format(time.RFC3339),
	})
}

func (s *Server) handleSPA(w http.ResponseWriter, r *http.Request) {
	cleanPath := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
	if cleanPath != "." && cleanPath != "" {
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
