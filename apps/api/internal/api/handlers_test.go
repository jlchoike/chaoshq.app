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
	"github.com/jlchoike/chaoshq.app/apps/api/internal/notifications"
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
	households   map[string]models.Household
	magicLinks   map[string]models.MagicLink
	sharedGroups map[string]models.SharedGroup
	pushSubs     map[string]models.PushSubscriptionRecord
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

func (f *fakeStore) GetOrCreateHousehold(_ context.Context, uid, name, email, nowISO string) (models.Household, error) {
	if f.households == nil {
		f.households = make(map[string]models.Household)
	}
	for _, h := range f.households {
		for _, m := range h.MemberUIDs {
			if m == uid {
				return h, nil
			}
		}
	}
	h := models.Household{
		ID:         uid,
		Name:       "Family Household",
		OwnerID:    uid,
		MemberUIDs: []string{uid},
		Members:    []models.HouseholdMember{{UID: uid, Name: name, Email: email, Role: "owner", JoinedAt: nowISO}},
		InviteCode: "inv12345",
		EmailAlias: "fam12345",
		CreatedAt:  nowISO,
		UpdatedAt:  nowISO,
	}
	f.households[uid] = h
	return h, nil
}

func (f *fakeStore) JoinHouseholdByInvite(_ context.Context, inviteCode, uid, name, email, nowISO string) (models.Household, error) {
	for id, h := range f.households {
		if h.InviteCode == inviteCode {
			if len(h.MemberUIDs) >= store.MaxHouseholdMembers {
				return models.Household{}, store.ErrHouseholdFull
			}
			h.MemberUIDs = append(h.MemberUIDs, uid)
			h.Members = append(h.Members, models.HouseholdMember{UID: uid, Name: name, Email: email, Role: "member", JoinedAt: nowISO})
			f.households[id] = h
			return h, nil
		}
	}
	return models.Household{}, store.ErrHouseholdNotFound
}

func (f *fakeStore) TransferHouseholdOwnership(_ context.Context, actorUID, targetUID, nowISO string) (models.Household, error) {
	for id, h := range f.households {
		hasActor := false
		hasTarget := false
		for _, uid := range h.MemberUIDs {
			if uid == actorUID {
				hasActor = true
			}
			if uid == targetUID {
				hasTarget = true
			}
		}
		if !hasActor {
			continue
		}
		if h.OwnerID != actorUID {
			return models.Household{}, errors.New("forbidden: only the household owner can transfer ownership")
		}
		if targetUID == "" || targetUID == actorUID || !hasTarget {
			return models.Household{}, errors.New("target user must be a current household member")
		}
		h.OwnerID = targetUID
		for i := range h.Members {
			if h.Members[i].UID == targetUID {
				h.Members[i].Role = "owner"
			} else if h.Members[i].UID == actorUID {
				h.Members[i].Role = "member"
			}
		}
		h.UpdatedAt = nowISO
		f.households[id] = h
		return h, nil
	}
	return models.Household{}, store.ErrHouseholdNotFound
}

func (f *fakeStore) FindHouseholdByEmailAlias(_ context.Context, alias string) (models.Household, error) {
	for _, h := range f.households {
		if h.EmailAlias == alias {
			return h, nil
		}
	}
	return models.Household{}, store.ErrHouseholdNotFound
}

func (f *fakeStore) CreateMagicLink(_ context.Context, link models.MagicLink) error {
	if f.magicLinks == nil {
		f.magicLinks = make(map[string]models.MagicLink)
	}
	f.magicLinks[link.Token] = link
	return f.err
}

func (f *fakeStore) ListMagicLinks(_ context.Context, ownerID string) ([]models.MagicLink, error) {
	out := make([]models.MagicLink, 0)
	for _, ml := range f.magicLinks {
		if ml.OwnerID == ownerID {
			out = append(out, ml)
		}
	}
	return out, f.err
}

func (f *fakeStore) GetMagicLink(_ context.Context, token string) (models.MagicLink, error) {
	ml, ok := f.magicLinks[token]
	if !ok {
		return models.MagicLink{}, store.ErrMagicLinkNotFound
	}
	return ml, nil
}

func (f *fakeStore) UpdateMagicLinkPermission(_ context.Context, token, actorUID, permission string) (models.MagicLink, error) {
	ml, ok := f.magicLinks[token]
	if !ok {
		return models.MagicLink{}, store.ErrMagicLinkNotFound
	}
	allowed := ml.OwnerID == actorUID
	if !allowed && f.sharedGroups != nil {
		if g, ok := f.sharedGroups[token]; ok {
			for _, id := range g.AdminUIDs {
				if id == actorUID {
					allowed = true
					break
				}
			}
		}
	}
	if !allowed {
		return models.MagicLink{}, errors.New("forbidden: only the organizer or a co-organizer can change link access")
	}
	ml.Permission = permission
	f.magicLinks[token] = ml
	if f.sharedGroups != nil {
		if g, ok := f.sharedGroups[token]; ok {
			g.Permission = permission
			f.sharedGroups[token] = g
		}
	}
	return ml, nil
}

