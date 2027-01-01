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
	"github.com/jlchoike/chaoshq.app/apps/api/internal/invites"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/notifications"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/reminders"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/store"
	synceng "github.com/jlchoike/chaoshq.app/apps/api/internal/sync"
)

type TokenVerifier interface {
	VerifyIDToken(ctx context.Context, idToken string) (*auth.Token, error)
}

type Server struct {
	AuthClient         TokenVerifier
	Store              store.HouseholdStore
	SyncEngine         synceng.Engine
	Vision             intake.VisionConfig
	EmailSender        invites.Sender
	PushSender         notifications.PushSender
	GoogleClientID     string
	InboundEmailSecret string
	Timezone           string
	DistDir            string
	Now                func() time.Time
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
	mux.HandleFunc("GET /v1/config", s.handleGetConfig)
	mux.HandleFunc("GET /v1/board", s.handleBoard)
	mux.HandleFunc("GET /v1/triage", s.handleTriageList)
	mux.HandleFunc("POST /v1/triage/{id}/resolve", s.handleTriageResolve)
	mux.HandleFunc("POST /v1/intake", s.handleIntakeSubmit)
	mux.HandleFunc("POST /v1/intake/parse", s.handleIntakeParse)
	mux.HandleFunc("POST /v1/intake/parse-photo", s.handleIntakeParsePhoto)
	mux.HandleFunc("GET /v1/reminders/preferences", s.handleGetReminderPrefs)
	mux.HandleFunc("PUT /v1/reminders/preferences", s.handlePutReminderPrefs)
	mux.HandleFunc("GET /v1/reminders/pending", s.handleRemindersPending)
	mux.HandleFunc("GET /v1/reminders/vapid-public-key", s.handleGetVapidPublicKey)
	mux.HandleFunc("POST /v1/reminders/push-subscription", s.handleSavePushSubscription)
	mux.HandleFunc("POST /v1/reminders/push-test", s.handlePushTest)
	mux.HandleFunc("GET /v1/notifications/channels", s.handleNotificationChannels)
	mux.HandleFunc("GET /v1/household", s.handleGetHousehold)
	mux.HandleFunc("POST /v1/household/join", s.handleJoinHousehold)
	mux.HandleFunc("POST /v1/household/transfer-owner", s.handleTransferHouseholdOwnership)
	mux.HandleFunc("GET /v1/magic-links", s.handleListMagicLinks)
	mux.HandleFunc("POST /v1/magic-links", s.handleCreateMagicLink)
	mux.HandleFunc("PATCH /v1/magic-links/{token}", s.handleUpdateMagicLinkPermission)
	mux.HandleFunc("GET /v1/share/{token}", s.handleShareView)
	mux.HandleFunc("POST /v1/share/{token}/chips/{chipId}/claim", s.handleShareClaimChip)
	mux.HandleFunc("POST /v1/share/{token}/chips/claim-recurring", s.handleShareClaimRecurring)
	mux.HandleFunc("POST /v1/share/{token}/events/{eventId}/riders", s.handleShareToggleRider)
	mux.HandleFunc("POST /v1/share/{token}/proposals", s.handleShareProposal)
	mux.HandleFunc("POST /v1/share/{token}/follow", s.handleFollowSharedGroup)
	mux.HandleFunc("DELETE /v1/share/{token}/follow", s.handleUnfollowSharedGroup)
	mux.HandleFunc("POST /v1/share/{token}/invites", s.handleSendPlaybookInvites)
	mux.HandleFunc("GET /v1/shared-groups", s.handleListSharedGroups)
	mux.HandleFunc("GET /v1/shared-groups/events", s.handleListSharedGroupEvents)
	mux.HandleFunc("POST /v1/shared-groups/{token}/co-organizer", s.handleSetCoOrganizer)
	mux.HandleFunc("POST /v1/shared-groups/{token}/transfer-owner", s.handleTransferSharedGroupOwnership)
	mux.HandleFunc("POST /v1/shared-groups/{token}/extend", s.handleExtendSharedGroup)
	mux.HandleFunc("POST /v1/webhooks/google-calendar", s.handleCalendarWebhook)
	mux.HandleFunc("POST /v1/webhooks/inbound-email", s.handleInboundEmailWebhook)
	mux.HandleFunc("POST /internal/tick", s.handleInternalTick)
	mux.HandleFunc("/", s.handleSPA)

	return mux
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *Server) requireAuth(w http.ResponseWriter, r *http.Request) (string, bool) {
	if s.AuthClient == nil || s.Store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "service store not initialized"})
		return "", false
	}
	header := r.Header.Get("Authorization")
	if !strings.HasPrefix(header, "Bearer ") {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "authentication required"})
		return "", false
	}
	raw := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
	tok, err := s.AuthClient.VerifyIDToken(r.Context(), raw)
	if err != nil || tok == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid auth token"})
		return "", false
	}
	return tok.UID, true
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

