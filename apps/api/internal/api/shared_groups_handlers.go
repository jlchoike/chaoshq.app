package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/invites"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/notifications"
	"github.com/jlchoike/chaoshq.app/apps/api/internal/share"
)

func isGroupAdmin(g models.SharedGroup, uid string) bool {
	if g.OwnerID == uid {
		return true
	}
	for _, id := range g.AdminUIDs {
		if id == uid {
			return true
		}
	}
	return false
}

func (s *Server) handleFollowSharedGroup(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	link, ok := s.loadValidMagicLink(w, r)
	if !ok {
		return
	}
	var body struct {
		Name  string `json:"name"`
		Email string `json:"email"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body)

	group, err := s.Store.FollowSharedGroup(r.Context(), link, uid, body.Name, body.Email, s.now().UTC().Format(time.RFC3339))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to follow shared group"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "group": group})
}

func (s *Server) handleUnfollowSharedGroup(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	token := strings.TrimSpace(r.PathValue("token"))
	if err := s.Store.UnfollowSharedGroup(r.Context(), token, uid, s.now().UTC().Format(time.RFC3339)); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) handleListSharedGroups(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	groups, err := s.Store.ListUserSharedGroups(r.Context(), uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load shared groups"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"groups": groups})
}

func (s *Server) handleListSharedGroupEvents(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	groups, err := s.Store.ListUserSharedGroups(r.Context(), uid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load shared groups"})
		return
	}
	out := make([]models.FollowedSharedEvent, 0)
	for _, g := range groups {
		// Skip the organizer's own group so their own events aren't duplicated on their board
		if g.OwnerID == uid {
			continue
		}
		events, err := s.Store.ListEvents(r.Context(), g.OwnerID)
		if err != nil {
			continue
		}
		projected := share.ProjectSharedEventsForGroup(events, g.GroupTag)
		canManage := isGroupAdmin(g, uid)
		for _, p := range projected {
			out = append(out, models.FollowedSharedEvent{
				SharedEventProjection: p,
				ShareToken:            g.Token,
				GroupLabel:            g.Label,
				CanManage:             canManage,
			})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Date != out[j].Date {
			return out[i].Date < out[j].Date
		}
		return out[i].StartTime < out[j].StartTime
	})
	writeJSON(w, http.StatusOK, map[string]any{"events": out})
}

func (s *Server) handleSetCoOrganizer(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	token := strings.TrimSpace(r.PathValue("token"))
	var body struct {
		TargetUID string `json:"targetUid"`
		Promote   bool   `json:"promote"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	if strings.TrimSpace(body.TargetUID) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "targetUid is required"})
		return
	}
	updated, err := s.Store.SetSharedGroupCoOrganizer(
		r.Context(),
		token,
		uid,
		strings.TrimSpace(body.TargetUID),
		body.Promote,
		s.now().UTC().Format(time.RFC3339),
	)
	if err != nil {
		statusCode := http.StatusBadRequest
		if strings.Contains(err.Error(), "forbidden") {
			statusCode = http.StatusForbidden
		}
		writeJSON(w, statusCode, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "group": updated})
}

func (s *Server) handleTransferSharedGroupOwnership(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	token := strings.TrimSpace(r.PathValue("token"))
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
	updated, err := s.Store.TransferSharedGroupOwnership(
		r.Context(),
		token,
		uid,
		targetUID,
		s.now().UTC().Format(time.RFC3339),
	)
	if err != nil {
		statusCode := http.StatusBadRequest
		if strings.Contains(err.Error(), "forbidden") {
			statusCode = http.StatusForbidden
		} else if strings.Contains(err.Error(), "not found") {
			statusCode = http.StatusNotFound
		}
		writeJSON(w, statusCode, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "group": updated})
}