func (f *fakeStore) UpdateEventChips(_ context.Context, _ string, eventID string, chips []models.LogisticsChip, updatedAt string) error {
	for i := range f.events {
		if f.events[i].ID == eventID {
			f.events[i].LogisticsChips = chips
			f.events[i].UpdatedAt = updatedAt
			return nil
		}
	}
	return errors.New("not found")
}

func (f *fakeStore) UpdateEventRiders(_ context.Context, _ string, eventID string, riders []models.RiderStatus, updatedAt string) error {
	for i := range f.events {
		if f.events[i].ID == eventID {
			f.events[i].Riders = riders
			f.events[i].UpdatedAt = updatedAt
			return nil
		}
	}
	return errors.New("not found")
}

func (f *fakeStore) SavePushSubscription(_ context.Context, sub models.PushSubscriptionRecord) error {
	if f.pushSubs == nil {
		f.pushSubs = make(map[string]models.PushSubscriptionRecord)
	}
	f.pushSubs[sub.OwnerID] = sub
	return f.err
}

func (f *fakeStore) GetPushSubscription(_ context.Context, ownerID string) (models.PushSubscriptionRecord, error) {
	if f.pushSubs == nil {
		return models.PushSubscriptionRecord{}, errors.New("not found")
	}
	sub, ok := f.pushSubs[ownerID]
	if !ok {
		return models.PushSubscriptionRecord{}, errors.New("not found")
	}
	return sub, nil
}

func (f *fakeStore) CreateEvent(_ context.Context, ev models.HouseholdEvent) (string, error) {
	if f.err != nil {
		return "", f.err
	}
	if ev.ID == "" {
		ev.ID = "ev-" + string(rune('a'+len(f.events)))
	}
	f.events = append(f.events, ev)
	return ev.ID, nil
}

func (f *fakeStore) FollowSharedGroup(_ context.Context, link models.MagicLink, uid, name, email, nowISO string) (models.SharedGroup, error) {
	if f.sharedGroups == nil {
		f.sharedGroups = make(map[string]models.SharedGroup)
	}
	g, ok := f.sharedGroups[link.Token]
	if !ok {
		g = models.SharedGroup{
			Token:        link.Token,
			OwnerID:      link.OwnerID,
			Label:        link.Label,
			GroupTag:     link.GroupTag,
			Permission:   link.Permission,
			AdminUIDs:    []string{link.OwnerID},
			FollowerUIDs: []string{link.OwnerID},
			Members: []models.SharedGroupMember{
				{UID: link.OwnerID, Name: "Organizer", Role: "organizer", JoinedAt: nowISO},
			},
			UpdatedAt: nowISO,
		}
	}
	found := false
	for _, m := range g.FollowerUIDs {
		if m == uid {
			found = true
			break
		}
	}
	if !found {
		g.FollowerUIDs = append(g.FollowerUIDs, uid)
		if name == "" {
			name = "Neighbor"
		}
		g.Members = append(g.Members, models.SharedGroupMember{
			UID: uid, Name: name, Email: email, Role: "member", JoinedAt: nowISO,
		})
	}
	g.UpdatedAt = nowISO
	f.sharedGroups[link.Token] = g
	return g, nil
}

func (f *fakeStore) UnfollowSharedGroup(_ context.Context, token, uid, nowISO string) error {
	g, ok := f.sharedGroups[token]
	if !ok {
		return store.ErrMagicLinkNotFound
	}
	if g.OwnerID == uid {
		return errors.New("organizer cannot leave their own shared group")
	}
	nextUIDs := make([]string, 0, len(g.FollowerUIDs))
	for _, id := range g.FollowerUIDs {
		if id != uid {
			nextUIDs = append(nextUIDs, id)
		}
	}
	g.FollowerUIDs = nextUIDs
	nextMembers := make([]models.SharedGroupMember, 0, len(g.Members))
	for _, m := range g.Members {
		if m.UID != uid {
			nextMembers = append(nextMembers, m)
		}
	}
	g.Members = nextMembers
	g.UpdatedAt = nowISO
	f.sharedGroups[token] = g
	return nil
}

func (f *fakeStore) ListUserSharedGroups(_ context.Context, uid string) ([]models.SharedGroup, error) {
	out := make([]models.SharedGroup, 0)
	for _, g := range f.sharedGroups {
		for _, id := range g.FollowerUIDs {
			if id == uid {
				out = append(out, g)
				break
			}
		}
	}
	return out, f.err
}

func (f *fakeStore) GetSharedGroup(_ context.Context, token string) (models.SharedGroup, error) {
	g, ok := f.sharedGroups[token]
	if !ok {
		return models.SharedGroup{}, store.ErrMagicLinkNotFound
	}
	return g, nil
}