func (s *Server) handleGetConfig(w http.ResponseWriter, _ *http.Request) {
	vapidPub := ""
	if s.PushSender != nil {
		vapidPub = s.PushSender.PublicKey()
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]any{
		"googleClientId": strings.TrimSpace(s.GoogleClientID),
		"vapidPublicKey": vapidPub,
	})
}

func (s *Server) handleBoard(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	events, err := s.Store.ListEvents(ctx, uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load events"})
		return
	}
	tasks, err := s.Store.ListTasks(ctx, uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load tasks"})
		return
	}
	diffs, err := s.Store.ListTriageDiffs(ctx, uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load triage count"})
		return
	}
	pendingCount := 0
	for _, d := range diffs {
		if d.Status == "pending" {
			pendingCount++
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"view":               r.URL.Query().Get("view"),
		"date":               r.URL.Query().Get("date"),
		"events":             events,
		"tasks":              tasks,
		"pendingTriageCount": pendingCount,
	})
}

func (s *Server) handleTriageList(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	statusFilter := r.URL.Query().Get("status")
	diffs, err := s.Store.ListTriageDiffs(r.Context(), uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to list triage diffs"})
		return
	}
	filtered := make([]models.TriageDiff, 0, len(diffs))
	for _, d := range diffs {
		if statusFilter == "" || statusFilter == "all" || d.Status == statusFilter {
			filtered = append(filtered, d)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": filtered})
}

func (s *Server) handleTriageResolve(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	diffID := r.PathValue("id")
	var body struct {
		Resolution string `json:"resolution"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	switch body.Resolution {
	case "approved", "merged", "dismissed":
	default:
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "resolution must be approved, merged, or dismissed"})
		return
	}
	if err := s.Store.ResolveTriageDiff(r.Context(), uid, diffID, body.Resolution, s.now().UTC().Format(time.RFC3339)); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to resolve triage diff"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": diffID, "status": body.Resolution})
}

func normalizeChannelToSourceType(channel string) string {
	switch channel {
	case "photo_upload", "flyer":
		return "flyer"
	case "paper_snapshot":
		return "paper_snapshot"
	case "ics_poll", "ics":
		return "ics"
	default:
		return "sms"
	}
}

func (s *Server) handleIntakeSubmit(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		Channel   string `json:"channel"`
		RawInput  string `json:"rawInput"`
		ImageName string `json:"imageName"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	raw := strings.TrimSpace(body.RawInput)
	if raw == "" && body.ImageName != "" {
		raw = "Uploaded photo: " + body.ImageName + " (manual review needed)"
	}
	if raw == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "rawInput or imageName is required"})
		return
	}
	sourceType := normalizeChannelToSourceType(body.Channel)
	parsed := intake.ParseIntakeTextWithFallback(r.Context(), s.Vision, raw, sourceType, s.Timezone, s.now())

	diff := models.TriageDiff{
		OwnerID:           uid,
		SourceType:        sourceType,
		RawInput:          raw,
		ActionType:        parsed.ActionType,
		Status:            "pending",
		ProposedTitle:     parsed.ProposedTitle,
		ProposedDate:      parsed.ProposedDate,
		ProposedStartTime: parsed.ProposedStartTime,
		ProposedEndTime:   parsed.ProposedEndTime,
		ProposedLocation:  parsed.ProposedLocation,
		ProposedCategory:  parsed.ProposedCategory,
		ProposedChips:     parsed.ProposedChips,
		Confidence:        parsed.Confidence,
		CreatedAt:         s.now().UTC().Format(time.RFC3339),
	}
	id, err := s.Store.CreateTriageDiff(r.Context(), diff)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to enqueue triage diff"})
		return
	}
	diff.ID = id
	writeJSON(w, http.StatusOK, map[string]any{"item": diff})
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
		header := r.Header.Get("Authorization")
		rawTok := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
		if _, err := s.AuthClient.VerifyIDToken(r.Context(), rawTok); err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid auth token"})
			return
		}
	}
	sourceType := normalizeChannelToSourceType(body.SourceType)
	parsed := intake.ParseIntakeTextWithFallback(r.Context(), s.Vision, body.RawInput, sourceType, s.Timezone, s.now())
	writeJSON(w, http.StatusOK, map[string]any{"parsed": parsed})
}