// handleExtendSharedGroup lets either the original Organizer OR any promoted
// Co-Organizer extend a shared carpool/playbook by another N weeks (1..4).
func (s *Server) handleExtendSharedGroup(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	token := strings.TrimSpace(r.PathValue("token"))
	g, err := s.Store.GetSharedGroup(r.Context(), token)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "shared group not found"})
		return
	}
	if !isGroupAdmin(g, uid) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "only an organizer or co-organizer can extend this schedule"})
		return
	}

	var body struct {
		Weeks int `json:"weeks"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body)
	weeks := body.Weeks
	if weeks <= 0 || weeks > 4 {
		weeks = 2
	}

	existing, err := s.Store.ListEvents(r.Context(), g.OwnerID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load existing runs"})
		return
	}

	// Find the latest date & template events in this groupTag
	var groupEvents []models.HouseholdEvent
	latestDate := ""
	for _, ev := range existing {
		if g.GroupTag != "" && ev.GroupTag != g.GroupTag {
			continue
		}
		if ev.Visibility == "private_busy" {
			continue
		}
		groupEvents = append(groupEvents, ev)
		if ev.Date > latestDate {
			latestDate = ev.Date
		}
	}
	if len(groupEvents) == 0 || latestDate == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "no existing runs found to extend"})
		return
	}

	// Clone the final week's pattern forward by 7 * w days with open helper chips
	latestTime, err := time.Parse("2006-01-02", latestDate)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid existing date"})
		return
	}
	windowStart := latestTime.AddDate(0, 0, -6).Format("2006-01-02")
	var seedWeek []models.HouseholdEvent
	for _, ev := range groupEvents {
		if ev.Date >= windowStart && ev.Date <= latestDate {
			seedWeek = append(seedWeek, ev)
		}
	}

	nowISO := s.now().UTC().Format(time.RFC3339)
	ts := s.now().UnixMilli()
	createdCount := 0
	seq := 0
	for wIdx := 1; wIdx <= weeks; wIdx++ {
		for _, tmpl := range seedWeek {
			dt, err := time.Parse("2006-01-02", tmpl.Date)
			if err != nil {
				continue
			}
			newDate := dt.AddDate(0, 0, 7*wIdx).Format("2006-01-02")
			chips := make([]models.LogisticsChip, 0, len(tmpl.LogisticsChips))
			for _, c := range tmpl.LogisticsChips {
				seq++
				chips = append(chips, models.LogisticsChip{
					ID:       fmt.Sprintf("ext-%d-%d", ts, seq),
					Type:     c.Type,
					Label:    c.Label,
					Assignee: "",
					Claimed:  false,
				})
			}
			riders := make([]models.RiderStatus, 0, len(tmpl.Riders))
			for _, r := range tmpl.Riders {
				riders = append(riders, models.RiderStatus{Name: r.Name, Riding: true})
			}
			clone := models.HouseholdEvent{
				OwnerID:        g.OwnerID,
				Title:          tmpl.Title,
				Date:           newDate,
				StartTime:      tmpl.StartTime,
				EndTime:        tmpl.EndTime,
				Location:       tmpl.Location,
				Category:       tmpl.Category,
				Visibility:     "family_shared",
				Source:         "manual",
				LogisticsChips: chips,
				Riders:         riders,
				Notes:          tmpl.Notes,
				GroupTag:       tmpl.GroupTag,
				CreatedAt:      nowISO,
				UpdatedAt:      nowISO,
			}
			if _, err := s.Store.CreateEvent(r.Context(), clone); err == nil {
				createdCount++
			}
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"createdCount": createdCount,
		"weeksAdded":   weeks,
	})
}

// handleSendPlaybookInvites records and dispatches email invitations for a
// specific Playbook Magic Link. When Server.EmailSender (e.g. Resend) is
// configured, emails are delivered server-side; otherwise the handler records
// the invitees and returns ready-to-open mailto: and sms: links so parents can
// send invitations immediately at $0 cost.
func (s *Server) handleSendPlaybookInvites(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	link, ok := s.loadValidMagicLink(w, r)
	if !ok {
		return
	}

	// Only the Organizer or a promoted Co-Organizer may send invites for this playbook
	allowed := link.OwnerID == uid
	if !allowed {
		if g, err := s.Store.GetSharedGroup(r.Context(), link.Token); err == nil && isGroupAdmin(g, uid) {
			allowed = true
		}
	}
	if !allowed {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "only an organizer or co-organizer can send invitations"})
		return
	}

	var body struct {
		Emails        []string `json:"emails"`
		Phones        []string `json:"phones"`
		OrganizerName string   `json:"organizerName"`
		PersonalNote  string   `json:"personalNote"`
		Origin        string   `json:"origin"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}

	emailRecipients := invites.ParseEmailList(body.Emails)
	phoneRecipients := notifications.ParsePhoneList(body.Phones)
	if len(emailRecipients) == 0 && len(phoneRecipients) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "please enter at least one valid email address or phone number"})
		return
	}

	origin := strings.TrimRight(strings.TrimSpace(body.Origin), "/")
	if origin == "" {
		origin = "https://chaoshq-hub.cloud.run"
	}
	shareURL := fmt.Sprintf("%s/share/%s", origin, link.Token)
	built := invites.BuildInvite(invites.InviteContent{
		PlaybookTitle: link.Label,
		OrganizerName: body.OrganizerName,
		ShareURL:      shareURL,
		PersonalNote:  body.PersonalNote,
		Permission:    link.Permission,
	}, emailRecipients)

	nowISO := s.now().UTC().Format(time.RFC3339)
	records := make([]models.SharedInviteRecord, 0, len(emailRecipients)+len(phoneRecipients))
	var warnings []string

	// 1. Email delivery (Resend direct or mailto: fallback)
	deliveryMode := "none"
	if len(emailRecipients) > 0 {
		deliveryMode = "mailto_fallback"
		if s.EmailSender != nil {
			if err := s.EmailSender.Send(r.Context(), emailRecipients, built.Subject, built.TextBody, built.HTMLBody); err != nil {
				warnings = append(warnings, "Direct email send failed; use the pre-filled email button below instead.")
			} else {
				deliveryMode = "email_sent"
			}
		}
		for _, em := range emailRecipients {
			records = append(records, models.SharedInviteRecord{
				Email:        em,
				InvitedByUID: uid,
				DeliveryMode: deliveryMode,
				SentAt:       nowISO,
			})
		}
	}

	// 2. SMS delivery (native outbound from the parent's personal phone Messages app)
	smsText := fmt.Sprintf("Join our %s schedule on ChaosHQ (no login needed): %s", link.Label, shareURL)
	if note := strings.TrimSpace(body.PersonalNote); note != "" {
		smsText = fmt.Sprintf("Join our %s schedule (%s): %s", link.Label, note, shareURL)
	}
	smsURL := notifications.BuildSMSLink(phoneRecipients, smsText)
	smsDeliveryMode := "none"
	if len(phoneRecipients) > 0 {
		smsDeliveryMode = "sms_fallback"
		for _, ph := range phoneRecipients {
			records = append(records, models.SharedInviteRecord{
				Phone:        ph,
				InvitedByUID: uid,
				DeliveryMode: "native_phone_sms",
				SentAt:       nowISO,
			})
		}
	}

	group, err := s.Store.RecordSharedGroupInvites(r.Context(), link, records, nowISO)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to save invitations"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":              true,
		"deliveryMode":    deliveryMode,
		"smsDeliveryMode": smsDeliveryMode,
		"invited":         emailRecipients,
		"invitedPhones":   phoneRecipients,
		"mailtoUrl":       built.MailtoURL,
		"smsUrl":          smsURL,
		"subject":         built.Subject,
		"warning":         strings.Join(warnings, " "),
		"group":           group,
	})
}