func (f *fakeStore) SetSharedGroupCoOrganizer(_ context.Context, token, actorUID, targetUID string, promote bool, nowISO string) (models.SharedGroup, error) {
	g, ok := f.sharedGroups[token]
	if !ok {
		return models.SharedGroup{}, store.ErrMagicLinkNotFound
	}
	isAdmin := g.OwnerID == actorUID
	for _, id := range g.AdminUIDs {
		if id == actorUID {
			isAdmin = true
			break
		}
	}
	if !isAdmin {
		return models.SharedGroup{}, errors.New("forbidden: only an organizer or co-organizer can manage roles")
	}
	if promote {
		g.AdminUIDs = append(g.AdminUIDs, targetUID)
	} else {
		next := make([]string, 0, len(g.AdminUIDs))
		for _, id := range g.AdminUIDs {
			if id != targetUID {
				next = append(next, id)
			}
		}
		g.AdminUIDs = next
	}
	for i := range g.Members {
		if g.Members[i].UID == targetUID {
			if promote {
				g.Members[i].Role = "co_organizer"
			} else {
				g.Members[i].Role = "member"
			}
		}
	}
	g.UpdatedAt = nowISO
	f.sharedGroups[token] = g
	return g, nil
}

func (f *fakeStore) TransferSharedGroupOwnership(_ context.Context, token, actorUID, targetUID, nowISO string) (models.SharedGroup, error) {
	g, ok := f.sharedGroups[token]
	if !ok {
		return models.SharedGroup{}, store.ErrMagicLinkNotFound
	}
	if g.OwnerID != actorUID {
		return models.SharedGroup{}, errors.New("forbidden: only the group organizer can transfer ownership")
	}
	isMember := false
	for _, id := range g.FollowerUIDs {
		if id == targetUID {
			isMember = true
			break
		}
	}
	if targetUID == "" || targetUID == actorUID || !isMember {
		return models.SharedGroup{}, errors.New("target user must be a current member of this shared group")
	}
	g.OwnerID = targetUID
	hasTargetAdmin := false
	for _, id := range g.AdminUIDs {
		if id == targetUID {
			hasTargetAdmin = true
			break
		}
	}
	if !hasTargetAdmin {
		g.AdminUIDs = append(g.AdminUIDs, targetUID)
	}
	for i := range g.Members {
		if g.Members[i].UID == targetUID {
			g.Members[i].Role = "organizer"
		} else if g.Members[i].UID == actorUID {
			g.Members[i].Role = "co_organizer"
		}
	}
	g.UpdatedAt = nowISO
	f.sharedGroups[token] = g
	if ml, mlOK := f.magicLinks[token]; mlOK {
		ml.OwnerID = targetUID
		f.magicLinks[token] = ml
	}
	if g.GroupTag != "" {
		for i := range f.events {
			if f.events[i].OwnerID == actorUID && f.events[i].GroupTag == g.GroupTag && f.events[i].Visibility != "private_busy" {
				f.events[i].OwnerID = targetUID
				f.events[i].UpdatedAt = nowISO
			}
		}
	}
	return g, nil
}