func (s *Server) handleIntakeParsePhoto(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ImageBase64 string `json:"imageBase64"`
		MimeType    string `json:"mimeType"`
		FileName    string `json:"fileName"`
		SourceType  string `json:"sourceType"`
		HintMonth   string `json:"hintMonth"`
		RawNote     string `json:"rawNote"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 12<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid or oversized photo payload"})
		return
	}
	if strings.TrimSpace(body.ImageBase64) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "imageBase64 is required"})
		return
	}
	if r.Header.Get("Authorization") != "" && s.AuthClient != nil {
		header := r.Header.Get("Authorization")
		rawTok := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
		if _, err := s.AuthClient.VerifyIDToken(r.Context(), rawTok); err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid auth token"})
			return
		}
	}

	sourceType := normalizeChannelToSourceType(body.SourceType)
	result := intake.ParsePhotoWithGemini(
		r.Context(),
		s.Vision,
		intake.PhotoParseRequest{
			ImageBase64: body.ImageBase64,
			MimeType:    body.MimeType,
			FileName:    body.FileName,
			SourceType:  sourceType,
			HintMonth:   body.HintMonth,
			RawNote:     body.RawNote,
			Timezone:    s.Timezone,
		},
		s.now(),
	)
	writeJSON(w, http.StatusOK, result)
}

func (s *Server) handleGetReminderPrefs(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	prefs, err := s.Store.GetReminderPrefs(r.Context(), uid, s.Timezone)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load reminder preferences"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"preferences": prefs})
}

func (s *Server) handlePutReminderPrefs(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var prefs models.ReminderPreferences
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&prefs); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	prefs.OwnerID = uid
	prefs.ID = uid
	prefs.UpdatedAt = s.now().UTC().Format(time.RFC3339)
	if err := s.Store.SaveReminderPrefs(r.Context(), prefs); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save reminder preferences"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"preferences": prefs})
}

func (s *Server) handleRemindersPending(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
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
	resourceState := r.Header.Get("X-Goog-Resource-State")
	channelID := r.Header.Get("X-Goog-Channel-ID")
	if resourceState == "sync" {
		writeJSON(w, http.StatusOK, map[string]any{"received": true, "syncVerified": true})
		return
	}
	if s.SyncEngine != nil {
		_ = s.SyncEngine.HandleCalendarWebhook(r.Context(), channelID, resourceState)
	}
	writeJSON(w, http.StatusOK, map[string]any{"received": true})
}

func (s *Server) handleInternalTick(w http.ResponseWriter, r *http.Request) {
	if s.Store == nil {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                  true,
			"evaluatedHouseholds": 0,
			"createdNudges":       0,
			"checkedAt":           s.now().UTC().Format(time.RFC3339),
		})
		return
	}
	ctx := r.Context()
	allPrefs, err := s.Store.ListAllReminderPrefs(ctx, 50)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "tick evaluation failed"})
		return
	}

	createdNudges := 0
	for _, prefs := range allPrefs {
		diffs, err := s.Store.ListTriageDiffs(ctx, prefs.OwnerID)
		if err != nil {
			continue
		}
		triggered := reminders.EvaluateScheduledTriggers(s.now(), prefs, diffs)
		for _, n := range triggered {
			created, err := s.Store.CreateNudgeIfNotExists(ctx, n)
			if err == nil && created {
				createdNudges++
				s.sendPushBestEffort(ctx, prefs.OwnerID, notifications.PushPayload{
					Title:      n.Title,
					Body:       n.Detail,
					TargetMode: n.TargetMode,
					TargetDate: n.TargetDate,
				})
			}
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":                  true,
		"evaluatedHouseholds": len(allPrefs),
		"createdNudges":       createdNudges,
		"checkedAt":           s.now().UTC().Format(time.RFC3339),
	})
}

func (s *Server) handleSPA(w http.ResponseWriter, r *http.Request) {
	cleanPath := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
	if cleanPath != "." && cleanPath != "" && !strings.HasPrefix(cleanPath, "..") {
		candidate := filepath.Join(s.DistDir, cleanPath)
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			if cleanPath == "sw.js" || cleanPath == "manifest.json" {
				w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
			}
			http.ServeFile(w, r, candidate)
			return
		}
	}
	indexPath := filepath.Join(s.DistDir, "index.html")
	if _, err := os.Stat(indexPath); err == nil {
		w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
		http.ServeFile(w, r, indexPath)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"service": "chaoshq-api",
		"status":  "web bundle not found in ./dist",
	})
}
