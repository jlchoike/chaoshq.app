package api

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/intake"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/notifications"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/share"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/store"
)

func generateShareToken() string {
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("shr-%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(b)
}

func (s *Server) handleGetHousehold(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	name := strings.TrimSpace(r.URL.Query().Get("name"))
	email := strings.TrimSpace(r.URL.Query().Get("email"))
	h, err := s.Store.GetOrCreateHousehold(r.Context(), uid, name, email, s.now().UTC().Format(time.RFC3339))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load household"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"household":    h,
		"emailAddress": fmt.Sprintf("inbox+%s@chaoshq.app", h.EmailAlias),
		"invitePath":   fmt.Sprintf("/?join=%s", h.InviteCode),
		"maxMembers":   store.MaxHouseholdMembers,
	})
}

func (s *Server) handleJoinHousehold(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		InviteCode string `json:"inviteCode"`
		Name       string `json:"name"`
		Email      string `json:"email"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	h, err := s.Store.JoinHouseholdByInvite(r.Context(), body.InviteCode, uid, body.Name, body.Email, s.now().UTC().Format(time.RFC3339))
	if err != nil {
		if errors.Is(err, store.ErrHouseholdNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "invite code not found"})
			return
		}
		if errors.Is(err, store.ErrHouseholdFull) {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "this household already has 6 members"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to join household"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"household":    h,
		"emailAddress": fmt.Sprintf("inbox+%s@chaoshq.app", h.EmailAlias),
		"invitePath":   fmt.Sprintf("/?join=%s", h.InviteCode),
	})
}

func (s *Server) handleTransferHouseholdOwnership(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		TargetUID string `json:"targetUid"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	targetUID := strings.TrimSpace(body.TargetUID)
	if targetUID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "targetUid is required"})
		return
	}
	h, err := s.Store.TransferHouseholdOwnership(r.Context(), uid, targetUID, s.now().UTC().Format(time.RFC3339))
	if err != nil {
		statusCode := http.StatusBadRequest
		if errors.Is(err, store.ErrHouseholdNotFound) {
			statusCode = http.StatusNotFound
		} else if strings.Contains(err.Error(), "forbidden") {
			statusCode = http.StatusForbidden
		}
		writeJSON(w, statusCode, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"household":    h,
		"emailAddress": fmt.Sprintf("inbox+%s@chaoshq.app", h.EmailAlias),
		"invitePath":   fmt.Sprintf("/?join=%s", h.InviteCode),
		"maxMembers":   store.MaxHouseholdMembers,
	})
}

func (s *Server) handleListMagicLinks(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	links, err := s.Store.ListMagicLinks(r.Context(), uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to list share links"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"links": links})
}

func (s *Server) handleCreateMagicLink(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		Label         string `json:"label"`
		Permission    string `json:"permission"`
		GroupTag      string `json:"groupTag"`
		ExpiresInDays int    `json:"expiresInDays"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	perm := body.Permission
	switch perm {
	case "view_only", "claim_logistics", "propose_changes":
	default:
		perm = "claim_logistics"
	}
	days := body.ExpiresInDays
	if days <= 0 || days > 90 {
		days = 14
	}
	label := strings.TrimSpace(body.Label)
	if label == "" {
		label = "Family & Caregiver View"
	}
	now := s.now().UTC()
	link := models.MagicLink{
		Token:      generateShareToken(),
		OwnerID:    uid,
		Label:      label,
		Permission: perm,
		GroupTag:   strings.TrimSpace(body.GroupTag),
		ExpiresAt:  now.Add(time.Duration(days) * 24 * time.Hour).Format(time.RFC3339),
		CreatedAt:  now.Format(time.RFC3339),
	}
	if err := s.Store.CreateMagicLink(r.Context(), link); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to create share link"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"link":      link,
		"sharePath": "/share/" + link.Token,
	})
}

func (s *Server) handleUpdateMagicLinkPermission(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	token := strings.TrimSpace(r.PathValue("token"))
	if token == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing share token"})
		return
	}
	var body struct {
		Permission string `json:"permission"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	switch body.Permission {
	case "view_only", "claim_logistics", "propose_changes":
	default:
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "permission must be view_only, claim_logistics, or propose_changes"})
		return
	}
	updated, err := s.Store.UpdateMagicLinkPermission(r.Context(), token, uid, body.Permission)
	if err != nil {
		statusCode := http.StatusInternalServerError
		if errors.Is(err, store.ErrMagicLinkNotFound) {
			statusCode = http.StatusNotFound
		} else if strings.Contains(err.Error(), "forbidden") {
			statusCode = http.StatusForbidden
		}
		writeJSON(w, statusCode, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "link": updated})
}