func (f *fakeStore) RecordSharedGroupInvites(_ context.Context, link models.MagicLink, records []models.SharedInviteRecord, nowISO string) (models.SharedGroup, error) {
	if f.sharedGroups == nil {
		f.sharedGroups = make(map[string]models.SharedGroup)
	}
	g, ok := f.sharedGroups[link.Token]
	if !ok {
		g = models.SharedGroup{
			Token:        link.Token,
			OwnerID:      link.OwnerID,
			Label:        link.Label,
			GroupTag:     link.GroupTag,
			Permission:   link.Permission,
			AdminUIDs:    []string{link.OwnerID},
			FollowerUIDs: []string{link.OwnerID},
			Members:      []models.SharedGroupMember{{UID: link.OwnerID, Name: "Organizer", Role: "organizer", JoinedAt: nowISO}},
		}
	}
	g.InvitedEmails = append(g.InvitedEmails, records...)
	g.UpdatedAt = nowISO
	f.sharedGroups[link.Token] = g
	return g, nil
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

func TestMagicLinksAndSharedPrivacyBoundary(t *testing.T) {
	now := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	st := &fakeStore{
		events: []models.HouseholdEvent{
			{
				ID:         "ev1",
				OwnerID:    "u1",
				Title:      "Soccer Game",
				Date:       "2026-12-30",
				StartTime:  "17:00",
				EndTime:    "18:30",
				Visibility: "family_shared",
				LogisticsChips: []models.LogisticsChip{
					{ID: "ch1", Type: "pickup", Label: "Pickup Maya"},
				},
			},
			{
				ID:         "ev-secret",
				OwnerID:    "u1",
				Title:      "Confidential HR Meeting",
				Date:       "2026-12-30",
				StartTime:  "10:00",
				EndTime:    "11:00",
				Visibility: "private_busy",
			},
		},
	}
	srv := newTestServer(fakeVerifier{uid: "u1"}, st, now)

	// 1. Create Magic Link
	createReq := httptest.NewRequest(http.MethodPost, "/v1/magic-links", bytes.NewBufferString(`{"label":"Grandma & Carpool","permission":"propose_changes"}`))
	createReq.Header.Set("Authorization", "Bearer good")
	createRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(createRec, createReq)
	if createRec.Code != http.StatusOK {
		t.Fatalf("create magic link status = %d: %s", createRec.Code, createRec.Body.String())
	}
	var created struct {
		Link models.MagicLink `json:"link"`
	}
	_ = json.Unmarshal(createRec.Body.Bytes(), &created)
	if created.Link.Token == "" {
		t.Fatalf("expected non-empty share token")
	}

	// 2. Public GET /v1/share/{token} strips private_busy
	viewReq := httptest.NewRequest(http.MethodGet, "/v1/share/"+created.Link.Token, nil)
	viewRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(viewRec, viewReq)
	if viewRec.Code != http.StatusOK {
		t.Fatalf("share view status = %d", viewRec.Code)
	}
	var viewed struct {
		Events []models.SharedEventProjection `json:"events"`
	}
	_ = json.Unmarshal(viewRec.Body.Bytes(), &viewed)
	if len(viewed.Events) != 1 || viewed.Events[0].ID != "ev1" {
		t.Fatalf("expected only family_shared event ev1, got %+v", viewed.Events)
	}

	// 3. Claim chip as Grandma -> 200, second claim as Uncle -> 409 Conflict
	claimReq := httptest.NewRequest(http.MethodPost, "/v1/share/"+created.Link.Token+"/chips/ch1/claim", bytes.NewBufferString(`{"guestName":"Grandma"}`))
	claimRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(claimRec, claimReq)
	if claimRec.Code != http.StatusOK {
		t.Fatalf("claim status = %d: %s", claimRec.Code, claimRec.Body.String())
	}

	conflictReq := httptest.NewRequest(http.MethodPost, "/v1/share/"+created.Link.Token+"/chips/ch1/claim", bytes.NewBufferString(`{"guestName":"Uncle Ben"}`))
	conflictRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(conflictRec, conflictReq)
	if conflictRec.Code != http.StatusConflict {
		t.Fatalf("expected 409 on double-claim, got %d", conflictRec.Code)
	}

	// 4. External proposal routes into private triage_diffs as pending
	propReq := httptest.NewRequest(http.MethodPost, "/v1/share/"+created.Link.Token+"/proposals", bytes.NewBufferString(`{"guestName":"Coach Sam","note":"Game moved to 5:30pm at North Field"}`))
	propRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(propRec, propReq)
	if propRec.Code != http.StatusOK {
		t.Fatalf("proposal status = %d: %s", propRec.Code, propRec.Body.String())
	}
	if len(st.diffs) != 1 || st.diffs[0].Status != "pending" {
		t.Fatalf("expected pending triage diff from proposal, got %+v", st.diffs)
	}
}

func TestHouseholdJoinInboundEmailAndPushSub(t *testing.T) {
	now := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	st := &fakeStore{}
	srv := newTestServer(fakeVerifier{uid: "u1"}, st, now)
	srv.InboundEmailSecret = "whsec-test"

	// 1. Get/create household for u1
	hReq := httptest.NewRequest(http.MethodGet, "/v1/household?name=Jamie&email=jamie@example.com", nil)
	hReq.Header.Set("Authorization", "Bearer good")
	hRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(hRec, hReq)
	if hRec.Code != http.StatusOK {
		t.Fatalf("household status = %d: %s", hRec.Code, hRec.Body.String())
	}

	// 2. Partner u2 joins via invite code
	srv.AuthClient = fakeVerifier{uid: "u2"}
	joinReq := httptest.NewRequest(http.MethodPost, "/v1/household/join", bytes.NewBufferString(`{"inviteCode":"inv12345","name":"Alex","email":"alex@example.com"}`))
	joinReq.Header.Set("Authorization", "Bearer good")
	joinRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(joinRec, joinReq)
	if joinRec.Code != http.StatusOK {
		t.Fatalf("join status = %d: %s", joinRec.Code, joinRec.Body.String())
	}

	// 3. Inbound email webhook routes to family Inbox as pending
	mailReq := httptest.NewRequest(http.MethodPost, "/v1/webhooks/inbound-email", bytes.NewBufferString(`{"to":"ChaosHQ <inbox+fam12345@chaoshq.app>","from":"school@oakridge.edu","subject":"Early Dismissal Friday","text":"Pickup at 12:15pm at Oak Ridge"}`))
	mailReq.Header.Set("X-ChaosHQ-Webhook-Secret", "whsec-test")
	mailRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(mailRec, mailReq)
	if mailRec.Code != http.StatusOK {
		t.Fatalf("inbound email status = %d: %s", mailRec.Code, mailRec.Body.String())
	}
	if len(st.diffs) != 1 || st.diffs[0].Status != "pending" {
		t.Fatalf("expected pending triage diff from email, got %+v", st.diffs)
	}

	// 4. Save Web Push subscription
	pushReq := httptest.NewRequest(http.MethodPost, "/v1/reminders/push-subscription", bytes.NewBufferString(`{"endpoint":"https://fcm.googleapis.com/fcm/send/abc","p256dh":"k1","auth":"a1"}`))
	pushReq.Header.Set("Authorization", "Bearer good")
	pushRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(pushRec, pushReq)
	if pushRec.Code != http.StatusOK {
		t.Fatalf("push sub status = %d", pushRec.Code)
	}
}

func TestSharedGroupsFollowCoOrganizerAndExtend(t *testing.T) {
	now := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	st := &fakeStore{
		events: []models.HouseholdEvent{
			{
				ID:         "e-mon-am",
				OwnerID:    "org-1",
				Title:      "Oak Ridge AM Drop-off",
				Date:       "2026-12-28",
				StartTime:  "07:45",
				EndTime:    "08:15",
				Category:   "school",
				Visibility: "family_shared",
				GroupTag:   "oak-ridge-carpool",
				LogisticsChips: []models.LogisticsChip{
					{ID: "c1", Type: "driver", Label: "Driver", Assignee: "Jamie", Claimed: true},
				},
				Riders: []models.RiderStatus{{Name: "Leo", Riding: true}, {Name: "Maya", Riding: true}},
			},
			{
				ID:         "e-private",
				OwnerID:    "org-1",
				Title:      "Private Work 1:1",
				Date:       "2026-12-28",
				StartTime:  "10:00",
				Visibility: "private_busy",
				GroupTag:   "oak-ridge-carpool",
			},
			{
				ID:         "e-other-group",
				OwnerID:    "org-1",
				Title:      "Dentist Appointment",
				Date:       "2026-12-28",
				StartTime:  "14:00",
				Visibility: "family_shared",
			},
		},
		magicLinks: map[string]models.MagicLink{
			"tok-carpool": {
				Token:      "tok-carpool",
				OwnerID:    "org-1",
				Label:      "Oak Ridge Carpool",
				Permission: "claim_logistics",
				GroupTag:   "oak-ridge-carpool",
				ExpiresAt:  "2027-01-30T00:00:00Z",
			},
		},
	}

	// 1. Neighbor Sarah follows the carpool link ("Add to My Board")
	srv := newTestServer(fakeVerifier{uid: "sarah-2"}, st, now)
	followReq := httptest.NewRequest(http.MethodPost, "/v1/share/tok-carpool/follow", bytes.NewBufferString(`{"name":"Sarah","email":"sarah@example.com"}`))
	followReq.Header.Set("Authorization", "Bearer good")
	followRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(followRec, followReq)
	if followRec.Code != http.StatusOK {
		t.Fatalf("follow status = %d: %s", followRec.Code, followRec.Body.String())
	}

	// 2. Sarah fetches GET /v1/shared-groups/events -> gets ONLY the carpool event (no private_busy, no untagged)
	evReq := httptest.NewRequest(http.MethodGet, "/v1/shared-groups/events", nil)
	evReq.Header.Set("Authorization", "Bearer good")
	evRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(evRec, evReq)
	if evRec.Code != http.StatusOK {
		t.Fatalf("shared-groups/events status = %d: %s", evRec.Code, evRec.Body.String())
	}
	var evResp struct {
		Events []models.FollowedSharedEvent `json:"events"`
	}
	if err := json.Unmarshal(evRec.Body.Bytes(), &evResp); err != nil {
		t.Fatalf("unmarshal events: %v", err)
	}
	if len(evResp.Events) != 1 || evResp.Events[0].ID != "e-mon-am" || evResp.Events[0].ShareToken != "tok-carpool" {
		t.Fatalf("expected 1 scoped carpool event, got %+v", evResp.Events)
	}

	// 3. Regular follower Sarah cannot extend the carpool yet -> 403 Forbidden
	denyReq := httptest.NewRequest(http.MethodPost, "/v1/shared-groups/tok-carpool/extend", bytes.NewBufferString(`{"weeks":2}`))
	denyReq.Header.Set("Authorization", "Bearer good")
	denyRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(denyRec, denyReq)
	if denyRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-admin extend, got %d", denyRec.Code)
	}

	// 4. Organizer promotes Sarah to Co-Organizer
	srv.AuthClient = fakeVerifier{uid: "org-1"}
	promoReq := httptest.NewRequest(http.MethodPost, "/v1/shared-groups/tok-carpool/co-organizer", bytes.NewBufferString(`{"targetUid":"sarah-2","promote":true}`))
	promoReq.Header.Set("Authorization", "Bearer good")
	promoRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(promoRec, promoReq)
	if promoRec.Code != http.StatusOK {
		t.Fatalf("promote status = %d: %s", promoRec.Code, promoRec.Body.String())
	}

	// 5. Co-Organizer Sarah extends the carpool by 2 weeks -> 2 new open runs created
	srv.AuthClient = fakeVerifier{uid: "sarah-2"}
	extReq := httptest.NewRequest(http.MethodPost, "/v1/shared-groups/tok-carpool/extend", bytes.NewBufferString(`{"weeks":2}`))
	extReq.Header.Set("Authorization", "Bearer good")
	extRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(extRec, extReq)
	if extRec.Code != http.StatusOK {
		t.Fatalf("extend status = %d: %s", extRec.Code, extRec.Body.String())
	}
	var extResp struct {
		CreatedCount int `json:"createdCount"`
		WeeksAdded   int `json:"weeksAdded"`
	}
	_ = json.Unmarshal(extRec.Body.Bytes(), &extResp)
	if extResp.CreatedCount != 2 || extResp.WeeksAdded != 2 {
		t.Fatalf("expected 2 created runs for 2 weeks, got %+v", extResp)
	}
}