func (s *Server) sendPushBestEffort(ctx context.Context, ownerID string, payload notifications.PushPayload) {
	if s.PushSender == nil || s.Store == nil || strings.TrimSpace(ownerID) == "" {
		return
	}
	sub, err := s.Store.GetPushSubscription(ctx, ownerID)
	if err != nil || strings.TrimSpace(sub.Endpoint) == "" {
		return
	}
	_ = s.PushSender.SendPush(ctx, sub, payload)
}

func (s *Server) handleGetVapidPublicKey(w http.ResponseWriter, _ *http.Request) {
	pub := ""
	if s.PushSender != nil {
		pub = s.PushSender.PublicKey()
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"configured": pub != "",
		"publicKey":  pub,
	})
}

func (s *Server) handlePushTest(w http.ResponseWriter, r *http.Request) {
	uid, ok := s.requireAuth(w, r)
	if !ok {
		return
	}
	if s.PushSender == nil || s.PushSender.PublicKey() == "" {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":           false,
			"deliveryMode": "local_only",
			"message":      "Server push keys are not configured yet; using device-local alert.",
		})
		return
	}
	sub, err := s.Store.GetPushSubscription(r.Context(), uid)
	if err != nil || strings.TrimSpace(sub.Endpoint) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "no push subscription saved for this device yet — enable Phone Alerts first"})
		return
	}
	err = s.PushSender.SendPush(r.Context(), sub, notifications.PushPayload{
		Title:      "ChaosHQ Heads-Up",
		Body:       "Real server push notifications are live! Tap anytime to check your Inbox.",
		TargetMode: "triage",
	})
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "push delivery failed: " + err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"deliveryMode": "web_push_sent",
	})
}

func (s *Server) handleNotificationChannels(w http.ResponseWriter, _ *http.Request) {
	pushLive := s.PushSender != nil && s.PushSender.PublicKey() != ""
	emailDirect := s.EmailSender != nil
	writeJSON(w, http.StatusOK, map[string]any{
		"push": map[string]any{
			"configured": pushLive,
			"mode":       ternaryStr(pushLive, "web_push_vapid", "local_only"),
		},
		"email": map[string]any{
			"configured": emailDirect,
			"mode":       ternaryStr(emailDirect, "resend_direct", "mailto_fallback"),
		},
		"sms": map[string]any{
			"configured": true,
			"mode":       "native_phone_sms",
		},
	})
}

func ternaryStr(cond bool, a, b string) string {
	if cond {
		return a
	}
	return b
}