func (s *Server) loadValidMagicLink(w http.ResponseWriter, r *http.Request) (models.MagicLink, bool) {
	if s.Store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "service store not initialized"})
		return models.MagicLink{}, false
	}
	token := strings.TrimSpace(r.PathValue("token"))
	if token == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing share token"})
		return models.MagicLink{}, false
	}
	link, err := s.Store.GetMagicLink(r.Context(), token)
	if err != nil {
		if errors.Is(err, store.ErrMagicLinkNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "this share link is invalid or has expired"})
			return models.MagicLink{}, false
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load share link"})
		return models.MagicLink{}, false
	}
	if link.ExpiresAt != "" {
		if exp, err := time.Parse(time.RFC3339, link.ExpiresAt); err == nil && s.now().UTC().After(exp) {
			writeJSON(w, http.StatusGone, map[string]string{"error": "this share link has expired"})
			return models.MagicLink{}, false
		}
	}
	return link, true
}

func (s *Server) handleShareView(w http.ResponseWriter, r *http.Request) {
	link, ok := s.loadValidMagicLink(w, r)
	if !ok {
		return
	}
	events, err := s.Store.ListEvents(r.Context(), link.OwnerID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load shared schedule"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"label":      link.Label,
		"permission": link.Permission,
		"groupTag":   link.GroupTag,
		"expiresAt":  link.ExpiresAt,
		"events":     share.ProjectSharedEventsForGroup(events, link.GroupTag),
	})
}

func (s *Server) handleShareClaimChip(w http.ResponseWriter, r *http.Request) {
	link, ok := s.loadValidMagicLink(w, r)
	if !ok {
		return
	}
	if link.Permission != "claim_logistics" && link.Permission != "propose_changes" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "this share link is view-only"})
		return
	}
	chipID := strings.TrimSpace(r.PathValue("chipId"))
	var body struct {
		GuestName string `json:"guestName"`
		Unclaim   bool   `json:"unclaim"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}

	events, err := s.Store.ListEvents(r.Context(), link.OwnerID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load schedule"})
		return
	}
	updated, err := share.ClaimChipOnEventsForGroup(events, link.GroupTag, chipID, body.GuestName, body.Unclaim)
	if err != nil {
		if errors.Is(err, share.ErrChipNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "helper spot not found"})
			return
		}
		if errors.Is(err, share.ErrChipAlreadyClaimed) {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "someone else already claimed this spot"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to update helper spot"})
		return
	}

	if err := s.Store.UpdateEventChips(r.Context(), link.OwnerID, updated.ID, updated.LogisticsChips, s.now().UTC().Format(time.RFC3339)); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save helper update"})
		return
	}
	actionWord := "claimed a spot on"
	if body.Unclaim {
		actionWord = "opened up a spot on"
	}
	actor := strings.TrimSpace(body.GuestName)
	if actor == "" {
		actor = "Someone"
	}
	s.sendPushBestEffort(r.Context(), link.OwnerID, notifications.PushPayload{
		Title:      "ChaosHQ · " + link.Label,
		Body:       fmt.Sprintf("%s %s %s (%s)", actor, actionWord, updated.Title, updated.Date),
		TargetMode: "day",
		TargetDate: updated.Date,
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"event": share.ProjectSharedEvents([]models.HouseholdEvent{updated})[0],
	})
}

func (s *Server) handleShareClaimRecurring(w http.ResponseWriter, r *http.Request) {
	link, ok := s.loadValidMagicLink(w, r)
	if !ok {
		return
	}
	if link.Permission != "claim_logistics" && link.Permission != "propose_changes" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "this share link is view-only"})
		return
	}
	var body struct {
		ChipID    string `json:"chipId"`
		GuestName string `json:"guestName"`
		Unclaim   bool   `json:"unclaim"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	events, err := s.Store.ListEvents(r.Context(), link.OwnerID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load schedule"})
		return
	}
	updatedEvents, skipped, err := share.ClaimRecurringChips(events, link.GroupTag, body.ChipID, body.GuestName, body.Unclaim)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "helper spot not found"})
		return
	}
	nowISO := s.now().UTC().Format(time.RFC3339)
	for _, ev := range updatedEvents {
		if err := s.Store.UpdateEventChips(r.Context(), link.OwnerID, ev.ID, ev.LogisticsChips, nowISO); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save recurring claim"})
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"updatedCount": len(updatedEvents),
		"skippedCount": skipped,
		"events":       share.ProjectSharedEventsForGroup(updatedEvents, link.GroupTag),
	})
}