type fakeEmailSender struct {
	sentTo      []string
	lastSubject string
}

func (f *fakeEmailSender) Send(_ context.Context, to []string, subject, _, _ string) error {
	f.sentTo = append(f.sentTo, to...)
	f.lastSubject = subject
	return nil
}

func TestSendPlaybookInvitesMailtoFallbackAndDirectEmail(t *testing.T) {
	now := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	st := &fakeStore{
		magicLinks: map[string]models.MagicLink{
			"tok-carpool": {
				Token:      "tok-carpool",
				OwnerID:    "org-1",
				Label:      "Oak Ridge Carpool",
				Permission: "propose_changes",
				GroupTag:   "oak-ridge-carpool",
				ExpiresAt:  "2027-01-30T00:00:00Z",
			},
		},
	}

	// 1. Without EmailSender -> records invites & returns mailto_fallback + smsUrl
	srv := newTestServer(fakeVerifier{uid: "org-1"}, st, now)
	req := httptest.NewRequest(http.MethodPost, "/v1/share/tok-carpool/invites", bytes.NewBufferString(`{"emails":["sarah@gmail.com, mike@yahoo.com"],"organizerName":"Jamie","personalNote":"Grab Mon or Wed AM!"}`))
	req.Header.Set("Authorization", "Bearer good")
	rec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("fallback invite status = %d: %s", rec.Code, rec.Body.String())
	}
	var resp1 struct {
		DeliveryMode string   `json:"deliveryMode"`
		Invited      []string `json:"invited"`
		MailtoURL    string   `json:"mailtoUrl"`
		SMSURL       string   `json:"smsUrl"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &resp1)
	if resp1.DeliveryMode != "mailto_fallback" || len(resp1.Invited) != 2 || resp1.MailtoURL == "" || resp1.SMSURL == "" {
		t.Fatalf("unexpected fallback response: %+v", resp1)
	}

	// 2. With EmailSender configured -> sends directly and returns email_sent
	sender := &fakeEmailSender{}
	srv.EmailSender = sender
	req2 := httptest.NewRequest(http.MethodPost, "/v1/share/tok-carpool/invites", bytes.NewBufferString(`{"emails":["alex@example.com"],"organizerName":"Jamie"}`))
	req2.Header.Set("Authorization", "Bearer good")
	rec2 := httptest.NewRecorder()
	srv.Routes().ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("direct invite status = %d: %s", rec2.Code, rec2.Body.String())
	}
	var resp2 struct {
		DeliveryMode string `json:"deliveryMode"`
	}
	_ = json.Unmarshal(rec2.Body.Bytes(), &resp2)
	if resp2.DeliveryMode != "email_sent" || len(sender.sentTo) != 1 || sender.sentTo[0] != "alex@example.com" {
		t.Fatalf("expected direct email_sent to alex@example.com, got resp=%+v sentTo=%v", resp2, sender.sentTo)
	}

	// 3. Unauthorized non-admin cannot send invites -> 403
	srv.AuthClient = fakeVerifier{uid: "stranger-9"}
	req3 := httptest.NewRequest(http.MethodPost, "/v1/share/tok-carpool/invites", bytes.NewBufferString(`{"emails":["x@y.com"]}`))
	req3.Header.Set("Authorization", "Bearer good")
	rec3 := httptest.NewRecorder()
	srv.Routes().ServeHTTP(rec3, req3)
	if rec3.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unauthorized invite, got %d", rec3.Code)
	}
}

type fakePushSender struct {
	pubKey string
	sent   []notifications.PushPayload
}

func (f *fakePushSender) PublicKey() string { return f.pubKey }
func (f *fakePushSender) SendPush(_ context.Context, _ models.PushSubscriptionRecord, p notifications.PushPayload) error {
	f.sent = append(f.sent, p)
	return nil
}

func TestSMSInvitesVapidPushAndChannelStatus(t *testing.T) {
	now := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	st := &fakeStore{
		magicLinks: map[string]models.MagicLink{
			"tok-carpool": {
				Token:      "tok-carpool",
				OwnerID:    "org-1",
				Label:      "Oak Ridge Carpool",
				Permission: "propose_changes",
				GroupTag:   "oak-ridge-carpool",
				ExpiresAt:  "2027-01-30T00:00:00Z",
			},
		},
		pushSubs: map[string]models.PushSubscriptionRecord{
			"org-1": {OwnerID: "org-1", Endpoint: "https://fcm.googleapis.com/fcm/send/xyz", P256dh: "p1", Auth: "a1"},
		},
	}
	push := &fakePushSender{pubKey: "BTestVapidPubKey"}
	srv := newTestServer(fakeVerifier{uid: "org-1"}, st, now)
	srv.PushSender = push

	// 1. Prepare native phone SMS invite (normalizes E.164 & returns smsUrl)
	req := httptest.NewRequest(http.MethodPost, "/v1/share/tok-carpool/invites", bytes.NewBufferString(`{"phones":["(313) 555-0199"],"organizerName":"Jamie"}`))
	req.Header.Set("Authorization", "Bearer good")
	rec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte("+13135550199")) {
		t.Fatalf("sms invite status = %d: %s", rec.Code, rec.Body.String())
	}

	// 2. GET /v1/reminders/vapid-public-key returns configured key
	vReq := httptest.NewRequest(http.MethodGet, "/v1/reminders/vapid-public-key", nil)
	vRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(vRec, vReq)
	if vRec.Code != http.StatusOK || !bytes.Contains(vRec.Body.Bytes(), []byte("BTestVapidPubKey")) {
		t.Fatalf("unexpected vapid response: %d %s", vRec.Code, vRec.Body.String())
	}

	// 3. POST /v1/reminders/push-test dispatches via PushSender
	pReq := httptest.NewRequest(http.MethodPost, "/v1/reminders/push-test", nil)
	pReq.Header.Set("Authorization", "Bearer good")
	pRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(pRec, pReq)
	if pRec.Code != http.StatusOK || len(push.sent) != 1 {
		t.Fatalf("push-test failed: code=%d sent=%d body=%s", pRec.Code, len(push.sent), pRec.Body.String())
	}

	// 4. GET /v1/notifications/channels reports live status of push, email, and native_phone_sms
	cReq := httptest.NewRequest(http.MethodGet, "/v1/notifications/channels", nil)
	cRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(cRec, cReq)
	if cRec.Code != http.StatusOK || !bytes.Contains(cRec.Body.Bytes(), []byte("web_push_vapid")) || !bytes.Contains(cRec.Body.Bytes(), []byte("native_phone_sms")) {
		t.Fatalf("unexpected channels response: %d %s", cRec.Code, cRec.Body.String())
	}
}

func TestHandleGetConfig(t *testing.T) {
	now := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	srv := newTestServer(fakeVerifier{uid: "u1"}, &fakeStore{}, now)
	srv.GoogleClientID = " 1234567890-abc.apps.googleusercontent.com "
	srv.PushSender = &fakePushSender{pubKey: "BVapidKey123"}

	req := httptest.NewRequest(http.MethodGet, "/v1/config", nil)
	rec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Fatalf("Cache-Control = %q, want no-store", cc)
	}
	var body struct {
		GoogleClientID string `json:"googleClientId"`
		VapidPublicKey string `json:"vapidPublicKey"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	if body.GoogleClientID != "1234567890-abc.apps.googleusercontent.com" {
		t.Fatalf("googleClientId = %q", body.GoogleClientID)
	}
	if body.VapidPublicKey != "BVapidKey123" {
		t.Fatalf("vapidPublicKey = %q", body.VapidPublicKey)
	}
}

