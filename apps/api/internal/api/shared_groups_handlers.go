package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/jlchoike/chaoshq.app/apps/api/internal/models"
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