func (s *Server) handleShareToggleRider(w http.ResponseWriter, r *http.Request) {
	link, ok := s.loadValidMagicLink(w, r)
	if !ok {
		return
	}
	if link.Permission != "claim_logistics" && link.Permission != "propose_changes" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "this share link is view-only"})
		return
	}
	eventID := strings.TrimSpace(r.PathValue("eventId"))
	var body struct {
		RiderName string `json:"riderName"`
		Riding    bool   `json:"riding"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	events, err := s.Store.ListEvents(r.Context(), link.OwnerID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load schedule"})
		return
	}
	updated, err := share.ToggleRiderOnEvent(events, link.GroupTag, eventID, body.RiderName, body.Riding)
	if err != nil {
		if errors.Is(err, share.ErrEventNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "run not found"})
			return
		}
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if err := s.Store.UpdateEventRiders(r.Context(), link.OwnerID, updated.ID, updated.Riders, s.now().UTC().Format(time.RFC3339)); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to update rider status"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"event": share.ProjectSharedEventsForGroup([]models.HouseholdEvent{updated}, link.GroupTag)[0],
	})
}

func (s *Server) handleShareProposal(w http.ResponseWriter, r *http.Request) {
	link, ok := s.loadValidMagicLink(w, r)
	if !ok {
		return
	}
	if link.Permission != "propose_changes" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "this share link does not allow change suggestions"})
		return
	}
	var body struct {
		GuestName string `json:"guestName"`
		Note      string `json:"note"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	note := strings.TrimSpace(body.Note)
	if note == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "note is required"})
		return
	}
	guest := strings.TrimSpace(body.GuestName)
	if guest == "" {
		guest = "Shared guest"
	}
	raw := fmt.Sprintf("From %s (%s): %s", guest, link.Label, note)
	parsed := intake.ParseRawIntakeAt(raw, "sms", s.Timezone, s.now())
	diff := models.TriageDiff{
		OwnerID:           link.OwnerID,
		SourceType:        "sms",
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
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to send suggestion to family inbox"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": id, "status": "pending"})
}

func (s *Server) handleSavePushSubscription(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		Endpoint  string `json:"endpoint"`
		P256dh    string `json:"p256dh"`
		Auth      string `json:"auth"`
		UserAgent string `json:"userAgent"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	if strings.TrimSpace(body.Endpoint) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "endpoint is required"})
		return
	}
	rec := models.PushSubscriptionRecord{
		OwnerID:   uid,
		Endpoint:  strings.TrimSpace(body.Endpoint),
		P256dh:    strings.TrimSpace(body.P256dh),
		Auth:      strings.TrimSpace(body.Auth),
		UserAgent: strings.TrimSpace(body.UserAgent),
		UpdatedAt: s.now().UTC().Format(time.RFC3339),
	}
	if err := s.Store.SavePushSubscription(r.Context(), rec); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save push subscription"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleInboundEmailWebhook(w http.ResponseWriter, r *http.Request) {
	if s.Store == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "service store not initialized"})
		return
	}
	if s.InboundEmailSecret != "" && r.Header.Get("X-ChaosHQ-Webhook-Secret") != s.InboundEmailSecret {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid webhook secret"})
		return
	}
	var body struct {
		To      string `json:"to"`
		From    string `json:"from"`
		Subject string `json:"subject"`
		Text    string `json:"text"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	alias := share.ExtractEmailAlias(body.To)
	if alias == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing inbox+<alias>@chaoshq.app recipient"})
		return
	}
	h, err := s.Store.FindHouseholdByEmailAlias(r.Context(), alias)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "household alias not found"})
		return
	}
	raw := strings.TrimSpace(strings.Join([]string{strings.TrimSpace(body.Subject), strings.TrimSpace(body.Text)}, "\n"))
	if raw == "" {
		raw = "Forwarded email from " + strings.TrimSpace(body.From)
	}
	parsed := intake.ParseRawIntakeAt(raw, "sms", s.Timezone, s.now())
	diff := models.TriageDiff{
		OwnerID:           h.OwnerID,
		SourceType:        "sms",
		RawInput:          fmt.Sprintf("Email from %s: %s", strings.TrimSpace(body.From), raw),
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
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to queue forwarded email"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": id, "status": "pending"})
}