func TestUpdateMagicLinkPermission(t *testing.T) {
	st := &fakeStore{
		magicLinks: map[string]models.MagicLink{
			"tok-perm": {
				Token:      "tok-perm",
				OwnerID:    "user-1",
				Label:      "School Carpool",
				Permission: "propose_changes",
				GroupTag:   "playbook:school_carpool:1",
				ExpiresAt:  "2027-06-01T00:00:00Z",
			},
		},
	}
	now := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	srv := newTestServer(fakeVerifier{uid: "user-1"}, st, now)

	// Owner updates permission to view_only
	req := httptest.NewRequest(http.MethodPatch, "/v1/magic-links/tok-perm", bytes.NewBufferString(`{"permission":"view_only"}`))
	req.Header.Set("Authorization", "Bearer good")
	rec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if st.magicLinks["tok-perm"].Permission != "view_only" {
		t.Fatalf("expected view_only, got %s", st.magicLinks["tok-perm"].Permission)
	}

	// Invalid permission rejected
	badReq := httptest.NewRequest(http.MethodPatch, "/v1/magic-links/tok-perm", bytes.NewBufferString(`{"permission":"admin"}`))
	badReq.Header.Set("Authorization", "Bearer good")
	badRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid permission, got %d", badRec.Code)
	}

	// Non-owner rejected with 403
	srv = newTestServer(fakeVerifier{uid: "stranger"}, st, now)
	forbidReq := httptest.NewRequest(http.MethodPatch, "/v1/magic-links/tok-perm", bytes.NewBufferString(`{"permission":"claim_logistics"}`))
	forbidReq.Header.Set("Authorization", "Bearer good")
	forbidRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(forbidRec, forbidReq)
	if forbidRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-owner, got %d: %s", forbidRec.Code, forbidRec.Body.String())
	}
}

func TestTransferHouseholdOwnership(t *testing.T) {
	now := time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)
	st := &fakeStore{
		households: map[string]models.Household{
			"user-1": {
				ID:         "user-1",
				Name:       "Jamie's Household",
				OwnerID:    "user-1",
				MemberUIDs: []string{"user-1", "user-2"},
				Members: []models.HouseholdMember{
					{UID: "user-1", Name: "Jamie", Role: "owner"},
					{UID: "user-2", Name: "Alex", Role: "member"},
				},
				InviteCode: "abc123",
				EmailAlias: "fam123",
			},
		},
	}

	// Non-owner rejected with 403
	srv := newTestServer(fakeVerifier{uid: "user-2"}, st, now)
	forbidReq := httptest.NewRequest(http.MethodPost, "/v1/household/transfer-owner", bytes.NewBufferString(`{"targetUid":"user-1"}`))
	forbidReq.Header.Set("Authorization", "Bearer good")
	forbidRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(forbidRec, forbidReq)
	if forbidRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-owner, got %d: %s", forbidRec.Code, forbidRec.Body.String())
	}

	// Owner transfers to non-member -> 400
	srv = newTestServer(fakeVerifier{uid: "user-1"}, st, now)
	badReq := httptest.NewRequest(http.MethodPost, "/v1/household/transfer-owner", bytes.NewBufferString(`{"targetUid":"stranger"}`))
	badReq.Header.Set("Authorization", "Bearer good")
	badRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for non-member, got %d: %s", badRec.Code, badRec.Body.String())
	}

	// Owner transfers to member -> 200
	okReq := httptest.NewRequest(http.MethodPost, "/v1/household/transfer-owner", bytes.NewBufferString(`{"targetUid":"user-2"}`))
	okReq.Header.Set("Authorization", "Bearer good")
	okRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", okRec.Code, okRec.Body.String())
	}
	if st.households["user-1"].OwnerID != "user-2" {
		t.Fatalf("expected ownerId user-2, got %s", st.households["user-1"].OwnerID)
	}
}

func TestTransferSharedGroupOwnership(t *testing.T) {
	now := time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)
	st := &fakeStore{
		magicLinks: map[string]models.MagicLink{
			"tok-carpool": {
				Token:      "tok-carpool",
				OwnerID:    "user-1",
				Label:      "Soccer Carpool",
				Permission: "claim_logistics",
				GroupTag:   "carpool-soccer",
			},
		},
		sharedGroups: map[string]models.SharedGroup{
			"tok-carpool": {
				Token:        "tok-carpool",
				OwnerID:      "user-1",
				Label:        "Soccer Carpool",
				GroupTag:     "carpool-soccer",
				Permission:   "claim_logistics",
				AdminUIDs:    []string{"user-1"},
				FollowerUIDs: []string{"user-1", "user-2"},
				Members: []models.SharedGroupMember{
					{UID: "user-1", Name: "Jamie", Role: "organizer"},
					{UID: "user-2", Name: "Sarah", Role: "follower"},
				},
			},
		},
		events: []models.HouseholdEvent{
			{ID: "ev-1", OwnerID: "user-1", Title: "Soccer Drop-off", GroupTag: "carpool-soccer", Visibility: "family_shared"},
			{ID: "ev-2", OwnerID: "user-1", Title: "Private Doctor", GroupTag: "", Visibility: "private_busy"},
		},
	}

	// Non-owner cannot transfer -> 403
	srv := newTestServer(fakeVerifier{uid: "user-2"}, st, now)
	forbidReq := httptest.NewRequest(http.MethodPost, "/v1/shared-groups/tok-carpool/transfer-owner", bytes.NewBufferString(`{"targetUid":"user-1"}`))
	forbidReq.Header.Set("Authorization", "Bearer good")
	forbidRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(forbidRec, forbidReq)
	if forbidRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d: %s", forbidRec.Code, forbidRec.Body.String())
	}

	// Owner transfers to Sarah -> 200, migrates groupTag event, leaves private event untouched
	srv = newTestServer(fakeVerifier{uid: "user-1"}, st, now)
	okReq := httptest.NewRequest(http.MethodPost, "/v1/shared-groups/tok-carpool/transfer-owner", bytes.NewBufferString(`{"targetUid":"user-2"}`))
	okReq.Header.Set("Authorization", "Bearer good")
	okRec := httptest.NewRecorder()
	srv.Routes().ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", okRec.Code, okRec.Body.String())
	}
	if st.sharedGroups["tok-carpool"].OwnerID != "user-2" {
		t.Fatalf("expected group ownerId user-2, got %s", st.sharedGroups["tok-carpool"].OwnerID)
	}
	if st.magicLinks["tok-carpool"].OwnerID != "user-2" {
		t.Fatalf("expected magic link ownerId user-2, got %s", st.magicLinks["tok-carpool"].OwnerID)
	}
	if st.events[0].OwnerID != "user-2" {
		t.Fatalf("expected carpool event migrated to user-2, got %s", st.events[0].OwnerID)
	}
	if st.events[1].OwnerID != "user-1" {
		t.Fatalf("expected private event to remain user-1, got %s", st.events[1].OwnerID)
	}
}

